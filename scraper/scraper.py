"""
Scraper data warnet di Google Maps menggunakan Playwright.

Cara pakai:
    pip install playwright requests
    playwright install chromium
    python scrape_warnet_depok.py

Output:
- warnet_depok.json dengan skema yang sama seperti WARNET_DATA
  (id, nama, alamat, kecamatan, kelurahan, lat, lng, jam, telp, status, tags, foto)
- Folder images/ berisi foto tiap warnet, di-download dari Google Maps.
  Field "foto" di JSON akan berisi path relatif ke folder ini, misal
  "images/warnet_1.jpg", supaya bisa dipakai langsung tanpa hotlink ke Google.

Catatan:
- Script ini membaca data langsung dari kartu-kartu hasil pencarian
  (div[role="article"]) tanpa perlu klik satu-satu listing, karena koordinat
  (pola !3d...!4d... di URL) dan info lain sudah tersedia di kartu tsb.
- kecamatan & kelurahan diisi otomatis lewat reverse-geocoding OpenStreetMap
  (Nominatim) berdasarkan lat/lng hasil scraping -> akurat sesuai koordinat.
- telp TETAP DIKOSONGKAN, karena Google Maps tidak menampilkan nomor telepon
  di kartu hasil pencarian (hanya ada kalau diklik satu-satu ke detail).
- Foto yang didownload adalah thumbnail resolusi kecil-menengah milik uploader
  asli (pemilik tempat/pengunjung Google Maps). Aman untuk keperluan tugas
  kuliah non-komersial, tapi kalau project ini nanti dipublikasikan ke publik,
  sebaiknya foto asli diganti placeholder untuk menghindari isu hak cipta.
"""

import json
import os
import re
import time

import requests
from playwright.sync_api import sync_playwright

SEARCH_KEYWORD = "warnet depok"
OUTPUT_FILE = "warnet_depok.json"
IMAGES_DIR = "images"
PHOTO_WIDTH = 800
PHOTO_HEIGHT = 600

# Nominatim (OpenStreetMap) dipakai untuk reverse-geocoding kecamatan/kelurahan
# dari koordinat. Gratis, tapi ada usage policy: maksimal 1 request/detik dan
# wajib pakai User-Agent yang jelas. https://operations.osmfoundation.org/policies/nominatim/
NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse"
NOMINATIM_USER_AGENT = "warnet-depok-gis-project/1.0"

# Selector ini bisa berubah sewaktu-waktu karena Google sering update class name.
# Kalau script berhenti mendapat hasil, cek ulang selector via DevTools (Inspect Element).
FEED_SELECTOR = 'div[role="feed"]'
ARTICLE_SELECTOR = 'div[role="article"]'
LISTING_LINK_SELECTOR = 'a[href^="https://www.google.com/maps/place"]'

LATLNG_PATTERN = re.compile(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)")
RATING_LINE_PATTERN = re.compile(r"^\d,\d$")


def scroll_feed_until_end(page, max_scrolls=40, pause=1.5):
    """Scroll panel hasil pencarian sampai tidak ada listing baru yang muncul."""
    feed = page.locator(FEED_SELECTOR)
    prev_count = 0

    for i in range(max_scrolls):
        links = page.locator(LISTING_LINK_SELECTOR)
        current_count = links.count()

        print(f"Scroll ke-{i+1}, jumlah listing terdeteksi: {current_count}")

        # Scroll ke bawah di dalam panel feed (bukan window utama)
        feed.evaluate("(el) => el.scrollBy(0, 1000)")
        time.sleep(pause)

        # Cek apakah sudah mentok (muncul teks "You've reached the end of the list")
        end_marker = page.locator("text=You've reached the end of the list")
        if end_marker.count() > 0:
            print("Sudah mencapai akhir daftar.")
            break

        if current_count == prev_count:
            # Tidak ada penambahan setelah scroll, coba beberapa kali lagi sebelum berhenti
            if i > 3 and current_count == prev_count:
                break
        prev_count = current_count

    return page.locator(LISTING_LINK_SELECTOR).count()


