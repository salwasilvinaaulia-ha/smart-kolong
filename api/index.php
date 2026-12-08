<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/community.php';

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (preg_match('/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/', $origin)) {
    header("Access-Control-Allow-Origin: {$origin}");
    header('Access-Control-Allow-Credentials: true');
    header('Vary: Origin');
}
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');

$resource = (string) ($_GET['resource'] ?? 'health');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

session_name('smart_kolong_session');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

function respond(array $payload, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function readInput(): array
{
    $input = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($input)) {
        respond(['error' => 'Request harus berupa JSON yang valid.'], 400);
    }
    return $input;
}

function cleanInput(array $input, string $resource): array
{
    $allowed = [
        'kolong' => ['nama', 'kabupaten', 'kecamatan', 'desa', 'latitude', 'longitude', 'luas_ha', 'kedalaman_m', 'kondisi', 'risiko', 'deskripsi', 'foto_url'],
        'laporan' => ['judul', 'nama_pelapor', 'kontak_pelapor', 'tanggal_laporan', 'lokasi_kejadian', 'latitude', 'longitude', 'status', 'deskripsi', 'foto_url'],
        'potensi' => ['kolong_id', 'nama', 'jenis', 'status', 'is_published', 'deskripsi'],
        'jalur' => ['kolong_id', 'nama_jalan', 'jenis_jalan', 'kondisi', 'latitude', 'longitude', 'keterangan'],
    ];
    $required = [
        'kolong' => ['nama', 'kabupaten', 'kecamatan', 'latitude', 'longitude', 'risiko'],
        'laporan' => ['judul', 'tanggal_laporan', 'lokasi_kejadian', 'status', 'deskripsi'],
        'potensi' => ['nama', 'jenis'],
        'jalur' => ['kolong_id', 'nama_jalan'],
    ];
    $fields = $allowed[$resource];
    foreach ($input as $key => $_value) {
        if (!in_array($key, $fields, true)) {
            respond(['error' => "Kolom tidak diizinkan: {$key}."], 422);
        }
    }
    foreach ($required[$resource] as $key) {
        if (!array_key_exists($key, $input) || trim((string) $input[$key]) === '') {
            respond(['error' => "Kolom {$key} wajib diisi."], 422);
        }
    }

    foreach (['latitude', 'longitude', 'luas_ha', 'kedalaman_m', 'kolong_id'] as $key) {
        if (array_key_exists($key, $input) && $input[$key] !== null && $input[$key] !== '') {
            if (!is_numeric($input[$key])) {
                respond(['error' => "Kolom {$key} harus berupa angka."], 422);
            }
            $input[$key] = $key === 'kolong_id' ? (int) $input[$key] : (float) $input[$key];
        } elseif (array_key_exists($key, $input)) {
            $input[$key] = null;
        }
    }
    foreach ($input as $key => $value) {
        $maxLength = $key === 'foto_url' ? 2048 : 20000;
        if (is_string($value) && strlen($value) > $maxLength) {
            respond(['error' => "Kolom {$key} melebihi batas ukuran."], 422);
        }
    }
    if (isset($input['latitude']) && ($input['latitude'] < -90 || $input['latitude'] > 90)) {
        respond(['error' => 'Latitude harus berada di antara -90 dan 90.'], 422);
    }
    if (isset($input['longitude']) && ($input['longitude'] < -180 || $input['longitude'] > 180)) {
        respond(['error' => 'Longitude harus berada di antara -180 dan 180.'], 422);
    }
    if ($resource === 'kolong' && !in_array($input['risiko'] ?? '', ['Rendah', 'Sedang', 'Tinggi', 'Belum dinilai'], true)) {
        respond(['error' => 'Tingkat risiko tidak valid.'], 422);
    }
    if ($resource === 'laporan') {
        if (!in_array($input['status'] ?? '', ['Menunggu', 'Diproses', 'Selesai'], true)) {
            respond(['error' => 'Status laporan tidak valid.'], 422);
        }
        $date = DateTime::createFromFormat('Y-m-d', (string) ($input['tanggal_laporan'] ?? ''));
        if (!$date || $date->format('Y-m-d') !== $input['tanggal_laporan']) {
            respond(['error' => 'Tanggal laporan harus menggunakan format YYYY-MM-DD.'], 422);
        }
    }
    if ($resource === 'potensi') {
        $allowedTypes = [
            'Pariwisata', 'Wisata Alam', 'Perikanan', 'Konservasi', 'Irigasi / kebutuhan air',
            'Edukasi', 'Edukasi Lingkungan', 'Rehabilitasi Lingkungan', 'Ruang Terbuka Hijau',
            'Sumber Daya Air', 'Lainnya',
        ];
        if (!in_array($input['jenis'] ?? '', $allowedTypes, true)) {
            respond(['error' => 'Jenis potensi tidak valid.'], 422);
        }
        $allowedStatuses = ['Perlu Kajian', 'Kajian awal', 'Dalam kajian', 'Layak dikembangkan', 'Tidak layak'];
        if (isset($input['status']) && $input['status'] !== ''
            && !in_array($input['status'], $allowedStatuses, true)) {
            respond(['error' => 'Status potensi tidak valid.'], 422);
        }
        if (array_key_exists('is_published', $input)) {
            $published = filter_var($input['is_published'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($published === null) {
                respond(['error' => 'Status publikasi potensi tidak valid.'], 422);
            }
            $input['is_published'] = (int) $published;
        }
    }
    if ($resource === 'jalur') {
        if (isset($input['jenis_jalan']) && !in_array($input['jenis_jalan'], ['Aspal', 'Beton', 'Tanah', 'Jalan tambang', 'Lainnya'], true)) {
            respond(['error' => 'Jenis jalan tidak valid.'], 422);
        }
        if (isset($input['kondisi']) && !in_array($input['kondisi'], ['Baik', 'Sedang', 'Buruk', 'Tidak diketahui'], true)) {
            respond(['error' => 'Kondisi jalan tidak valid.'], 422);
        }
    }
    foreach (['foto_url'] as $key) {
        if (!empty($input[$key]) && (!filter_var($input[$key], FILTER_VALIDATE_URL) || !in_array(strtolower((string) parse_url($input[$key], PHP_URL_SCHEME)), ['http', 'https'], true))) {
            respond(['error' => "Kolom {$key} harus berupa URL HTTP atau HTTPS yang valid."], 422);
        }
    }
    return $input;
}

function normalizeAccessPoints(mixed $points): array
{
    if (!is_array($points) || count($points) < 2 || count($points) > 2000) {
        respond(['error' => 'Jalur harus memiliki 2 sampai 2000 titik koordinat.'], 422);
    }

    $normalized = [];
    foreach (array_values($points) as $index => $point) {
        if (!is_array($point) || !isset($point['latitude'], $point['longitude'])
            || !is_numeric($point['latitude']) || !is_numeric($point['longitude'])) {
            respond(['error' => 'Setiap titik jalur harus memiliki latitude dan longitude numerik.'], 422);
        }
        $latitude = (float) $point['latitude'];
        $longitude = (float) $point['longitude'];
        if (!is_finite($latitude) || $latitude < -90 || $latitude > 90
            || !is_finite($longitude) || $longitude < -180 || $longitude > 180) {
            respond(['error' => 'Terdapat koordinat titik jalur di luar rentang yang valid.'], 422);
        }
        $normalized[] = [
            'urutan' => $index + 1,
            'latitude' => $latitude,
            'longitude' => $longitude,
        ];
    }
    return $normalized;
}

function attachAccessPoints(PDO $pdo, array $routes): array
{
    foreach ($routes as &$route) {
        $route['points'] = [];
    }
    unset($route);
    if (!$routes) {
        return $routes;
    }

    $routeIndexes = [];
    $routeIds = [];
    foreach ($routes as $index => $route) {
        $routeId = (int) $route['id'];
        $routeIds[] = $routeId;
        $routeIndexes[$routeId] = $index;
    }
    $placeholders = implode(', ', array_fill(0, count($routeIds), '?'));
    $statement = $pdo->prepare(
        'SELECT jalur_akses_id, urutan, latitude, longitude FROM jalur_akses_titik '
        . "WHERE jalur_akses_id IN ({$placeholders}) ORDER BY jalur_akses_id, urutan",
    );
    $statement->execute($routeIds);
    foreach ($statement->fetchAll() as $point) {
        $routeIndex = $routeIndexes[(int) $point['jalur_akses_id']];
        $routes[$routeIndex]['points'][] = [
            'urutan' => (int) $point['urutan'],
            'latitude' => (float) $point['latitude'],
            'longitude' => (float) $point['longitude'],
        ];
    }
    return $routes;
}

function insertAccessPoints(PDO $pdo, int $routeId, array $points): void
{
    $statement = $pdo->prepare(
        'INSERT INTO jalur_akses_titik (jalur_akses_id, urutan, latitude, longitude) VALUES (?, ?, ?, ?)',
    );
    foreach ($points as $point) {
        $statement->execute([
            $routeId,
            $point['urutan'],
            $point['latitude'],
            $point['longitude'],
        ]);
    }
}

function apiFailurePayload(Throwable $error, string $message): array
{
    $host = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    $remoteAddress = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $isLocalRequest = in_array($remoteAddress, ['127.0.0.1', '::1'], true)
        && preg_match('/^(localhost|127\.0\.0\.1)(:\d+)?$/', $host) === 1;
    if ($isLocalRequest && getenv('SMART_KOLONG_DEBUG') === '1') {
        return ['error' => $message, 'debug' => $error->getMessage()];
    }
    return ['error' => $message];
}

try {
    $pdo = database();

    if ($resource === 'health' && $method === 'GET') {
        $requiredTables = ['users', 'kolong', 'laporan_keselamatan', 'potensi_pemanfaatan', 'jalur_akses', 'jalur_akses_titik', 'kolong_statistik_referensi', 'informasi_keselamatan', 'notifications'];
        $placeholders = implode(', ', array_fill(0, count($requiredTables), '?'));
        $statement = $pdo->prepare(
            "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ({$placeholders})",
        );
        $statement->execute($requiredTables);
        $existingTables = $statement->fetchAll(PDO::FETCH_COLUMN);
        $missingTables = array_values(array_diff($requiredTables, $existingTables));
        respond([
            'status' => 'ok',
            'database' => 'smart_kolong',
            'connected' => true,
            'schema_ready' => count($missingTables) === 0,
            'missing_tables' => $missingTables,
        ]);
    }

    if ($resource === 'auth') {
        handleAuth($pdo, (string) ($_GET['action'] ?? 'current'), $method);
    }

    $communityResources = [
        'public_dashboard', 'public_kolong', 'public_safety', 'public_potentials',
        'my_reports', 'upload_report_photo', 'profile', 'notifications',
        'admin_users', 'admin_review', 'info',
    ];
    if (in_array($resource, $communityResources, true)) {
        handleCommunity($pdo, $resource, $method);
    }

    if (in_array($resource, ['dashboard', 'kolong', 'laporan', 'potensi', 'jalur'], true)) {
        requireRole('admin');
    }

    if ($resource === 'dashboard' && $method === 'GET') {
        $summary = [
            'kolong' => (int) $pdo->query('SELECT COUNT(*) FROM kolong')->fetchColumn(),
            'kolong_berpotensi' => (int) $pdo->query('SELECT COUNT(*) FROM kolong WHERE potensi = 1')->fetchColumn(),
            'risiko_tinggi' => (int) $pdo->query("SELECT COUNT(*) FROM kolong WHERE risiko = 'Tinggi'")->fetchColumn(),
            'laporan' => (int) $pdo->query('SELECT COUNT(*) FROM laporan_keselamatan')->fetchColumn(),
            'potensi' => (int) $pdo->query('SELECT COUNT(*) FROM potensi_pemanfaatan')->fetchColumn(),
            'pengguna_masyarakat' => (int) $pdo->query("SELECT COUNT(*) FROM users WHERE peran = 'masyarakat'")->fetchColumn(),
        ];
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
        $regions = $pdo->query('SELECT kabupaten, COUNT(*) AS total FROM kolong GROUP BY kabupaten ORDER BY kabupaten')->fetchAll();
        $statisticalReferences = $pdo->query(
            'SELECT kabupaten, kecamatan, indikator, jumlah, tahun_data, sumber_data, tingkat_verifikasi, catatan '
            . 'FROM kolong_statistik_referensi ORDER BY kabupaten, indikator',
        )->fetchAll();
        $latestReports = $pdo->query('SELECT id, judul, lokasi_kejadian, tanggal_laporan, status FROM laporan_keselamatan ORDER BY created_at DESC LIMIT 5')->fetchAll();
        $latestPotentials = $pdo->query('SELECT p.id, p.nama, p.jenis, p.status, k.nama AS kolong_nama FROM potensi_pemanfaatan p LEFT JOIN kolong k ON k.id = p.kolong_id ORDER BY p.created_at DESC LIMIT 5')->fetchAll();
        respond([
            'summary' => $summary,
            'risk' => $risk,
            'regions' => $regions,
            'statistical_references' => $statisticalReferences,
            'latest_reports' => $latestReports,
            'latest_potentials' => $latestPotentials,
        ]);
    }

    $resources = [
        'kolong' => ['table' => 'kolong', 'select' => 'SELECT * FROM kolong', 'order' => 'created_at DESC'],
        'laporan' => ['table' => 'laporan_keselamatan', 'select' => 'SELECT * FROM laporan_keselamatan', 'order' => 'created_at DESC'],
        'potensi' => ['table' => 'potensi_pemanfaatan', 'select' => 'SELECT p.*, k.nama AS kolong_nama FROM potensi_pemanfaatan p LEFT JOIN kolong k ON k.id = p.kolong_id', 'order' => 'p.created_at DESC'],
        'jalur' => ['table' => 'jalur_akses', 'select' => 'SELECT a.*, k.nama AS kolong_nama FROM jalur_akses a LEFT JOIN kolong k ON k.id = a.kolong_id', 'order' => 'a.created_at DESC'],
    ];
    if (!isset($resources[$resource])) {
        respond(['error' => 'Resource API tidak ditemukan.'], 404);
    }
    $config = $resources[$resource];
    $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);

    if ($method === 'GET') {
        if (isset($_GET['id'])) {
            if (!$id || $id < 1) {
                respond(['error' => 'ID tidak valid.'], 400);
            }
            $statement = $pdo->prepare($config['select'] . ' WHERE ' . ($resource === 'potensi' ? 'p.id' : ($resource === 'jalur' ? 'a.id' : 'id')) . ' = ?');
            $statement->execute([$id]);
            $row = $statement->fetch();
            if (!$row) {
                respond(['error' => 'Data tidak ditemukan.'], 404);
            }
            if ($resource === 'jalur') {
                $row = attachAccessPoints($pdo, [$row])[0];
            }
            respond(['data' => $row]);
        }
        if ($resource === 'kolong') {
            $searchInput = $_GET['search'] ?? '';
            $regionInput = $_GET['kabupaten'] ?? '';
            $subdistrictInput = $_GET['kecamatan'] ?? '';
            $riskInput = $_GET['risiko'] ?? '';
            if (!is_string($searchInput) || !is_string($regionInput)
                || !is_string($subdistrictInput) || !is_string($riskInput)) {
                respond(['error' => 'Parameter pencarian dan filter harus berupa teks.'], 422);
            }
            $search = trim($searchInput);
            $region = trim($regionInput);
            $subdistrict = trim($subdistrictInput);
            $riskFilter = trim($riskInput);
            if (strlen($search) > 160 || strlen($region) > 100 || strlen($subdistrict) > 120) {
                respond(['error' => 'Panjang parameter pencarian, kabupaten, atau kecamatan melebihi batas.'], 422);
            }
            if ($riskFilter !== '' && !in_array($riskFilter, ['Rendah', 'Sedang', 'Tinggi', 'Belum dinilai'], true)) {
                respond(['error' => 'Filter risiko tidak valid.'], 422);
            }

            $limit = 10000;
            if (isset($_GET['limit'])) {
                if (!is_string($_GET['limit']) || !ctype_digit($_GET['limit'])) {
                    respond(['error' => 'Parameter limit harus berupa bilangan bulat.'], 422);
                }
                $limit = (int) $_GET['limit'];
                if ($limit < 1 || $limit > 10000) {
                    respond(['error' => 'Parameter limit harus berada di antara 1 dan 10000.'], 422);
                }
            }
            $offset = 0;
            if (isset($_GET['offset'])) {
                if (!is_string($_GET['offset']) || !ctype_digit($_GET['offset'])) {
                    respond(['error' => 'Parameter offset harus berupa bilangan bulat positif atau nol.'], 422);
                }
                $offset = (int) $_GET['offset'];
                if ($offset > 2147483647) {
                    respond(['error' => 'Parameter offset terlalu besar.'], 422);
                }
            }

            $conditions = [];
            $parameters = [];
            if ($search !== '') {
                $conditions[] = '(nama LIKE ? OR kabupaten LIKE ? OR kecamatan LIKE ? OR desa LIKE ?)';
                $pattern = '%' . $search . '%';
                array_push($parameters, $pattern, $pattern, $pattern, $pattern);
            }
            if ($region !== '') {
                $conditions[] = 'kabupaten = ?';
                $parameters[] = $region;
            }
            if ($subdistrict !== '') {
                $conditions[] = 'kecamatan = ?';
                $parameters[] = $subdistrict;
            }
            if ($riskFilter !== '') {
                $conditions[] = 'risiko = ?';
                $parameters[] = $riskFilter;
            }
            $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
            $countStatement = $pdo->prepare('SELECT COUNT(*) FROM kolong' . $where);
            $countStatement->execute($parameters);
            $total = (int) $countStatement->fetchColumn();

            $columns = implode(', ', [
                'id', 'nama', 'kabupaten', 'kecamatan', 'desa', 'latitude', 'longitude',
                'luas_ha', 'kedalaman_m', 'kondisi', 'risiko', 'deskripsi', 'foto_url',
                'kode_sumber', 'jenis_kolong', 'potensi', 'luas_sumber_m2', 'keliling_m',
                'estimasi_volume_m3', 'estimasi_volume_efektif_m3', 'potensi_debit_l_detik',
                'potensi_pelayanan_sr', 'potensi_pelayanan_jiwa', 'skala_genangan',
                'sumber_data', 'tahun_data', 'koordinat_sumber', 'tingkat_verifikasi',
                'kapasitas_air_m3_detik',
            ]);
            $statement = $pdo->prepare(
                'SELECT ' . $columns . ' FROM kolong' . $where . ' ORDER BY nama ASC, id ASC LIMIT ? OFFSET ?',
            );
            foreach ($parameters as $index => $value) {
                $statement->bindValue($index + 1, $value, PDO::PARAM_STR);
            }
            $statement->bindValue(count($parameters) + 1, $limit, PDO::PARAM_INT);
            $statement->bindValue(count($parameters) + 2, $offset, PDO::PARAM_INT);
            $statement->execute();
            $rows = $statement->fetchAll();
            respond([
                'data' => $rows,
                'meta' => [
                    'total' => $total,
                    'returned' => count($rows),
                    'limit' => $limit,
                    'offset' => $offset,
                    'has_more' => $offset + count($rows) < $total,
                    'filters' => [
                        'search' => $search,
                        'kabupaten' => $region,
                        'kecamatan' => $subdistrict,
                        'risiko' => $riskFilter,
                    ],
                ],
            ]);
        }
        $rows = $pdo->query($config['select'] . ' ORDER BY ' . $config['order'])->fetchAll();
        if ($resource === 'jalur') {
            $rows = attachAccessPoints($pdo, $rows);
        }
        respond(['data' => $rows]);
    }

    if (in_array($method, ['POST', 'PUT'], true)) {
        if ($method === 'PUT' && (!$id || $id < 1)) {
            respond(['error' => 'ID untuk pembaruan tidak valid.'], 400);
        }
        $input = readInput();
        $points = null;
        if ($resource === 'jalur') {
            if (array_key_exists('points', $input)) {
                $points = normalizeAccessPoints($input['points']);
                unset($input['points']);
            } elseif ($method === 'POST') {
                respond(['error' => 'Titik jalur wajib digambar sebelum disimpan.'], 422);
            }
        }
        $data = cleanInput($input, $resource);
        if ($resource === 'jalur') {
            if ((int) $data['kolong_id'] < 1) {
                respond(['error' => 'Pilih kolong tujuan yang valid.'], 422);
            }
            $kolongStatement = $pdo->prepare('SELECT id FROM kolong WHERE id = ?');
            $kolongStatement->execute([$data['kolong_id']]);
            if (!$kolongStatement->fetchColumn()) {
                respond(['error' => 'Kolong tujuan tidak ditemukan.'], 422);
            }
            $pdo->beginTransaction();
            try {
                if ($method === 'POST') {
                    $columns = array_keys($data);
                    $placeholders = implode(', ', array_fill(0, count($columns), '?'));
                    $statement = $pdo->prepare(
                        'INSERT INTO jalur_akses (' . implode(', ', $columns) . ") VALUES ({$placeholders})",
                    );
                    $statement->execute(array_values($data));
                    $routeId = (int) $pdo->lastInsertId();
                    insertAccessPoints($pdo, $routeId, $points ?? []);
                    $pdo->commit();
                    respond(['message' => 'Jalur akses berhasil dibuat.', 'id' => $routeId], 201);
                }

                $routeStatement = $pdo->prepare('SELECT id FROM jalur_akses WHERE id = ? FOR UPDATE');
                $routeStatement->execute([$id]);
                if (!$routeStatement->fetchColumn()) {
                    $pdo->rollBack();
                    respond(['error' => 'Data tidak ditemukan.'], 404);
                }
                $assignments = implode(', ', array_map(
                    static fn(string $column): string => "{$column} = ?",
                    array_keys($data),
                ));
                $statement = $pdo->prepare(
                    "UPDATE jalur_akses SET {$assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                );
                $statement->execute([...array_values($data), $id]);
                if ($points !== null) {
                    $pdo->prepare('DELETE FROM jalur_akses_titik WHERE jalur_akses_id = ?')->execute([$id]);
                    insertAccessPoints($pdo, (int) $id, $points);
                }
                $pdo->commit();
                respond(['message' => 'Jalur akses berhasil diperbarui.']);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
        }
        if ($method === 'POST') {
            $columns = array_keys($data);
            $placeholders = implode(', ', array_fill(0, count($columns), '?'));
            $sql = 'INSERT INTO ' . $config['table'] . ' (' . implode(', ', $columns) . ') VALUES (' . $placeholders . ')';
            $statement = $pdo->prepare($sql);
            $statement->execute(array_values($data));
            respond(['message' => 'Data berhasil dibuat.', 'id' => (int) $pdo->lastInsertId()], 201);
        }
        if ($resource === 'laporan') {
            $pdo->beginTransaction();
            try {
                $current = $pdo->prepare(
                    'SELECT user_id, status FROM laporan_keselamatan WHERE id = ? FOR UPDATE',
                );
                $current->execute([$id]);
                $previous = $current->fetch();
                if (!$previous) {
                    $pdo->rollBack();
                    respond(['error' => 'Data tidak ditemukan.'], 404);
                }
                $assignments = implode(', ', array_map(
                    static fn(string $column): string => "{$column} = ?",
                    array_keys($data),
                ));
                $statement = $pdo->prepare(
                    "UPDATE laporan_keselamatan SET {$assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                );
                $statement->execute([...array_values($data), $id]);
                if ($previous['user_id'] !== null && isset($data['status'])
                    && $previous['status'] !== $data['status']) {
                    $message = match ($data['status']) {
                        'Diproses' => 'Laporan Anda mulai diproses oleh administrator.',
                        'Selesai' => 'Laporan Anda selesai ditinjau oleh administrator.',
                        default => 'Status laporan Anda diperbarui menjadi Menunggu.',
                    };
                    notifyUser($pdo, (int) $previous['user_id'], 'Pembaruan laporan keselamatan', $message, (int) $id);
                }
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            respond(['message' => 'Data berhasil diperbarui.']);
        }
        $assignments = implode(', ', array_map(static fn(string $column): string => "{$column} = ?", array_keys($data)));
        $statement = $pdo->prepare('UPDATE ' . $config['table'] . " SET {$assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ?");
        $statement->execute([...array_values($data), $id]);
        if ($statement->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id FROM ' . $config['table'] . ' WHERE id = ?');
            $check->execute([$id]);
            if (!$check->fetch()) {
                respond(['error' => 'Data tidak ditemukan.'], 404);
            }
        }
        respond(['message' => 'Data berhasil diperbarui.']);
    }

    if ($method === 'DELETE') {
        if (!$id || $id < 1) {
            respond(['error' => 'ID untuk penghapusan tidak valid.'], 400);
        }
        $statement = $pdo->prepare('DELETE FROM ' . $config['table'] . ' WHERE id = ?');
        $statement->execute([$id]);
        if ($statement->rowCount() === 0) {
            respond(['error' => 'Data tidak ditemukan.'], 404);
        }
        respond(['message' => 'Data berhasil dihapus.']);
    }

    header('Allow: GET, POST, PUT, DELETE, OPTIONS');
    respond(['error' => 'Metode HTTP tidak diizinkan.'], 405);
} catch (PDOException $error) {
    if (($error->errorInfo[1] ?? null) === 1062) {
        respond(['error' => 'Email atau username sudah digunakan.'], 409);
    }
    error_log('Smart-Kolong database error: ' . $error->getMessage());
    respond(apiFailurePayload(
        $error,
        'Layanan database tidak dapat memproses permintaan. Periksa konfigurasi dan skema database smart_kolong.',
    ), 500);
} catch (Throwable $error) {
    error_log('Smart-Kolong API error: ' . $error->getMessage());
    respond(apiFailurePayload($error, 'Terjadi kesalahan internal pada API.'), 500);
}
