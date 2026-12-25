#!/usr/bin/env python3
"""
TSL Sustainability & TSL Academy — Official Partner/Client/Sponsor Logo Harvester & WebP Sync
-------------------------------------------------------------------------------------------
1. Extracts embedded official logos directly from `TSL_PROFILE.pdf` Page 21 ("PARTNERS AND CLIENTS")
   using `pypdf` (`Im1`..`Im21`, excluding `Im0` background and `Im20` SectorFusion which already has
   `partners/sectorfusion-enterprise.webp`).
2. Upgrades verified 1:1 exact-match Page 21 logos with native high-resolution official website /
   Wikimedia Commons vector sources where sharper (falling back cleanly to the PDF Page 21 stream).
3. Harvests official logos directly from verified official sources for the 6 remaining Summit
   Partners & Sponsors (`AGI`, `UN Global Compact Network Ghana`, `Mövenpick Ambassador Hotel Accra`,
   `Perception Management International`, `Rango Construction`, `HPC AG`), rendering SVGs cleanly
   via headless Chrome/Edge.
4. Normalizes every harvested logo to crisp WebP (`quality=92`, `method=6`, max width `640px`,
   balanced `20px` padding, transparent or pure `#FFFFFF` canvas, zero clipping/cropping).
5. Generates a visual 32-partner contact sheet PNG showing all 6 existing Storage logos alongside all
   26 newly harvested logos for 100% visual verification before/after upload.
6. With `--upload`, uploads all 26 WebP files to Supabase Storage bucket `tsl-media/partners/<slug>.webp`
   (`Content-Type: image/webp`, `x-upsert: true`), verifies HTTP 200 + `image/webp` on every object,
   and updates `public.partners_sponsors` (`logo_url` + verified `website_url`).

Usage:
  python scripts/sync-partner-logos.py --pdf "<path-to-TSL_PROFILE.pdf>" --out "<dir>" --contact-sheet "<png>"
  python scripts/sync-partner-logos.py --pdf "<path-to-TSL_PROFILE.pdf>" --upload
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import requests
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
from pypdf import PdfReader

# Suppress warnings only for legacy gov/corporate servers whose TLS chains are self-signed during logo fetch
import urllib3
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ROOT = Path(__file__).resolve().parent.parent
ENV_LOCAL = ROOT / ".env.local"
BUCKET = "tsl-media"
PUBLIC_BASE_DEFAULT = "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media"
DEFAULT_PDF = Path(
    r"C:\Users\Apiligu Asakiso\.gemini\antigravity\brain\8269c4d9-8720-4f1b-a22b-7a92f411f7d7\.user_uploaded\media_1798183051076_1587de47.pdf"
)

MAX_WIDTH = 640
MAX_HEIGHT = 420
PADDING_PX = 20
WEBP_QUALITY = 92
WEBP_METHOD = 6

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
}
WIKIMEDIA_HEADERS = {
    "User-Agent": "TSLSustainabilityLogoSync/1.0 (https://tslsustainability.com; info@tslsustainability.com)",
    "Accept": "image/svg+xml,image/*,*/*;q=0.8",
}

# 6 organizations that already have valid Supabase Storage logos (preserved untouched)
EXISTING_STORAGE_LOGOS: Dict[str, Dict[str, Optional[str]]] = {
    "ifrs-sustainability-alliance-issb": {
        "name": "IFRS Sustainability Alliance (ISSB)",
        "logo_url": f"{PUBLIC_BASE_DEFAULT}/partners/1798188565128-34de4115-ifrs-logo.svg",
        "website_url": "https://www.ifrs.org/groups/international-sustainability-standards-board/",
    },
    "institute-of-chartered-accountants-ghana-icag": {
        "name": "Institute of Chartered Accountants, Ghana (ICAG)",
        "logo_url": f"{PUBLIC_BASE_DEFAULT}/partners/1798188530861-aff265b2-download.webp",
        "website_url": "https://icagh.org",
    },
    "bluerock-holdings-brh": {
        "name": "BlueRock Holdings (BRH)",
        "logo_url": f"{PUBLIC_BASE_DEFAULT}/partners/1798188020467-425ebd6f-brhlogo-page-1-removebg-preview.webp",
        "website_url": "https://www.bluerockholdingsbrh.com",
    },
    "slb-consulting-limited": {
        "name": "SLB Consulting Limited",
        "logo_url": f"{PUBLIC_BASE_DEFAULT}/partners/1798188078183-7f88e7c3-slb-logo1.webp",
        "website_url": None,
    },
    "tahat-global-ltd": {
        "name": "TAHAT Global Ltd",
        "logo_url": f"{PUBLIC_BASE_DEFAULT}/partners/1798188610684-b0519f87-tahat-logo.webp",
        "website_url": "https://tahatglobal.com",
    },
    "sector-fusion-enterprise": {
        "name": "SectorFusion Enterprise",
        "logo_url": f"{PUBLIC_BASE_DEFAULT}/partners/sectorfusion-enterprise.webp",
        "website_url": "https://www.sectorfusionenterprise.com",
    },
}

# Exact mapping of the 20 PDF Page 21 logos (Im1..Im21, excluding Im0 background & Im20 SectorFusion)
# Each entry includes its authoritative PDF XObject image name, optional verified 1:1 high-res official
# upgrade URL (visually verified identical to Page 21), and confirmed official website_url.
PDF_PAGE21_LOGOS: List[Dict[str, Any]] = [
    {
        "slug": "ministry-of-energy-and-green-transition",
        "name": "Ministry of Energy and Green Transition (Republic of Ghana)",
        "pdf_image": "Im1",
        "hq_url": "https://energymin.gov.gh/wp-content/uploads/2026/05/MoEnGT_LOGO.png",
        "website_url": "https://energymin.gov.gh",
    },
    {
        "slug": "ministry-of-environment-science-technology-mest",
        "name": "Ministry of Environment, Science & Technology (MEST)",
        "pdf_image": "Im2",
        "hq_url": "https://mesti.gov.gh/images/mest-logo.png",
        "website_url": "https://mesti.gov.gh",
    },
    {
        "slug": "securities-and-exchange-commission-ghana",
        "name": "Securities and Exchange Commission (SEC Ghana)",
        "pdf_image": "Im3",
        "hq_url": "https://sec.gov.gh/wp-content/uploads/2026/12/SEC-GHNA-LOGO-WEB-768x194.png",
        "website_url": "https://sec.gov.gh",
    },
    {
        "slug": "ghana-standards-authority-gsa",
        "name": "Ghana Standards Authority (GSA)",
        "pdf_image": "Im4",
        "hq_url": "https://gsa.gov.gh/wp-content/uploads/2018/04/cropped-GSA-Logo.png",
        "website_url": "https://gsa.gov.gh",
    },
    {
        "slug": "pwc-ghana",
        "name": "PwC",
        "pdf_image": "Im5",  # Exact 2025 PwC Momentum mark (lossless RGBA in PDF)
        "hq_url": None,
        "website_url": "https://www.pwc.com/gh/en.html",
    },
    {
        "slug": "kpmg-ghana",
        "name": "KPMG",
        "pdf_image": "Im6",
        "hq_url": "https://upload.wikimedia.org/wikipedia/commons/d/db/KPMG_blue_logo.svg",
        "wikimedia": True,
        "website_url": "https://kpmg.com/gh/en.html",
    },
    {
        "slug": "eximbank-ghana",
        "name": "EXIMBANK Ghana",
        "pdf_image": "Im7",
        "hq_url": "https://ghanaeximbank.com/wp-content/uploads/2024/04/cropped-geximbank_logo_color-271x300-1.png",
        "website_url": "https://ghanaeximbank.com",
    },
    {
        "slug": "imperial-homes",
        "name": "Imperial Homes",
        "pdf_image": "Im8",
        "hq_url": None,
        "website_url": "https://www.imperialhomesghana.com",
    },
    {
        "slug": "cardinal-namdini-sd-gold",
        "name": "Cardinal Namdini (SD-GOLD)",
        "pdf_image": "Im9",
        "hq_url": None,
        "website_url": "https://www.sd-gold.com",
    },
    {
        "slug": "cbi-ghana-ltd",
        "name": "CBI Ghana Ltd",
        "pdf_image": "Im10",
        "hq_url": "https://www.cbighana.com/images/cbi-logo.png",
        "website_url": "https://www.cbighana.com",
    },
    {
        "slug": "jospong-group-of-companies",
        "name": "Jospong Group of Companies (JGC)",
        "pdf_image": "Im11",
        "hq_url": "https://jospongroup.com/_next/static/media/Jospong-Main-Logo.a1af8119.png",
        "website_url": "https://jospongroup.com",
    },
    {
        "slug": "societe-generale-ghana",
        "name": "Societe Generale",
        "pdf_image": "Im12",
        "hq_url": "https://upload.wikimedia.org/wikipedia/commons/9/9d/Soci%C3%A9t%C3%A9_G%C3%A9n%C3%A9rale.svg",
        "wikimedia": True,
        "website_url": "https://societegenerale.com.gh/en/",
    },
    {
        "slug": "ghana-manganese-company-gmc",
        "name": "Ghana Manganese Company Limited (GMC)",
        "pdf_image": "Im13",
        "hq_url": "https://ghamang.com.gh/wp-content/uploads/2020/12/GMC-LOGO-1-1024x527.png",
        "verify_ssl": False,
        "website_url": "http://ghamang.com.gh",
    },
    {
        "slug": "interplast-ghana",
        "name": "Interplast",
        "pdf_image": "Im14",
        "hq_url": "https://interplast.com/wp-content/uploads/2018/09/Interplast-logo-small.png",
        "website_url": "https://interplast.com",
    },
    {
        "slug": "blue-skies-ghana",
        "name": "Blue Skies",
        "pdf_image": "Im15",
        "hq_url": None,
        "website_url": "https://www.blueskies.com",
    },
    {
        "slug": "centre-for-law-business-economy",
        "name": "Centre for Law-Business-Economy",
        "pdf_image": "Im21",
        "hq_url": "https://gclbe.org/wp-content/uploads/2022/02/cropped-cropped-GCLBE-transparent-2.png",
        "website_url": "https://gclbe.org",
    },
    {
        "slug": "ghana-rubber-products-grp",
        "name": "Ghana Rubber Products (GRP)",
        "pdf_image": "Im16",
        "hq_url": None,
        "website_url": "https://ghanarubber.com",
    },
    {
        "slug": "valco-volta-aluminium-company",
        "name": "VALCO (Volta Aluminium Company Limited)",
        "pdf_image": "Im17",
        "hq_url": None,
        "website_url": "https://www.valcotema.com",
    },
    {
        "slug": "gridco-ghana-grid-company",
        "name": "GRIDCo (Ghana Grid Company)",
        "pdf_image": "Im18",
        "hq_url": "https://gridcogh.com/wp-content/uploads/2021/07/cropped-logox1.png",
        "website_url": "https://gridcogh.com",
    },
    {
        "slug": "inogen-alliance",
        "name": "Inogen Alliance",
        "pdf_image": "Im19",
        "hq_url": None,
        "website_url": "https://www.inogenalliance.com",
    },
]

# 6 Remaining Summit Partners & Sponsors (Profile p.18) harvested from their verified official sources
OFFICIAL_WEB_LOGOS: List[Dict[str, Any]] = [
    {
        "slug": "association-of-ghana-industries-agi",
        "name": "Association of Ghana Industries (AGI)",
        "url": "https://agighana.org/wp-content/themes/agi-pixel-theme/assets/agi-logo.png",
        "website_url": "https://agighana.org",
    },
    {
        "slug": "un-global-compact-network-ghana",
        "name": "UN Global Compact Network Ghana",
        "url": "https://www.unglobalcompactghana.com/wp-content/uploads/2020/09/Group-3.svg",
        # Official header SVG is white-on-dark; recolor fills to official UNGC Deep Navy (#003B71) for white cards
        "svg_replace": [('fill="#fff"', 'fill="#003B71"')],
        "website_url": "https://www.unglobalcompactghana.com",
    },
    {
        "slug": "movenpick-ambassador-hotel-accra",
        "name": "Mövenpick Ambassador Hotel Accra",
        "url": "https://upload.wikimedia.org/wikipedia/commons/5/53/M%C3%B6venpick_Logo.svg",
        "wikimedia": True,
        "website_url": "https://movenpick.accor.com/en/hotels/accra/B4P0.html",
    },
    {
        "slug": "perception-management-international",
        "name": "Perception Management International",
        "url": "https://pmi-world.com/wp-content/uploads/2025/02/WhatsApp_Image_2025-02-11_at_12.57.10-removebg-preview-1.png",
        "website_url": "https://pmi-world.com",
    },
    {
        "slug": "rango-construction",
        "name": "Rango",
        "url": "https://rangoccl.com/images/logo.svg",
        "website_url": "https://rangoccl.com",
    },
    {
        "slug": "hpc-ag",
        "name": "HPC AG",
        "url": "https://upload.wikimedia.org/wikipedia/commons/2/2e/Logo_HPC_AG.svg",
        "wikimedia": True,
        "website_url": "https://gingerhpc.de",
    },
]

# 6 Official Ghanaian Press & Broadcast Media Partners (2025 Africa Global ESG Summit coverage)
OFFICIAL_MEDIA_LOGOS: List[Dict[str, Any]] = [
    {
        "slug": "daily-graphic",
        "name": "Daily Graphic",
        "media_channel": "Print & Digital",
        # Official Daily Graphic front-page masthead from Graphic Communications Group's Graphic NewsPlus
        "url": "https://www.graphicnewsplus.com/storage/newspapers/97tAJJpgHq8dHOqpN2Dw6OwcDL5eYg7JKkjvMwjt-thumbnail.jpg",
        "crop_box": (0, 0, 1000, 124),
        "website_url": "https://www.graphic.com.gh",
    },
    {
        "slug": "gbc-news",
        "name": "GBC News",
        "media_channel": "TV & Radio",
        "url": "https://upload.wikimedia.org/wikipedia/commons/d/d3/GBC_News_logo.svg",
        "wikimedia": True,
        "website_url": "https://www.gbcghanaonline.com",
    },
    {
        "slug": "metro-tv-ghana",
        "name": "Metro TV",
        "media_channel": "TV",
        "url": "https://metrotvonline.com/wp-content/uploads/2025/08/Metro_TV_2021_logo.png",
        "website_url": "https://metrotvonline.com",
    },
    {
        "slug": "joy-news-ghana",
        "name": "Joy News",
        "media_channel": "TV, Radio & Digital",
        "url": "https://upload.wikimedia.org/wikipedia/commons/2/26/Joy_News.png",
        "wikimedia": True,
        "website_url": "https://www.myjoyonline.com",
    },
    {
        "slug": "ghanaweb",
        "name": "GhanaWeb",
        "media_channel": "Digital",
        "url": "https://upload.wikimedia.org/wikipedia/commons/a/a3/GhanaWeb_copyright-free_logo.jpg",
        "wikimedia": True,
        "website_url": "https://www.ghanaweb.com",
    },
    {
        "slug": "citi-fm-newsroom",
        "name": "Citi FM / Citi Newsroom",
        "media_channel": "Radio, TV & Digital",
        "url": "https://www.citinewsroom.com/wp-content/uploads/2023/05/Citi-FM-Logo.jpg",
        "website_url": "https://citinewsroom.com",
    },
]

# Full display order matching public.partners_sponsors (38 total: 32 partners/clients/sponsors + 6 media partners)
ALL_SLUGS_ORDERED: List[str] = [
    "ifrs-sustainability-alliance-issb",
    "institute-of-chartered-accountants-ghana-icag",
    "bluerock-holdings-brh",
    "slb-consulting-limited",
    "tahat-global-ltd",
    "ministry-of-energy-and-green-transition",
    "ministry-of-environment-science-technology-mest",
    "securities-and-exchange-commission-ghana",
    "ghana-standards-authority-gsa",
    "pwc-ghana",
    "inogen-alliance",
    "sector-fusion-enterprise",
    "centre-for-law-business-economy",
    "association-of-ghana-industries-agi",
    "un-global-compact-network-ghana",
    "movenpick-ambassador-hotel-accra",
    "perception-management-international",
    "kpmg-ghana",
    "eximbank-ghana",
    "imperial-homes",
    "cardinal-namdini-sd-gold",
    "cbi-ghana-ltd",
    "jospong-group-of-companies",
    "societe-generale-ghana",
    "ghana-manganese-company-gmc",
    "interplast-ghana",
    "blue-skies-ghana",
    "ghana-rubber-products-grp",
    "valco-volta-aluminium-company",
    "gridco-ghana-grid-company",
    "rango-construction",
    "hpc-ag",
    "daily-graphic",
    "gbc-news",
    "metro-tv-ghana",
    "joy-news-ghana",
    "ghanaweb",
    "citi-fm-newsroom",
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
        k, v = k.strip(), v.strip()
        if (v.startswith('"') and v.endswith('"')) or (v.startswith("'") and v.endswith("'")):
            v = v[1:-1]
        env[k] = v
    return env


def find_headless_browser() -> str:
    candidates = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        shutil.which("google-chrome") or "",
        shutil.which("chromium") or "",
        shutil.which("msedge") or "",
    ]
    for c in candidates:
        if c and Path(c).exists():
            return c
    raise RuntimeError("No headless Chromium/Chrome/Edge browser found for SVG rendering.")


def render_svg_bytes_to_rgba(
    svg_bytes: bytes,
    browser_exe: str,
    width: int = 1000,
    height: int = 560,
) -> Image.Image:
    """
    Renders an SVG cleanly via headless Chromium onto a transparent-or-white stage at
    high resolution, then returns an RGBA Pillow Image with pure-white background converted
    cleanly or preserved cleanly.
    """
    with tempfile.TemporaryDirectory(prefix="tsl_svg_") as tmp:
        tmp_dir = Path(tmp)
        svg_fp = tmp_dir / "logo.svg"
        svg_fp.write_bytes(svg_bytes)
        html_fp = tmp_dir / "render.html"
        png_fp = tmp_dir / "render.png"
        html = (
            f'<!doctype html><html><head><meta charset="utf-8"><style>'
            f"html,body{{margin:0;padding:0;background:#ffffff;width:{width}px;height:{height}px;"
            f"display:flex;align-items:center;justify-content:center;overflow:hidden;}}"
            f"img{{width:{width - 80}px;height:{height - 80}px;object-fit:contain;display:block;}}"
            f"</style></head><body><img src=\"{svg_fp.as_uri()}\" /></body></html>"
        )
        html_fp.write_text(html, encoding="utf-8")
        subprocess.run(
            [
                browser_exe,
                "--headless=new",
                "--disable-gpu",
                "--hide-scrollbars",
                f"--window-size={width},{height}",
                f"--screenshot={png_fp}",
                html_fp.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=30,
        )
        with Image.open(png_fp) as im:
            return im.convert("RGB")


def extract_pdf_page21_images(pdf_path: Path) -> Dict[str, Image.Image]:
    """Extracts all embedded image streams (Im1..Im21) from Page 21 (1-indexed) of TSL_PROFILE.pdf."""
    reader = PdfReader(str(pdf_path))
    if len(reader.pages) < 21:
        raise RuntimeError(f"Expected >=21 pages in {pdf_path}, got {len(reader.pages)}")
    page = reader.pages[20]
    extracted: Dict[str, Image.Image] = {}
    for im in page.images:
        stem = Path(im.name).stem  # e.g. Im1, Im2, ..., Im21
        if stem == "Im0":
            continue
        if im.image is not None:
            extracted[stem] = im.image.copy()
    return extracted


def download_logo_image(
    url: str,
    browser_exe: str,
    *,
    wikimedia: bool = False,
    verify_ssl: bool = True,
    svg_replace: Optional[List[Tuple[str, str]]] = None,
) -> Image.Image:
    headers = WIKIMEDIA_HEADERS if wikimedia else BROWSER_HEADERS
    resp = requests.get(url, headers=headers, timeout=25, verify=verify_ssl)
    resp.raise_for_status()
    content_type = resp.headers.get("Content-Type", "").lower()
    raw = resp.content
    is_svg = (
        "svg" in content_type
        or url.lower().split("?")[0].endswith(".svg")
        or raw.lstrip()[:100].startswith((b"<svg", b"<?xml"))
    )
    if is_svg:
        if svg_replace:
            text = raw.decode("utf-8", errors="replace")
            for old, new in svg_replace:
                text = text.replace(old, new)
            raw = text.encode("utf-8")
        return render_svg_bytes_to_rgba(raw, browser_exe)
    with Image.open(io.BytesIO(raw)) as img:
        img = ImageOps.exif_transpose(img)
        return img.copy()


def normalize_logo_to_webp(
    img: Image.Image,
    *,
    max_width: int = MAX_WIDTH,
    max_height: int = MAX_HEIGHT,
    padding: int = PADDING_PX,
    upscale_small: bool = True,
) -> Tuple[bytes, Image.Image, Tuple[int, int]]:
    """
    Normalizes an official logo into a studio-crisp WebP:
    - Preserves alpha transparency for RGBA inputs; neutralizes faint off-white JPEG haze
      to pure #FFFFFF for opaque inputs so zero grey boxes appear on white UI cards.
    - Tightly trims excess outer whitespace/transparency without clipping a single pixel of art.
    - Scales cleanly (downscales oversized assets with Lanczos; gently upscales small PDF rasters
      up to 2.8x capped at 420px wide + light unsharp mask for HiDPI/Spotlight Zoom clarity).
    - Adds uniform balanced padding (`padding` px on all 4 sides) preserving exact aspect ratio.
    """
    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)

    if has_alpha:
        rgba = img.convert("RGBA")
        arr = np.array(rgba)
        alpha = arr[:, :, 3]
        # Treat pixels with alpha > 12 as content
        mask = alpha > 12
        # Check if logo has opaque white fill covering the entire bounding box (some PNGs have full alpha=255)
        if mask.all():
            rgb = arr[:, :, :3]
            not_white = np.any(rgb < 246, axis=2)
            if not_white.any():
                mask = not_white
        ys, xs = np.where(mask)
        if len(xs) > 0 and len(ys) > 0:
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            rgba = rgba.crop((x0, y0, x1, y1))

        # Determine if image actually uses transparency (any pixel with alpha < 245)
        a_cropped = np.array(rgba)[:, :, 3]
        uses_alpha = bool((a_cropped < 245).any())
        work = rgba if uses_alpha else rgba.convert("RGB")
    else:
        rgb = img.convert("RGB")
        arr = np.array(rgb)
        # Clean faint off-white JPEG background (R,G,B all >= 242 and low chroma difference <= 10)
        min_c = arr.min(axis=2)
        max_c = arr.max(axis=2)
        near_white = (min_c >= 242) & ((max_c - min_c) <= 10)
        arr[near_white] = [255, 255, 255]
        # Trim pure-white outer border
        content = np.any(arr < 248, axis=2)
        ys, xs = np.where(content)
        if len(xs) > 0 and len(ys) > 0:
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            arr = arr[y0:y1, x0:x1]
        work = Image.fromarray(arr, mode="RGB")

    # Compute target inner dimensions (accounting for padding)
    max_inner_w = max_width - padding * 2
    max_inner_h = max_height - padding * 2
    w, h = work.size

    if w > max_inner_w or h > max_inner_h:
        scale = min(max_inner_w / w, max_inner_h / h)
        nw = max(1, int(round(w * scale)))
        nh = max(1, int(round(h * scale)))
        work = work.resize((nw, nh), Image.Resampling.LANCZOS)
    elif upscale_small and w < 300 and h < 220:
        # Gently upscale small PDF-embedded marks so Spotlight 1.4x zoom looks crisp
        target_cap_w = min(420, max_inner_w)
        target_cap_h = min(280, max_inner_h)
        scale = min(2.8, target_cap_w / w, target_cap_h / h)
        if scale > 1.05:
            nw = max(1, int(round(w * scale)))
            nh = max(1, int(round(h * scale)))
            work = work.resize((nw, nh), Image.Resampling.LANCZOS)
            # Subtle sharpening preserving alpha cleanly
            if work.mode == "RGBA":
                r, g, b, a = work.split()
                rgb_s = Image.merge("RGB", (r, g, b)).filter(
                    ImageFilter.UnsharpMask(radius=1.0, percent=95, threshold=4)
                )
                rs, gs, bs = rgb_s.split()
                work = Image.merge("RGBA", (rs, gs, bs, a))
            else:
                work = work.filter(ImageFilter.UnsharpMask(radius=1.0, percent=95, threshold=4))
                # Re-snap any sharpened halo near pure white back to #FFFFFF
                a2 = np.array(work)
                nw_mask = (a2.min(axis=2) >= 246) & ((a2.max(axis=2) - a2.min(axis=2)) <= 8)
                a2[nw_mask] = [255, 255, 255]
                work = Image.fromarray(a2, mode="RGB")

    # Add uniform balanced padding
    cw, ch = work.width + padding * 2, work.height + padding * 2
    if work.mode == "RGBA":
        canvas = Image.new("RGBA", (cw, ch), (255, 255, 255, 0))
        canvas.paste(work, (padding, padding), work)
    else:
        canvas = Image.new("RGB", (cw, ch), (255, 255, 255))
        canvas.paste(work, (padding, padding))

    buf = io.BytesIO()
    canvas.save(buf, format="WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)
    return buf.getvalue(), canvas, (cw, ch)


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    fonts_dir = Path("C:/Windows/Fonts")
    names = ["seguisb.ttf", "arialbd.ttf"] if bold else ["segoeui.ttf", "arial.ttf"]
    for name in names:
        fp = fonts_dir / name
        if fp.exists():
            try:
                return ImageFont.truetype(str(fp), size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def build_contact_sheet(
    entries: List[Dict[str, Any]],
    out_path: Path,
    title: Optional[str] = None,
) -> None:
    """Builds a high-clarity visual contact sheet (3 cols for 6 media logos, 4 cols for full directory)."""
    cols = 3 if len(entries) <= 6 else 4
    rows = (len(entries) + cols - 1) // cols
    cell_w, cell_h = 420, 250
    header_h = 64
    sheet = Image.new("RGB", (cols * cell_w, header_h + rows * cell_h), (241, 245, 249))
    draw = ImageDraw.Draw(sheet)

    f_header = load_font(20 if cols == 3 else 22, bold=True)
    f_sub = load_font(13, bold=False)
    f_slug = load_font(12, bold=True)
    f_meta = load_font(11, bold=False)

    draw.rectangle([0, 0, sheet.width, header_h], fill=(2, 69, 38))
    draw.text(
        (20, 14),
        title or f"TSL SUSTAINABILITY — ALL {len(entries)} PARTNER / CLIENT / SPONSOR / MEDIA LOGOS VERIFICATION SHEET",
        font=f_header,
        fill=(255, 255, 255),
    )
    draw.text(
        (20, 42),
        "Every tile renders on a pure #FFFFFF stage matching PartnersSponsorsSection.tsx (bg-white, object-contain).",
        font=f_sub,
        fill=(186, 228, 210),
    )

    for idx, entry in enumerate(entries):
        ri, ci = divmod(idx, cols)
        x0 = ci * cell_w
        y0 = header_h + ri * cell_h

        # Outer card
        draw.rounded_rectangle(
            [x0 + 10, y0 + 10, x0 + cell_w - 10, y0 + cell_h - 10],
            radius=12,
            fill=(255, 255, 255),
            outline=(203, 213, 225),
            width=1,
        )
        # White logo stage matching UI card
        stage_x0, stage_y0 = x0 + 22, y0 + 20
        stage_w, stage_h = cell_w - 44, 150
        draw.rounded_rectangle(
            [stage_x0, stage_y0, stage_x0 + stage_w, stage_y0 + stage_h],
            radius=8,
            fill=(255, 255, 255),
            outline=(226, 232, 240),
            width=1,
        )

        img: Optional[Image.Image] = entry.get("preview_image")
        if img is not None:
            rgba = img.convert("RGBA")
            white_bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
            comp = Image.alpha_composite(white_bg, rgba).convert("RGB")
            scale = min((stage_w - 16) / comp.width, (stage_h - 16) / comp.height)
            nw = max(1, int(round(comp.width * scale)))
            nh = max(1, int(round(comp.height * scale)))
            thumb = comp.resize((nw, nh), Image.Resampling.LANCZOS)
            sheet.paste(thumb, (stage_x0 + (stage_w - nw) // 2, stage_y0 + (stage_h - nh) // 2))
        else:
            draw.text((stage_x0 + 20, stage_y0 + 65), "MISSING LOGO", font=f_slug, fill=(220, 38, 38))

        slug = entry["slug"]
        src_tag = entry["source_tag"]
        dims = entry.get("dims", "?")
        kb = entry.get("kb", 0.0)
        web = entry.get("website_url") or "(no website)"
        web_short = web.replace("https://", "").replace("http://", "").rstrip("/")[:44]

        draw.text((x0 + 22, y0 + 178), f"#{idx+1:02d} {slug}", font=f_slug, fill=(15, 23, 42))
        draw.text((x0 + 22, y0 + 198), f"{src_tag} | {dims} | {kb:.1f} KB", font=f_meta, fill=(12, 100, 96))
        draw.text((x0 + 22, y0 + 215), f"web: {web_short}", font=f_meta, fill=(100, 116, 139))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG")


def upload_webp_to_storage(supabase_url: str, secret_key: str, object_path: str, data: bytes) -> str:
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
                raise RuntimeError(f"HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"Upload HTTP {exc.code} for {object_path}: {body}") from exc
    return f"{supabase_url}/storage/v1/object/public/{BUCKET}/{object_path}"


def verify_webp_public_url(public_url: str) -> Tuple[int, str, int]:
    req = urllib.request.Request(public_url, method="HEAD")
    with urllib.request.urlopen(req, timeout=15) as resp:
        ctype = resp.headers.get("Content-Type", "")
        clen = int(resp.headers.get("Content-Length", "0") or 0)
        return resp.status, ctype, clen


def update_partner_db_row(
    supabase_url: str,
    secret_key: str,
    slug: str,
    logo_url: Optional[str],
    website_url: Optional[str],
) -> None:
    payload: Dict[str, Any] = {}
    if logo_url:
        payload["logo_url"] = logo_url
    if website_url is not None:
        payload["website_url"] = website_url
    if not payload:
        return
    endpoint = f"{supabase_url}/rest/v1/partners_sponsors?slug=eq.{slug}"
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        method="PATCH",
        headers={
            "Authorization": f"Bearer {secret_key}",
            "apikey": secret_key,
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            if resp.status not in (200, 204):
                raise RuntimeError(f"PATCH {slug} failed: HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"PATCH {slug} HTTP {exc.code}: {body}") from exc


def main() -> int:
    parser = argparse.ArgumentParser(description="Harvest, normalize, verify & sync TSL partner logos to WebP.")
    parser.add_argument("--pdf", type=Path, default=DEFAULT_PDF, help="Path to TSL_PROFILE.pdf")
    parser.add_argument("--out", type=Path, default=ROOT / ".tmp-partner-logos", help="Output dir for local WebPs")
    parser.add_argument("--contact-sheet", type=Path, default=None, help="Path to write 32-logo contact sheet PNG")
    parser.add_argument("--manifest", type=Path, default=None, help="Path to write JSON manifest")
    parser.add_argument("--pdf-only", action="store_true", help="Use only PDF Page 21 streams for the 20 PDF orgs")
    parser.add_argument("--media-only", action="store_true", help="Harvest/upload only the 6 Ghanaian media partner logos")
    parser.add_argument("--upload", action="store_true", help="Upload WebP logos to Supabase Storage & update DB")
    args = parser.parse_args()

    browser_exe = find_headless_browser()
    args.out.mkdir(parents=True, exist_ok=True)

    env = load_env(ENV_LOCAL)
    supabase_url = (env.get("SUPABASE_URL") or env.get("VITE_SUPABASE_URL") or "").rstrip("/")
    secret_key = env.get("SUPABASE_SECRET_KEY") or ""
    public_base = f"{supabase_url}/storage/v1/object/public/{BUCKET}" if supabase_url else PUBLIC_BASE_DEFAULT

    if args.upload and (not supabase_url or not secret_key):
        print("[error] SUPABASE_URL and SUPABASE_SECRET_KEY are required in .env.local for --upload.", file=sys.stderr)
        return 1

    results_by_slug: Dict[str, Dict[str, Any]] = {}

    if not args.media_only:
        # 1. Extract all 20 PDF Page 21 logos via pypdf
        if not args.pdf.exists():
            print(f"[error] PDF not found: {args.pdf}", file=sys.stderr)
            return 1
        pdf_images = extract_pdf_page21_images(args.pdf)
        print(f"[pdf] Extracted {len(pdf_images)} embedded logo streams from Page 21.", flush=True)

        # 2. Load the 6 pre-existing Storage logos for contact sheet completeness
        for slug, info in EXISTING_STORAGE_LOGOS.items():
            preview_img: Optional[Image.Image] = None
            kb = 0.0
            dims = "?"
            try:
                url = info["logo_url"]
                assert url is not None
                r = requests.get(url, headers=BROWSER_HEADERS, timeout=20)
                r.raise_for_status()
                kb = len(r.content) / 1024.0
                if url.endswith(".svg"):
                    preview_img = render_svg_bytes_to_rgba(r.content, browser_exe, 640, 320)
                    dims = f"SVG ({preview_img.width}x{preview_img.height})"
                else:
                    preview_img = Image.open(io.BytesIO(r.content)).copy()
                    dims = f"{preview_img.width}x{preview_img.height} {preview_img.mode}"
            except Exception as exc:
                print(f"[warn] Could not fetch existing logo for {slug}: {exc}", file=sys.stderr)
            results_by_slug[slug] = {
                "slug": slug,
                "name": info["name"],
                "source_tag": "EXISTING STORAGE",
                "logo_url": info["logo_url"],
                "website_url": info["website_url"],
                "dims": dims,
                "kb": kb,
                "preview_image": preview_img,
                "upload_needed": False,
            }

        # 3. Process the 20 PDF Page 21 organizations
        for item in PDF_PAGE21_LOGOS:
            slug = item["slug"]
            pdf_key = item["pdf_image"]
            src_img: Optional[Image.Image] = None
            src_tag = f"PDF p.21 ({pdf_key})"

            if not args.pdf_only and item.get("hq_url"):
                try:
                    src_img = download_logo_image(
                        item["hq_url"],
                        browser_exe,
                        wikimedia=bool(item.get("wikimedia", False)),
                        verify_ssl=bool(item.get("verify_ssl", True)),
                    )
                    src_tag = "PDF p.21 + HQ Official"
                except Exception as exc:
                    print(f"[warn] HQ fetch failed for {slug}, falling back to PDF {pdf_key}: {exc}", file=sys.stderr)

            if src_img is None:
                if pdf_key not in pdf_images:
                    raise RuntimeError(f"Missing embedded PDF image {pdf_key} for {slug}")
                src_img = pdf_images[pdf_key]
                src_tag = f"PDF p.21 ({pdf_key})"

            webp_bytes, preview_img, (cw, ch) = normalize_logo_to_webp(src_img)
            out_fp = args.out / f"{slug}.webp"
            out_fp.write_bytes(webp_bytes)
            public_url = f"{public_base}/partners/{slug}.webp"

            print(
                f"[prep] {slug:48s} | {src_tag:22s} | {cw}x{ch} {preview_img.mode:4s} | {len(webp_bytes)/1024:6.1f} KB",
                flush=True,
            )
            results_by_slug[slug] = {
                "slug": slug,
                "name": item["name"],
                "source_tag": src_tag,
                "logo_url": public_url,
                "website_url": item.get("website_url"),
                "dims": f"{cw}x{ch} {preview_img.mode}",
                "kb": len(webp_bytes) / 1024.0,
                "local_path": str(out_fp),
                "webp_bytes": webp_bytes,
                "preview_image": preview_img,
                "upload_needed": True,
            }

        # 4. Process the 6 remaining Summit official website logos
        for item in OFFICIAL_WEB_LOGOS:
            slug = item["slug"]
            src_img = download_logo_image(
                item["url"],
                browser_exe,
                wikimedia=bool(item.get("wikimedia", False)),
                svg_replace=item.get("svg_replace"),
            )
            webp_bytes, preview_img, (cw, ch) = normalize_logo_to_webp(src_img)
            out_fp = args.out / f"{slug}.webp"
            out_fp.write_bytes(webp_bytes)
            public_url = f"{public_base}/partners/{slug}.webp"
            src_tag = "OFFICIAL WEB"

            print(
                f"[prep] {slug:48s} | {src_tag:22s} | {cw}x{ch} {preview_img.mode:4s} | {len(webp_bytes)/1024:6.1f} KB",
                flush=True,
            )
            results_by_slug[slug] = {
                "slug": slug,
                "name": item["name"],
                "source_tag": src_tag,
                "logo_url": public_url,
                "website_url": item.get("website_url"),
                "dims": f"{cw}x{ch} {preview_img.mode}",
                "kb": len(webp_bytes) / 1024.0,
                "local_path": str(out_fp),
                "webp_bytes": webp_bytes,
                "preview_image": preview_img,
                "upload_needed": True,
            }

    # 4b. Process the 6 Official Ghanaian Press & Broadcast Media Partner logos
    for item in OFFICIAL_MEDIA_LOGOS:
        slug = item["slug"]
        src_img = download_logo_image(
            item["url"],
            browser_exe,
            wikimedia=bool(item.get("wikimedia", False)),
        )
        if item.get("crop_box"):
            src_img = src_img.crop(item["crop_box"])
        webp_bytes, preview_img, (cw, ch) = normalize_logo_to_webp(src_img)
        out_fp = args.out / f"{slug}.webp"
        out_fp.write_bytes(webp_bytes)
        public_url = f"{public_base}/partners/{slug}.webp"
        src_tag = f"MEDIA ({item['media_channel']})"

        print(
            f"[prep] {slug:48s} | {src_tag:26s} | {cw}x{ch} {preview_img.mode:4s} | {len(webp_bytes)/1024:6.1f} KB",
            flush=True,
        )
        results_by_slug[slug] = {
            "slug": slug,
            "name": item["name"],
            "source_tag": src_tag,
            "logo_url": public_url,
            "website_url": item.get("website_url"),
            "dims": f"{cw}x{ch} {preview_img.mode}",
            "kb": len(webp_bytes) / 1024.0,
            "local_path": str(out_fp),
            "webp_bytes": webp_bytes,
            "preview_image": preview_img,
            "upload_needed": True,
        }

    ordered_entries = [results_by_slug[s] for s in ALL_SLUGS_ORDERED if s in results_by_slug]

    # 5. Generate visual contact sheet if requested
    if args.contact_sheet:
        sheet_title = (
            "TSL SUSTAINABILITY — 6 GHANAIAN PRESS & BROADCAST MEDIA LOGOS (2×3 VERIFICATION SHEET)"
            if args.media_only
            else None
        )
        build_contact_sheet(ordered_entries, args.contact_sheet, title=sheet_title)
        print(f"[sheet] Wrote {len(ordered_entries)}-logo visual contact sheet -> {args.contact_sheet}", flush=True)

    # 6. Upload to Supabase Storage & update live DB if --upload
    uploaded_count = 0
    target_uploads = sum(1 for e in ordered_entries if e["upload_needed"])
    if args.upload:
        for entry in ordered_entries:
            slug = entry["slug"]
            if entry["upload_needed"]:
                obj_path = f"partners/{slug}.webp"
                pub_url = upload_webp_to_storage(supabase_url, secret_key, obj_path, entry["webp_bytes"])
                status, ctype, clen = verify_webp_public_url(pub_url)
                if status != 200 or "image/webp" not in ctype.lower():
                    raise RuntimeError(f"HEAD verify failed for {pub_url}: HTTP {status} ({ctype})")
                if not args.media_only:
                    update_partner_db_row(supabase_url, secret_key, slug, pub_url, entry.get("website_url"))
                uploaded_count += 1
                print(
                    f"[live] OK {obj_path:58s} | HTTP {status} {ctype} ({clen} B)",
                    flush=True,
                )
            else:
                if entry.get("website_url"):
                    update_partner_db_row(supabase_url, secret_key, slug, None, entry["website_url"])
        print(
            f"[done] Uploaded & verified {uploaded_count}/{target_uploads} WebP logos.",
            flush=True,
        )

    # 7. Write JSON manifest if requested
    if args.manifest:
        manifest_rows = [
            {
                "slug": e["slug"],
                "name": e["name"],
                "source_tag": e["source_tag"],
                "logo_url": e["logo_url"],
                "website_url": e["website_url"],
                "dims": e["dims"],
                "kb": round(e["kb"], 2),
                "upload_needed": e["upload_needed"],
            }
            for e in ordered_entries
        ]
        args.manifest.parent.mkdir(parents=True, exist_ok=True)
        args.manifest.write_text(json.dumps(manifest_rows, indent=2) + "\n", encoding="utf-8")
        print(f"[manifest] Wrote {len(manifest_rows)} rows -> {args.manifest}", flush=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