def determine_status(status_text):
    """Tentukan status open/closed sederhana dari teks status Google Maps."""
    text = status_text.strip()
    if text.startswith("Buka"):
        return "open"
    if text.startswith("Tutup"):
        return "closed"
    return ""


def reverse_geocode(lat, lng):
    """
    Ambil kecamatan & kelurahan dari koordinat via Nominatim (OpenStreetMap).
    Mengembalikan ("", "") kalau gagal atau data tidak lengkap -> field akan
    dikosongkan, BUKAN ditebak, supaya data tetap akurat.
    """
    if lat is None or lng is None:
        return "", ""

    try:
        resp = requests.get(
            NOMINATIM_URL,
            params={
                "lat": lat,
                "lon": lng,
                "format": "json",
                "addressdetails": 1,
                "zoom": 18,
            },
            headers={"User-Agent": NOMINATIM_USER_AGENT},
            timeout=10,
        )
        resp.raise_for_status()
        address = resp.json().get("address", {})

        # Struktur data OSM untuk Indonesia tidak selalu konsisten,
        # jadi dicoba beberapa kemungkinan key yang umum dipakai.
        kelurahan = (
            address.get("village")
            or address.get("suburb")
            or address.get("neighbourhood")
            or ""
        )
        kecamatan = (
            address.get("city_district")
            or address.get("suburb")
            or address.get("town")
            or ""
        )
        return kecamatan, kelurahan

    except Exception as e:
        print(f"  Gagal reverse geocode ({lat}, {lng}): {e}")
        return "", ""

    finally:
        # Wajib jeda 1 detik antar request sesuai usage policy Nominatim
        time.sleep(1)


def get_higher_res_photo_url(src, width=PHOTO_WIDTH, height=PHOTO_HEIGHT):
    """
    URL foto dari kartu Google Maps biasanya diakhiri pola resolusi kecil
    seperti '=w86-h114-k-no'. Ganti jadi resolusi lebih besar biar tidak blur.
    """
    if not src:
        return ""
    match = re.match(r"^(.*)=w\d+-h\d+.*$", src)
    if match:
        return f"{match.group(1)}=w{width}-h{height}-k-no"
    return src


def download_photo(url, filepath, timeout=15):
    """Download satu foto dan simpan ke filepath. Return True kalau berhasil."""
    if not url:
        return False
    try:
        resp = requests.get(
            url,
            timeout=timeout,
            headers={"User-Agent": "Mozilla/5.0"},
        )
        resp.raise_for_status()
        with open(filepath, "wb") as f:
            f.write(resp.content)
        return True
    except Exception as e:
        print(f"  Gagal download foto: {e}")
        return False


def parse_article(article, index):
    """Ambil data dari satu kartu listing (div[role="article"])."""
    link = article.locator("a.hfpxzc").first
    href = link.get_attribute("href") or ""
    name = link.get_attribute("aria-label") or ""

    lat, lng = None, None
    m = LATLNG_PATTERN.search(href)
    if m:
        lat, lng = float(m.group(1)), float(m.group(2))

    # Ambil URL foto thumbnail (kalau ada) dari <img> di dalam kartu
    photo_url = ""
    try:
        img_el = article.locator("img").first
        if img_el.count() > 0:
            raw_src = img_el.get_attribute("src") or ""
            photo_url = get_higher_res_photo_url(raw_src)
    except Exception:
        pass

    # Ambil semua teks yang terlihat di kartu, lalu pecah per baris untuk
    # cari rating, kategori+alamat, dan status buka/tutup secara heuristik.
    full_text = article.inner_text()
    lines = [l.strip() for l in full_text.split("\n") if l.strip()]

    category = ""
    address = ""
    status_text = ""

    for line in lines:
        if RATING_LINE_PATTERN.match(line):
            continue
        elif "\u00b7" in line and not category and ("Buka" not in line and "Tutup" not in line):
            parts = [p.strip() for p in line.split("\u00b7") if p.strip()]
            if parts:
                category = parts[0]
                if len(parts) > 1:
                    address = parts[-1]
        elif ("Buka" in line or "Tutup" in line) and not status_text:
            status_text = line

    return {
        "id": index,
        "nama": name,
        "alamat": address,
        "kecamatan": "",
        "kelurahan": "",
        "lat": lat,
        "lng": lng,
        "jam": status_text,
        "telp": "",
        "status": determine_status(status_text),
        "tags": [category] if category else [],
        "foto": "",
        "_photo_url": photo_url,  # dipakai internal untuk download, dihapus sebelum disimpan ke JSON
    }


