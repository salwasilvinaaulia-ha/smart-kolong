<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';

const OSM_RELATION_ID = 3797243;
const OSM_SOURCE_URL = 'https://www.openstreetmap.org/relation/3797243';
const OSM_OVERPASS_URL = 'https://z.overpass-api.de/api/interpreter';
const OSM_CLASSES = ['primary', 'secondary', 'tertiary', 'residential', 'unclassified'];
const OSM_MAX_NAME_LENGTH = 180;

function fetchOsmRoads(): array
{
    $highwayPattern = implode('|', OSM_CLASSES);
    $query = '[out:json][timeout:180];way(area:3603797243)["highway"~"^('
        . $highwayPattern
        . ')$"]["name"];out tags geom;';
    $endpoint = getenv('SMART_KOLONG_OVERPASS_URL') ?: OSM_OVERPASS_URL;
    if (!filter_var($endpoint, FILTER_VALIDATE_URL) || parse_url($endpoint, PHP_URL_SCHEME) !== 'https') {
        throw new RuntimeException('SMART_KOLONG_OVERPASS_URL harus berupa URL HTTPS yang valid.');
    }
    $url = $endpoint . '?data=' . rawurlencode($query);
    $context = stream_context_create([
        'http' => [
            'method' => 'GET',
            'timeout' => 240,
            'ignore_errors' => true,
            'header' => "User-Agent: Smart-Kolong-local-import/1.0\r\nAccept: application/json\r\n",
        ],
    ]);
    $response = @file_get_contents($url, false, $context);
    $status = $http_response_header[0] ?? 'No HTTP response';
    if ($response === false || !str_contains($status, ' 200 ')) {
        throw new RuntimeException("Overpass tidak mengembalikan data (status: {$status}). Coba lagi nanti; tidak ada perubahan database.");
    }

    try {
        $payload = json_decode($response, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $error) {
        $preview = preg_replace('/\s+/', ' ', $response);
        throw new RuntimeException(
            'Respons Overpass bukan JSON yang valid (' . $error->getMessage() . '): '
            . substr($preview ?: '', 0, 200),
            0,
            $error,
        );
    }
    if (!is_array($payload['elements'] ?? null) || !is_string($payload['osm3s']['timestamp_osm_base'] ?? null)) {
        throw new RuntimeException('Respons Overpass tidak memuat daftar way dan waktu snapshot OSM.');
    }
    return $payload;
}

function normalizeOsmRoads(array $payload): array
{
    $roads = [];
    $seen = [];
    foreach ($payload['elements'] as $element) {
        if (($element['type'] ?? null) !== 'way' || !isset($element['id'], $element['tags']['highway'], $element['tags']['name'])) {
            continue;
        }
        $id = filter_var($element['id'], FILTER_VALIDATE_INT);
        $name = trim((string) $element['tags']['name']);
        $highway = (string) $element['tags']['highway'];
        $geometry = $element['geometry'] ?? null;
        if ($id === false || $id < 1 || isset($seen[$id]) || $name === ''
            || strlen($name) > OSM_MAX_NAME_LENGTH || !in_array($highway, OSM_CLASSES, true)
            || !is_array($geometry) || count($geometry) < 2) {
            continue;
        }

        $points = [];
        foreach ($geometry as $point) {
            if (!isset($point['lat'], $point['lon']) || !is_numeric($point['lat']) || !is_numeric($point['lon'])) {
                throw new RuntimeException("OSM way {$id} berisi koordinat yang tidak valid; impor dibatalkan.");
            }
            $latitude = (float) $point['lat'];
            $longitude = (float) $point['lon'];
            if (!is_finite($latitude) || $latitude < -90 || $latitude > 90
                || !is_finite($longitude) || $longitude < -180 || $longitude > 180) {
                throw new RuntimeException("OSM way {$id} memiliki koordinat di luar rentang; impor dibatalkan.");
            }
            $points[] = [$latitude, $longitude];
        }
        if (count($points) < 2) {
            continue;
        }
        $seen[$id] = true;
        $roads[] = [
            'id' => $id,
            'name' => $name,
            'highway' => $highway,
            'tags' => $element['tags'],
            'points' => $points,
        ];
    }
    if (!$roads) {
        throw new RuntimeException('Tidak ada jalan bernama dengan geometri valid pada cakupan yang diminta.');
    }
    return $roads;
}

function assertOsmSchema(PDO $pdo): void
{
    $statement = $pdo->query(
        "SELECT COLUMN_NAME FROM information_schema.COLUMNS "
        . "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jalur_akses'",
    );
    $columns = $statement->fetchAll(PDO::FETCH_COLUMN);
    $required = ['osm_way_id', 'osm_tags', 'sumber_data', 'tanggal_pengambilan', 'osm_timestamp'];
    $missing = array_values(array_diff($required, $columns));
    if ($missing) {
        throw new RuntimeException(
            'Skema jalur_akses belum memiliki metadata OSM. Terapkan database/migrations/2026_12_add_osm_jalan_metadata.sql terlebih dahulu. Kolom belum ada: '
            . implode(', ', $missing),
        );
    }
    $statement = $pdo->query(
        "SELECT COUNT(*) FROM information_schema.TABLES "
        . "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jalur_akses_titik'",
    );
    if ((int) $statement->fetchColumn() !== 1) {
        throw new RuntimeException('Tabel jalur_akses_titik belum tersedia; terapkan migrasi titik jalur terlebih dahulu.');
    }
}

function importOsmRoads(PDO $pdo, array $roads, string $osmTimestamp, bool $dryRun): int
{
    $snapshot = new DateTimeImmutable($osmTimestamp, new DateTimeZone('UTC'));
    $snapshotValue = $snapshot->format('Y-m-d H:i:s');
    $extractedAt = gmdate('Y-m-d H:i:s');
    $source = 'OpenStreetMap contributors (ODbL); wilayah administratif Kepulauan Bangka Belitung, relation '
        . OSM_RELATION_ID . '; ' . OSM_SOURCE_URL;
    if ($dryRun) {
        return array_sum(array_map(static fn(array $road): int => count($road['points']), $roads));
    }

    $routeStatement = $pdo->prepare(
        'INSERT INTO jalur_akses '
        . '(kolong_id, nama_jalan, jenis_jalan, kondisi, latitude, longitude, keterangan, osm_way_id, osm_tags, sumber_data, tanggal_pengambilan, osm_timestamp) '
        . 'VALUES (NULL, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?) '
        . 'ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), nama_jalan = VALUES(nama_jalan), '
        . 'jenis_jalan = VALUES(jenis_jalan), keterangan = VALUES(keterangan), osm_tags = VALUES(osm_tags), '
        . 'sumber_data = VALUES(sumber_data), tanggal_pengambilan = VALUES(tanggal_pengambilan), '
        . 'osm_timestamp = VALUES(osm_timestamp), updated_at = CURRENT_TIMESTAMP',
    );
    $deletePoints = $pdo->prepare('DELETE FROM jalur_akses_titik WHERE jalur_akses_id = ?');
    $pointStatement = $pdo->prepare(
        'INSERT INTO jalur_akses_titik (jalur_akses_id, urutan, latitude, longitude) VALUES (?, ?, ?, ?)',
    );
    $pointTotal = 0;
    $pdo->beginTransaction();
    try {
        foreach ($roads as $road) {
            $routeStatement->execute([
                $road['name'],
                $road['highway'],
                'Kondisi jalan tidak diverifikasi lapangan. OSM way ' . $road['id'] . '.',
                $road['id'],
                json_encode($road['tags'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                $source,
                $extractedAt,
                $snapshotValue,
            ]);
            $routeId = (int) $pdo->lastInsertId();
            if ($routeId < 1) {
                throw new RuntimeException("ID database tidak tersedia setelah impor OSM way {$road['id']}.");
            }
            $deletePoints->execute([$routeId]);
            foreach ($road['points'] as $index => [$latitude, $longitude]) {
                $pointStatement->execute([$routeId, $index + 1, $latitude, $longitude]);
            }
            $pointTotal += count($road['points']);
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
    return $pointTotal;
}

try {
    $payload = fetchOsmRoads();
    $roads = normalizeOsmRoads($payload);
    $pdo = database();
    assertOsmSchema($pdo);
    $dryRun = in_array('--dry-run', $argv, true);
    $pointCount = importOsmRoads(
        $pdo,
        $roads,
        $payload['osm3s']['timestamp_osm_base'],
        $dryRun,
    );
    echo ($dryRun ? 'Validasi dry-run selesai.' : 'Impor OpenStreetMap selesai tanpa menghapus data lama.') . PHP_EOL;
    echo 'OSM highway classes: ' . implode(', ', OSM_CLASSES) . PHP_EOL;
    echo 'Jalan bernama dengan geometri valid: ' . count($roads) . PHP_EOL;
    echo 'Titik garis: ' . $pointCount . PHP_EOL;
    echo 'Snapshot OSM (UTC): ' . $payload['osm3s']['timestamp_osm_base'] . PHP_EOL;
    echo 'Tanggal pengambilan (UTC): ' . gmdate('Y-m-d H:i:s') . PHP_EOL;
    echo 'Jalan tidak ditautkan otomatis ke kolong; kondisi lapangan tidak diverifikasi.' . PHP_EOL;
} catch (Throwable $error) {
    fwrite(STDERR, 'Impor gagal: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
