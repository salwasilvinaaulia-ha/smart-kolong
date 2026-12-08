<?php
declare(strict_types=1);

function validDate(?string $value): bool
{
    if ($value === null || $value === '') {
        return false;
    }
    $date = DateTime::createFromFormat('Y-m-d', $value);
    return $date !== false && $date->format('Y-m-d') === $value;
}

function communityReportPayload(array $input): array
{
    $allowed = [
        'kolong_id', 'jenis_kejadian', 'judul', 'tanggal_kejadian',
        'lokasi_kejadian', 'latitude', 'longitude', 'deskripsi', 'foto_url',
    ];
    if (array_diff(array_keys($input), $allowed)) {
        respond(['error' => 'Laporan berisi kolom yang tidak diizinkan.'], 422);
    }

    $incidentTypes = [
        'Kerusakan pagar pengaman',
        'Tidak tersedia papan peringatan',
        'Perubahan kondisi air',
        'Longsoran tanah',
        'Jalan akses rusak',
        'Kondisi lingkungan mencurigakan',
        'Kejadian keselamatan lainnya',
    ];
    $type = trim((string) ($input['jenis_kejadian'] ?? ''));
    $title = trim((string) ($input['judul'] ?? ''));
    $location = trim((string) ($input['lokasi_kejadian'] ?? ''));
    $description = trim((string) ($input['deskripsi'] ?? ''));
    $eventDate = trim((string) ($input['tanggal_kejadian'] ?? ''));
    if (!in_array($type, $incidentTypes, true)) {
        respond(['error' => 'Jenis kejadian tidak valid.'], 422);
    }
    if ($title === '' || strlen($title) > 180 || $location === '' || strlen($location) > 255) {
        respond(['error' => 'Judul dan lokasi kejadian wajib diisi dengan panjang yang valid.'], 422);
    }
    if ($description === '' || strlen($description) > 20000) {
        respond(['error' => 'Deskripsi wajib diisi (maksimal 20.000 karakter).'], 422);
    }
    if (!validDate($eventDate)) {
        respond(['error' => 'Tanggal kejadian harus menggunakan format YYYY-MM-DD.'], 422);
    }

    $normalized = [
        'kolong_id' => null,
        'jenis_kejadian' => $type,
        'judul' => $title,
        'tanggal_kejadian' => $eventDate,
        'lokasi_kejadian' => $location,
        'latitude' => null,
        'longitude' => null,
        'deskripsi' => $description,
        'foto_url' => null,
    ];
    if (isset($input['kolong_id']) && $input['kolong_id'] !== '') {
        if (!is_numeric($input['kolong_id']) || (int) $input['kolong_id'] < 1) {
            respond(['error' => 'Kolong yang dipilih tidak valid.'], 422);
        }
        $normalized['kolong_id'] = (int) $input['kolong_id'];
    }
    foreach (['latitude', 'longitude'] as $coordinate) {
        if (isset($input[$coordinate]) && $input[$coordinate] !== '') {
            if (!is_numeric($input[$coordinate]) || !is_finite((float) $input[$coordinate])) {
                respond(['error' => 'Koordinat harus berupa angka yang valid.'], 422);
            }
            $number = (float) $input[$coordinate];
            $maximum = $coordinate === 'latitude' ? 90 : 180;
            if ($number < -$maximum || $number > $maximum) {
                respond(['error' => 'Koordinat berada di luar rentang yang valid.'], 422);
            }
            $normalized[$coordinate] = $number;
        }
    }
    if (($normalized['latitude'] === null) !== ($normalized['longitude'] === null)) {
        respond(['error' => 'Latitude dan longitude harus diisi bersama.'], 422);
    }
    if (!empty($input['foto_url'])) {
        $photo = (string) $input['foto_url'];
        $ownedUploads = $_SESSION['report_photo_uploads'] ?? [];
        if (!preg_match('#^uploads/reports/[a-f0-9]{32}\.(jpg|png|webp)$#', $photo)
            || !isset($ownedUploads[$photo])) {
            respond(['error' => 'Foto harus diunggah melalui formulir laporan ini.'], 422);
        }
        $normalized['foto_url'] = $photo;
    }
    return $normalized;
}

