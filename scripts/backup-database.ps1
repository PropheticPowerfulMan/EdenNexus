[CmdletBinding()]
param([string]$OutputDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'backups'))
$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent $PSScriptRoot
$backupPath = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $backupPath | Out-Null
$dumpName = 'eden-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump'
$containerDump = '/tmp/' + $dumpName
$localDump = Join-Path $backupPath $dumpName
Push-Location $repoPath
try {
    & docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$1"' -- $containerDump
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed.' }
    & docker compose cp ('db:' + $containerDump) $localDump
    if ($LASTEXITCODE -ne 0) { throw 'Copying the backup failed.' }
    $digest = (Get-FileHash -LiteralPath $localDump -Algorithm SHA256).Hash
    Set-Content -LiteralPath ($localDump + '.sha256') -Value $digest -Encoding ascii
    Write-Output ('Created ' + $localDump + '. Encrypt and transfer it to approved backup storage.')
} finally {
    Pop-Location
}
