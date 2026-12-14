# Windows-only local TTS adapter for public, original demo scripts.
$ErrorActionPreference = 'Stop'
$edenSource = Get-Content -Raw -Encoding utf8 (Join-Path $PSScriptRoot '../apps/web/src/lib/episodes.json') | ConvertFrom-Json
$edenFolder = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../apps/web/public/listen'))
[IO.Directory]::CreateDirectory($edenFolder) | Out-Null
$edenSpeaker = New-Object -ComObject SAPI.SpVoice
foreach ($edenLanguage in @('en','fr')) {
  $edenName = if ($edenLanguage -eq 'en') {'Zira'} else {'Hortense'}
  $edenNarrator = $edenSpeaker.GetVoices() | Where-Object { $_.GetDescription().Contains($edenName) } | Select-Object -First 1
  if (-not $edenNarrator) { throw "No local $edenLanguage narrator installed" }
  $edenSpeaker.Voice = $edenNarrator
  $edenSpeaker.Rate = -1
  foreach ($edenLesson in $edenSource) {
    $edenFile = Join-Path $edenFolder ($edenLesson.slug + '-' + $edenLanguage + '.wav')
    $edenOutput = New-Object -ComObject SAPI.SpFileStream
    $edenOutput.Format.Type = 18
    $edenOutput.Open($edenFile, 3, $false)
    try {
      $edenSpeaker.AudioOutputStream = $edenOutput
      $edenSpeaker.Speak(($edenLesson.$edenLanguage -join '. '), 16) | Out-Null
    } finally { $edenOutput.Close() }
    Get-Item -LiteralPath $edenFile | Select-Object Name, Length
  }
}
