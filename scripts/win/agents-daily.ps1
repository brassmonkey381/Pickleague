# PKL-097 PickLeague agents, daily entry point (and the only way to start a LIVE run).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\agents-daily.ps1              P1 events, live
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\agents-daily.ps1 -DryRun      fake client: no key read, no API call
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\agents-daily.ps1 -Loop P1
#
# The key is read from %USERPROFILE%\.secrets\anthropic-pickleague.key (saved by scripts\agents\save-key.ps1) into
# $env:ANTHROPIC_API_KEY for THIS process and its children only, and removed at the end. It is never printed or logged,
# and never set as a Windows user variable (that would bill every Claude Code session to the API).
# Caps: $3 a run, $40 a month (scripts\agents\ledger.mjs) on top of the Console workspace "pickleague" limit.
# This script registers no scheduled task; that is a separate step after a test week passes and Brian says yes.
# The agent never imports, sends, publishes or deploys: it writes a review folder under state\agents\review\.
param([switch]$DryRun, [string]$Loop = 'P1', [switch]$Sources)
$ErrorActionPreference = 'Continue'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$log = Join-Path $root 'state\agents\logs\agents-daily.log'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
function Say($m) { Write-Host $m; Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format s), $m) }
Push-Location $root
try {
  Say ("=== agents-daily {0} -Loop {1}{2} ===" -f (Get-Date -Format s), $Loop, $(if ($DryRun) { ' -DryRun' } else { '' }))

  Say 'Step 1/3: SDK installed in scripts\agents'
  if (-not (Test-Path 'scripts\agents\node_modules\@anthropic-ai\sdk')) {
    Push-Location 'scripts\agents'; npm install --no-audit --no-fund --loglevel=error | Out-Null; $c = $LASTEXITCODE; Pop-Location
    if ($c -ne 0) { Say "FAILED step 1: npm install in scripts\agents exited $c. (exit 2)"; exit 2 }
  }
  Say '  ok'

  Say 'Step 2/3: API key (live runs only)'
  if ($DryRun) { Say '  dry run: the key is not read' }
  else {
    $kf = Join-Path $env:USERPROFILE '.secrets\anthropic-pickleague.key'
    if (-not (Test-Path $kf)) { Say 'FAILED step 2: no key file at %USERPROFILE%\.secrets\anthropic-pickleague.key (run scripts\agents\save-key.ps1 first). (exit 3)'; exit 3 }
    $env:ANTHROPIC_API_KEY = ([System.IO.File]::ReadAllText($kf)).Trim()
    if ($env:ANTHROPIC_API_KEY -notmatch '^sk-ant-') { Remove-Item Env:ANTHROPIC_API_KEY; Say 'FAILED step 2: the key file does not hold an Anthropic key. (exit 3)'; exit 3 }
    Say '  ok: key loaded for this process only (not shown)'
  }

  Say "Step 3/3: run loop $Loop"
  $a = @('scripts/agents/run.mjs', "--loop=$Loop"); if ($DryRun) { $a += '--dry-run' }; if ($Sources) { $a += '--sources' }
  & node @a 2>&1 | ForEach-Object { $l = "$_"; Write-Host $l; Add-Content -Path $log -Value $l }
  $code = $LASTEXITCODE
  if ($code -eq 3) { Say 'FAILED step 3: stopped by the spend cap (see state\agents\spend.jsonl). (exit 5)'; exit 5 }
  if ($code -ne 0) { Say "FAILED step 3: run.mjs exited $code. (exit 4)"; exit 4 }
  Say 'DONE: review folder under state\agents\review\. Nothing was imported or posted.'
  exit 0
} finally {
  if (Test-Path Env:ANTHROPIC_API_KEY) { Remove-Item Env:ANTHROPIC_API_KEY }
  Pop-Location
}
