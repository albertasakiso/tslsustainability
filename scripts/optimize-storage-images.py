#!/usr/bin/env python3
"""
TSL Sustainability & TSL Academy — Supabase Storage WebP Payload Optimizer
--------------------------------------------------------------------------
Scans `tsl-media` folders (`events`, `academy`, `gallery`, `team`, `services`,
`brand`, `news`, `newsletters`) via the Supabase Storage REST API, downloads
every image exceeding `--min-kb` (default 110 KB), re-encodes to crisp sRGB
WebP (Lanczos resampling, `method=6`, `max_width=1200` for landscape photos and
`max_width=800` for `team/` portraits; adaptive target `<= 65 KB` for the home
hero LCP asset `events/group2.webp`), and with `--upload` replaces the exact
same Storage object paths (`x-upsert: true`, `Cache-Control: public,
max-age=31536000, immutable`) without altering any filename or database URL.

Usage:
  python scripts/optimize-storage-images.py --out "<scratch-dir>"
  python scripts/optimize-storage-images.py --out "<scratch-dir>" --upload
"""

from __future__ import annotations

import argparse
import concurrent.futures
import io
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageCms, ImageOps

ROOT = Path(__file__).resolve().parent.parent
ENV_LOCAL = ROOT / ".env.local"
BUCKET = "tsl-media"
DEFAULT_FOLDERS = [
    "events",
    "academy",
    "gallery",
    "team",
    "services",
    "brand",
    "news",
    "newsletters",
]
CACHE_CONTROL = "public, max-age=31536000, immutable"
IMAGE_EXTENSIONS = {".webp", ".jpg", ".jpeg", ".png", ".avif"}

# Target hero LCP cap (bytes) for instant first-paint download (< 40 ms on broadband;
# strictly <= 65 KB in both decimal kB and binary KiB)
HERO_LCP_TARGETS: Dict[str, int] = {
    "events/group2.webp": 64_500,
}


def load_env(path: Path) -> Dict[str, str]:
    env: Dict[str, str] = {}
    if not path.exists():
        return env
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip()
        if (v.startswith('"') and v.endswith('"')) or (v.startswith("'") and v.endswith("'")):
            v = v[1:-1]
        env[k] = v
    return env