def main():
    results = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=False)
        page = browser.new_page()

        page.goto(
            f"https://www.google.com/maps/search/{SEARCH_KEYWORD.replace(' ', '+')}",
            wait_until="domcontentloaded",
            timeout=60000,
        )

        # Kadang Google menampilkan dialog consent cookie ("Sebelum melanjutkan
        # ke Google" / "Before you continue"). Kalau muncul, klik tombol terima.
        try:
            consent_button = page.locator(
                'button:has-text("Terima semua"), button:has-text("Accept all")'
            ).first
            if consent_button.count() > 0:
                consent_button.click(timeout=5000)
                page.wait_for_timeout(1000)
        except Exception:
            pass

        # Google Maps terus melakukan polling di background sehingga tidak pernah
        # benar-benar "networkidle" -> jangan tunggu itu, cukup tunggu panel feed muncul.
        page.wait_for_selector(FEED_SELECTOR, timeout=30000)

        total = scroll_feed_until_end(page)
        print(f"Total listing yang berhasil dimuat: {total}")

        articles = page.locator(ARTICLE_SELECTOR)
        count = articles.count()

        next_id = 1
        for i in range(count):
            try:
                article = articles.nth(i)
                data = parse_article(article, next_id)
                if not data["nama"]:
                    continue
                results.append(data)
                next_id += 1
                print(f"[{i+1}/{count}] {data['nama']} -> lat={data['lat']}, lng={data['lng']}")
            except Exception as e:
                print(f"Gagal ambil data listing ke-{i+1}: {e}")
                continue

        browser.close()

    # Lengkapi kecamatan & kelurahan lewat reverse-geocoding (OpenStreetMap)
    if results:
        print("\nMelengkapi kecamatan/kelurahan via reverse-geocoding...")
        for i, item in enumerate(results):
            kecamatan, kelurahan = reverse_geocode(item["lat"], item["lng"])
            item["kecamatan"] = kecamatan
            item["kelurahan"] = kelurahan
            print(f"  [{i+1}/{len(results)}] {item['nama']} -> {kecamatan} / {kelurahan}")

    # Download foto ke folder images/ dan ganti field "foto" jadi path lokal
    if results:
        os.makedirs(IMAGES_DIR, exist_ok=True)
        print(f"\nMendownload foto ke folder {IMAGES_DIR}/...")
        for i, item in enumerate(results):
            photo_url = item.pop("_photo_url", "")
            if photo_url:
                filename = f"warnet_{item['id']}.jpg"
                filepath = os.path.join(IMAGES_DIR, filename)
                success = download_photo(photo_url, filepath)
                if success:
                    item["foto"] = f"{IMAGES_DIR}/{filename}"
                    print(f"  [{i+1}/{len(results)}] {item['nama']} -> {item['foto']}")
                else:
                    print(f"  [{i+1}/{len(results)}] {item['nama']} -> gagal, foto dikosongkan")
            else:
                print(f"  [{i+1}/{len(results)}] {item['nama']} -> tidak ada foto di kartu")
            time.sleep(0.5)  # jeda kecil biar tidak terlalu agresif ke server Google

    # Simpan ke JSON dengan skema yang sama seperti WARNET_DATA
    if results:
        with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
            json.dump(results, f, ensure_ascii=False, indent=2)
        print(f"\nSelesai! {len(results)} data tersimpan di {OUTPUT_FILE}")
    else:
        print("Tidak ada data yang berhasil diambil.")


if __name__ == "__main__":
    main()