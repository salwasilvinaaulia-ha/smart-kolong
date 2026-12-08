USE smart_kolong;

ALTER TABLE jalur_akses
  ADD COLUMN osm_way_id BIGINT UNSIGNED NULL,
  ADD COLUMN osm_tags JSON NULL,
  ADD COLUMN sumber_data VARCHAR(500) NULL,
  ADD COLUMN tanggal_pengambilan DATETIME NULL,
  ADD COLUMN osm_timestamp DATETIME NULL,
  ADD UNIQUE KEY uq_jalur_akses_osm_way_id (osm_way_id);
