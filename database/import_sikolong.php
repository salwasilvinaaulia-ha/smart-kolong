<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';

ini_set('memory_limit', '512M');

const BASE_URL = 'https://dpupr.bangka.go.id/sikolongpaten/';
const DATA_YEAR = 2026;
const SOURCE_DESCRIPTION = 'SIKOLONG PATEN - Dinas PUPR Kabupaten Bangka; interpretasi CSRT 2019-2021, RBI 2021; publikasi 2026. Koordinat marker dihitung dari centroid polygon GeoJSON, bukan titik survei.';

function fetchJson(string $url): array
{
    $context = stream_context_create([
        'http' => [
            'timeout' => 90,
            'user_agent' => 'Smart-Kolong official dataset importer/1.0',
            'follow_location' => 1,
            'max_redirects' => 5,
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ],
    ]);

    $contents = @file_get_contents($url, false, $context);
    if ($contents === false) {
        throw new RuntimeException("Tidak dapat mengunduh sumber resmi: {$url}");
    }

    $statusLine = $http_response_header[0] ?? '';
    if (!preg_match('/\s2\d{2}\s/', $statusLine)) {
        throw new RuntimeException("Sumber resmi tidak merespons HTTP 2xx: {$url} ({$statusLine})");
    }

    try {
        $decoded = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $error) {
        throw new RuntimeException("JSON sumber tidak valid: {$url}", 0, $error);
    }

    if (!is_array($decoded)) {
        throw new RuntimeException("Bentuk JSON sumber tidak sesuai: {$url}");
    }
    return $decoded;
}

function ringCentroid(array $ring): ?array
{
    $crossSum = 0.0;
    $longitudeSum = 0.0;
    $latitudeSum = 0.0;
    $count = count($ring);
    if ($count < 4) {
        return null;
    }

    for ($index = 0; $index < $count; $index++) {
        $current = $ring[$index];
        $next = $ring[($index + 1) % $count];
        if (!isset($current[0], $current[1], $next[0], $next[1])) {
            return null;
        }
        $x1 = (float) $current[0];
        $y1 = (float) $current[1];
        $x2 = (float) $next[0];
        $y2 = (float) $next[1];
        $cross = ($x1 * $y2) - ($x2 * $y1);
        $crossSum += $cross;
        $longitudeSum += ($x1 + $x2) * $cross;
        $latitudeSum += ($y1 + $y2) * $cross;
    }

    if (abs($crossSum) < 1.0e-14) {
        return null;
    }
    return [
        'area' => abs($crossSum / 2),
        'longitude' => $longitudeSum / (3 * $crossSum),
        'latitude' => $latitudeSum / (3 * $crossSum),
    ];
}

function geometryCentroid(array $geometry): array
{
    $type = $geometry['type'] ?? '';
    $coordinates = $geometry['coordinates'] ?? null;
    if ($type === 'Polygon' && is_array($coordinates)) {
        $polygons = [$coordinates];
    } elseif ($type === 'MultiPolygon' && is_array($coordinates)) {
        $polygons = $coordinates;
    } else {
        throw new RuntimeException("Tipe geometri GeoJSON tidak didukung: {$type}");
    }

    $areaTotal = 0.0;
    $longitudeTotal = 0.0;
    $latitudeTotal = 0.0;
    foreach ($polygons as $rings) {
        foreach ($rings as $ringIndex => $ring) {
            $centroid = ringCentroid($ring);
            if ($centroid === null) {
                continue;
            }
            $weight = $centroid['area'] * ($ringIndex === 0 ? 1 : -1);
            $areaTotal += $weight;
            $longitudeTotal += $centroid['longitude'] * $weight;
            $latitudeTotal += $centroid['latitude'] * $weight;
        }
    }

    if ($areaTotal <= 0) {
        throw new RuntimeException('Polygon tidak memiliki luas valid untuk menghitung centroid.');
    }
    $longitude = $longitudeTotal / $areaTotal;
    $latitude = $latitudeTotal / $areaTotal;
    if ($longitude < -180 || $longitude > 180 || $latitude < -90 || $latitude > 90) {
        throw new RuntimeException('Centroid GeoJSON berada di luar rentang koordinat WGS84.');
    }
    return ['latitude' => $latitude, 'longitude' => $longitude];
}

