$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
# Stream-alert audio belongs to the Gameplay OBS browser source. This daemon
# remains responsible only for channel-reward cues, preventing duplicate audio.
$sounds = @{}
$rewardSounds = @{
  dispatch = Join-Path $root 'public\assets\audio\reward-dispatch.wav'
  lights   = Join-Path $root 'public\assets\audio\reward-lights.wav'
  wanted   = Join-Path $root 'public\assets\audio\reward-wanted.wav'
  glitch   = Join-Path $root 'public\assets\audio\reward-glitch.wav'
  emojis   = Join-Path $root 'public\assets\audio\reward-emojis.wav'
  snack    = Join-Path $root 'public\assets\audio\reward-snack.wav'
  cash     = Join-Path $root 'public\assets\audio\reward-cash.wav'
  tts      = Join-Path $root 'public\assets\audio\reward-tts.wav'
}
$players = @{}
foreach ($entry in $sounds.GetEnumerator()) {
  $player = [System.Media.SoundPlayer]::new($entry.Value)
  $player.Load()
  $players[$entry.Key] = $player
}
$rewardPlayers = @{}
foreach ($entry in $rewardSounds.GetEnumerator()) {
  $player = [System.Media.SoundPlayer]::new($entry.Value)
  $player.Load()
  $rewardPlayers[$entry.Key] = $player
}

function Resolve-RewardEffect($payload) {
  $effect = [string]$payload.effect
  if ($rewardPlayers.ContainsKey($effect)) { return $effect }
  $title = ([string]$payload.reward).ToLowerInvariant()
  if ($title -match 'cash|money|rain') { return 'cash' }
  if ($title -match 'wanted') { return 'wanted' }
  if ($title -match 'light|code 3|siren') { return 'lights' }
  if ($title -match 'glitch|bodycam|signal') { return 'glitch' }
  if ($title -match 'emoji|emote|reaction') { return 'emojis' }
  if ($title -match 'snack|food|eat|pizza') { return 'snack' }
  if ($title -match 'tts|voice') { return 'tts' }
  return 'dispatch'
}

function Send-Acknowledgement([string]$type) {
  $payload = @{ type = 'alert-ack'; data = @{ alertType = $type; audioStarted = $true; audioState = 'native-audio-service'; at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() } } | ConvertTo-Json -Depth 4 -Compress
  try { Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8099/api/trigger' -ContentType 'application/json' -Body $payload | Out-Null } catch {}
}

function Send-RewardAcknowledgement([string]$effect) {
  $payload = @{ type = 'reward-audio-ack'; data = @{ effect = $effect; audioStarted = $true; audioState = 'native-audio-service'; at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() } } | ConvertTo-Json -Depth 4 -Compress
  try { Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8099/api/trigger' -ContentType 'application/json' -Body $payload | Out-Null } catch {}
}

while ($true) {
  try {
    $request = [System.Net.HttpWebRequest]::Create('http://127.0.0.1:8099/events')
    $request.Accept = 'text/event-stream'
    $request.Timeout = -1
    $response = $request.GetResponse()
    $reader = [System.IO.StreamReader]::new($response.GetResponseStream())
    $eventType = ''
    while (-not $reader.EndOfStream) {
      $line = $reader.ReadLine()
      if ($line -match '^event:\s*([^\s]+)\s*$') {
        $eventType = $Matches[1]
        continue
      }
      if ($line -match '^data:\s*(.+)$') {
        if ($players.ContainsKey($eventType)) {
          $players[$eventType].Play()
          Send-Acknowledgement $eventType
        } elseif ($eventType -eq 'reward') {
          try {
            $payload = $Matches[1] | ConvertFrom-Json
            $effect = Resolve-RewardEffect $payload
            $rewardPlayers[$effect].Play()
            Send-RewardAcknowledgement $effect
          } catch {}
        }
        $eventType = ''
      }
    }
  } catch {
    Start-Sleep -Seconds 2
  } finally {
    if ($reader) { $reader.Dispose(); $reader = $null }
    if ($response) { $response.Dispose(); $response = $null }
  }
}
