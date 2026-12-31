"""Buat data ulasan FIKTIF untuk mencoba build_workbook.py.

Semua nama outlet, nama pelanggan, teks, dan angka di sini karangan. Tidak ada
satu baris pun yang berasal dari ulasan sungguhan. Pola tiap outlet sengaja
dibuat berbeda supaya dashboard punya sesuatu untuk ditunjukkan.

Pakai:
  python sample_data/generate_sample_data.py [--as-of 2026-12-31] [--seed 7]

Dengan --as-of dan --seed yang sama, hasilnya selalu sama.
"""
from __future__ import annotations

import argparse
import json
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

WIB = timezone(timedelta(hours=7))
ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "sample_data" / "reviews.sample.json"

# per_minggu    : rata-rata jumlah ulasan per minggu
# minggu        : umur data outlet (outlet baru = sedikit minggu)
# buruk         : (peluang bintang 1-3 di awal, di akhir) -> tren naik / turun
# masalah       : kategori keluhan yang paling sering
# dibalas       : peluang ulasan dibalas pemilik
PROFIL = {
    "Ramen Contoh Dago": dict(per_minggu=5, minggu=78, buruk=(0.06, 0.06), masalah="Harga", dibalas=0.90),
    "Ramen Contoh Braga": dict(per_minggu=6, minggu=78, buruk=(0.06, 0.38), masalah="Waktu Tunggu", dibalas=0.70),
    "Ramen Contoh Simpang Lima": dict(per_minggu=4, minggu=78, buruk=(0.12, 0.10), masalah="Suasana", dibalas=0.80),
    "Ramen Contoh Pajajaran": dict(per_minggu=3, minggu=78, buruk=(0.10, 0.12), masalah="Rasa", dibalas=0.75),
    "Mie Contoh Tembalang": dict(per_minggu=5, minggu=78, buruk=(0.09, 0.08), masalah="Porsi", dibalas=0.85),
    "Mie Contoh Margonda": dict(per_minggu=4, minggu=78, buruk=(0.40, 0.05), masalah="Pelayanan", dibalas=0.80),
    "Mie Contoh Panakkukang": dict(per_minggu=4, minggu=78, buruk=(0.15, 0.16), masalah="Pesanan Salah", dibalas=0.10),
    "Dapur Contoh Renon": dict(per_minggu=4, minggu=20, buruk=(0.12, 0.08), masalah="Kebersihan", dibalas=0.60),
}

NAMA = [
    "Adi", "Agus", "Ayu", "Bagas", "Bella", "Bima", "Citra", "Dewi", "Dian", "Eka", "Fajar", "Fitri",
    "Galih", "Gita", "Hana", "Hendra", "Indah", "Intan", "Joko", "Kartika", "Lestari", "Lina", "Mega",
    "Nadia", "Novi", "Putra", "Putri", "Rani", "Reza", "Rizky", "Sari", "Sinta", "Tari", "Tono", "Wahyu",
    "Wulan", "Yoga", "Yuni", "Zahra",
]

POSITIF = [
    "Enak banget, kuahnya gurih. Pasti balik lagi.",
    "Pelayanan ramah dan cepat, tempatnya juga bersih.",
    "Pertama kali ke sini dan langsung suka. Mantap!",
    "Harga terjangkau untuk rasa seenak ini.",
    "Tempat nyaman buat makan bareng keluarga.",
    "Langganan dari awal buka, rasanya konsisten.",
    "Good food, friendly service. Will come again.",
    "Topping banyak, mie kenyal, recommended.",
    "Suka sama kuah pedasnya, pas di lidah.",
    "Staf sigap, pesanan datang cepat.",
    "Lokasi gampang dicari, porsi pas, harga oke.",
    "Suasananya adem, cocok buat ngobrol santai.",
]

KELUHAN = {
    "Waktu Tunggu": [
        "Nunggu hampir satu jam baru makanan datang.",
        "Antri panjang, pesanan lama sekali keluarnya.",
        "Lambat, meja sebelah yang datang belakangan malah duluan.",
    ],
    "Kebersihan": [
        "Meja masih kotor waktu kami duduk.",
        "Ada lalat di sekitar meja, tolong diperhatikan.",
        "Sendoknya kotor, terpaksa minta ganti.",
    ],
    "Pelayanan": [
        "Kasir jutek, ditanya menu malah diam.",
        "Waiter cuek, harus dipanggil berkali-kali.",
        "Pelayanan kurang sigap padahal sedang sepi.",
    ],
    "Pesanan Salah": [
        "Pesanan salah, minta tidak pedas malah datang pedas.",
        "Bawa pulang ternyata ada yang ketinggalan.",
        "Tidak sesuai pesanan, topping yang dibayar tidak ada.",
    ],
    "Porsi": [
        "Porsi makin kecil dibanding dulu.",
        "Dagingnya sedikit, tidak seperti di foto.",
        "Buat saya porsi segini masih kurang.",
    ],
    "Harga": [
        "Terlalu mahal untuk ukuran segini.",
        "Harga naik tapi isinya sama saja.",
        "Agak mahal dibanding tempat lain di sekitar sini.",
    ],
    "Rasa": [
        "Kuahnya hambar, tidak seperti kunjungan sebelumnya.",
        "Terlalu asin, tidak habis.",
        "Sampai di meja sudah dingin.",
    ],
    "Suasana": [
        "Ruangannya panas, kipasnya mati.",
        "Parkir susah dan ruangannya sempit.",
        "Berisik sekali waktu akhir pekan.",
    ],
}

