# PKL-097: save the "pickleague" Anthropic API key from the clipboard to %USERPROFILE%\.secrets\anthropic-pickleague.key.
# Brian: in the Console, create the key in workspace "pickleague", click Copy, then run this. The key is never printed or logged.
# It is NOT set as a Windows environment variable (that would bill every Claude Code session to the API).
$ErrorActionPreference = 'Stop'
$log = Join-Path $PSScriptRoot '..\..\state\agents\logs\save-key.log'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
function Say($m) { Write-Host $m; Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format s), $m) }

Say 'Step 1/3: read the key from the clipboard'
$k = $null
try { $k = (Get-Clipboard -Raw) } catch { Say "  note: clipboard read failed ($($_.Exception.GetType().Name)); falling back to Windows Forms" }
if (-not $k) { try { Add-Type -AssemblyName System.Windows.Forms; $k = [System.Windows.Forms.Clipboard]::GetText() } catch { Say "  note: Windows Forms clipboard read failed too ($($_.Exception.GetType().Name))" } }
if ($k) { $k = ($k -replace '\s', '') }
$ok = { param($s) $s -and $s -match '^sk-ant-[A-Za-z0-9_\-]{20,}$' }
if (-not (& $ok $k)) {
  # Say why, without showing any of it
  if (-not $k) { Say '  clipboard: empty or unreadable' } else { Say ("  clipboard: {0} characters, starts with sk-ant-: {1} (not a key)" -f $k.Length, $k.StartsWith('sk-ant-')) }
  Say '  Paste the key at the prompt instead (typing is hidden), then press Enter:'
  try {
    $sec = Read-Host -AsSecureString 'pickleague API key'
    $k = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)) -replace '\s', ''
  } catch { $k = $null }
  if (-not (& $ok $k)) {
    if (-not $k) { Say 'FAILED step 1: nothing was pasted. (exit 2)' } else { Say ("FAILED step 1: pasted text is {0} characters, starts with sk-ant-: {1}; not an Anthropic API key. Copy the key again in the Console. (exit 2)" -f $k.Length, $k.StartsWith('sk-ant-')) }
    exit 2
  }
}
Say ("  ok: key found ({0} characters, not shown)" -f $k.Length)

Say 'Step 2/3: write %USERPROFILE%\.secrets\anthropic-pickleague.key (only your account can read it)'
try {
  $dir = Join-Path $env:USERPROFILE '.secrets'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $f = Join-Path $dir 'anthropic-pickleague.key'
  if (Test-Path $f) { Copy-Item $f "$f.bak" -Force; Say '  note: an older key file was kept as anthropic-pickleague.key.bak' }
  [System.IO.File]::WriteAllText($f, $k, (New-Object System.Text.UTF8Encoding($false)))
  icacls $f /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
  Say '  ok: saved'
} catch { Say "FAILED step 2: could not write the key file ($($_.Exception.Message)). (exit 3)"; exit 3 }

Say 'Step 3/3: clear the clipboard and check the file'
try { Set-Clipboard -Value ' ' } catch {}
$back = ([System.IO.File]::ReadAllText($f)).Trim()
if ($back -ne $k) { Say 'FAILED step 3: the saved file does not match the clipboard key. (exit 4)'; exit 4 }
Remove-Variable k, back
Say 'DONE: pickleague key saved. Nothing was printed. The PickLeague agents read it for its own process only.'
exit 0
