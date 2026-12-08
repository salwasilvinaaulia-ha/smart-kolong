USE smart_kolong;

ALTER TABLE kolong
  ADD COLUMN kode_sumber VARCHAR(80) NULL,
  ADD COLUMN jenis_kolong VARCHAR(80) NULL,
  ADD COLUMN potensi TINYINT(1) NULL,
  ADD COLUMN luas_sumber_m2 DECIMAL(16,2) NULL,
  ADD COLUMN keliling_m DECIMAL(16,3) NULL,
  ADD COLUMN estimasi_volume_m3 DECIMAL(20,3) NULL,
  ADD COLUMN estimasi_volume_efektif_m3 DECIMAL(20,3) NULL,
  ADD COLUMN potensi_debit_l_detik DECIMAL(18,6) NULL,
  ADD COLUMN potensi_pelayanan_sr BIGINT UNSIGNED NULL,
  ADD COLUMN potensi_pelayanan_jiwa BIGINT UNSIGNED NULL,
  ADD COLUMN skala_genangan VARCHAR(20) NULL,
  ADD COLUMN sumber_data VARCHAR(500) NULL,
  ADD COLUMN tahun_data SMALLINT UNSIGNED NULL,
  ADD UNIQUE KEY uq_kolong_kode_sumber (kode_sumber),
  ADD KEY idx_kolong_potensi (potensi);
