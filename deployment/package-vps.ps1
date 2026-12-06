$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$release = Join-Path $root 'release'

Push-Location $root
try {
  npm.cmd run build:portal
  if ($LASTEXITCODE -ne 0) { throw 'Portal build failed.' }

  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  New-Item -ItemType Directory -Force $release | Out-Null

  function Write-Package($name, $files, $directories) {
    $stage = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
    [IO.Directory]::CreateDirectory($stage) | Out-Null
    try {
      $payload = Join-Path $stage 'payload'
      [IO.Directory]::CreateDirectory($payload) | Out-Null
      foreach ($entry in $files.GetEnumerator()) {
        $destination = Join-Path $payload $entry.Key
        [IO.Directory]::CreateDirectory((Split-Path -Parent $destination)) | Out-Null
        Copy-Item -LiteralPath (Join-Path $root $entry.Value) -Destination $destination
      }
      foreach ($entry in $directories.GetEnumerator()) {
        $destination = Join-Path $payload $entry.Key
        [IO.Directory]::CreateDirectory((Split-Path -Parent $destination)) | Out-Null
        Copy-Item -LiteralPath (Join-Path $root $entry.Value) -Destination $destination -Recurse
      }

      $temporaryZip = Join-Path $stage 'package.zip'
      $archive = Join-Path $release $name
      $zip = [IO.Compression.ZipFile]::Open($temporaryZip, [IO.Compression.ZipArchiveMode]::Create)
      try {
        foreach ($file in Get-ChildItem -LiteralPath $payload -Recurse -File -Force) {
          $entryName = $file.FullName.Substring($payload.Length + 1).Replace('\', '/')
          [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $entryName) | Out-Null
        }
      } finally {
        $zip.Dispose()
      }
      Copy-Item -LiteralPath $temporaryZip -Destination $archive -Force
      Get-Item -LiteralPath $archive
    } finally {
      $resolvedStage = (Resolve-Path -LiteralPath $stage).Path
      if ($resolvedStage -eq $stage) {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
      }
    }
  }

  Write-Package 'abyan-portal-vps.zip' @{
    'README.md' = 'deployment/PORTAL-VPS.md'
    'portal.nginx.conf' = 'deployment/portal.nginx.conf'
  } @{ 'public' = 'portal/dist' }

  $runtimeFiles = @{ 'README.md' = 'deployment/CORRESPONDENCE-VPS.md'; 'scripts/bootstrapPostgres.ts' = 'scripts/bootstrapPostgres.ts'; 'abyan-correspondence.service' = 'deployment/abyan-correspondence.service' }
  foreach ($file in @('package.json', 'bun.lock', 'index.html', 'vite.config.ts', 'server.ts',
      'tsconfig.json', 'firebase-applet-config.json', 'firebase.json', 'firestore.rules', 'firestore.indexes.json', 'storage.rules')) {
    $runtimeFiles[$file] = $file
  }

  Write-Package 'abyan-correspondence-vps.zip' $runtimeFiles @{
    'src' = 'src'
    'server' = 'server'
    'shared' = 'shared'
  }
  $operationsFiles = @{}
  foreach ($file in Get-ChildItem -LiteralPath (Join-Path $root 'abyan-operations') -File) {
    if ($file.Name -in @('README.md', 'package.json', 'package-lock.json', 'index.html', 'style.css') -or
        ($file.Extension -in @('.ts', '.tsx') -and $file.Name -notlike '*.test.ts')) {
      $operationsFiles[$file.Name] = Join-Path 'abyan-operations' $file.Name
    }
  }
  Write-Package 'abyan-operations-vps.zip' $operationsFiles @{}
} finally {
  Pop-Location
}
