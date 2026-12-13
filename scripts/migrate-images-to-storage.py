#!/usr/bin/env python3
"""
TSL Sustainability & TSL Academy — WebP Storage Media Migration
---------------------------------------------------------------
1. Discovers all external `tslsustainability.com` and `eventregistration.online`
   image URLs from the live Supabase database (via PostgREST using the local
   secret key) plus repository migrations/src/api files.
2. Downloads each unique image, applies EXIF auto-orientation, resizes images
   wider than 1920px proportionally with Lanczos resampling, and encodes to
   WebP (quality=84, method=6).
3. Generates a crisp 1200x630 branded OpenGraph default image
   (`brand/tsl-og-default.webp`) embedding the real TSL logo onto an
   institutional emerald-to-teal card with zero unverified statistics.
4. Uploads every WebP asset to Supabase Storage bucket `tsl-media` with
   `x-upsert: true` and `Cache-Control: public, max-age=31536000, immutable`.
5. Writes `scripts/media-url-map.json` mapping every legacy external image URL
   to its new public Supabase Storage WebP URL.

Run: python scripts/migrate-images-to-storage.py
"""

from __future__ import annotations

import concurrent.futures
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
ENV_LOCAL = ROOT / ".env.local"
MAP_OUTPUT = ROOT / "scripts" / "media-url-map.json"
BUCKET = "tsl-media"
MAX_WIDTH = 1920
WEBP_QUALITY = 84
WEBP_METHOD = 6

IMG_URL_RE = re.compile(
    r"https?://(?:www\.)?(?:tslsustainability\.com|eventregistration\.online)"
    r"[^\s\"'<>\\)`]*\.(?:jpg|jpeg|png|gif|webp|svg|avif|bmp|ico)"
    r"(?:\?[^\s\"'<>\\)`]*)?",
    re.IGNORECASE,
)

# Explicit semantic folder + filename map for known TSL legacy assets
EXPLICIT_PATHS: Dict[str, str] = {
    "https://tslsustainability.com/assets/images/logo.jpeg": "brand/tsl-logo.webp",
    "https://eventregistration.online/photos/banners/6b02e3aa6d99f.jpeg": "events/ifrs-s1-s2-preparers-banner.webp",
    "https://tslsustainability.com/uploads/esg_roundtable.jpg": "events/esg-roundtable.webp",
    "https://tslsustainability.com/images/Dr_lotsu.jpg": "team/dr-lotsu.webp",
    "https://tslsustainability.com/images/Bubuama.jpg": "team/bubuama.webp",
    "https://tslsustainability.com/assets/images/updates/abiba.jpg": "team/abiba.webp",
    "https://tslsustainability.com/assets/images/updates/hilda.jpg": "team/hilda.webp",
    "https://tslsustainability.com/assets/images/updates/aba.jpg": "team/aba.webp",
    "https://tslsustainability.com/assets/images/updates/ceo.jpg": "team/ceo.webp",
    "https://tslsustainability.com/assets/images/updates/IBE.jpg": "team/ibe.webp",
    "https://tslsustainability.com/assets/images/updates/ing.jpg": "team/ing.webp",
    "https://tslsustainability.com/assets/images/updates/john.jpg": "team/john.webp",
    "https://tslsustainability.com/assets/images/updates/kim.jpg": "team/kim.webp",
    "https://tslsustainability.com/assets/images/updates/ms.ang.jpg": "team/ms-ang.webp",
    "https://tslsustainability.com/assets/images/updates/nana.jpg": "team/nana.webp",
    "https://tslsustainability.com/assets/images/updates/prof.jpg": "team/prof.webp",
    "https://tslsustainability.com/assets/images/updates/profG.jpg": "team/prof-g.webp",
    "https://tslsustainability.com/assets/images/updates/panel.jpg": "events/panel.webp",
    "https://tslsustainability.com/assets/images/updates/group.jpg": "events/group.webp",
    "https://tslsustainability.com/assets/images/updates/group2.jpg": "events/group2.webp",
    "https://tslsustainability.com/assets/images/updates/energy1.jpg": "events/energy1.webp",
    "https://tslsustainability.com/assets/images/updates/energy2.jpg": "events/energy2.webp",
    "https://tslsustainability.com/assets/images/updates/training_1.jpg": "academy/training-1.webp",
    "https://tslsustainability.com/assets/images/updates/training_2.jpg": "academy/training-2.webp",
    "https://tslsustainability.com/assets/images/updates/training_3.jpg": "academy/training-3.webp",
    "https://tslsustainability.com/assets/images/about/esg.jpeg": "services/esg.webp",
}

