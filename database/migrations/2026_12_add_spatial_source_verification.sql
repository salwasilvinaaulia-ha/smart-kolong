USE smart_kolong;

ALTER TABLE kolong
  ADD COLUMN koordinat_sumber VARCHAR(160) NULL,
  ADD COLUMN tingkat_verifikasi VARCHAR(200) NULL,
  ADD COLUMN kapasitas_air_m3_detik DECIMAL(12,5) NULL;

UPDATE kolong
SET tingkat_verifikasi = 'Centroid turunan dari poligon GeoJSON resmi; bukan titik survei'
WHERE kode_sumber LIKE 'sikolongpaten:%'
  AND tingkat_verifikasi IS NULL;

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
