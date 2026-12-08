<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';

const REGIONAL_SOURCE_FILE = __DIR__ . '/data/pola_psda_ws_bangka_2021.json';
const REGIONAL_SOURCE_URL = 'https://sda.pu.go.id/assets/uploads/files/2022_Pola%20PSDA%20WS%20Bangka.pdf';
const REGIONAL_SOURCE_DATA = 'Pola PSDA WS Bangka (2022), Tabel 2-23, hlm. 56; sumber tabel: Dinas PUPR Kota/Kabupaten (2021). ' . REGIONAL_SOURCE_URL;
const REGIONAL_STAT_SOURCE = 'Pola PSDA WS Bangka (2022), bagian 3.3.1; ' . REGIONAL_SOURCE_URL;

function readDataset(): array
{
    $contents = file_get_contents(REGIONAL_SOURCE_FILE);
    if ($contents === false) {
        throw new RuntimeException('File transkripsi sumber tidak dapat dibaca: ' . REGIONAL_SOURCE_FILE);
    }
    try {
        $dataset = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $error) {
        throw new RuntimeException('JSON transkripsi sumber tidak valid.', 0, $error);
    }
    if (!is_array($dataset) || ($dataset['source'] ?? null) !== REGIONAL_SOURCE_URL
        || !is_array($dataset['records'] ?? null) || !is_array($dataset['statistical_references'] ?? null)) {
        throw new RuntimeException('Struktur transkripsi sumber tidak sesuai.');
    }
    return $dataset;
}

function decimalFromDms(string $coordinate, string $axis): float
{
    if (!preg_match('/^\s*(\d{1,3})°\s*(\d{1,2})\'\s*(\d{1,2}(?:\.\d+)?)"\s*([NSEW])\s*$/u', $coordinate, $matches)) {
        throw new RuntimeException("Format koordinat DMS tidak valid: {$coordinate}");
    }

    $degrees = (int) $matches[1];
    $minutes = (int) $matches[2];
    $seconds = (float) $matches[3];
    $hemisphere = $matches[4];
    $allowedHemispheres = $axis === 'latitude' ? ['N', 'S'] : ['E', 'W'];
    $maximumDegrees = $axis === 'latitude' ? 90 : 180;
    if (!in_array($hemisphere, $allowedHemispheres, true)
        || $degrees > $maximumDegrees || $minutes > 59 || $seconds >= 60
        || ($degrees === $maximumDegrees && ($minutes > 0 || $seconds > 0))) {
        throw new RuntimeException("Nilai koordinat DMS di luar rentang {$axis}: {$coordinate}");
    }

    $value = $degrees + ($minutes / 60) + ($seconds / 3600);
    if (in_array($hemisphere, ['S', 'W'], true)) {
        $value *= -1;
    }
    return round($value, 7);
}

function assertSchema(PDO $pdo): void
{
    $requiredColumns = [
        'kode_sumber', 'koordinat_sumber', 'tingkat_verifikasi',
        'kapasitas_air_m3_detik', 'sumber_data', 'tahun_data',
    ];
    $statement = $pdo->prepare(
        'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    );
    $statement->execute(['kolong']);
    $existingColumns = $statement->fetchAll(PDO::FETCH_COLUMN);
    $missingColumns = array_values(array_diff($requiredColumns, $existingColumns));
    if ($missingColumns) {
        throw new RuntimeException(
            'Kolom belum tersedia: ' . implode(', ', $missingColumns)
            . '. Terapkan database/migrations/2026_12_add_spatial_source_verification.sql terlebih dahulu.',
        );
    }

    $statement = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    );
    $statement->execute(['kolong_statistik_referensi']);
    if ((int) $statement->fetchColumn() !== 1) {
        throw new RuntimeException(
            'Tabel kolong_statistik_referensi belum tersedia. Terapkan database/migrations/2026_12_add_spatial_source_verification.sql terlebih dahulu.',
        );
    }
}

function verificationLevel(array $record): string
{
    if (isset($record['catatan'])) {
        return 'Koordinat DMS pada dokumen resmi; catatan perlu verifikasi; belum diverifikasi lapangan';
    }
    return 'Koordinat DMS pada dokumen resmi; belum diverifikasi lapangan';
}

