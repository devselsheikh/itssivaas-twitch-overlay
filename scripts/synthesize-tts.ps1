param(
  [Parameter(Mandatory = $true)][string]$TextBase64,
  [Parameter(Mandatory = $true)][string]$OutputPath,
  [ValidateSet('tts','megaphone','roast')][string]$Mode = 'tts'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($TextBase64))
$target = [IO.Path]::GetFullPath($OutputPath)
$parent = [IO.Path]::GetDirectoryName($target)
[IO.Directory]::CreateDirectory($parent) | Out-Null

$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $preferred = $voice.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo } |
    Where-Object { $_.Name -match 'David|Guy|Mark|George' } | Select-Object -First 1
  if ($preferred) { $voice.SelectVoice($preferred.Name) }
  $voice.Rate = if ($Mode -eq 'megaphone') { -2 } elseif ($Mode -eq 'roast') { -1 } else { 0 }
  $voice.Volume = if ($Mode -eq 'megaphone') { 88 } else { 78 }
  $voice.SetOutputToWaveFile($target)
  $voice.Speak($text)
} finally {
  $voice.Dispose()
}
