<#
  BeyondFest SessionStart hook.
  Prints a short context block (phase, clock vs. milestones, next step from STARE.md).
  Plain stdout of a SessionStart hook is added to Claude's context.
  Keep this file ASCII-only (Windows PowerShell 5.1 reads BOM-less files as ANSI).
#>
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$root = $env:CLAUDE_PROJECT_DIR
if (-not $root) { $root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path }
$stare = Join-Path $root '.claude\memory\STARE.md'

$phase = 'UNKNOWN'
$nextStep = @()
if (Test-Path $stare) {
    $lines = Get-Content -Path $stare -Encoding UTF8
    if ($lines.Count -gt 0 -and $lines[0] -match '^Faza:\s*(\S+)') { $phase = $Matches[1] }
    $inNext = $false
    foreach ($l in $lines) {
        if ($l -match '^##\s+Pasul urm') { $inNext = $true; continue }
        if ($inNext -and $l -match '^##\s') { break }
        if ($inNext -and $l.Trim()) { $nextStep += $l.Trim() }
    }
}

$now = Get-Date
if ($env:BF_NOW) { $now = Get-Date $env:BF_NOW }   # test override, e.g. BF_NOW=2026-12-12T15:10
$buildStart = Get-Date '2026-12-12T10:00:00'
$buildEnd = Get-Date '2026-12-12T22:00:00'
$milestones = @(
    @{ Name = 'M0 cub AR pe telefon prin URL public'; At = Get-Date '2026-12-12T10:45:00' },
    @{ Name = 'M1 admin plaseaza -> telefonul vede live'; At = Get-Date '2026-12-12T12:30:00' },
    @{ Name = 'M2 cufar colectat o singura data'; At = Get-Date '2026-12-12T14:30:00' },
    @{ Name = 'M3 intentie -> AI -> NPC -> quest -> recompensa -> metrici'; At = Get-Date '2026-12-12T17:00:00' },
    @{ Name = 'FREEZE (release + fallback laptop)'; At = Get-Date '2026-12-12T20:00:00' },
    @{ Name = 'Final constructie (locatia se inchide)'; At = $buildEnd }
)

function Get-TimeboxAdvice {
    param(
        [datetime]$Now,
        [hashtable]$NextMilestone,   # @{ Name; At } - the next milestone not yet due
        [int]$MinutesLeft            # minutes until NextMilestone.At
    )
    # TODO (owner): the team's time-box policy, in 5-10 lines.
    # Return one short line of advice (string) or $null for no advice.
    # Ideas to decide: when to warn (e.g. < 30 min to a milestone), when to
    # suggest /status or cuts, the hard 17:00 rule for the duel, what to say
    # after 20:00 (freeze: bug fixes only).
    return $null
}

$out = New-Object System.Collections.Generic.List[string]
$out.Add("[BeyondFest] Faza: $phase | Ora locala: $($now.ToString('yyyy-MM-dd HH:mm'))")

if ($phase -eq 'PRE-EVENT' -or $now -lt $buildStart) {
    $span = $buildStart - $now
    if ($span.TotalMinutes -gt 0) {
        $out.Add(("Pana la startul constructiei (12 dec 10:00): {0} zile {1} ore. Doar planificare si /setup; fara cod de produs (Art. 5.2)." -f [int][math]::Floor($span.TotalDays), $span.Hours))
    } else {
        $out.Add("Fereastra de constructie e deschisa, dar faza e inca PRE-EVENT: porneste cu /start (cere confirmarea owner-ului).")
    }
} elseif ($now -le $buildEnd) {
    $next = $milestones | Where-Object { $_.At -gt $now } | Select-Object -First 1
    if ($next) {
        $mins = [int][math]::Round(($next.At - $now).TotalMinutes)
        $out.Add(("Urmatorul milestone: {0} la {1} (in {2} min). Final la 22:00 (in {3} min)." -f $next.Name, $next.At.ToString('HH:mm'), $mins, [int][math]::Round(($buildEnd - $now).TotalMinutes)))
        $advice = Get-TimeboxAdvice -Now $now -NextMilestone $next -MinutesLeft $mins
        if ($advice) { $out.Add("Timebox: $advice") }
    }
} else {
    $out.Add("Constructia de pe 12 dec s-a incheiat. Predare: 13 dec 10:00-11:00 (/submit). Demo live: 11:00-13:00.")
}

if ($nextStep.Count -gt 0) {
    $out.Add("Pasul urmator (din .claude/memory/STARE.md):")
    $nextStep | Select-Object -First 6 | ForEach-Object { $out.Add("  $_") }
}
$out.Add("Sesiune noua: ruleaza /load-session pentru contextul complet.")

$out -join "`n"
