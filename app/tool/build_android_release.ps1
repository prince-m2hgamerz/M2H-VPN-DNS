param(
  [string]$Version = '1.1.3',
  [string]$ExpectedUploadCertSha256 = 'b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76',
  [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$AppDir = Join-Path $RepoRoot 'app'
$DistDir = Join-Path $RepoRoot "dist/releases/v$Version/android"
$ExpectedPackage = 'com.m2hwebsolution.vpndns'

New-Item -ItemType Directory -Force -Path $DistDir | Out-Null

function Find-Flutter {
  $command = Get-Command flutter -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  foreach ($candidate in @('C:\Users\m2h\flutter\bin\flutter.bat', 'D:\flutter\flutter\bin\flutter.bat')) {
    if (Test-Path $candidate) { return $candidate }
  }
  throw 'flutter was not found on PATH.'
}

function Find-AndroidBuildTool([string]$Name) {
  $candidates = @()
  foreach ($file in @("$Name.exe", "$Name.bat", $Name)) {
    $command = Get-Command $file -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
  }
  $sdkRoots = @()
  foreach ($root in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $env:LOCALAPPDATA 'Android\Sdk'))) {
    if ($root -and (Test-Path (Join-Path $root 'build-tools'))) { $sdkRoots += $root }
  }
  foreach ($root in $sdkRoots) {
    $candidates += Get-ChildItem (Join-Path $root 'build-tools') -Directory |
      Sort-Object { try { [version]($_.Name -replace '[^0-9.].*$', '') } catch { [version]'0.0' } } -Descending
  }
  foreach ($dir in $candidates) {
    foreach ($file in @("$Name.exe", "$Name.bat", $Name)) {
      $path = Join-Path $dir.FullName $file
      if (Test-Path $path) { return $path }
    }
  }
  throw "$Name was not found. Set ANDROID_HOME or install Android SDK build-tools."
}

function Invoke-Native([string]$Exe, [string[]]$Arguments) {
  $previousEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $text = (& $Exe @Arguments 2>&1 | Out-String)
    $exit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousEap
  }
  return [pscustomobject]@{ ExitCode = $exit; Output = $text }
}

$Flutter = Find-Flutter
$Apksigner = Find-AndroidBuildTool 'apksigner'
$Zipalign = Find-AndroidBuildTool 'zipalign'
$aapt2 = Find-AndroidBuildTool 'aapt2'

if (-not $SkipBuild) {
  Push-Location $AppDir
  try {
    if (-not $env:M2H_SING_BOX_BIN) { $env:M2H_SING_BOX_BIN = '' }
    $env:M2H_DEV_UPDATE_ORIGIN = ''
    Write-Host "Building the arm64-v8a release APK (v$Version)..."
    & $Flutter build apk --release --target-platform android-arm64
    if ($LASTEXITCODE -ne 0) { throw "flutter build apk failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
  $built = Join-Path $AppDir 'build/app/outputs/flutter-apk/app-release.apk'
  if (-not (Test-Path $built)) { throw "missing release APK $built" }
  Copy-Item $built (Join-Path $DistDir "m2h-vpndns-v$Version-arm64-v8a.apk") -Force
}

$artifacts = @(
  "m2h-vpndns-v$Version-arm64-v8a.apk"
)

$sums = @()
foreach ($name in $artifacts) {
  $path = Join-Path $DistDir $name
  if (-not (Test-Path $path)) { throw "missing artifact $path" }

  Write-Host "Verifying APK signature for $name..."
  $signerCheck = Invoke-Native $Apksigner @('verify', '--verbose', '--print-certs', $path)
  if ($signerCheck.ExitCode -ne 0 -or $signerCheck.Output -notmatch 'Verifies\s') {
    throw "apksigner verification failed for $name`:$($signerCheck.Output)"
  }
  if ($signerCheck.Output -notmatch 'Verified using v2 scheme \(APK Signature Scheme v2\):\s*true') {
    throw "APK Signature Scheme v2 verification is missing for $name"
  }
  $certMatch = [regex]::Match($signerCheck.Output, 'certificate SHA-256 digest:\s*([0-9a-fA-F]{64})\b')
  if (-not $certMatch.Success) { throw "signer certificate SHA-256 was not found for $name" }
  $certSha = $certMatch.Groups[1].Value.Replace(':', '').ToLowerInvariant()
  if ($ExpectedUploadCertSha256 -and $certSha -ne $ExpectedUploadCertSha256.ToLowerInvariant()) {
    throw "unexpected signer certificate for $name`: got $certSha, expected $ExpectedUploadCertSha256"
  }
  $dnMatch = [regex]::Match($signerCheck.Output, 'certificate DN:\s*(.+)')
  Write-Host ("APK signer certificate SHA-256: {0}" -f $certSha)
  if ($dnMatch.Success) { Write-Host ("APK signer DN: {0}" -f $dnMatch.Groups[1].Value.Trim()) }

  Write-Host "Checking 16 KB zip alignment for $name..."
  $alignCheck = Invoke-Native $Zipalign @('-c', '-P', '16', '-v', '4', $path)
  if ($alignCheck.ExitCode -ne 0 -or $alignCheck.Output -notmatch 'Verification successful') {
    throw "zipalign 16 KB check failed for $name"
  }

  Write-Host "Checking manifest badging for $name..."
  $badging = Invoke-Native $aapt2 @('dump', 'badging', $path)
  if ($badging.ExitCode -ne 0) { throw "aapt2 dump badging failed for $name" }
  if ($badging.Output -notmatch "package: name='$([regex]::Escape($ExpectedPackage))' versionCode='(\d+)' versionName='$([regex]::Escape($Version))'") {
    throw "unexpected package/version badging for $name"
  }
  if ($badging.Output -notmatch "native-code: 'arm64-v8a'") {
    throw "release APK is not arm64-v8a only: $name"
  }

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::OpenRead($path)
  try {
    $foreignLibs = @($zip.Entries | Where-Object { $_.FullName -like 'lib/*' -and $_.FullName -notlike 'lib/arm64-v8a/*' })
    if ($foreignLibs.Count -gt 0) { throw "unexpected native ABI entries found for $name" }
  } finally {
    $zip.Dispose()
  }

  $hash = (Get-FileHash $path -Algorithm SHA256).Hash.ToLowerInvariant()
  $size = (Get-Item $path).Length
  Write-Host ("{0}  {1} bytes  SHA-256 {2}" -f $name, $size, $hash)
  $sums += "{0}  {1}" -f $hash, $name
}
[System.IO.File]::WriteAllText((Join-Path $DistDir 'SHA256SUMS-android.txt'), (($sums -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Wrote $(Join-Path $DistDir 'SHA256SUMS-android.txt')"
