CREATE DATABASE IF NOT EXISTS smart_kolong
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_kolong;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama VARCHAR(120) NOT NULL,
  username VARCHAR(80) NULL,
  email VARCHAR(190) NOT NULL,
  nomor_telepon VARCHAR(40) NULL,
  password_hash VARCHAR(255) NOT NULL,
  peran VARCHAR(40) NOT NULL DEFAULT 'masyarakat',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB;
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS kolong (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama VARCHAR(180) NOT NULL,
  kabupaten VARCHAR(100) NOT NULL,
  kecamatan VARCHAR(120) NOT NULL,
  desa VARCHAR(120) NULL,
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  luas_ha DECIMAL(12,3) NULL,
  kedalaman_m DECIMAL(8,2) NULL,
  kondisi VARCHAR(80) NULL,
  risiko VARCHAR(20) NOT NULL,
  deskripsi TEXT NULL,
  foto_url VARCHAR(2048) NULL,
  kode_sumber VARCHAR(80) NULL,
  jenis_kolong VARCHAR(80) NULL,
  potensi TINYINT(1) NULL,
  luas_sumber_m2 DECIMAL(16,2) NULL,
  keliling_m DECIMAL(16,3) NULL,
  estimasi_volume_m3 DECIMAL(20,3) NULL,
  estimasi_volume_efektif_m3 DECIMAL(20,3) NULL,
  potensi_debit_l_detik DECIMAL(18,6) NULL,
  potensi_pelayanan_sr BIGINT UNSIGNED NULL,
  potensi_pelayanan_jiwa BIGINT UNSIGNED NULL,
  skala_genangan VARCHAR(20) NULL,
  sumber_data VARCHAR(500) NULL,
  tahun_data SMALLINT UNSIGNED NULL,
  koordinat_sumber VARCHAR(160) NULL,
  tingkat_verifikasi VARCHAR(200) NULL,
  kapasitas_air_m3_detik DECIMAL(12,5) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_kolong_kode_sumber (kode_sumber),
  KEY idx_kolong_wilayah (kabupaten, kecamatan),
  KEY idx_kolong_risiko (risiko),
  KEY idx_kolong_potensi (potensi),
  KEY idx_kolong_koordinat (latitude, longitude)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS kolong_statistik_referensi (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kode_sumber VARCHAR(160) NOT NULL,
  kabupaten VARCHAR(100) NOT NULL,
  kecamatan VARCHAR(120) NULL,
  indikator VARCHAR(180) NOT NULL,
  jumlah INT UNSIGNED NOT NULL,
  tahun_data SMALLINT UNSIGNED NOT NULL,
  sumber_data VARCHAR(500) NOT NULL,
  tingkat_verifikasi VARCHAR(200) NOT NULL,
  catatan TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_kolong_statistik_kode_sumber (kode_sumber),
  KEY idx_kolong_statistik_wilayah_tahun (kabupaten, tahun_data)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS laporan_keselamatan (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kolong_id BIGINT UNSIGNED NULL,
  user_id BIGINT UNSIGNED NULL,
  judul VARCHAR(180) NOT NULL,
  jenis_kejadian VARCHAR(100) NULL,
  nama_pelapor VARCHAR(120) NULL,
  kontak_pelapor VARCHAR(80) NULL,
  tanggal_laporan DATE NOT NULL,
  tanggal_kejadian DATE NULL,
  lokasi_kejadian VARCHAR(255) NOT NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Menunggu',
  deskripsi TEXT NOT NULL,
  foto_url VARCHAR(2048) NULL,
  terverifikasi TINYINT(1) NOT NULL DEFAULT 0,
  tanggapan_admin TEXT NULL,
  ditinjau_oleh BIGINT UNSIGNED NULL,
  ditinjau_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_laporan_status_tanggal (status, tanggal_laporan),
  KEY idx_laporan_kolong (kolong_id),
  KEY idx_laporan_user_created (user_id, created_at),
  KEY idx_laporan_verified (terverifikasi, status, created_at),
  KEY idx_laporan_reviewer (ditinjau_oleh),
  CONSTRAINT fk_laporan_kolong FOREIGN KEY (kolong_id) REFERENCES kolong (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_laporan_user FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_laporan_reviewer FOREIGN KEY (ditinjau_oleh) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS informasi_keselamatan (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  judul VARCHAR(180) NOT NULL,
  isi TEXT NOT NULL,
  tingkat VARCHAR(30) NOT NULL DEFAULT 'Informasi',
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  dibuat_oleh BIGINT UNSIGNED NOT NULL,
  published_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_informasi_publish (is_published, published_at),
  CONSTRAINT fk_informasi_author FOREIGN KEY (dibuat_oleh) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  judul VARCHAR(180) NOT NULL,
  pesan TEXT NOT NULL,
  laporan_id BIGINT UNSIGNED NULL,
  informasi_id BIGINT UNSIGNED NULL,
  read_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user_unread (user_id, read_at, created_at),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_notifications_report FOREIGN KEY (laporan_id) REFERENCES laporan_keselamatan (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_notifications_info FOREIGN KEY (informasi_id) REFERENCES informasi_keselamatan (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS potensi_pemanfaatan (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kolong_id BIGINT UNSIGNED NULL,
  nama VARCHAR(180) NOT NULL,
  jenis VARCHAR(100) NOT NULL,
  status VARCHAR(80) NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  deskripsi TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_potensi_jenis_status (jenis, status),
  KEY idx_potensi_published (is_published),
  KEY idx_potensi_kolong (kolong_id),
  CONSTRAINT fk_potensi_kolong FOREIGN KEY (kolong_id) REFERENCES kolong (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS jalur_akses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kolong_id BIGINT UNSIGNED NULL,
  nama_jalan VARCHAR(180) NOT NULL,
  jenis_jalan VARCHAR(80) NULL,
  kondisi VARCHAR(80) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  keterangan TEXT NULL,
  osm_way_id BIGINT UNSIGNED NULL,
  osm_tags JSON NULL,
  sumber_data VARCHAR(500) NULL,
  tanggal_pengambilan DATETIME NULL,
  osm_timestamp DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_jalur_kondisi (kondisi),
  KEY idx_jalur_kolong (kolong_id),
  KEY idx_jalur_koordinat (latitude, longitude),
  UNIQUE KEY uq_jalur_akses_osm_way_id (osm_way_id),
  CONSTRAINT fk_jalur_kolong FOREIGN KEY (kolong_id) REFERENCES kolong (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS jalur_akses_titik (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  jalur_akses_id BIGINT UNSIGNED NOT NULL,
  urutan INT UNSIGNED NOT NULL,
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_jalur_akses_titik_urutan (jalur_akses_id, urutan),
  KEY idx_jalur_akses_titik_koordinat (latitude, longitude),
  CONSTRAINT fk_jalur_akses_titik_jalur FOREIGN KEY (jalur_akses_id) REFERENCES jalur_akses (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;
