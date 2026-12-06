param(
  [Parameter(Mandatory = $true)][string]$ServerIp,
  [string]$SdkRoot = $env:ANDROID_HOME,
  [string]$JdkRoot = $env:JAVA_HOME
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$SdkRoot) { $SdkRoot = Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
if (!$JdkRoot) { throw 'Set JAVA_HOME or pass -JdkRoot (JDK 21).' }
if ($ServerIp -notmatch '^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)(?:\d{1,3}\.)?\d{1,3}\.\d{1,3}$' -or
    @($ServerIp.Split('.')).Count -ne 4 -or @($ServerIp.Split('.') | Where-Object { [int]$_ -gt 255 -or $_ -match '^0\d' }).Count) {
  throw 'Use a private IPv4 Wi-Fi address.'
}
$buildTools = Join-Path $SdkRoot 'build-tools/35.0.1'
$androidJar = Join-Path $SdkRoot 'platforms/android-35/android.jar'
$aapt = Join-Path $buildTools 'aapt2.exe'
$zipalign = Join-Path $buildTools 'zipalign.exe'
$d8 = Join-Path $buildTools 'lib/d8.jar'
$signer = Join-Path $buildTools 'lib/apksigner.jar'
$java = Join-Path $JdkRoot 'bin/java.exe'
$javac = Join-Path $JdkRoot 'bin/javac.exe'
$keytool = Join-Path $JdkRoot 'bin/keytool.exe'
foreach ($file in @($androidJar,$aapt,$zipalign,$d8,$signer,$java,$javac,$keytool)) {
  if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Required build tool missing: $file" }
}
function Run($exe, [string[]]$arguments) {
  & $exe @arguments
  if ($LASTEXITCODE -ne 0) { throw "$exe exited with code $LASTEXITCODE" }
}
$work = Join-Path $root ".android-tools/build/$([guid]::NewGuid())"
$out = Join-Path $root 'artifacts'
$keystore = Join-Path $root '.android-tools/abyan-debug.jks'
New-Item -ItemType Directory -Force $work,$out,"$work/res/xml","$work/classes","$work/dex" | Out-Null
Set-Content -Encoding ascii "$work/BuildAddress.java" @"
package org.abyan.correspondence.demo;
final class BuildAddress { static final String URL = "http://${ServerIp}:3007/"; }
"@
Set-Content -Encoding ascii "$work/res/xml/network_security.xml" @"
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">$ServerIp</domain>
    </domain-config>
</network-security-config>
"@
New-Item -ItemType Directory -Force "$work/res/drawable-nodpi" | Out-Null
Copy-Item -Force "$PSScriptRoot/../public/abyan-icon.png" "$work/res/drawable-nodpi/abyan_icon.png"
Run $aapt @('compile','--dir',"$work/res",'-o',"$work/resources.zip")
Run $aapt @('link','-o',"$work/unsigned.apk",'-I',$androidJar,'--manifest',"$PSScriptRoot/AndroidManifest.xml","$work/resources.zip")
Run $javac @('-encoding','UTF-8','--release','8','-classpath',$androidJar,'-d',"$work/classes","$work/BuildAddress.java","$PSScriptRoot/MainActivity.java")
$classes = @(Get-ChildItem "$work/classes" -Recurse -Filter '*.class' | ForEach-Object FullName)
Run $java (@('-cp',$d8,'com.android.tools.r8.D8','--min-api','26','--lib',$androidJar,'--output',"$work/dex") + $classes)
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::Open("$work/unsigned.apk", [IO.Compression.ZipArchiveMode]::Update)
try {
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, "$work/dex/classes.dex", 'classes.dex') | Out-Null
} finally { $zip.Dispose() }
Run $zipalign @('-f','4',"$work/unsigned.apk","$work/aligned.apk")
if (!(Test-Path -LiteralPath $keystore)) {
  Run $keytool @('-genkeypair','-keystore',$keystore,'-storetype','JKS','-storepass','android',
    '-keypass','android','-alias','androiddebugkey','-keyalg','RSA','-keysize','2048','-validity','10000','-dname','CN=Abyan Android Debug')
}
$built = "$work/abyan-debug.apk"
Run $java @('-jar',$signer,'sign','--ks',$keystore,'--ks-pass','pass:android','--key-pass','pass:android',
  '--ks-key-alias','androiddebugkey','--out',$built,"$work/aligned.apk")
Run $java @('-jar',$signer,'verify','--verbose',$built)
Copy-Item -LiteralPath $built -Destination "$out/abyan-debug.apk" -Force
Write-Output "$out/abyan-debug.apk"
