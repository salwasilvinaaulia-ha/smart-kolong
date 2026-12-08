USE smart_kolong;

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