function verifyColumns(PDO $pdo): void
{
    $required = [
        'kode_sumber',
        'jenis_kolong',
        'potensi',
        'luas_sumber_m2',
        'keliling_m',
        'estimasi_volume_m3',
        'estimasi_volume_efektif_m3',
        'potensi_debit_l_detik',
        'potensi_pelayanan_sr',
        'potensi_pelayanan_jiwa',
        'skala_genangan',
        'sumber_data',
        'tahun_data',
        'koordinat_sumber',
        'tingkat_verifikasi',
        'kapasitas_air_m3_detik',
    ];
    $statement = $pdo->prepare(
        'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    );
    $statement->execute(['kolong']);
    $existing = $statement->fetchAll(PDO::FETCH_COLUMN);
    $missing = array_values(array_diff($required, $existing));
    if ($missing) {
        throw new RuntimeException(
            'Kolom sumber belum tersedia: ' . implode(', ', $missing)
            . '. Terapkan database/migrations/2026_12_add_spatial_source_verification.sql terlebih dahulu.',
        );
    }
}

try {
    $pdo = database();
    verifyColumns($pdo);

    $collection = fetchJson(BASE_URL . 'data/persebaran-kolong.geojson');
    $potentialRows = fetchJson(BASE_URL . 'data/kolong.json');
    if (($collection['type'] ?? null) !== 'FeatureCollection' || !is_array($collection['features'] ?? null)) {
        throw new RuntimeException('GeoJSON persebaran resmi bukan FeatureCollection yang valid.');
    }
    if (array_values($potentialRows) !== $potentialRows) {
        throw new RuntimeException('Data kolong berpotensi resmi harus berupa daftar JSON.');
    }

    $potentialById = [];
    foreach ($potentialRows as $row) {
        if (!isset($row['id']) || isset($potentialById[(string) $row['id']])) {
            throw new RuntimeException('ID pada data kolong berpotensi kosong atau duplikat.');
        }
        $potentialById[(string) $row['id']] = $row;
    }

    $columns = [
        'nama', 'kabupaten', 'kecamatan', 'latitude', 'longitude', 'luas_ha', 'kedalaman_m',
        'risiko', 'kode_sumber', 'jenis_kolong', 'potensi', 'luas_sumber_m2', 'keliling_m',
        'estimasi_volume_m3', 'estimasi_volume_efektif_m3', 'potensi_debit_l_detik',
        'potensi_pelayanan_sr', 'potensi_pelayanan_jiwa', 'skala_genangan', 'sumber_data', 'tahun_data',
        'koordinat_sumber', 'tingkat_verifikasi', 'kapasitas_air_m3_detik',
    ];
    $placeholders = implode(', ', array_fill(0, count($columns), '?'));
    $updates = array_map(
        static fn(string $column): string => "{$column} = VALUES({$column})",
        $columns,
    );
    $statement = $pdo->prepare(
        'INSERT INTO kolong (' . implode(', ', $columns) . ') VALUES (' . $placeholders . ')'
        . ' ON DUPLICATE KEY UPDATE ' . implode(', ', $updates),
    );

    $seenIds = [];
    $truePotentialCount = 0;
    $pdo->beginTransaction();
    foreach ($collection['features'] as $feature) {
        $properties = $feature['properties'] ?? [];
        $sourceId = filter_var($properties['id'] ?? null, FILTER_VALIDATE_INT);
        if ($sourceId === false || $sourceId === null || isset($seenIds[$sourceId])) {
            throw new RuntimeException('ID feature GeoJSON kosong atau duplikat.');
        }
        $seenIds[$sourceId] = true;
        $geometry = geometryCentroid($feature['geometry'] ?? []);
        $sourcePotential = filter_var($properties['potensi'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($sourcePotential === null) {
            throw new RuntimeException("Status potensi tidak valid untuk ID {$sourceId}.");
        }
        $potential = $potentialById[(string) $sourceId] ?? null;
        if ($sourcePotential) {
            $truePotentialCount++;
            if ($potential === null) {
                throw new RuntimeException("Atribut kolong berpotensi untuk ID {$sourceId} tidak ditemukan.");
            }
        } elseif ($potential !== null) {
            throw new RuntimeException("Data atribut berpotensi tidak cocok untuk ID {$sourceId}.");
        }

        $sourceArea = isset($properties['luas']) && is_numeric($properties['luas'])
            ? (float) $properties['luas']
            : null;
        $areaHectares = isset($potential['ha']) && is_numeric($potential['ha'])
            ? (float) $potential['ha']
            : ($sourceArea === null ? null : $sourceArea / 10000);
        $value = [
            'Kolong ID ' . $sourceId,
            'Bangka',
            (string) ($properties['kec'] ?? ''),
            $geometry['latitude'],
            $geometry['longitude'],
            $areaHectares,
            isset($potential['kedalaman']) ? (float) $potential['kedalaman'] : null,
            'Belum dinilai',
            'sikolongpaten:' . $sourceId,
            isset($properties['jenis']) ? (string) $properties['jenis'] : null,
            (int) $sourcePotential,
            $sourceArea,
            isset($potential['keliling']) ? (float) $potential['keliling'] : null,
            isset($potential['volume']) ? (float) $potential['volume'] : null,
            isset($potential['efektif']) ? (float) $potential['efektif'] : null,
            isset($potential['debit']) ? (float) $potential['debit'] : null,
            isset($potential['sr']) ? (int) $potential['sr'] : null,
            isset($potential['jiwa']) ? (int) $potential['jiwa'] : null,
            isset($potential['skala']) ? (string) $potential['skala'] : null,
            SOURCE_DESCRIPTION . ' ' . BASE_URL . 'dashboard-v9.html',
            DATA_YEAR,
            null,
            'Centroid turunan dari poligon GeoJSON resmi; bukan titik survei',
            null,
        ];
        $statement->execute($value);
    }

    if (count($seenIds) === 0 || count($potentialById) !== $truePotentialCount) {
        throw new RuntimeException(
            'Jumlah data tidak konsisten: GeoJSON=' . count($seenIds)
            . ', kolong berpotensi di GeoJSON=' . $truePotentialCount
            . ', kolong.json=' . count($potentialById) . '.',
        );
    }

    $pdo->commit();
    echo 'Import selesai tanpa menghapus data.' . PHP_EOL;
    echo 'Feature GeoJSON diproses: ' . count($seenIds) . PHP_EOL;
    echo 'Kolong berpotensi dengan atribut estimasi: ' . $truePotentialCount . PHP_EOL;
    echo 'Database: smart_kolong' . PHP_EOL;
    echo 'Sumber: ' . BASE_URL . 'dashboard-v9.html' . PHP_EOL;
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, 'Import gagal: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
