[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$BackupFile,
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-z][a-z0-9_]{2,62}$')][string]$TargetDatabase,
    [switch]$Execute
)
$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent $PSScriptRoot
$resolvedBackup = (Resolve-Path -LiteralPath $BackupFile).Path
if (-not (Test-Path -LiteralPath $resolvedBackup -PathType Leaf)) { throw 'Backup must be a file.' }
$hashPath = $resolvedBackup + '.sha256'
if (-not (Test-Path -LiteralPath $hashPath)) { throw 'SHA256 sidecar is required.' }
$expectedHash = (Get-Content -LiteralPath $hashPath -Raw).Trim()
$actualHash = (Get-FileHash -LiteralPath $resolvedBackup -Algorithm SHA256).Hash
if ($expectedHash -ne $actualHash) { throw 'Backup checksum mismatch.' }
if (-not $Execute) {
    Write-Output ('Verified backup. Would create NEW database "' + $TargetDatabase + '" and restore into it. Add -Execute to run.')
    exit 0
}
Push-Location $repoPath
try {
    $temporaryName = '/tmp/eden-restore-' + [guid]::NewGuid().ToString('N') + '.dump'
    & docker compose cp $resolvedBackup ('db:' + $temporaryName)
    if ($LASTEXITCODE -ne 0) { throw 'Copying backup into container failed.' }
    # createdb fails if the database exists: existing databases are never overwritten.
    & docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" "$1"' -- $TargetDatabase
    if ($LASTEXITCODE -ne 0) { throw 'Target must be a NEW database. Existing targets are not overwritten.' }
    & docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$1" --no-owner --exit-on-error "$2"' -- $TargetDatabase $temporaryName
    if ($LASTEXITCODE -ne 0) { throw 'Restore failed. The new database is incomplete; inspect it before cleanup.' }
    Write-Output ('Restored into new database "' + $TargetDatabase + '". Run validation before using it.')
} finally {
    Pop-Location
}