try {
    $dataset = readDataset();
    $records = $dataset['records'];
    $references = $dataset['statistical_references'];
    if (count($records) !== 19 || count($references) !== 3) {
        throw new RuntimeException('Jumlah transkripsi tidak sesuai: diharapkan 19 lokasi dan 3 referensi statistik.');
    }

    $allowedRegions = ['Bangka Barat', 'Bangka Tengah', 'Bangka Selatan', 'Pangkalpinang'];
    $pdo = database();
    assertSchema($pdo);

    $columns = [
        'nama', 'kabupaten', 'kecamatan', 'latitude', 'longitude', 'risiko', 'deskripsi',
        'kode_sumber', 'jenis_kolong', 'potensi', 'kapasitas_air_m3_detik',
        'sumber_data', 'tahun_data', 'koordinat_sumber', 'tingkat_verifikasi',
    ];
    $placeholders = implode(', ', array_fill(0, count($columns), '?'));
    $updates = array_map(
        static fn(string $column): string => "{$column} = VALUES({$column})",
        $columns,
    );
    $locationInsert = $pdo->prepare(
        'INSERT INTO kolong (' . implode(', ', $columns) . ') VALUES (' . $placeholders . ')'
        . ' ON DUPLICATE KEY UPDATE ' . implode(', ', $updates),
    );
    $referenceInsert = $pdo->prepare(
        'INSERT INTO kolong_statistik_referensi '
        . '(kode_sumber, kabupaten, indikator, jumlah, tahun_data, sumber_data, tingkat_verifikasi, catatan) '
        . 'VALUES (?, ?, ?, ?, ?, ?, ?, ?) '
        . 'ON DUPLICATE KEY UPDATE kabupaten = VALUES(kabupaten), indikator = VALUES(indikator), '
        . 'jumlah = VALUES(jumlah), tahun_data = VALUES(tahun_data), sumber_data = VALUES(sumber_data), '
        . 'tingkat_verifikasi = VALUES(tingkat_verifikasi), catatan = VALUES(catatan)',
    );

    $seenRows = [];
    $pdo->beginTransaction();
    foreach ($records as $record) {
        foreach (['row', 'nama', 'kabupaten', 'kecamatan', 'latitude_dms', 'longitude_dms', 'kapasitas_air_m3_detik'] as $required) {
            if (!array_key_exists($required, $record)) {
                throw new RuntimeException('Kolom wajib transkripsi tidak tersedia untuk baris sumber.');
            }
        }
        $sourceRow = filter_var($record['row'], FILTER_VALIDATE_INT);
        if ($sourceRow === false || $sourceRow < 1 || isset($seenRows[$sourceRow])) {
            throw new RuntimeException('Nomor baris sumber kosong atau duplikat.');
        }
        if (!in_array($record['kabupaten'], $allowedRegions, true)) {
            throw new RuntimeException("Wilayah tidak diizinkan pada baris {$sourceRow}.");
        }
        if (!is_numeric($record['kapasitas_air_m3_detik']) || (float) $record['kapasitas_air_m3_detik'] <= 0) {
            throw new RuntimeException("Kapasitas sumber tidak valid pada baris {$sourceRow}.");
        }
        $seenRows[$sourceRow] = true;
        $latitude = decimalFromDms((string) $record['latitude_dms'], 'latitude');
        $longitude = decimalFromDms((string) $record['longitude_dms'], 'longitude');
        $sourceCode = 'pola-psda-ws-bangka-2021:' . $sourceRow;
        $description = 'Potensi penyediaan air baku; kapasitas pada sumber '
            . rtrim(rtrim(number_format((float) $record['kapasitas_air_m3_detik'], 5, '.', ''), '0'), '.')
            . ' m³/detik. Belum diverifikasi lapangan.';
        if (!empty($record['catatan'])) {
            $description .= ' Catatan sumber: ' . $record['catatan'];
        }
        $locationInsert->execute([
            (string) $record['nama'],
            (string) $record['kabupaten'],
            (string) $record['kecamatan'],
            $latitude,
            $longitude,
            'Belum dinilai',
            $description,
            $sourceCode,
            'Penyediaan air baku',
            1,
            (float) $record['kapasitas_air_m3_detik'],
            REGIONAL_SOURCE_DATA,
            (int) ($dataset['data_year'] ?? 2021),
            $record['latitude_dms'] . ', ' . $record['longitude_dms'],
            verificationLevel($record),
        ]);
    }

    foreach ($references as $reference) {
        if (!isset($reference['kode_sumber'], $reference['kabupaten'], $reference['indikator'], $reference['jumlah'], $reference['catatan'])
            || !is_numeric($reference['jumlah']) || (int) $reference['jumlah'] < 0
            || !in_array($reference['kabupaten'], $allowedRegions, true)) {
            throw new RuntimeException('Salah satu baris referensi statistik tidak valid.');
        }
        $referenceInsert->execute([
            (string) $reference['kode_sumber'],
            (string) $reference['kabupaten'],
            (string) $reference['indikator'],
            (int) $reference['jumlah'],
            (int) ($reference['tahun_data'] ?? $dataset['publication_year'] ?? 2022),
            REGIONAL_STAT_SOURCE,
            'Angka tertulis dalam dokumen; referensi nonspasial, bukan inventaris total',
            (string) $reference['catatan'],
        ]);
    }

    $pdo->commit();
    echo 'Import sumber Pola PSDA selesai tanpa menghapus data.' . PHP_EOL;
    echo 'Lokasi spasial upsert: ' . count($records) . PHP_EOL;
    echo 'Referensi statistik nonspasial upsert: ' . count($references) . PHP_EOL;
    echo 'Tahun data tabel koordinat: ' . (int) ($dataset['data_year'] ?? 2021) . PHP_EOL;
    echo 'Sumber: ' . REGIONAL_SOURCE_URL . PHP_EOL;
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, 'Import gagal: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