LIVE_TABLES = [
    "site_settings",
    "cms_sections",
    "services",
    "academy_programs",
    "events",
    "news_articles",
    "gallery_albums",
    "gallery_media",
    "badge_templates",
    "certificate_templates",
    "ad_campaigns",
]


def load_env(path: Path) -> Dict[str, str]:
    env: Dict[str, str] = {}
    if not path.exists():
        return env
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip()
        if (v.startswith('"') and v.endswith('"')) or (v.startswith("'") and v.endswith("'")):
            v = v[1:-1]
        env[k] = v
    return env


def slugify_stem(name: str) -> str:
    stem = Path(name).stem.lower()
    stem = re.sub(r"[^a-z0-9]+", "-", stem).strip("-")
    return stem or "asset"


def target_storage_path(url: str) -> str:
    if url in EXPLICIT_PATHS:
        return EXPLICIT_PATHS[url]
    parsed = urllib.parse.urlparse(url)
    path_lower = parsed.path.lower()
    filename = Path(parsed.path).name
    stem = slugify_stem(filename)
    if "/assets/images/about/" in path_lower:
        return f"services/about-{stem}.webp"
    if "/assets/images/updates/" in path_lower:
        if stem.startswith("network") or re.match(r"^v\d+$", stem):
            return f"gallery/{stem}.webp"
        return f"events/{stem}.webp"
    if "/uploads/" in path_lower:
        return f"events/{stem}.webp"
    if "/images/" in path_lower:
        return f"team/{stem}.webp"
    return f"cms/{stem}.webp"


def discover_urls(supabase_url: str, secret_key: str) -> List[str]:
    urls: Set[str] = set()

    # 1. Scan live Supabase tables via PostgREST
    headers = {
        "apikey": secret_key,
        "Authorization": f"Bearer {secret_key}",
        "Accept": "application/json",
    }
    for table in LIVE_TABLES:
        req = urllib.request.Request(
            f"{supabase_url}/rest/v1/{table}?select=*",
            headers=headers,
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw = resp.read().decode("utf-8", errors="ignore")
                for m in IMG_URL_RE.findall(raw):
                    urls.add(m)
        except Exception as exc:
            print(f"[warn] Could not scan table {table}: {exc}", file=sys.stderr)

    # 2. Scan repository migrations, src/, api/, and index.html
    scan_roots = [
        ROOT / "supabase" / "migrations",
        ROOT / "src",
        ROOT / "api",
    ]
    for base in scan_roots:
        if not base.exists():
            continue
        for file_path in base.rglob("*"):
            if not file_path.is_file():
                continue
            if file_path.suffix.lower() not in {".sql", ".ts", ".tsx", ".js", ".mjs", ".html", ".json", ".css"}:
                continue
            txt = file_path.read_text(encoding="utf-8", errors="ignore")
            for m in IMG_URL_RE.findall(txt):
                urls.add(m)

    index_html = ROOT / "index.html"
    if index_html.exists():
        for m in IMG_URL_RE.findall(index_html.read_text(encoding="utf-8", errors="ignore")):
            urls.add(m)

    return sorted(urls)


def download_bytes(url: str, retries: int = 3) -> bytes:
    last_err: Optional[Exception] = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": (
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                        "AppleWebKit/537.36 (KHTML, like Gecko) "
                        "Chrome/131.0.0.0 Safari/537.36"
                    ),
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                },
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.read()
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(1.0 * attempt)
    raise RuntimeError(f"Failed downloading {url}: {last_err}")


