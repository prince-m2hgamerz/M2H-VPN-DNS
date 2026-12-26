param(
  [string]$Version = '1.1.2',
  [string]$ExpectedUploadCertSha256 = 'b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76',
  [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$AppDir = Join-Path $RepoRoot 'app'
$DistDir = Join-Path $RepoRoot "dist/releases/v$Version/android"

New-Item -ItemType Directory -Force -Path $DistDir | Out-Null

function Find-Flutter {
  $command = Get-Command flutter -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  foreach ($candidate in @('C:\Users\m2h\flutter\bin\flutter.bat', 'D:\flutter\flutter\bin\flutter.bat')) {
    if (Test-Path $candidate) { return $candidate }
  }
  throw 'flutter was not found on PATH.'
}

function Find-JdkTool([string]$Name) {
  if ($env:JAVA_HOME) {
    foreach ($file in @("$Name.exe", $Name)) {
      $candidate = Join-Path (Join-Path $env:JAVA_HOME 'bin') $file
      if (Test-Path $candidate) { return $candidate }
    }
  }
  $command = Get-Command $Name -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  throw "$Name was not found. Install JDK 17+ and set JAVA_HOME."
}

$Flutter = Find-Flutter
$Jarsigner = Find-JdkTool 'jarsigner'
$Keytool = Find-JdkTool 'keytool'

if (-not $SkipBuild) {
  Push-Location $AppDir
  try {
    if (-not $env:M2H_SING_BOX_BIN) { $env:M2H_SING_BOX_BIN = '' }
    $env:M2H_DEV_UPDATE_ORIGIN = ''
    Write-Host 'Building the arm64-v8a release App Bundle (AAB)...'
    & $Flutter build appbundle --release --target-platform android-arm64
    if ($LASTEXITCODE -ne 0) { throw "flutter build appbundle failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
  $built = Join-Path $AppDir 'build/app/outputs/bundle/release/app-release.aab'
  if (-not (Test-Path $built)) { throw "missing release bundle $built" }
  Copy-Item $built (Join-Path $DistDir "m2h-vpndns-v$Version-arm64-v8a.aab") -Force
}

$artifacts = @(
  "m2h-vpndns-v$Version-arm64-v8a.aab"
)

$sums = @()
foreach ($name in $artifacts) {
  $path = Join-Path $DistDir $name
  if (-not (Test-Path $path)) { throw "missing artifact $path" }

  Write-Host "Verifying AAB signature for $name..."
  $previousEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $verifyText = (& $Jarsigner -verify $path 2>&1 | Out-String)
  $verifyExit = $LASTEXITCODE
  $ErrorActionPreference = $previousEap
  if ($verifyExit -ne 0 -or $verifyText -notmatch 'jar verified\.') {
    throw "jarsigner verification failed for $name"
  }

  $certText = (& $Keytool -printcert -jarfile $path 2>&1 | Out-String)
  if ($LASTEXITCODE -ne 0) { throw "keytool could not read the signer certificate for $name" }
  $certMatch = [regex]::Match($certText, 'SHA256:\s*([0-9A-Fa-f:]{95})')
  if (-not $certMatch.Success) { throw "signer certificate SHA-256 was not found for $name" }
  $certSha = $certMatch.Groups[1].Value.Replace(':', '').ToLowerInvariant()
  if ($ExpectedUploadCertSha256 -and $certSha -ne $ExpectedUploadCertSha256.ToLowerInvariant()) {
    throw "unexpected signer certificate for $name`: got $certSha, expected $ExpectedUploadCertSha256"
  }
  Write-Host ("AAB signer certificate SHA-256: {0}" -f $certSha)

  $hash = (Get-FileHash $path -Algorithm SHA256).Hash.ToLowerInvariant()
  $size = (Get-Item $path).Length
  Write-Host ("{0}  {1} bytes  SHA-256 {2}" -f $name, $size, $hash)
  $sums += "{0}  {1}" -f $hash, $name
}
[System.IO.File]::WriteAllText((Join-Path $DistDir 'SHA256SUMS-android.txt'), (($sums -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Wrote $(Join-Path $DistDir 'SHA256SUMS-android.txt')"
