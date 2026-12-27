param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$LatestBuild = '',
  [string]$ReleaseUtc = '',
  [string]$ReleaseUrl = 'https://m2hvpn.m2hwebsolution.in/releases',
  [string]$AndroidUrl = '',
  [string]$WindowsUrl = '',
  [string]$NotesEn = '',
  [string]$NotesFaAf = '',
  [string]$DeadlineUtc = '',
  [string]$OutDir = 'public',
  [string]$Key = 'dist/keys/version_signing_key.hex',
  [switch]$AlsoStageRoot
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Push-Location $RepoRoot
try {
  $now = [DateTime]::UtcNow
  if ([string]::IsNullOrWhiteSpace($ReleaseUtc)) {
    $releaseUtc = $now.ToString('yyyy-MM-ddTHH:mm:ssZ')
  } else {
    $releaseUtc = ([DateTime]::Parse($ReleaseUtc, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)).ToString('yyyy-MM-ddTHH:mm:ssZ')
  }
  if ([string]::IsNullOrWhiteSpace($DeadlineUtc)) {
    $deadlineUtc = $now.AddDays(7).ToString('yyyy-MM-ddTHH:mm:ssZ')
  } else {
    $deadlineUtc = ([DateTime]::Parse($DeadlineUtc, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)).ToString('yyyy-MM-ddTHH:mm:ssZ')
  }
  if ([string]::IsNullOrWhiteSpace($AndroidUrl)) {
    $AndroidUrl = "https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/v$Version/m2h-vpndns-v$Version-arm64-v8a.apk"
  }

  $manifest = [ordered]@{
    latest_version       = $Version
    release_utc          = $releaseUtc
    deadline_utc         = $deadlineUtc
    release_page_url     = $ReleaseUrl
    android_download_url = $AndroidUrl
    windows_download_url = $WindowsUrl
  }
  if (-not [string]::IsNullOrWhiteSpace($LatestBuild)) {
    $manifest['latest_build'] = [int]$LatestBuild
  }
  if (-not [string]::IsNullOrWhiteSpace($NotesEn)) {
    $manifest['notes_en'] = $NotesEn
  }
  if (-not [string]::IsNullOrWhiteSpace($NotesFaAf)) {
    $manifest['notes_fa_af'] = $NotesFaAf
  }

  # ConvertTo-Json on Windows PowerShell emits CRLF; the signed bytes and every
  # published mirror must use LF so the signature verifies from git/Vercel too.
  $json = (($manifest | ConvertTo-Json -Depth 4) -replace "`r`n", "`n").TrimEnd("`r", "`n") + "`n"
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
  $manifestPath = Join-Path $OutDir 'version.json'
  [System.IO.File]::WriteAllText((Join-Path $RepoRoot $manifestPath), $json, $utf8)

  & cargo run -q -p node_aggregator --bin m2h-sign-release -- sign $manifestPath --key $Key
  if ($LASTEXITCODE -ne 0) { throw "m2h-sign-release failed with exit code $LASTEXITCODE" }

  $sigPath = Join-Path $OutDir 'version.sig'
  & cargo run -q -p node_aggregator --bin m2h-sign-release -- verify $manifestPath $sigPath
  if ($LASTEXITCODE -ne 0) { throw 'signed manifest did not verify against the embedded key' }

  # Keep the canonical published pair, the repository root copy and every
  # self-hosted mirror alias byte-identical.
  $targets = @($OutDir)
  if ($OutDir -eq 'public') {
    $targets += 'public/m2h'
    $targets += 'public/data'
    $targets += 'public/updates'
  }
  if ($AlsoStageRoot -or $OutDir -eq 'public') {
    $targets += '.'
  }
  foreach ($target in $targets) {
    if ($target -eq $OutDir) { continue }
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item (Join-Path $OutDir 'version.json') (Join-Path $target 'version.json') -Force
    Copy-Item (Join-Path $OutDir 'version.sig') (Join-Path $target 'version.sig') -Force
  }

  Get-Item $manifestPath, $sigPath | Format-Table FullName, Length
  Write-Host "release_utc  $releaseUtc"
  Write-Host "deadline_utc $deadlineUtc"
  Write-Host "Signed version feed staged for https://m2hvpn.m2hwebsolution.in/version.json"
} finally {
  Pop-Location
}