def convert_to_webp(raw_bytes: bytes, max_width: int = MAX_WIDTH) -> Tuple[bytes, Tuple[int, int], Tuple[int, int]]:
    with Image.open(io.BytesIO(raw_bytes)) as img:
        img = ImageOps.exif_transpose(img)
        orig_size = img.size
        has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
        converted = img.convert("RGBA" if has_alpha else "RGB")
        if converted.width > max_width:
            new_h = max(1, int(round(converted.height * (max_width / converted.width))))
            converted = converted.resize((max_width, new_h), Image.Resampling.LANCZOS)
        final_size = converted.size
        buf = io.BytesIO()
        converted.save(buf, format="WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)
        return buf.getvalue(), orig_size, final_size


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
            "Cache-Control": "public, max-age=31536000, immutable",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status not in (200, 201):
                raise RuntimeError(f"Upload HTTP {resp.status}: {resp.read().decode('utf-8', 'ignore')}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"Upload HTTP {exc.code} for {object_path}: {body}") from exc
    return f"{supabase_url}/storage/v1/object/public/{BUCKET}/{object_path}"


def load_font(candidates: List[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    fonts_dir = Path("C:/Windows/Fonts")
    for name in candidates:
        fp = fonts_dir / name
        if fp.exists():
            try:
                return ImageFont.truetype(str(fp), size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def build_og_default_card(logo_raw: Optional[bytes]) -> bytes:
    """
    Generate a crisp 1200x630 branded OpenGraph card combining the real TSL logo
    onto a clean #024526 -> #0C6460 institutional layout with zero unverified stats.
    """
    w, h = 1200, 630
    canvas = Image.new("RGBA", (w, h), (2, 69, 38, 255))
    draw = ImageDraw.Draw(canvas)

    # Smooth horizontal/diagonal gradient from #024526 to #0C6460
    c1 = (2, 69, 38)
    c2 = (12, 100, 96)
    for x in range(w):
        t = x / (w - 1)
        r = int(round(c1[0] + (c2[0] - c1[0]) * t))
        g = int(round(c1[1] + (c2[1] - c1[1]) * t))
        b = int(round(c1[2] + (c2[2] - c1[2]) * t))
        draw.line([(x, 0), (x, h)], fill=(r, g, b, 255))

    # Subtle architectural geometric overlay on the right
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.ellipse([860, -140, 1420, 420], fill=(255, 255, 255, 16))
    od.ellipse([940, 260, 1360, 680], fill=(194, 143, 44, 24))
    od.rectangle([0, 0, w, 10], fill=(194, 143, 44, 255))  # Gold institutional top rule
    od.rectangle([0, h - 8, w, h], fill=(153, 213, 184, 220))  # Sage bottom rule
    canvas = Image.alpha_composite(canvas, overlay)
    draw = ImageDraw.Draw(canvas)

    # Institutional inner frame
    draw.rounded_rectangle(
        [44, 44, w - 44, h - 44],
        radius=20,
        outline=(255, 255, 255, 42),
        width=2,
    )

    # Embed real TSL logo inside a crisp white rounded medallion at top-left
    logo_box_x, logo_box_y = 84, 86
    logo_box_w, logo_box_h = 210, 112
    draw.rounded_rectangle(
        [logo_box_x, logo_box_y, logo_box_x + logo_box_w, logo_box_y + logo_box_h],
        radius=16,
        fill=(255, 255, 255, 255),
    )
    if logo_raw:
        with Image.open(io.BytesIO(logo_raw)) as logo_img:
            logo_img = ImageOps.exif_transpose(logo_img).convert("RGBA")
            pad = 16
            max_lw = logo_box_w - pad * 2
            max_lh = logo_box_h - pad * 2
            scale = min(max_lw / logo_img.width, max_lh / logo_img.height)
            nw = max(1, int(round(logo_img.width * scale)))
            nh = max(1, int(round(logo_img.height * scale)))
            logo_resized = logo_img.resize((nw, nh), Image.Resampling.LANCZOS)
            lx = logo_box_x + (logo_box_w - nw) // 2
            ly = logo_box_y + (logo_box_h - nh) // 2
            canvas.alpha_composite(logo_resized, (lx, ly))
            draw = ImageDraw.Draw(canvas)

    # Fonts
    font_eyebrow = load_font(["seguisb.ttf", "arialbd.ttf"], 21)
    font_title = load_font(["segoeuib.ttf", "arialbd.ttf"], 54)
    font_sub = load_font(["segoeui.ttf", "arial.ttf"], 28)
    font_pill = load_font(["seguisb.ttf", "arialbd.ttf"], 20)
    font_footer = load_font(["seguisb.ttf", "arialbd.ttf"], 22)

    # Eyebrow badge next to / below logo
    eyebrow = "ESG ADVISORY  |  IFRS S1 & S2  |  ISSB TRAINING PARTNER"
    draw.text((84, 232), eyebrow, font=font_eyebrow, fill=(230, 200, 122, 255))

    # Main institutional title (two clean lines for generous breathing room)
    draw.text((84, 272), "TSL SUSTAINABILITY", font=font_title, fill=(255, 255, 255, 255))
    draw.text((84, 336), "& TSL ACADEMY", font=font_title, fill=(224, 247, 236, 255))

    # Divider accent line
    draw.rectangle([84, 412, 212, 417], fill=(194, 143, 44, 255))

    # Authentic tagline & location
    draw.text(
        (84, 434),
        "Tomorrow's Prosperity, Today's Responsibility — Accra, Ghana",
        font=font_sub,
        fill=(235, 245, 240, 255),
    )

    # Bottom bar with official domain & accredited scope
    draw.line([(84, 514), (w - 84, 514)], fill=(255, 255, 255, 45), width=1)
    draw.text(
        (84, 534),
        "Sustainability Reporting  •  Climate Risk  •  GHG Accounting  •  Executive Training",
        font=font_pill,
        fill=(186, 228, 210, 255),
    )
    domain_text = "tslsustainability.com"
    bbox = draw.textbbox((0, 0), domain_text, font=font_footer)
    dw = bbox[2] - bbox[0]
    draw.text((w - 84 - dw, 532), domain_text, font=font_footer, fill=(255, 255, 255, 255))

    out = io.BytesIO()
    canvas.convert("RGB").save(out, format="WEBP", quality=88, method=6)
    return out.getvalue()


def check_existing_webp(supabase_url: str, object_path: str) -> Optional[str]:
    public_url = f"{supabase_url}/storage/v1/object/public/{BUCKET}/{object_path}"
    req = urllib.request.Request(public_url, method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            ctype = resp.headers.get("Content-Type", "")
            if resp.status == 200 and "image/webp" in ctype.lower():
                return public_url
    except Exception:
        return None
    return None


def main() -> int:
    force = "--force" in sys.argv
    env = load_env(ENV_LOCAL)
    supabase_url = (env.get("SUPABASE_URL") or env.get("VITE_SUPABASE_URL") or "").rstrip("/")
    secret_key = env.get("SUPABASE_SECRET_KEY") or ""
    if not supabase_url or not secret_key:
        print("[error] SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local", file=sys.stderr)
        return 1

    urls = discover_urls(supabase_url, secret_key)
    print(f"[discover] Found {len(urls)} unique external image URLs.", flush=True)

    url_map: Dict[str, str] = {}
    used_targets: Dict[str, str] = {}
    jobs: List[Tuple[int, str, str]] = []
    for idx, url in enumerate(urls, 1):
        target = target_storage_path(url)
        if target in used_targets and used_targets[target] != url:
            stem = Path(target).stem
            parent = Path(target).parent.as_posix()
            target = f"{parent}/{stem}-{idx}.webp"
        used_targets[target] = url
        jobs.append((idx, url, target))

    total_orig_bytes = 0
    total_webp_bytes = 0
    failures: List[Tuple[str, str]] = []

    def process_one(job: Tuple[int, str, str]) -> Tuple[int, str, str, Optional[str], int, int, Optional[str]]:
        idx, url, target = job
        if not force:
            existing = check_existing_webp(supabase_url, target)
            if existing:
                return (idx, url, target, existing, 0, 0, "cached")
        raw = download_bytes(url)
        webp_bytes, orig_dim, final_dim = convert_to_webp(raw, max_width=MAX_WIDTH)
        public_url = upload_webp(supabase_url, secret_key, target, webp_bytes)
        pct = (1.0 - (len(webp_bytes) / max(1, len(raw)))) * 100.0
        note = (
            f"{orig_dim[0]}x{orig_dim[1]} -> {final_dim[0]}x{final_dim[1]} | "
            f"{len(raw)/1024:7.1f}KB -> {len(webp_bytes)/1024:6.1f}KB ({pct:+5.1f}%)"
        )
        return (idx, url, target, public_url, len(raw), len(webp_bytes), note)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        future_map = {pool.submit(process_one, job): job for job in jobs}
        for fut in concurrent.futures.as_completed(future_map):
            idx, url, target = future_map[fut]
            try:
                _, _, _, public_url, orig_b, webp_b, note = fut.result()
                assert public_url is not None
                url_map[url] = public_url
                total_orig_bytes += orig_b
                total_webp_bytes += webp_b
                tag = "SKIP" if note == "cached" else "OK  "
                print(f"[{idx:02d}/{len(urls)}] {tag} {target:38s} {note}", flush=True)
            except Exception as exc:
                failures.append((url, str(exc)))
                print(f"[{idx:02d}/{len(urls)}] FAIL {url}: {exc}", file=sys.stderr, flush=True)

    # Fetch real TSL logo (from uploaded brand/tsl-logo.webp) to build crisp 1200x630 brand/tsl-og-default.webp
    logo_public_url = f"{supabase_url}/storage/v1/object/public/{BUCKET}/brand/tsl-logo.webp"
    logo_raw_bytes: Optional[bytes] = None
    try:
        logo_raw_bytes = download_bytes(logo_public_url)
    except Exception as exc:
        print(f"[warn] Could not fetch {logo_public_url} for OG card: {exc}", file=sys.stderr, flush=True)

    og_webp = build_og_default_card(logo_raw_bytes)
    og_public_url = upload_webp(supabase_url, secret_key, "brand/tsl-og-default.webp", og_webp)
    print(
        f"[brand] OK brand/tsl-og-default.webp          1200x630 | {len(og_webp)/1024:6.1f}KB -> {og_public_url}",
        flush=True,
    )

    # Verify HTTP 200 + image/webp on brand/tsl-logo.webp and brand/tsl-og-default.webp
    for check_url in [logo_public_url, og_public_url]:
        req = urllib.request.Request(check_url, method="HEAD")
        with urllib.request.urlopen(req, timeout=15) as resp:
            ctype = resp.headers.get("Content-Type", "")
            if resp.status != 200 or "image/webp" not in ctype.lower():
                raise RuntimeError(f"Verification failed for {check_url}: HTTP {resp.status} ({ctype})")
            print(f"[verify] HTTP {resp.status} {ctype} -> {check_url}", flush=True)

    # Save sorted URL mapping
    sorted_map = dict(sorted(url_map.items()))
    MAP_OUTPUT.write_text(json.dumps(sorted_map, indent=2) + "\n", encoding="utf-8")
    savings_mb = (total_orig_bytes - total_webp_bytes) / (1024 * 1024)
    print(
        f"\n[summary] Ready: {len(url_map)} migrated WebP images + brand/tsl-og-default.webp "
        f"(newly uploaded: {total_orig_bytes/(1024*1024):.2f}MB -> {total_webp_bytes/(1024*1024):.2f}MB, "
        f"saved {savings_mb:.2f}MB).",
        flush=True,
    )
    print(f"[summary] Wrote URL map to {MAP_OUTPUT}", flush=True)

    if failures:
        print(f"[error] {len(failures)} image(s) failed:", file=sys.stderr, flush=True)
        for u, msg in failures:
            print(f"  - {u}: {msg}", file=sys.stderr, flush=True)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
