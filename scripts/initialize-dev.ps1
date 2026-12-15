[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoPath '.env'
if (Test-Path -LiteralPath $envPath) {
    throw '.env already exists; it will not be overwritten.'
}
function New-LocalSecret {
    $secretBytes = New-Object byte[] 48
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($secretBytes)
    return [Convert]::ToBase64String($secretBytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}
function New-JournalKey {
    $journalBytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($journalBytes)
    return [Convert]::ToBase64String($journalBytes).Replace('+', '-').Replace('/', '_')
}
$envText = Get-Content -LiteralPath (Join-Path $repoPath '.env.example') -Raw
$envText = $envText.Replace('DJANGO_SECRET_KEY=', ('DJANGO_SECRET_KEY=' + (New-LocalSecret)))
$envText = $envText.Replace('POSTGRES_PASSWORD=', ('POSTGRES_PASSWORD=' + (New-LocalSecret)))
$envText = $envText.Replace('JOURNAL_ENCRYPTION_KEY=', ('JOURNAL_ENCRYPTION_KEY=' + (New-JournalKey)))
$envText = $envText.Replace('EDEN_MFA_KEY=', ('EDEN_MFA_KEY=' + (New-JournalKey)))
[System.IO.File]::WriteAllText($envPath, $envText, (New-Object System.Text.UTF8Encoding $false))
Write-Output 'Created .env with independent local secrets. Keep this file private.'

