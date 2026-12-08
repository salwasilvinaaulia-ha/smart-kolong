# Pencarian data spasial kolong regional

## Ringkasan status

| Wilayah | Status | Temuan dan tindak lanjut |
|---|---|---|
| Kabupaten Bangka Barat | Dataset koordinat ditemukan | Tabel 2-23 Pola PSDA WS Bangka memuat 2 koordinat DMS bernama: Kolong Menkiong dan Kolong Menjelang. Keduanya diimpor sebagai marker dengan sumber tabel, tahun data 2021, dan status belum diverifikasi lapangan. |
| Kabupaten Bangka Tengah | Dataset koordinat ditemukan | Tabel 2-23 memuat 2 koordinat DMS bernama: Kolong Mentabak dan Kolong Gereja. Keduanya diimpor. Baris interkoneksi Bangka Tengah bukan lokasi individual dan tidak dipetakan. |
| Kabupaten Bangka Selatan | Dataset koordinat ditemukan | Tabel 2-23 memuat 10 entri bernama dengan koordinat DMS. Semua ditranskripsikan dan diimpor, dengan anomali nama/administrasi diberi catatan. |
| Kabupaten Belitung | Belum ditemukan data publik | Tidak ditemukan SHP, GeoJSON, KML, CSV, API, atau daftar koordinat kolong yang dapat diverifikasi pada sumber publik yang diperiksa. Portal data yang dicoba (`data.belitung.go.id`) menolak akses (HTTP 403); hal ini bukan bukti bahwa data tidak tersedia di instansi. Tidak ada marker Belitung yang dibuat. |
| Kabupaten Belitung Timur | Belum ditemukan data publik | Katalog Satu Data (`sdi.beltim.go.id`) dan Geoportal yang diperiksa tidak menghasilkan dataset kolong/tambang dengan geometri atau koordinat yang terverifikasi. Katalog umum berisi dataset lain; tidak ada marker Belitung Timur yang dibuat. |
| Kota Pangkalpinang | Dataset koordinat ditemukan | Tabel 2-23 memuat 5 koordinat DMS bernama. Kelima baris diimpor, termasuk catatan duplikasi koordinat dan ketidakcocokan administrasi pada salah satu baris. |

Dokumen Pola PSDA memuat tabel koordinat untuk empat wilayah di atas; bukan shapefile/GeoJSON/API. Peta sebaran pada gambar dokumen tidak digunakan untuk menurunkan koordinat. Koordinat marker regional hanya berasal dari nilai DMS pada tabel.

## Dataset dan penghitungan

- Sumber: [Pola PSDA WS Bangka, 2022](https://sda.pu.go.id/assets/uploads/files/2022_Pola%20PSDA%20WS%20Bangka.pdf), Tabel 2-23, halaman cetak 56.
- Tabel menyebut sumber koordinat: Dinas PUPR Kota/Kabupaten, 2021. Tahun data disimpan sebagai **2021**, terpisah dari tahun publikasi **2022**.
- Tabel ini berjudul “Potensi Kolong Penyediaan Air Baku”; 19 entri yang diimpor adalah kandidat potensi yang disebut dokumen, bukan inventaris lengkap kolong bekas tambang di keempat wilayah.
- Transkripsi yang digunakan tersimpan di `database/data/pola_psda_ws_bangka_2021.json`; importer aman dijalankan ulang: `database/import_pola_psda_regional.php`.
- Ada 31 baris pada tabel: 9 baris Kabupaten Bangka tidak diimpor ulang (wilayah ini telah memiliki dataset SIKOLONG PATEN), 19 kolong bernama dari empat wilayah perluasan diimpor, dan 3 entri interkoneksi dikecualikan karena mewakili jaringan/proyek.
- Nilai DMS disimpan bersama koordinat desimal yang dihitung dari DMS. Koordinat dan atribut air baku berasal dari dokumen, bukan verifikasi lokasi lapangan. Risiko tidak tersedia pada sumber dan tetap **Belum dinilai**.
- Bagian 3.3.1 dokumen 2022 juga menyebut 12 kolong lainnya untuk Pangkalpinang, 31 untuk Bangka Selatan, dan 117 untuk Bangka Tengah. Tahun tersebut adalah tahun dokumen; tahun pengumpulan angka tidak disebutkan. Ketiganya disimpan sebagai referensi statistik nonspasial, bukan marker dan bukan total inventaris. Bagian strategi lain pada dokumen memuat angka yang berbeda; referensi ini harus diperlakukan sebagai pernyataan bagian 3.3.1, bukan angka konsolidasi.

## Catatan verifikasi

- **Pangkalpinang:** Gudang Padi dan Spirtus memiliki koordinat DMS identik pada tabel.
- **Bangka Selatan:** Kolong ta dan Kolong Mendo memiliki koordinat identik. Ejaan “Kolong ta” serta kecamatan “Mendo” dipertahankan sebagaimana tercetak.
- **Bangka Selatan:** “Embung Jernang” tercantum pada daftar potensi penyediaan air baku; statusnya sebagai kolong atau embung belum dapat dipastikan dari tabel saja.
- **Pangkalpinang:** baris Kolong Bacang memasangkan kecamatan Pangkalan Baru dengan Kota Pangkalpinang. Data sumber disimpan dengan catatan konflik administrasi, bukan dikoreksi berdasarkan dugaan.
- Semua lokasi dari tabel berstatus belum diverifikasi lapangan; peta menampilkan catatan provenance/verifikasi.

## Sumber yang diperiksa

- [Dokumen PUPR WS Bangka 2022](https://sda.pu.go.id/assets/uploads/files/2022_Pola%20PSDA%20WS%20Bangka.pdf): tabel koordinat tersedia untuk empat wilayah; gambar peta tidak digunakan sebagai data koordinat.
- [Bapperida Kabupaten Bangka Barat](https://bapperida.bangkabaratkab.go.id/): materi bank data/perencanaan yang diperiksa berupa dokumen, bukan unduhan GIS kolong yang dapat diverifikasi.
- [Satu Data Belitung Timur](https://sdi.beltim.go.id/) dan geoportal terkait: katalog tersedia, tetapi dataset kolong berkoordinat tidak ditemukan pada pencarian yang dilakukan.
- [PUPR Provinsi Kepulauan Bangka Belitung](https://puprprkp.babelprov.go.id/) dan [BPK Perwakilan Kepulauan Bangka Belitung](https://babel.bpk.go.id/): dokumen/publikasi yang diperiksa tidak menyediakan layer kolong berkoordinat untuk keenam wilayah.
- [Portal data Kabupaten Belitung](https://data.belitung.go.id/): permintaan penelitian ditolak HTTP 403, sehingga hasil untuk Belitung adalah “belum ditemukan pada sumber yang dapat diakses”, bukan “data tidak tersedia”.

Untuk memperoleh kelengkapan data Belitung dan Belitung Timur, minta langsung kepada Dinas PUPR/Bappeda atau wali data geospasial kabupaten: unduhan SHP/GeoPackage/GeoJSON/KML/CSV yang memuat koordinat, CRS, tahun survei, nama kolong, kecamatan/desa, definisi atribut, dan berita acara/metadata verifikasi. Jangan georeferensi gambar PDF menjadi titik survei tanpa kontrol dan metadata resmi.
