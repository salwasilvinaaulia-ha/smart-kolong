# Smart-Kolong

Sistem Informasi Geospasial untuk monitoring kolong bekas tambang di Kepulauan Bangka Belitung. Frontend menggunakan React, Vite, dan React Leaflet; API menggunakan PHP PDO dan MySQL.

## Prasyarat

- Node.js 20.19+ atau 22.12+ untuk Vite 8.
- Apache, MySQL 8+, PHP 8.1+ dengan ekstensi `pdo_mysql` (XAMPP atau Laragon).
- Browser dengan koneksi internet untuk memuat peta dasar OpenStreetMap.

## Menyiapkan backend dan database

1. Jalankan Apache dan MySQL dari panel stack lokal yang digunakan. Jangan jalankan XAMPP dan Laragon bersamaan pada port yang sama.
2. Pastikan folder `api` tersedia di document root sebagai `smart-kolong/api`. Pada setup Laragon workspace ini, `C:\laragon\www\smart-kolong\api` adalah junction ke folder `api` project. Untuk project di luar document root, gunakan Apache `Alias` atau junction direktori yang menunjuk ke folder `api` project.
3. Impor `database/schema.sql` melalui phpMyAdmin **hanya jika** `http://localhost/smart-kolong/api/index.php` melaporkan `schema_ready: false` atau database belum disiapkan. File menggunakan `CREATE IF NOT EXISTS`, tidak menghapus tabel/data, dan database wajib bernama `smart_kolong`.
4. Default koneksi: host `127.0.0.1`, port `3306`, user `root`, password kosong (default local Laragon/XAMPP). Untuk konfigurasi lain, atur `SMART_KOLONG_DB_HOST`, `SMART_KOLONG_DB_PORT`, `SMART_KOLONG_DB_USER`, dan `SMART_KOLONG_DB_PASSWORD` pada environment Apache/PHP.
5. Uji koneksi dengan membuka `http://localhost/smart-kolong/api/index.php`. Endpoint mengembalikan JSON health berisi status koneksi MySQL dan tabel yang belum tersedia. Dashboard dapat diuji di `http://localhost/smart-kolong/api/index.php?resource=dashboard`.

Pada instalasi Laragon, nilai default `api/config.php` adalah MySQL `127.0.0.1:3306`, database `smart_kolong`, user `root`, dan password kosong. Pastikan port/user/password ini cocok dengan MySQL Laragon yang sedang aktif; ubah melalui environment `SMART_KOLONG_DB_*` bila konfigurasi lokal berbeda. Log PHP Laragon tersedia di `C:\laragon\tmp\php_errors.log`. Untuk diagnostik HTTP lokal yang lebih terperinci, aktifkan `SMART_KOLONG_DEBUG=1` pada environment proses Apache lalu restart Laragon; rincian hanya disertakan untuk request loopback dan tidak menggantikan PHP error log. Jangan aktifkan mode diagnostik di server publik.

Pada komputer pengembangan ini, Apache/PHP dan MySQL aktif dari Laragon; folder `api` project sudah dipetakan ke document root Laragon. Database `smart_kolong` dibuat tanpa mengubah database lama bernama `smart kolong` (pakai spasi), yang berisi tabel aplikasi lain. Jika menggunakan XAMPP di komputer lain, tempatkan/map folder `api` di `C:\xampp\htdocs\smart-kolong\api`.

## Menjalankan frontend

```powershell
npm install
npm run dev
```

Dashboard hero memakai foto Danau Kaolin, kolong bekas tambang timah di Belitung, oleh Paninalone dari Wikimedia Commons, berlisensi CC BY-SA 4.0. Atribusi dan tautan lisensi ditampilkan langsung di bawah foto hero.

Default API frontend adalah `http://localhost/smart-kolong/api/index.php`, menggunakan satu konfigurasi terpusat. Jika URL Apache berbeda, buat file `.env.local` di root project:

```env
VITE_API_BASE_URL=http://localhost/smart-kolong/api/index.php
```

Jalankan ulang Vite setelah mengubah environment. Untuk verifikasi production bundle:

