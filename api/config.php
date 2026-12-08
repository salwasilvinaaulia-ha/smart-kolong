<?php
declare(strict_types=1);

function database(): PDO
{
    $host = getenv('SMART_KOLONG_DB_HOST') ?: '127.0.0.1';
    $port = getenv('SMART_KOLONG_DB_PORT') ?: '3306';
    $name = 'smart_kolong';
    $user = getenv('SMART_KOLONG_DB_USER') ?: 'root';
    $password = getenv('SMART_KOLONG_DB_PASSWORD');
    if ($password === false) {
        $password = '';
    }

    $dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";
    return new PDO($dsn, $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}
