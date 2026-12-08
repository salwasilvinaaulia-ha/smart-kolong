npm <?php
declare(strict_types=1);

function currentUser(): ?array
{
    $user = $_SESSION['user'] ?? null;
    return is_array($user) ? $user : null;
}

function publicUser(array $user): array
{
    return [
        'id' => (int) $user['id'],
        'nama' => (string) $user['nama'],
        'username' => $user['username'] ?? null,
        'email' => (string) $user['email'],
        'nomor_telepon' => $user['nomor_telepon'] ?? null,
        'peran' => (string) $user['peran'],
    ];
}

function csrfToken(): string
{
    if (!isset($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return (string) $_SESSION['csrf_token'];
}

function requireUser(): array
{
    $user = currentUser();
    if (!$user) {
        respond(['error' => 'Silakan masuk terlebih dahulu.'], 401);
    }
    return $user;
}

function requireRole(string ...$roles): array
{
    $user = requireUser();
    if (!in_array($user['peran'] ?? '', $roles, true)) {
        respond(['error' => 'Anda tidak memiliki izin untuk mengakses fitur ini.'], 403);
    }
    return $user;
}

function requireCsrf(): void
{
    $expected = $_SESSION['csrf_token'] ?? '';
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($expected) || $expected === '' || !is_string($provided)
        || !hash_equals($expected, $provided)) {
        respond(['error' => 'Token keamanan tidak valid. Muat ulang halaman dan coba kembali.'], 403);
    }
}

function completeLogin(array $row): array
{
    session_regenerate_id(true);
    $_SESSION['user'] = publicUser($row);
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    return [
        'user' => $_SESSION['user'],
        'csrf_token' => $_SESSION['csrf_token'],
    ];
}

function handleAuth(PDO $pdo, string $action, string $method): never
{
    if ($action === 'current' && $method === 'GET') {
        respond([
            'user' => currentUser(),
            'csrf_token' => csrfToken(),
        ]);
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST, OPTIONS');
        respond(['error' => 'Metode HTTP tidak diizinkan.'], 405);
    }
    requireCsrf();
    $input = readInput();

    if ($action === 'register') {
        $name = trim((string) ($input['nama'] ?? ''));
        $username = strtolower(trim((string) ($input['username'] ?? '')));
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $phone = trim((string) ($input['nomor_telepon'] ?? ''));
        $password = $input['password'] ?? null;

        if (array_diff(array_keys($input), ['nama', 'username', 'email', 'nomor_telepon', 'password'])) {
            respond(['error' => 'Permintaan registrasi berisi kolom yang tidak diizinkan.'], 422);
        }
        if ($name === '' || strlen($name) > 120) {
            respond(['error' => 'Nama lengkap wajib diisi (maksimal 120 karakter).'], 422);
        }
        if (!preg_match('/^[a-z0-9._-]{3,80}$/', $username)) {
            respond(['error' => 'Username harus 3–80 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.'], 422);
        }
        if (strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            respond(['error' => 'Alamat email tidak valid.'], 422);
        }
        if (strlen($phone) > 40) {
            respond(['error' => 'Nomor telepon terlalu panjang.'], 422);
        }
        if (!is_string($password) || strlen($password) < 12 || strlen($password) > 200) {
            respond(['error' => 'Password wajib berisi 12–200 karakter.'], 422);
        }

        $statement = $pdo->prepare(
            'INSERT INTO users (nama, username, email, nomor_telepon, password_hash, peran) '
            . 'VALUES (?, ?, ?, ?, ?, ?)',
        );
        $statement->execute([
            $name,
            $username,
            $email,
            $phone !== '' ? $phone : null,
            password_hash($password, PASSWORD_DEFAULT),
            'masyarakat',
        ]);
        $id = (int) $pdo->lastInsertId();
        $query = $pdo->prepare('SELECT id, nama, username, email, nomor_telepon, peran FROM users WHERE id = ?');
        $query->execute([$id]);
        $result = completeLogin($query->fetch());
        respond(['message' => 'Akun masyarakat berhasil dibuat.', ...$result], 201);
    }

    if ($action === 'login') {
        $identity = trim((string) ($input['identity'] ?? ''));
        $password = $input['password'] ?? null;
        if ($identity === '' || strlen($identity) > 190 || !is_string($password) || $password === '') {
            respond(['error' => 'Email/username dan password wajib diisi.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT id, nama, username, email, nomor_telepon, password_hash, peran '
            . 'FROM users WHERE email = ? OR username = ? LIMIT 1',
        );
        $normalizedIdentity = strtolower($identity);
        $statement->execute([$normalizedIdentity, $normalizedIdentity]);
        $row = $statement->fetch();
        if (!$row || !password_verify($password, (string) $row['password_hash'])
            || !in_array($row['peran'], ['admin', 'masyarakat'], true)) {
            respond(['error' => 'Email/username atau password tidak sesuai.'], 401);
        }
        if (password_needs_rehash((string) $row['password_hash'], PASSWORD_DEFAULT)) {
            $update = $pdo->prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
            $update->execute([password_hash($password, PASSWORD_DEFAULT), $row['id']]);
        }
        respond(completeLogin($row));
    }

    if ($action === 'logout') {
        requireUser();
        requireCsrf();
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', [
                'expires' => time() - 42000,
                'path' => $params['path'],
                'domain' => $params['domain'],
                'secure' => $params['secure'],
                'httponly' => $params['httponly'],
                'samesite' => 'Lax',
            ]);
        }
        session_destroy();
        respond(['message' => 'Anda berhasil keluar.']);
    }

    respond(['error' => 'Aksi autentikasi tidak ditemukan.'], 404);
}
