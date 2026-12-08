param(
    [string]$PhpPath = '',
    [string]$MySqlDumpPath = ''
)

$ErrorActionPreference = 'Stop'

function Resolve-PhpPath {
    param([string]$RequestedPath)
    if ($RequestedPath) {
        if (Test-Path -LiteralPath $RequestedPath -PathType Leaf) { return $RequestedPath }
        throw "PHP CLI was not found at: $RequestedPath"
    }

    $command = Get-Command php -ErrorAction SilentlyContinue
    if ($command) { return $command.Path }

    $candidates = @('C:\xampp\php\php.exe')
    if (Test-Path 'C:\laragon\bin\php') {
        $candidates += Get-ChildItem 'C:\laragon\bin\php' -Directory -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending |
            ForEach-Object { Join-Path $_.FullName 'php.exe' }
    }
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
    }
    throw 'PHP CLI was not found. Install PHP or pass -PhpPath.'
}

function Resolve-MySqlDumpPath {
    param([string]$RequestedPath)
    if ($RequestedPath) {
        if (Test-Path -LiteralPath $RequestedPath -PathType Leaf) { return $RequestedPath }
        throw "mysqldump was not found at: $RequestedPath"
    }

    $command = Get-Command mysqldump -ErrorAction SilentlyContinue
    if ($command) { return $command.Path }

    $candidates = @('C:\xampp\mysql\bin\mysqldump.exe')
    if (Test-Path 'C:\laragon\bin\mysql') {
        $candidates += Get-ChildItem 'C:\laragon\bin\mysql' -Filter mysqldump.exe -Recurse -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending |
            ForEach-Object { $_.FullName }
    }
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
    }
    throw 'mysqldump was not found. Install MySQL tools or pass -MySqlDumpPath.'
}

function ConvertFrom-SecureStringValue {
    param([Security.SecureString]$Value)
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
}

$php = Resolve-PhpPath $PhpPath
$dump = Resolve-MySqlDumpPath $MySqlDumpPath
$name = (Read-Host 'Administrator display name').Trim()
if (-not $name) { $name = 'Administrator' }
$username = (Read-Host 'Administrator username').Trim().ToLowerInvariant()
$email = (Read-Host 'Administrator email').Trim().ToLowerInvariant()

$passwordSecure = Read-Host 'New password (minimum 12 characters)' -AsSecureString
$confirmSecure = Read-Host 'Confirm new password' -AsSecureString
$password = ConvertFrom-SecureStringValue $passwordSecure
$confirmation = ConvertFrom-SecureStringValue $confirmSecure
$passwordSecure.Dispose()
$confirmSecure.Dispose()

if ($password -cne $confirmation) {
    $password = $null
    $confirmation = $null
    throw 'The password entries do not match. No database changes were made.'
}
if ($password.Length -lt 12 -or $password.Length -gt 200) {
    $password = $null
    $confirmation = $null
    throw 'The password must contain 12–200 characters. No database changes were made.'
}
$confirmation = $null

Write-Host "Target account: $name ($username, $email)"
$approval = Read-Host 'Create this admin or reset the matching existing admin password? [y/N]'
if ($approval -notin @('y', 'Y', 'yes', 'YES')) {
    $password = $null
    throw 'Cancelled. No database changes were made.'
}

$backupDirectory = Join-Path $env:LOCALAPPDATA 'Smart-Kolong\backups'
New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
$backupPath = Join-Path $backupDirectory (
    'smart_kolong-before-admin-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sql'
)
$dbHost = if ($env:SMART_KOLONG_DB_HOST) { $env:SMART_KOLONG_DB_HOST } else { '127.0.0.1' }
$dbPort = if ($env:SMART_KOLONG_DB_PORT) { $env:SMART_KOLONG_DB_PORT } else { '3306' }
$dbUser = if ($env:SMART_KOLONG_DB_USER) { $env:SMART_KOLONG_DB_USER } else { 'root' }
$dbPassword = [Environment]::GetEnvironmentVariable('SMART_KOLONG_DB_PASSWORD', 'Process')
if ($null -eq $dbPassword) { $dbPassword = '' }
$environmentNames = @(
    'MYSQL_PWD',
    'SMART_KOLONG_ADMIN_BACKUP',
    'SMART_KOLONG_ADMIN_NAME',
    'SMART_KOLONG_ADMIN_USERNAME',
    'SMART_KOLONG_ADMIN_EMAIL',
    'SMART_KOLONG_ADMIN_PASSWORD'
)
$previousEnvironment = @{}
foreach ($nameToRestore in $environmentNames) {
    $previousEnvironment[$nameToRestore] = [Environment]::GetEnvironmentVariable($nameToRestore, 'Process')
}

