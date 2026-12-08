USE smart_kolong;

ALTER TABLE users
  ADD COLUMN username VARCHAR(80) NULL AFTER nama,
  ADD COLUMN nomor_telepon VARCHAR(40) NULL AFTER email,
  MODIFY COLUMN peran VARCHAR(40) NOT NULL DEFAULT 'masyarakat',
  ADD UNIQUE KEY uq_users_username (username);

ALTER TABLE laporan_keselamatan
  ADD COLUMN user_id BIGINT UNSIGNED NULL AFTER kolong_id,
  ADD COLUMN jenis_kejadian VARCHAR(100) NULL AFTER judul,
  ADD COLUMN tanggal_kejadian DATE NULL AFTER tanggal_laporan,
  ADD COLUMN terverifikasi TINYINT(1) NOT NULL DEFAULT 0 AFTER foto_url,
  ADD COLUMN tanggapan_admin TEXT NULL AFTER terverifikasi,
  ADD COLUMN ditinjau_oleh BIGINT UNSIGNED NULL AFTER tanggapan_admin,
  ADD COLUMN ditinjau_at DATETIME NULL AFTER ditinjau_oleh,
  ADD KEY idx_laporan_user_created (user_id, created_at),
  ADD KEY idx_laporan_verified (terverifikasi, status, created_at),
  ADD KEY idx_laporan_reviewer (ditinjau_oleh),
  ADD CONSTRAINT fk_laporan_user FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  ADD CONSTRAINT fk_laporan_reviewer FOREIGN KEY (ditinjau_oleh) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE potensi_pemanfaatan
  ADD COLUMN is_published TINYINT(1) NOT NULL DEFAULT 0 AFTER status,
  ADD KEY idx_potensi_published (is_published);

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
