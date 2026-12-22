param(
    [string]$PreviousWorkspace = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Codex\2026-12-12\new-chat-3')
)

$ErrorActionPreference = 'Stop'
$key = Join-Path $PreviousWorkspace 'work\Dayframe\.dayframe-debug.p12'
if (!(Test-Path -LiteralPath $key -PathType Leaf)) {
    throw 'The original Dayframe signing key could not be found. Pass its previous workspace with -PreviousWorkspace.'
}
$sdk = Join-Path $PreviousWorkspace 'work\dayframe-sdk'
$platform = Get-ChildItem (Join-Path $sdk 'platform') -Filter android.jar -File -Recurse | Select-Object -First 1
$tools = Get-ChildItem (Join-Path $sdk 'tools') -Filter aapt2.exe -File -Recurse | Select-Object -First 1
if (!$platform -or !$tools) { throw 'Android SDK Platform and Build Tools are required in the previous workspace.' }
$outputPath = Join-Path $PSScriptRoot 'Dayframe-3.10.6.apk'
$script = Join-Path $PSScriptRoot 'build-apk.py'
$buildArgs = @($script, '--platform', $platform.Directory.FullName, '--tools', $tools.Directory.FullName, '--application-id', 'de.dayframe.dashboard', '--keystore', $key, '--output', $outputPath)
$previousJdk = 'C:\Program Files\Java\jdk-26.0.2'
if (Test-Path (Join-Path $previousJdk 'bin\javac.exe')) { $buildArgs += @('--jdk', $previousJdk) }
& python @buildArgs
if ($LASTEXITCODE -ne 0) { throw 'Dayframe build failed.' }
Write-Output $outputPath