```powershell
npm run lint
npm run build
```

## Autentikasi dan portal masyarakat

Portal administrator dan masyarakat menggunakan API serta sesi PHP yang sama. Pada database lama, setelah membuat backup, jalankan `database/migrations/2026_12_add_community_auth.sql` satu kali di database `smart_kolong`; migrasi ini menambahkan kolom dan tabel autentikasi/notifikasi tanpa menghapus baris lama. Jangan jalankan ulang migrasi yang sama. Database baru yang dibuat dari `database/schema.sql` terkini sudah menyertakan perubahan tersebut.

Pendaftaran publik selalu membuat akun berperan `masyarakat`. Untuk membuat administrator pertama atau mengatur ulang password admin yang sudah ada, jalankan dari PowerShell di root project:

```powershell
.\database\setup_admin.ps1
```

Wizard meminta nama, username, email, dan password baru yang diketik tersembunyi (minimal 12 karakter). Sebelum mengubah akun, wizard membuat dump penuh database `smart_kolong` di `%LOCALAPPDATA%\Smart-Kolong\backups`. PHP CLI dan `mysqldump` perlu tersedia; jika tidak terdeteksi otomatis, berikan `-PhpPath` dan/atau `-MySqlDumpPath`. Jika koneksi database tidak memakai default di atas, atur variabel `SMART_KOLONG_DB_*` yang sama di sesi PowerShell. Perintah PHP hanya dapat dijalankan melalui CLI dan mensyaratkan backup baru yang tidak kosong. Jika identitas admin cocok dengan akun admin yang sudah ada, yang diperbarui hanya hash password; wizard tidak mempromosikan atau mengubah akun masyarakat. Setelah perubahan, wizard menguji login API, akses endpoint dashboard admin, dan logout menggunakan sesi lokal.

Pada database lokal yang diperiksa, akun ID 3 (`arya`, `masyarakat`) tetap tersimpan dan tidak ada baris admin. Database lama `smart kolong` (nama dengan spasi) tidak memiliki tabel `users`, sehingga tidak ditemukan akun admin lama yang dapat dipulihkan langsung. Wizard membuat admin baru hanya setelah identitas dipilih dan backup berhasil. Login masyarakat diarahkan ke portal terpisah; laporan hanya dapat dilihat pemiliknya, sementara status dan tanggapan dikelola administrator. Informasi keselamatan dan potensi hanya tampil kepada masyarakat setelah dipublikasikan. Sesi memakai cookie HttpOnly dan perubahan data dilindungi token CSRF. Foto laporan menerima JPG/PNG/WebP hingga 5 MB.

Login React mengirim JSON `{ "identity": "<email atau username>", "password": "<password>" }` ke `?resource=auth&action=login`. Sebelum login, frontend mengambil CSRF token dari `?resource=auth&action=current`; browser mengirim session cookie dan token tersebut bersama permintaan. Password diverifikasi dengan `password_verify()`. Respons 401 menandakan pasangan login tidak cocok, sedangkan respons 500 adalah kegagalan server yang perlu dicocokkan dengan pesan diagnostik lokal/log PHP.

## Skema dan data

`database/schema.sql` berisi tabel `users`, `kolong`, `laporan_keselamatan`, `potensi_pemanfaatan`, `jalur_akses`, `jalur_akses_titik`, dan `kolong_statistik_referensi`, berikut index, foreign key, serta timestamp. API menyediakan operasi baca/tambah/edit/hapus untuk data kolong, laporan, potensi, dan jalur; ringkasan dashboard dihitung dari query database. Foto didukung sebagai URL dokumentasi, bukan unggah berkas.

Untuk database lama, jalankan migrasi `database/migrations/2026_12_add_jalur_akses_titik.sql` satu kali pada database `smart_kolong`. Migrasi ini hanya menambahkan tabel titik jalur dengan foreign key cascade ke `jalur_akses`; tabel dan data kolong yang ada tidak diubah. Form Jalur Akses menyimpan urutan titik yang digambar pada peta ke `jalur_akses_titik`; endpoint `resource=jalur` mengembalikan titik-titik tersebut bersama informasi jalur.

