#!/usr/bin/env python3
"""
Zero-token batch personalization + hero screenshot generator for GIFT.STUDIO.
Usage:
  python tools/generate_previews.py
  python tools/generate_previews.py --csv tools/clients_template.csv
  python tools/generate_previews.py --desktop-only --only demo-spa,demo-barber
"""
from __future__ import annotations

import argparse
import csv
import functools
import http.server
import json
import socketserver
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CLIENTS_JSON = ROOT / "clients.json"
OUT_DIR = ROOT / "tools" / "out"
BASE_LIVE_URL = "https://alexg11r.github.io/gift-showcase"

NICHE_MAP = {
    "spa": "01_spa_emerald",
    "01_spa_emerald": "01_spa_emerald",
    "barber": "02_barber_brass",
    "02_barber_brass": "02_barber_brass",
    "beauty": "03_beauty_champagne",
    "03_beauty_champagne": "03_beauty_champagne",
}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server(directory: Path):
    handler = functools.partial(QuietHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def parse_service_cell(raw: str) -> dict | None:
    raw = (raw or "").strip()
    if not raw:
        return None
    parts = [p.strip() for p in raw.split("|")]
    title = parts[0]
    if not title:
        return None
    item: dict = {"title": title}
    if len(parts) > 1 and parts[1]:
        digits = "".join(ch for ch in parts[1] if ch.isdigit())
        if digits:
            item["price"] = int(digits)
    if len(parts) > 2 and parts[2]:
        item["sub"] = parts[2]
    if len(parts) > 3 and parts[3]:
        item["duration"] = parts[3]
    return item


def import_csv_to_json(csv_path: Path) -> dict:
    db = json.loads(CLIENTS_JSON.read_text(encoding="utf-8")) if CLIENTS_JSON.exists() else {}
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            slug = (row.get("slug") or "").strip().lower()
            if not slug:
                continue
            niche_raw = (row.get("niche") or "01_spa_emerald").strip().lower()
            entry: dict = {"niche": NICHE_MAP.get(niche_raw, "01_spa_emerald")}
            for field in ("brand", "mono", "tagline", "city", "addr", "phone", "hours", "rating", "reviews", "rec", "snd", "wish", "order_tg", "order_wa"):
                val = (row.get(field) or "").strip()
                if val:
                    entry[field] = val
            services = []
            for idx in range(1, 5):
                svc = parse_service_cell(row.get(f"s{idx}", ""))
                if svc:
                    services.append(svc)
            if services:
                entry["services"] = services
            db[slug] = entry
    CLIENTS_JSON.write_text(json.dumps(db, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return db


def launch_browser(p):
    for kwargs in (
        {"headless": True},
        {"headless": True, "channel": "chrome"},
        {"headless": True, "channel": "msedge"},
    ):
        try:
            return p.chromium.launch(**kwargs)
        except Exception:
            continue
    raise RuntimeError("No Chromium/Chrome/Edge browser found. Run: playwright install chromium")


def main():
    parser = argparse.ArgumentParser(description="Generate personalized preview screenshots & links.")
    parser.add_argument("--csv", type=Path, help="Optional CSV file to merge into clients.json before rendering.")
    parser.add_argument("--only", type=str, default="", help="Comma-separated slugs to render.")
    parser.add_argument("--desktop-only", action="store_true", help="Capture only 1440x900 desktop hero.")
    args = parser.parse_args()

    if args.csv:
        db = import_csv_to_json(args.csv)
    else:
        db = json.loads(CLIENTS_JSON.read_text(encoding="utf-8"))

    only_set = {s.strip() for s in args.only.split(",") if s.strip()}
    slugs = [k for k in db.keys() if not only_set or k in only_set]
    if not slugs:
        print("No matching client slugs found.")
        return

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    httpd, port = start_local_server(ROOT)
    rows_out = []

    try:
        with sync_playwright() as p:
            browser = launch_browser(p)
            desk_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1.5)
            mob_ctx = None if args.desktop_only else browser.new_context(
                viewport={"width": 390, "height": 844},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
            )
            desk_page = desk_ctx.new_page()
            mob_page = mob_ctx.new_page() if mob_ctx else None

            for slug in slugs:
                cfg = db[slug]
                niche = NICHE_MAP.get(str(cfg.get("niche", "01_spa_emerald")).lower(), "01_spa_emerald")
                local_url = f"http://127.0.0.1:{port}/{niche}/index.html?c={slug}"
                live_url = f"{BASE_LIVE_URL}/{niche}/?c={slug}"
                pitch_url = f"{live_url}&pitch=1"

                desk_page.goto(local_url, wait_until="networkidle")
                desk_page.wait_for_function("window.__giftReady === true", timeout=10000)
                desk_page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()")
                desk_page.wait_for_timeout(450)
                desk_shot = OUT_DIR / f"{slug}_desktop.png"
                desk_page.screenshot(path=str(desk_shot), full_page=False)

                mob_shot_str = ""
                if mob_page:
                    mob_page.goto(local_url, wait_until="networkidle")
                    mob_page.wait_for_function("window.__giftReady === true", timeout=10000)
                    mob_page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()")
                    mob_page.wait_for_timeout(450)
                    mob_shot = OUT_DIR / f"{slug}_mobile.png"
                    mob_page.screenshot(path=str(mob_shot), full_page=False)
                    mob_shot_str = str(mob_shot)

                print(f"[OK] {slug} ({cfg.get('brand', '')}) -> {desk_shot.name}")
                rows_out.append({
                    "slug": slug,
                    "brand": cfg.get("brand", ""),
                    "city": cfg.get("city", ""),
                    "niche": niche,
                    "live_url": live_url,
                    "pitch_url": pitch_url,
                    "desktop_png": str(desk_shot),
                    "mobile_png": mob_shot_str,
                })

            browser.close()
    finally:
        httpd.shutdown()

    out_csv = OUT_DIR / "links_ready.csv"
    with out_csv.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["slug", "brand", "city", "niche", "live_url", "pitch_url", "desktop_png", "mobile_png"])
        writer.writeheader()
        writer.writerows(rows_out)
    print(f"\nSaved {len(rows_out)} previews and links table -> {out_csv}")


if __name__ == "__main__":
    main()