BALASAN_BAIK = [
    "Terima kasih atas ulasannya, Kak. Kami tunggu kunjungan berikutnya.",
    "Terima kasih sudah mampir. Senang Kakak menikmati hidangan kami.",
]
BALASAN_KELUHAN = [
    "Mohon maaf atas pengalamannya, Kak. Masukan ini sudah kami teruskan ke tim outlet.",
    "Terima kasih masukannya, Kak. Kami akan perbaiki.",
]


def mikrodetik(dt: datetime) -> int:
    return int(dt.timestamp()) * 1_000_000


def buat_ulasan(rng: random.Random, profil: dict, as_of: datetime, nomor_outlet: int) -> list[list]:
    mulai = as_of - timedelta(weeks=profil["minggu"])
    jumlah = round(profil["minggu"] * profil["per_minggu"] * rng.uniform(0.92, 1.08))
    waktu = sorted(
        (mulai + timedelta(days=rng.randrange(profil["minggu"] * 7))).replace(
            hour=rng.randint(11, 21), minute=rng.randint(0, 59), second=0, microsecond=0)
        for _ in range(jumlah)
    )
    awal, akhir = profil["buruk"]
    baris = []
    for i, dibuat in enumerate(waktu, start=1):
        posisi = (dibuat - mulai) / (as_of - mulai)
        # tren baru terasa di sepertiga akhir masa data
        peluang = awal + (akhir - awal) * max(0.0, (posisi - 0.55) / 0.45)
        buruk = rng.random() < peluang
        if buruk:
            rating = rng.choices([1, 2, 3], weights=[3, 3, 4])[0]
            kategori = profil["masalah"] if rng.random() < 0.6 else rng.choice(list(KELUHAN))
            teks = rng.choice(KELUHAN[kategori]) if rng.random() < 0.9 else None
        else:
            rating = rng.choices([4, 5], weights=[1, 4])[0]
            teks = rng.choice(POSITIF) if rng.random() < 0.7 else None

        def nilai():
            if rng.random() < 0.4:
                return None
            return max(1, min(5, rating + rng.choice([-1, 0, 0, 0, 1])))

        makanan, layanan, suasana = nilai(), nilai(), nilai()
        balasan = waktu_balasan = None
        if rng.random() < profil["dibalas"]:
            dibalas = dibuat + timedelta(hours=rng.randint(1, 72))
            if dibalas < as_of:
                balasan = rng.choice(BALASAN_KELUHAN if buruk else BALASAN_BAIK)
                waktu_balasan = mikrodetik(dibalas)
        rid = f"contoh-{nomor_outlet:02d}-{i:05d}"
        nama = f"{rng.choice(NAMA)} {rng.choice('ABCDEFGHIJKLMNPRSTW')}."
        baris.append([
            mikrodetik(dibuat), nama, rating, teks, makanan, layanan, suasana,
            balasan, waktu_balasan, f"https://example.com/ulasan/{rid}", rid,
        ])
    return baris


def buat_data(as_of: datetime, seed: int) -> list[dict]:
    hasil = []
    for nomor, (nama, profil) in enumerate(PROFIL.items(), start=1):
        rng = random.Random(f"{seed}-{nama}")
        baris = buat_ulasan(rng, profil, as_of, nomor)
        hasil.append({"name": nama, "expected": len(baris), "rows": baris})
    return hasil


def main() -> None:
    p = argparse.ArgumentParser(description="Buat data ulasan fiktif.")
    p.add_argument("--as-of", help="tanggal akhir data, YYYY-MM-DD (bawaan: hari ini)")
    p.add_argument("--seed", type=int, default=7)
    p.add_argument("--output", type=Path, default=OUTPUT)
    a = p.parse_args()
    as_of = datetime.strptime(a.as_of, "%Y-%m-%d") if a.as_of else datetime.now(WIB).replace(tzinfo=None)
    as_of = as_of.replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=WIB)
    data = buat_data(as_of, a.seed)
    # satu ulasan per baris: mudah dibaca dan rapi di git diff
    blok = []
    for d in data:
        isi = ",\n".join("    " + json.dumps(r, ensure_ascii=False) for r in d["rows"])
        blok.append(f'  {{"name": {json.dumps(d["name"])}, "expected": {d["expected"]}, "rows": [\n{isi}\n  ]}}')
    a.output.parent.mkdir(parents=True, exist_ok=True)
    a.output.write_text("[\n" + ",\n".join(blok) + "\n]\n", encoding="utf-8", newline="\n")
    print(f"{sum(d['expected'] for d in data)} ulasan fiktif, {len(data)} outlet -> {a.output}")


if __name__ == "__main__":
    main()