def list_storage_folder(supabase_url: str, secret_key: str, folder: str) -> List[Dict[str, Any]]:
    endpoint = f"{supabase_url}/storage/v1/object/list/{BUCKET}"
    payload = json.dumps(
        {
            "prefix": folder,
            "limit": 500,
            "offset": 0,
            "sortBy": {"column": "name", "order": "asc"},
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {secret_key}",
            "apikey": secret_key,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            items = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return []
        raise
    out: List[Dict[str, Any]] = []
    for item in items:
        name = item.get("name") or ""
        meta = item.get("metadata") or {}
        if not name or name.endswith("/") or name == ".emptyFolderPlaceholder":
            continue
        size = int(meta.get("size") or 0)
        mime = str(meta.get("mimetype") or "")
        ext = Path(name).suffix.lower()
        if ext in IMAGE_EXTENSIONS or mime.startswith("image/"):
            if ext == ".svg" or "svg" in mime.lower():
                continue
            out.append(
                {
                    "path": f"{folder}/{name}",
                    "folder": folder,
                    "name": name,
                    "size": size,
                    "mime": mime,
                }
            )
    return out


def download_public_object(supabase_url: str, object_path: str) -> bytes:
    url = f"{supabase_url}/storage/v1/object/public/{BUCKET}/{object_path}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "TSLStorageOptimizer/1.0",
            "Cache-Control": "no-cache",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def convert_to_srgb(img: Image.Image) -> Image.Image:
    icc = img.info.get("icc_profile")
    if icc:
        try:
            src_profile = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            dst_profile = ImageCms.createProfile("sRGB")
            mode = "RGBA" if img.mode in ("RGBA", "LA") else "RGB"
            img = ImageCms.profileToProfile(img.convert(mode), src_profile, dst_profile, outputMode=mode)
        except Exception:
            pass
    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    if has_alpha:
        rgba = img.convert("RGBA")
        # Drop alpha channel if image is 100% opaque to save significant WebP bytes
        extrema = rgba.getextrema()
        if extrema[3][0] >= 254:
            return rgba.convert("RGB")
        return rgba
    return img.convert("RGB")


def encode_webp_bytes(
    img: Image.Image,
    max_width: int,
    quality: int,
    max_height: Optional[int] = None,
) -> Tuple[bytes, Tuple[int, int]]:
    work = img
    scale = 1.0
    if work.width > max_width:
        scale = min(scale, max_width / work.width)
    if max_height is not None and work.height > max_height:
        scale = min(scale, max_height / work.height)
    if scale < 1.0:
        new_w = max(1, int(round(work.width * scale)))
        new_h = max(1, int(round(work.height * scale)))
        work = work.resize((new_w, new_h), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    work.save(buf, format="WEBP", quality=quality, method=6)
    return buf.getvalue(), work.size


def optimize_image_bytes(
    object_path: str,
    folder: str,
    raw_bytes: bytes,
    *,
    default_quality: int = 80,
) -> Tuple[bytes, Tuple[int, int], Tuple[int, int], int]:
    with Image.open(io.BytesIO(raw_bytes)) as src:
        src = ImageOps.exif_transpose(src)
        orig_dim = src.size
        srgb = convert_to_srgb(src)

    max_w = 800 if folder == "team" else 1200
    max_h: Optional[int] = 800 if folder == "team" else None
    target_cap = HERO_LCP_TARGETS.get(object_path)

    if target_cap:
        # Adaptive crisp encoding for hero LCP target (<= 65 KB) without over-compressing
        attempts = [
            (1200, 80),
            (1080, 76),
            (960, 72),
            (880, 68),
            (840, 66),
            (800, 62),
            (800, 60),
            (780, 63),
            (760, 65),
            (760, 62),
        ]
        best_bytes: Optional[bytes] = None
        best_dim = orig_dim
        best_q = default_quality
        for mw, q in attempts:
            data, dim = encode_webp_bytes(srgb, mw, q)
            best_bytes, best_dim, best_q = data, dim, q
            if len(data) <= target_cap:
                break
        assert best_bytes is not None
        return best_bytes, orig_dim, best_dim, best_q

    data, dim = encode_webp_bytes(srgb, max_w, default_quality, max_height=max_h)
    return data, orig_dim, dim, default_quality


def upload_webp(supabase_url: str, secret_key: str, object_path: str, data: bytes) -> str:
    endpoint = f"{supabase_url}/storage/v1/object/{BUCKET}/{object_path}"
    req = urllib.request.Request(
        endpoint,
        data=data,
        method="POST",
        headers={
            "Authorization": f"Bearer {secret_key}",
            "apikey": secret_key,
            "Content-Type": "image/webp",
            "x-upsert": "true",
            "Cache-Control": CACHE_CONTROL,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status not in (200, 201):
                raise RuntimeError(f"Upload HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"Upload HTTP {exc.code} for {object_path}: {body}") from exc
    return f"{supabase_url}/storage/v1/object/public/{BUCKET}/{object_path}"


def verify_live_get(public_url: str, expected_bytes: int) -> Tuple[int, str, str, int, str]:
    last: Tuple[int, str, str, int, str] = (0, "", "", 0, "")
    for attempt in range(3):
        req = urllib.request.Request(
            public_url,
            method="GET",
            headers={"User-Agent": "TSLStorageOptimizer/1.0"},
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = resp.read()
            ctype = resp.headers.get("Content-Type", "")
            cc = resp.headers.get("Cache-Control", "")
            cf = resp.headers.get("cf-cache-status", "")
            last = (resp.status, ctype, cc, len(body), cf)
            if resp.status == 200 and len(body) == expected_bytes:
                return last
        if attempt < 2:
            time.sleep(1.5)
    return last


def main() -> int:
    parser = argparse.ArgumentParser(description="Optimize oversized WebP/image assets in Supabase Storage `tsl-media`.")
    parser.add_argument("--min-kb", type=float, default=110.0, help="Minimum KB threshold to optimize (default: 110)")
    parser.add_argument("--quality", type=int, default=80, help="Base WebP quality (default: 80)")
    parser.add_argument("--folders", nargs="+", default=DEFAULT_FOLDERS, help="Storage folders to scan")
    parser.add_argument("--out", type=Path, default=None, help="Optional directory to save optimized local copies")
    parser.add_argument("--report", type=Path, default=None, help="Optional JSON report path")
    parser.add_argument("--upload", action="store_true", help="Re-upload optimized WebPs to same Storage paths")
    args = parser.parse_args()

    env = load_env(ENV_LOCAL)
    supabase_url = (env.get("SUPABASE_URL") or env.get("VITE_SUPABASE_URL") or "").rstrip("/")
    secret_key = env.get("SUPABASE_SECRET_KEY") or ""
    if not supabase_url or not secret_key:
        print("[error] SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local", file=sys.stderr)
        return 1

    min_bytes = int(args.min_kb * 1024)
    targets: List[Dict[str, Any]] = []
    for folder in args.folders:
        objs = list_storage_folder(supabase_url, secret_key, folder)
        for o in objs:
            if o["size"] > min_bytes:
                targets.append(o)

    targets.sort(key=lambda x: x["size"], reverse=True)
    print(f"[scan] Found {len(targets)} image(s) > {args.min_kb:.0f} KB across {', '.join(args.folders)}.", flush=True)

    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)

    results: List[Dict[str, Any]] = []

    def process_one(item: Dict[str, Any]) -> Dict[str, Any]:
        obj_path = item["path"]
        folder = item["folder"]
        raw = download_public_object(supabase_url, obj_path)
        before_b = len(raw)
        opt_bytes, orig_dim, new_dim, used_q = optimize_image_bytes(
            obj_path, folder, raw, default_quality=args.quality
        )
        after_b = len(opt_bytes)
        skipped = after_b >= before_b

        if args.out:
            dest = args.out / obj_path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw if skipped else opt_bytes)

        uploaded = False
        verify_info: Dict[str, Any] = {}
        if args.upload and not skipped:
            pub_url = upload_webp(supabase_url, secret_key, obj_path, opt_bytes)
            status, ctype, cc, live_len, cf = verify_live_get(pub_url, after_b)
            if status != 200 or "image/webp" not in ctype.lower():
                raise RuntimeError(f"Verify failed for {obj_path}: HTTP {status} ({ctype})")
            uploaded = True
            verify_info = {
                "http": status,
                "content_type": ctype,
                "cache_control": cc,
                "live_bytes": live_len,
                "bytes_match": live_len == after_b,
                "cf_cache_status": cf,
            }

        saved_b = 0 if skipped else (before_b - after_b)
        pct = (saved_b / max(1, before_b)) * 100.0
        return {
            "path": obj_path,
            "folder": folder,
            "orig_dim": f"{orig_dim[0]}x{orig_dim[1]}",
            "new_dim": f"{new_dim[0]}x{new_dim[1]}",
            "quality": used_q,
            "before_bytes": before_b,
            "after_bytes": before_b if skipped else after_b,
            "saved_bytes": saved_b,
            "saved_pct": round(pct, 1),
            "skipped": skipped,
            "uploaded": uploaded,
            "verify": verify_info,
        }

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for res in pool.map(process_one, targets):
            results.append(res)
            tag = "SKIP" if res["skipped"] else ("LIVE" if res["uploaded"] else "PREP")
            cc_note = f" | cc={res['verify'].get('cache_control', '')}" if res["uploaded"] else ""
            print(
                f"[{tag}] {res['path']:42s} | {res['orig_dim']:9s} -> {res['new_dim']:9s} (q{res['quality']}) | "
                f"{res['before_bytes']/1024:6.1f} KB -> {res['after_bytes']/1024:5.1f} KB (-{res['saved_pct']:4.1f}%){cc_note}",
                flush=True,
            )

    total_before = sum(r["before_bytes"] for r in results)
    total_after = sum(r["after_bytes"] for r in results)
    total_saved = total_before - total_after
    print(
        f"\n[summary] Processed {len(results)} files ({sum(1 for r in results if not r['skipped'])} optimized, "
        f"{sum(1 for r in results if r['uploaded'])} uploaded): "
        f"{total_before/(1024*1024):.2f} MB -> {total_after/(1024*1024):.2f} MB "
        f"(saved {total_saved/(1024*1024):.2f} MB / {(total_saved/max(1,total_before))*100:.1f}%).",
        flush=True,
    )

    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
        print(f"[report] Wrote JSON report -> {args.report}", flush=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