### Jaringan jalan OpenStreetMap

Jalankan `database/migrations/2026_12_add_osm_jalan_metadata.sql` satu kali pada database lama `smart_kolong` setelah tabel `jalur_akses_titik` tersedia. Migrasi ini hanya menambahkan metadata provenance dan unique key untuk OSM way; data jalur dan kolong yang sudah ada tidak dihapus.

Importer CLI `database/import_osm_jalan.php` mengambil data melalui Overpass untuk relation administratif Kepulauan Bangka Belitung (OSM relation 3797243). Untuk membatasi ukuran dan tetap menampilkan nama jalan yang benar-benar berasal dari sumber, cakupannya hanya highway `primary`, `secondary`, `tertiary`, `residential`, dan `unclassified` yang memiliki tag `name` serta geometri valid. Jalan tanpa nama dan kelas lain (misalnya service roads, tracks, paths) tidak diimpor; hasilnya bukan inventaris lengkap seluruh jaringan jalan.

```powershell
& "C:\laragon\bin\php\php-8.3.36-Win32-vs16-x64\php.exe" database\import_osm_jalan.php --dry-run
& "C:\laragon\bin\php\php-8.3.36-Win32-vs16-x64\php.exe" database\import_osm_jalan.php
```

Importer menggunakan OSM way ID sebagai kunci upsert, memperbarui titik geometri terkait secara transaksional, dan tidak menghapus data lama. Ruas OSM disimpan dengan `kolong_id = NULL`: hubungan ke kolong tidak dapat dibuktikan otomatis. Kondisi akses juga tidak disimpulkan dari OSM; peta menandainya belum diverifikasi. Setiap ruas menyimpan tag OSM, sumber, tanggal pengambilan, dan timestamp snapshot OSM. Garis dibedakan menurut kelas jalan, dan popup menampilkan atribut serta tautan way OSM. Data OpenStreetMap © kontributor OpenStreetMap, tersedia di bawah lisensi ODbL.

Tidak ada titik koordinat atau laporan contoh yang disisipkan ke schema. Peta menampilkan data yang benar-benar tersimpan, termasuk dataset resmi SIKOLONG PATEN setelah diimpor; data pengukuran dan kondisi lapangan tetap perlu diverifikasi oleh pihak berwenang.

## Dataset resmi SIKOLONG PATEN

