<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';

$backupPath = getenv('SMART_KOLONG_ADMIN_BACKUP');
$name = trim((string) getenv('SMART_KOLONG_ADMIN_NAME'));
$username = strtolower(trim((string) getenv('SMART_KOLONG_ADMIN_USERNAME')));
$email = strtolower(trim((string) getenv('SMART_KOLONG_ADMIN_EMAIL')));
$password = getenv('SMART_KOLONG_ADMIN_PASSWORD');

if (!is_string($backupPath) || !is_file($backupPath) || filesize($backupPath) < 1
    || filemtime($backupPath) < time() - 600 || filemtime($backupPath) > time() + 60) {
    fwrite(STDERR, "A recent, non-empty smart_kolong backup is required before changing administrator credentials.\n");
    exit(1);
}
if ($name === '' || strlen($name) > 120
    || !preg_match('/^[a-z0-9._-]{3,80}$/', $username)
    || strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Administrator name, username, or email is invalid.\n");
    exit(1);
}
if (!is_string($password) || strlen($password) < 12 || strlen($password) > 200) {
    fwrite(STDERR, "Administrator password must contain 12–200 characters.\n");
    exit(1);
}

$pdo = database();
$pdo->beginTransaction();

try {
    $matchedAdmin = $pdo->prepare(
        "SELECT id FROM users WHERE peran = 'admin' "
        . 'AND (LOWER(username) = ? OR LOWER(email) = ?) FOR UPDATE',
    );
    $matchedAdmin->execute([$username, $email]);
    $adminIds = $matchedAdmin->fetchAll(PDO::FETCH_COLUMN);

    if (count($adminIds) > 1) {
        throw new RuntimeException('The supplied identity matches multiple administrator accounts; no changes were made.');
    }

    $passwordHash = password_hash($password, PASSWORD_DEFAULT);
    if (!is_string($passwordHash)) {
        throw new RuntimeException('Password hashing failed; no account changes were committed.');
    }
    if ($adminIds) {
        $statement = $pdo->prepare(
            'UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND peran = ?',
        );
        $statement->execute([$passwordHash, (int) $adminIds[0], 'admin']);
        $accountId = (int) $adminIds[0];
        $action = 'reset';
    } else {
        $adminCount = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE peran = 'admin'")->fetchColumn();
        if ($adminCount > 0) {
            throw new RuntimeException('An administrator already exists. Supply that account’s username or email to reset its password.');
        }

        $collision = $pdo->prepare(
            'SELECT id, peran FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1 FOR UPDATE',
        );
        $collision->execute([$username, $email]);
        if ($collision->fetch()) {
            throw new RuntimeException('That username or email belongs to an existing non-admin account. It was not changed.');
        }

        $statement = $pdo->prepare(
            'INSERT INTO users (nama, username, email, password_hash, peran) VALUES (?, ?, ?, ?, ?)',
        );
        $statement->execute([$name, $username, $email, $passwordHash, 'admin']);
        $accountId = (int) $pdo->lastInsertId();
        $action = 'created';
    }

    $storedHash = $pdo->prepare('SELECT password_hash FROM users WHERE id = ? AND peran = ?');
    $storedHash->execute([$accountId, 'admin']);
    $hash = $storedHash->fetchColumn();
    if (!is_string($hash) || !password_verify($password, $hash)) {
        throw new RuntimeException('The new administrator credential could not be verified; no changes were committed.');
    }

    $pdo->commit();
    fwrite(STDOUT, "Administrator account {$action} successfully (ID {$accountId}).\n");
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, 'Administrator setup failed: ' . $error->getMessage() . "\n");
    exit(1);
}