try {
    $env:MYSQL_PWD = $dbPassword
    $dumpArguments = @(
        "--host=$dbHost",
        "--port=$dbPort",
        "--user=$dbUser",
        '--single-transaction',
        '--routines',
        '--triggers',
        '--events',
        '--databases',PS C:\Users\HP\smart-kolong>
        'smart_kolong',
        "--result-file=$backupPath"
    )
    & $dump @dumpArguments
    if ($LASTEXITCODE -ne 0) { throw 'Database backup failed. No administrator account changes were made.' }
    $backup = Get-Item -LiteralPath $backupPath
    if ($backup.Length -lt 1) { throw 'Database backup is empty. No administrator account changes were made.' }

    $env:SMART_KOLONG_ADMIN_BACKUP = $backupPath
    $env:SMART_KOLONG_ADMIN_NAME = $name
    $env:SMART_KOLONG_ADMIN_USERNAME = $username
    $env:SMART_KOLONG_ADMIN_EMAIL = $email
    $env:SMART_KOLONG_ADMIN_PASSWORD = $password
    & $php (Join-Path $PSScriptRoot 'create_admin.php')
    if ($LASTEXITCODE -ne 0) { throw 'Administrator setup failed. The database backup was retained.' }

    $apiBase = if ($env:SMART_KOLONG_API_BASE_URL) {
        $env:SMART_KOLONG_API_BASE_URL
    } else {
        'http://localhost/smart-kolong/api/index.php'
    }
    $webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $loginBody = ConvertTo-Json -Compress @{ identity = $username; password = $password }
    try {
        $current = Invoke-RestMethod -Uri "$apiBase`?resource=auth&action=current" `
            -WebSession $webSession -TimeoutSec 15
        $login = Invoke-RestMethod -Uri "$apiBase`?resource=auth&action=login" `
            -Method Post -ContentType 'application/json' `
            -Headers @{ 'X-CSRF-Token' = $current.csrf_token } `
            -Body $loginBody -WebSession $webSession -TimeoutSec 15
        if ($login.user.peran -ne 'admin') {
            throw 'The login endpoint did not return an administrator role.'
        }
        $dashboard = Invoke-RestMethod -Uri "$apiBase`?resource=dashboard" `
            -WebSession $webSession -TimeoutSec 15
        if ($null -eq $dashboard.summary) {
            throw 'The admin dashboard endpoint returned no summary.'
        }
        Invoke-RestMethod -Uri "$apiBase`?resource=auth&action=logout" `
            -Method Post -ContentType 'application/json' `
            -Headers @{ 'X-CSRF-Token' = $login.csrf_token } `
            -Body '{}' -WebSession $webSession -TimeoutSec 15 | Out-Null
    } catch {
        throw 'The account was saved, but API login/dashboard verification failed. Check Apache, the API URL, and the retained backup.'
    } finally {
        $loginBody = $null
        $webSession = $null
    }

    Write-Host "API login and admin dashboard endpoint verified for username: $username"
    Write-Host "Database backup retained at: $backupPath"
} finally {
    $password = $null
    $confirmation = $null
    foreach ($nameToRestore in $environmentNames) {
        $previousValue = $previousEnvironment[$nameToRestore]
        if ($null -eq $previousValue) {
            Remove-Item "Env:$nameToRestore" -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($nameToRestore, $previousValue, 'Process')
        }
    }
}