Sumber: [SIKOLONG PATEN - Dinas PUPR Kabupaten Bangka](https://dpupr.bangka.go.id/sikolongpaten/dashboard-v9.html). Importer mengambil `data/persebaran-kolong.geojson` dan `data/kolong.json` langsung dari situs resmi; ia memeriksa ID unik dan kecocokan seluruh ID berpotensi sebelum menyimpan data. Importer memakai upsert pada `kode_sumber` (`sikolongpaten:<id>`), sehingga dapat dijalankan ulang dan tidak menghapus atau menimpa data dengan kode sumber lain.

Untuk database lama, jalankan migrasi `database/migrations/2026_12_add_sikolong_source_fields.sql` satu kali jika kolom sumber belum ada. Migrasi perluasan pada bagian berikut hanya diperlukan untuk database yang dibuat dengan schema versi lama. Database baru yang dibuat dari `database/schema.sql` terkini sudah memiliki kolom dan tabel tersebut, jadi migrasi perluasan tidak perlu dijalankan lagi. Pastikan ekstensi PDO MySQL aktif, lalu jalankan importer dari root project:

```powershell
& "C:\laragon\bin\php\php-8.3.36-Win32-vs16-x64\php.exe" database\import_sikolong.php
```

Sesuaikan path PHP jika menggunakan XAMPP, misalnya `C:\xampp\php\php.exe`. Script berjalan hanya melalui CLI. Setiap lokasi menyimpan kode sumber, URL/atribusi, tahun publikasi 2026, jenis/luas poligon dan atribut estimasi yang tersedia (65 kolong berpotensi). Catatan sumber membedakan interpretasi CSRT 2019–2021 dan RBI 2021 dari tahun publikasi 2026. Data risiko tidak disediakan dataset resmi dan karena itu disimpan sebagai **Belum dinilai**; jangan menafsirkan potensi sebagai hasil kajian keselamatan.

Koordinat marker dihitung dari centroid geometri Polygon/MultiPolygon dalam GeoJSON (urutan koordinat sumber adalah longitude, latitude). Ini adalah titik representatif turunan, **bukan** koordinat pengukuran/survei lapangan. Peta dan detail lokasi menampilkan keterangan asal titik, sumber, dan tahun publikasi. Tidak ada koordinat yang diturunkan dari gambar peta.

## Data koordinat regional dari Pola PSDA WS Bangka

Dokumen resmi [Pola PSDA WS Bangka 2022](https://sda.pu.go.id/assets/uploads/files/2022_Pola%20PSDA%20WS%20Bangka.pdf) memuat Tabel 2-23 (halaman cetak 56), dengan koordinat DMS dan kapasitas potensi penyediaan air baku. Tabel menyebut sumber Dinas PUPR Kota/Kabupaten tahun 2021. `database/data/pola_psda_ws_bangka_2021.json` adalah transkripsi 19 baris koordinat untuk Bangka Barat, Bangka Tengah, Bangka Selatan, dan Pangkalpinang; importer memvalidasi DMS, menyimpan koordinat mentah, tahun data 2021, sumber, tingkat verifikasi, serta catatan anomali. Titik bersumber dari tabel dokumen, belum diverifikasi lapangan, dan risiko keselamatan tetap **Belum dinilai**.

Sebelum impor, terapkan `database/migrations/2026_12_add_spatial_source_verification.sql` melalui phpMyAdmin pada `smart_kolong`. Migrasi menambah tiga kolom provenance pada `kolong` dan membuat tabel `kolong_statistik_referensi`; tidak menghapus atau mengganti tabel/data lama. Setelah itu jalankan importer:

```powershell
& "C:\xampp\php\php.exe" database\import_pola_psda_regional.php
```

Tabel koordinat tersebut memuat kandidat potensi penyediaan air baku, bukan inventaris lengkap seluruh kolong. Importer menggunakan kode sumber unik/upsert, tidak menghapus data, dan menulis angka nonspasial dari bagian 3.3.1 secara terpisah dari lokasi peta. Angka tersebut bukan total inventaris dan tidak dijadikan marker. Sebanyak 9 baris tabel yang berasal dari Kabupaten Bangka tidak diimpor ulang; 3 baris “Interkoneksi Kolong” dikecualikan karena menggambarkan jaringan/proyek, bukan kolong individual. Duplikasi koordinat, ketidakcocokan kecamatan/kota, ejaan nama “Kolong ta”, dan identitas “Embung Jernang” diberi catatan untuk verifikasi, tidak dikoreksi diam-diam.

Status pencarian per wilayah dan batasan sumber dicatat di [docs/data-spasial-regional.md](./docs/data-spasial-regional.md). Belitung dan Belitung Timur tidak diberi marker karena belum ditemukan dataset publik yang terverifikasi pada sumber yang diperiksa.

## Catatan backend

- API menggunakan prepared statements untuk parameter data dan validasi allowlist pada kolom serta status.
- CORS hanya membuka origin localhost/127.0.0.1 untuk penggunaan development lokal.
- API merespons error tanpa menampilkan kredensial atau detail database; rincian teknis hanya dicatat ke log PHP.
- `GET http://localhost/smart-kolong/api/index.php` tetap menjadi pemeriksaan health database. Data lokasi tersedia di `GET http://localhost/smart-kolong/api/index.php?resource=kolong`; respons berisi `data` dan `meta`. Parameter `search` (nama), `kabupaten`, `risiko`, `limit` (default 10000, maksimum 10000), dan `offset` didukung. Penyaringan dilakukan dengan prepared statements.
- Frontend meminta hingga 10.000 baris dan menolak respons yang terpotong. Peta Leaflet memakai Canvas renderer (`preferCanvas`) agar ribuan marker tidak membuat satu elemen SVG per titik; pencarian dan filter peta tersedia di sisi pengguna.