function notifyUser(PDO $pdo, int $userId, string $title, string $message, ?int $reportId = null, ?int $informationId = null): void
{
    $statement = $pdo->prepare(
        'INSERT INTO notifications (user_id, judul, pesan, laporan_id, informasi_id) VALUES (?, ?, ?, ?, ?)',
    );
    $statement->execute([$userId, $title, $message, $reportId, $informationId]);
}

function publishInformation(PDO $pdo, int $informationId, string $title, string $message): void
{
    $statement = $pdo->prepare(
        'INSERT INTO notifications (user_id, judul, pesan, informasi_id) '
        . 'SELECT id, ?, ?, ? FROM users WHERE peran = ?',
    );
    $statement->execute([$title, $message, $informationId, 'masyarakat']);
}

function handleCommunity(PDO $pdo, string $resource, string $method): never
{
    if ($resource === 'public_dashboard' && $method === 'GET') {
        $riskRows = $pdo->query(
            "SELECT CASE WHEN TRIM(COALESCE(risiko, '')) IN ('Rendah', 'Sedang', 'Tinggi') "
            . "THEN TRIM(risiko) ELSE 'Belum dinilai' END AS risiko, COUNT(*) AS total "
            . 'FROM kolong GROUP BY CASE WHEN TRIM(COALESCE(risiko, \'\')) IN (\'Rendah\', \'Sedang\', \'Tinggi\') '
            . "THEN TRIM(risiko) ELSE 'Belum dinilai' END",
        )->fetchAll();
        $risk = ['Rendah' => 0, 'Sedang' => 0, 'Tinggi' => 0, 'Belum dinilai' => 0];
        foreach ($riskRows as $row) {
            $risk[$row['risiko']] = (int) $row['total'];
        }
        $information = $pdo->query(
            'SELECT id, judul, isi, tingkat, published_at FROM informasi_keselamatan '
            . 'WHERE is_published = 1 ORDER BY published_at DESC, id DESC LIMIT 5',
        )->fetchAll();
        $highRisk = $pdo->query(
            "SELECT id, nama, kabupaten, kecamatan, kondisi, risiko FROM kolong "
            . "WHERE TRIM(risiko) = 'Tinggi' ORDER BY nama LIMIT 5",
        )->fetchAll();
        respond([
            'summary' => [
                'kolong' => (int) $pdo->query('SELECT COUNT(*) FROM kolong')->fetchColumn(),
                'laporan_terverifikasi' => (int) $pdo->query(
                    'SELECT COUNT(*) FROM laporan_keselamatan WHERE terverifikasi = 1',
                )->fetchColumn(),
            ],
            'risk' => $risk,
            'high_risk' => $highRisk,
            'information' => $information,
        ]);
    }

    if ($resource === 'public_kolong' && $method === 'GET') {
        $search = trim((string) ($_GET['search'] ?? ''));
        $region = trim((string) ($_GET['kabupaten'] ?? ''));
        $risk = trim((string) ($_GET['risiko'] ?? ''));
        if (strlen($search) > 160 || strlen($region) > 100) {
            respond(['error' => 'Parameter pencarian melebihi batas.'], 422);
        }
        if ($risk !== '' && !in_array($risk, ['Rendah', 'Sedang', 'Tinggi', 'Belum dinilai'], true)) {
            respond(['error' => 'Filter risiko tidak valid.'], 422);
        }
        $conditions = [];
        $parameters = [];
        if ($search !== '') {
            $conditions[] = '(nama LIKE ? OR kabupaten LIKE ? OR kecamatan LIKE ?)';
            $pattern = '%' . $search . '%';
            array_push($parameters, $pattern, $pattern, $pattern);
        }
        if ($region !== '') {
            $conditions[] = 'kabupaten = ?';
            $parameters[] = $region;
        }
        if ($risk !== '') {
            $conditions[] = "CASE WHEN TRIM(COALESCE(risiko, '')) IN ('Rendah', 'Sedang', 'Tinggi') "
                . "THEN TRIM(risiko) ELSE 'Belum dinilai' END = ?";
            $parameters[] = $risk;
        }
        $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
        $statement = $pdo->prepare(
            'SELECT id, nama, kabupaten, kecamatan, latitude, longitude, kondisi, '
            . "CASE WHEN TRIM(COALESCE(risiko, '')) IN ('Rendah', 'Sedang', 'Tinggi') "
            . "THEN TRIM(risiko) ELSE 'Belum dinilai' END AS risiko, deskripsi, foto_url "
            . 'FROM kolong' . $where . ' ORDER BY nama, id LIMIT 10000',
        );
        $statement->execute($parameters);
        respond(['data' => $statement->fetchAll()]);
    }

    if ($resource === 'public_safety' && $method === 'GET') {
        $riskRows = $pdo->query(
            "SELECT TRIM(risiko) AS risiko, COUNT(*) AS total FROM kolong "
            . "WHERE TRIM(risiko) IN ('Rendah', 'Sedang', 'Tinggi') GROUP BY TRIM(risiko)",
        )->fetchAll();
        $risk = ['Rendah' => 0, 'Sedang' => 0, 'Tinggi' => 0, 'Belum dinilai' => 0];
        foreach ($riskRows as $row) {
            $risk[$row['risiko']] = (int) $row['total'];
        }
        $risk['Belum dinilai'] = (int) $pdo->query(
            "SELECT COUNT(*) FROM kolong WHERE TRIM(COALESCE(risiko, '')) NOT IN ('Rendah', 'Sedang', 'Tinggi')",
        )->fetchColumn();
        $information = $pdo->query(
            'SELECT id, judul, isi, tingkat, published_at FROM informasi_keselamatan '
            . 'WHERE is_published = 1 ORDER BY published_at DESC, id DESC',
        )->fetchAll();
        $verifiedReports = $pdo->query(
            'SELECT id, judul, jenis_kejadian, tanggal_laporan, lokasi_kejadian, deskripsi, '
            . 'tanggapan_admin FROM laporan_keselamatan WHERE terverifikasi = 1 '
            . 'ORDER BY updated_at DESC LIMIT 50',
        )->fetchAll();
        respond(['risk' => $risk, 'information' => $information, 'verified_reports' => $verifiedReports]);
    }

    if ($resource === 'public_potentials' && $method === 'GET') {
        $statement = $pdo->query(
            'SELECT p.id, p.nama, p.jenis, p.status, p.deskripsi, k.nama AS kolong_nama, '
            . 'k.kabupaten, k.kecamatan FROM potensi_pemanfaatan p '
            . 'LEFT JOIN kolong k ON k.id = p.kolong_id WHERE p.is_published = 1 ORDER BY p.created_at DESC',
        );
        respond(['data' => $statement->fetchAll()]);
    }

    if ($resource === 'my_reports') {
        $user = requireRole('masyarakat');
        $userId = (int) $user['id'];
        if ($method === 'GET') {
            $statement = $pdo->prepare(
                'SELECT r.id, r.kolong_id, r.judul, r.jenis_kejadian, r.tanggal_laporan, '
                . 'r.tanggal_kejadian, r.lokasi_kejadian, r.latitude, r.longitude, r.status, '
                . 'r.deskripsi, r.foto_url, r.terverifikasi, r.tanggapan_admin, r.created_at, '
                . 'r.updated_at, k.nama AS kolong_nama FROM laporan_keselamatan r '
                . 'LEFT JOIN kolong k ON k.id = r.kolong_id WHERE r.user_id = ? ORDER BY r.created_at DESC',
            );
            $statement->execute([$userId]);
            respond(['data' => $statement->fetchAll()]);
        }
        if ($method === 'POST') {
            requireCsrf();
            $input = communityReportPayload(readInput());
            if ($input['kolong_id'] !== null) {
                $check = $pdo->prepare('SELECT id FROM kolong WHERE id = ?');
                $check->execute([$input['kolong_id']]);
                if (!$check->fetchColumn()) {
                    respond(['error' => 'Kolong yang dipilih tidak ditemukan.'], 422);
                }
            }
            $pdo->beginTransaction();
            try {
                $statement = $pdo->prepare(
                    'INSERT INTO laporan_keselamatan '
                    . '(kolong_id, user_id, judul, jenis_kejadian, nama_pelapor, kontak_pelapor, '
                    . 'tanggal_laporan, tanggal_kejadian, lokasi_kejadian, latitude, longitude, '
                    . 'status, deskripsi, foto_url, terverifikasi) '
                    . 'VALUES (?, ?, ?, ?, ?, ?, CURRENT_DATE(), ?, ?, ?, ?, ?, ?, ?, 0)',
                );
                $statement->execute([
                    $input['kolong_id'],
                    $userId,
                    $input['judul'],
                    $input['jenis_kejadian'],
                    $user['nama'],
                    $user['nomor_telepon'],
                    $input['tanggal_kejadian'],
                    $input['lokasi_kejadian'],
                    $input['latitude'],
                    $input['longitude'],
                    'Menunggu',
                    $input['deskripsi'],
                    $input['foto_url'],
                ]);
                $reportId = (int) $pdo->lastInsertId();
                notifyUser($pdo, $userId, 'Laporan diterima', 'Laporan Anda sudah diterima dan menunggu verifikasi administrator.', $reportId);
                $pdo->commit();
                if ($input['foto_url'] !== null) {
                    unset($_SESSION['report_photo_uploads'][$input['foto_url']]);
                }
                respond(['message' => 'Laporan berhasil dikirim dan menunggu verifikasi.', 'id' => $reportId], 201);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
        }
        header('Allow: GET, POST, OPTIONS');
        respond(['error' => 'Metode HTTP tidak diizinkan.'], 405);
    }

    if ($resource === 'upload_report_photo' && $method === 'POST') {
        requireRole('masyarakat');
        requireCsrf();
        $upload = $_FILES['foto'] ?? null;
        if (!is_array($upload) || ($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            respond(['error' => 'Pilih foto dokumentasi yang valid.'], 422);
        }
        if (($upload['size'] ?? 0) < 1 || $upload['size'] > 5 * 1024 * 1024) {
            respond(['error' => 'Ukuran foto maksimal 5 MB.'], 422);
        }
        if (!is_uploaded_file($upload['tmp_name'] ?? '')) {
            respond(['error' => 'Berkas unggahan tidak valid.'], 422);
        }
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($upload['tmp_name']);
        $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
        if (!isset($extensions[$mime])) {
            respond(['error' => 'Format foto yang didukung adalah JPG, PNG, atau WebP.'], 422);
        }
        $directory = __DIR__ . '/uploads/reports';
        if (!is_dir($directory) && !mkdir($directory, 0750, true) && !is_dir($directory)) {
            error_log('Smart-Kolong upload error: unable to create report photo directory.');
            respond(['error' => 'Penyimpanan foto sedang tidak tersedia.'], 500);
        }
        $relativePath = 'uploads/reports/' . bin2hex(random_bytes(16)) . '.' . $extensions[$mime];
        if (!move_uploaded_file($upload['tmp_name'], __DIR__ . '/' . $relativePath)) {
            error_log('Smart-Kolong upload error: unable to move report photo.');
            respond(['error' => 'Foto gagal disimpan. Coba kembali.'], 500);
        }
        $_SESSION['report_photo_uploads'][$relativePath] = time();
        respond(['foto_url' => $relativePath], 201);
    }

    if ($resource === 'profile') {
        $user = requireRole('admin', 'masyarakat');
        if ($method === 'GET') {
            respond(['user' => $user, 'csrf_token' => csrfToken()]);
        }
        if ($method !== 'PUT') {
            header('Allow: GET, PUT, OPTIONS');
            respond(['error' => 'Metode HTTP tidak diizinkan.'], 405);
        }
        requireCsrf();
        $input = readInput();
        $action = (string) ($_GET['action'] ?? 'update');
        if ($action === 'password') {
            $currentPassword = $input['current_password'] ?? null;
            $newPassword = $input['new_password'] ?? null;
            if (!is_string($currentPassword) || !is_string($newPassword)
                || strlen($newPassword) < 12 || strlen($newPassword) > 200) {
                respond(['error' => 'Password baru wajib berisi 12–200 karakter.'], 422);
            }
            $query = $pdo->prepare('SELECT password_hash FROM users WHERE id = ?');
            $query->execute([$user['id']]);
            $hash = $query->fetchColumn();
            if (!$hash || !password_verify($currentPassword, (string) $hash)) {
                respond(['error' => 'Password saat ini tidak sesuai.'], 422);
            }
            $update = $pdo->prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
            $update->execute([password_hash($newPassword, PASSWORD_DEFAULT), $user['id']]);
            session_regenerate_id(true);
            respond(['message' => 'Password berhasil diperbarui.']);
        }
        if (array_diff(array_keys($input), ['nama', 'username', 'email', 'nomor_telepon'])) {
            respond(['error' => 'Profil berisi kolom yang tidak diizinkan.'], 422);
        }
        $name = trim((string) ($input['nama'] ?? ''));
        $username = strtolower(trim((string) ($input['username'] ?? '')));
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $phone = trim((string) ($input['nomor_telepon'] ?? ''));
        if ($name === '' || strlen($name) > 120 || !preg_match('/^[a-z0-9._-]{3,80}$/', $username)
            || strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($phone) > 40) {
            respond(['error' => 'Nama, username, email, atau nomor telepon tidak valid.'], 422);
        }
        $statement = $pdo->prepare(
            'UPDATE users SET nama = ?, username = ?, email = ?, nomor_telepon = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        );
        $statement->execute([$name, $username, $email, $phone !== '' ? $phone : null, $user['id']]);
        $_SESSION['user'] = [
            ...$user,
            'nama' => $name,
            'username' => $username,
            'email' => $email,
            'nomor_telepon' => $phone !== '' ? $phone : null,
        ];
        respond(['message' => 'Profil berhasil diperbarui.', 'user' => $_SESSION['user']]);
    }

    if ($resource === 'notifications') {
        $user = requireRole('masyarakat');
        $userId = (int) $user['id'];
        if ($method === 'GET') {
            $statement = $pdo->prepare(
                'SELECT id, judul, pesan, laporan_id, informasi_id, read_at, created_at '
                . 'FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
            );
            $statement->execute([$userId]);
            $unread = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL');
            $unread->execute([$userId]);
            respond(['data' => $statement->fetchAll(), 'unread' => (int) $unread->fetchColumn()]);
        }
        if ($method === 'PUT') {
            requireCsrf();
            $input = readInput();
            if (($input['all'] ?? false) === true && count($input) === 1) {
                $statement = $pdo->prepare(
                    'UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND read_at IS NULL',
                );
                $statement->execute([$userId]);
                respond(['message' => 'Semua notifikasi telah ditandai dibaca.']);
            }
            if (!isset($input['id']) || !ctype_digit((string) $input['id'])) {
                respond(['error' => 'ID notifikasi tidak valid.'], 422);
            }
            $statement = $pdo->prepare(
                'UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?',
            );
            $statement->execute([(int) $input['id'], $userId]);
            respond(['message' => 'Notifikasi telah ditandai dibaca.']);
        }
        header('Allow: GET, PUT, OPTIONS');
        respond(['error' => 'Metode HTTP tidak diizinkan.'], 405);
    }

    if ($resource === 'admin_users' && $method === 'GET') {
        requireRole('admin');
        $total = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE peran = 'masyarakat'")->fetchColumn();
        $rows = $pdo->query(
            "SELECT id, nama, username, email, nomor_telepon, created_at FROM users "
            . "WHERE peran = 'masyarakat' ORDER BY created_at DESC",
        )->fetchAll();
        respond(['total' => $total, 'data' => $rows]);
    }

    if ($resource === 'admin_review' && $method === 'PUT') {
        $admin = requireRole('admin');
        requireCsrf();
        $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
        if (!$id || $id < 1) {
            respond(['error' => 'ID laporan tidak valid.'], 400);
        }
        $input = readInput();
        if (array_diff(array_keys($input), ['status', 'terverifikasi', 'tanggapan_admin'])) {
            respond(['error' => 'Pembaruan laporan berisi kolom yang tidak diizinkan.'], 422);
        }
        $status = trim((string) ($input['status'] ?? ''));
        $response = trim((string) ($input['tanggapan_admin'] ?? ''));
        $verified = filter_var($input['terverifikasi'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if (!in_array($status, ['Menunggu', 'Diproses', 'Selesai'], true)
            || $verified === null || strlen($response) > 8000) {
            respond(['error' => 'Status, verifikasi, atau tanggapan laporan tidak valid.'], 422);
        }
        $pdo->beginTransaction();
        try {
            $query = $pdo->prepare('SELECT user_id FROM laporan_keselamatan WHERE id = ? FOR UPDATE');
            $query->execute([$id]);
            $ownerId = $query->fetchColumn();
            if ($ownerId === false) {
                $pdo->rollBack();
                respond(['error' => 'Laporan tidak ditemukan.'], 404);
            }
            $update = $pdo->prepare(
                'UPDATE laporan_keselamatan SET status = ?, terverifikasi = ?, tanggapan_admin = ?, '
                . 'ditinjau_oleh = ?, ditinjau_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            );
            $update->execute([$status, (int) $verified, $response !== '' ? $response : null, $admin['id'], $id]);
            if ($ownerId !== null) {
                $parts = [];
                if ($status === 'Diproses') $parts[] = 'Laporan Anda mulai diproses.';
                if ($status === 'Selesai') $parts[] = 'Laporan Anda selesai ditinjau.';
                if ($response !== '') $parts[] = 'Administrator memberikan tanggapan.';
                if ($verified) $parts[] = 'Informasi laporan telah diverifikasi administrator.';
                if ($parts) {
                    notifyUser($pdo, (int) $ownerId, 'Pembaruan laporan keselamatan', implode(' ', $parts), (int) $id);
                }
            }
            $pdo->commit();
            respond(['message' => 'Laporan berhasil ditinjau.']);
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $error;
        }
    }

    if ($resource === 'info') {
        $admin = requireRole('admin');
        if ($method === 'GET') {
            $rows = $pdo->query(
                'SELECT id, judul, isi, tingkat, is_published, dibuat_oleh, published_at, created_at, updated_at '
                . 'FROM informasi_keselamatan ORDER BY updated_at DESC',
            )->fetchAll();
            respond(['data' => $rows]);
        }
        if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) {
            header('Allow: GET, POST, PUT, DELETE, OPTIONS');
            respond(['error' => 'Metode HTTP tidak diizinkan.'], 405);
        }
        requireCsrf();
        $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
        if ($method === 'DELETE') {
            if (!$id || $id < 1) respond(['error' => 'ID informasi tidak valid.'], 400);
            $statement = $pdo->prepare('DELETE FROM informasi_keselamatan WHERE id = ?');
            $statement->execute([$id]);
            if ($statement->rowCount() === 0) respond(['error' => 'Informasi tidak ditemukan.'], 404);
            respond(['message' => 'Informasi keselamatan berhasil dihapus.']);
        }
        if ($method === 'PUT' && (!$id || $id < 1)) {
            respond(['error' => 'ID informasi tidak valid.'], 400);
        }
        $input = readInput();
        if (array_diff(array_keys($input), ['judul', 'isi', 'tingkat', 'is_published'])) {
            respond(['error' => 'Informasi berisi kolom yang tidak diizinkan.'], 422);
        }
        $title = trim((string) ($input['judul'] ?? ''));
        $body = trim((string) ($input['isi'] ?? ''));
        $level = trim((string) ($input['tingkat'] ?? 'Informasi'));
        $published = filter_var($input['is_published'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($title === '' || strlen($title) > 180 || $body === '' || strlen($body) > 20000
            || !in_array($level, ['Informasi', 'Peringatan', 'Darurat'], true) || $published === null) {
            respond(['error' => 'Judul, isi, tingkat, atau status publikasi tidak valid.'], 422);
        }
        if ($method === 'POST') {
            $statement = $pdo->prepare(
                'INSERT INTO informasi_keselamatan (judul, isi, tingkat, is_published, dibuat_oleh, published_at) '
                . 'VALUES (?, ?, ?, ?, ?, IF(? = 1, CURRENT_TIMESTAMP, NULL))',
            );
            $statement->execute([$title, $body, $level, (int) $published, $admin['id'], (int) $published]);
            $informationId = (int) $pdo->lastInsertId();
        } else {
            $statement = $pdo->prepare(
                'UPDATE informasi_keselamatan SET judul = ?, isi = ?, tingkat = ?, is_published = ?, '
                . 'published_at = IF(? = 1, COALESCE(published_at, CURRENT_TIMESTAMP), NULL), '
                . 'updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            );
            $statement->execute([$title, $body, $level, (int) $published, (int) $published, $id]);
            if ($statement->rowCount() === 0) {
                $check = $pdo->prepare('SELECT id FROM informasi_keselamatan WHERE id = ?');
                $check->execute([$id]);
                if (!$check->fetchColumn()) respond(['error' => 'Informasi tidak ditemukan.'], 404);
            }
            $informationId = (int) $id;
        }
        if ($published) {
            publishInformation($pdo, $informationId, $title, 'Informasi keselamatan baru: ' . $title);
        }
        respond([
            'message' => $method === 'POST' ? 'Informasi berhasil dibuat.' : 'Informasi berhasil diperbarui.',
            'id' => $informationId,
        ], $method === 'POST' ? 201 : 200);
    }

    header('Allow: GET, POST, PUT, DELETE, OPTIONS');
    respond(['error' => 'Resource komunitas tidak ditemukan atau metode tidak diizinkan.'], 404);
}
