<#
.SYNOPSIS
  BeyondFest machine setup: checks (and optionally installs) the general tools
  needed on the home PC or on the contest laptop. Creates NO project code.

.PARAMETER Target
  pc     = home workstation (development, server, tunnel)
  laptop = contest laptop (remote client, phone mirroring, local fallback)

.PARAMETER Install
  Without it: report only (nothing is changed).
  With it: installs missing tools via winget and applies power settings (pc).

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File setup-machine.ps1 -Target pc
  powershell -NoProfile -ExecutionPolicy Bypass -File setup-machine.ps1 -Target pc -Install
#>
[CmdletBinding()]
param(
    [ValidateSet('pc', 'laptop')]
    [string]$Target = 'pc',
    [switch]$Install
)

$ErrorActionPreference = 'Continue'
$results = New-Object System.Collections.Generic.List[object]

function Add-Result {
    param([string]$Area, [string]$Item, [string]$Status, [string]$Detail, [bool]$Blocker)
    $results.Add([pscustomobject]@{
        Area = $Area; Item = $Item; Status = $Status; Detail = $Detail; Blocker = $Blocker
    })
}

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
}

function Get-CommandOutput {
    param([string]$Exe, [string[]]$Arguments)
    $cmd = Get-Command $Exe -ErrorAction SilentlyContinue
    if (-not $cmd) { return $null }
    try {
        $out = & $cmd.Source @Arguments 2>&1 | Out-String
        return $out.Trim()
    } catch {
        return $null
    }
}

# ---------------------------------------------------------------------------
# Tool catalog. Required = missing tool blocks the verdict for this target.
# Check = scriptblock returning a version string (or $null if missing/too old).
# ---------------------------------------------------------------------------
$tools = @(
    @{ Name = 'Git'; Winget = 'Git.Git'; Targets = @('pc', 'laptop'); Required = @('pc', 'laptop')
       Check = { Get-CommandOutput 'git' @('--version') } },
    @{ Name = '.NET 10 SDK'; Winget = 'Microsoft.DotNet.SDK.10'; Targets = @('pc', 'laptop'); Required = @('pc', 'laptop')
       Check = {
           $sdks = Get-CommandOutput 'dotnet' @('--list-sdks')
           if ($sdks -and ($sdks -match '(?m)^10\.')) { ($sdks -split "`n" | Where-Object { $_ -match '^10\.' } | Select-Object -Last 1).Trim() } else { $null }
       } },
    # Pinned to the 24 line: the home PC runs Node 24, and OpenJS.NodeJS.LTS now resolves to Node 26.
    @{ Name = 'Node.js 24 (>= 22)'; Winget = 'OpenJS.NodeJS.24'; Targets = @('pc', 'laptop'); Required = @('pc', 'laptop')
       Check = {
           $v = Get-CommandOutput 'node' @('--version')
           if ($v -and $v -match '^v(\d+)\.' -and [int]$Matches[1] -ge 22) { $v } else { $null }
       } },
    @{ Name = 'GitHub CLI'; Winget = 'GitHub.cli'; Targets = @('pc', 'laptop'); Required = @('pc')
       Check = { $v = Get-CommandOutput 'gh' @('--version'); if ($v) { ($v -split "`n")[0] } else { $null } } },
    @{ Name = 'VS Code'; Winget = 'Microsoft.VisualStudioCode'; Targets = @('pc', 'laptop'); Required = @()
       Check = { $v = Get-CommandOutput 'code' @('--version'); if ($v) { ($v -split "`n")[0] } else { $null } } },
    @{ Name = 'ngrok'; Winget = 'Ngrok.Ngrok'; Targets = @('pc', 'laptop'); Required = @()
       Check = { Get-CommandOutput 'ngrok' @('version') } },
    @{ Name = 'cloudflared'; Winget = 'Cloudflare.cloudflared'; Targets = @('pc', 'laptop'); Required = @()
       Check = { $v = Get-CommandOutput 'cloudflared' @('--version'); if ($v) { ($v -split "`n")[0] } else { $null } } },
    @{ Name = 'Tailscale'; Winget = 'Tailscale.Tailscale'; Targets = @('pc', 'laptop'); Required = @()
       Check = { $v = Get-CommandOutput 'tailscale' @('version'); if ($v) { ($v -split "`n")[0] } else { $null } } },
    @{ Name = 'AnyDesk'; Winget = 'AnyDesk.AnyDesk'; Targets = @('pc', 'laptop'); Required = @('pc', 'laptop')
       Check = {
           $paths = @("${env:ProgramFiles(x86)}\AnyDesk\AnyDesk.exe", "$env:ProgramFiles\AnyDesk\AnyDesk.exe")
           $found = $paths | Where-Object { Test-Path $_ } | Select-Object -First 1
           if ($found) { (Get-Item $found).VersionInfo.ProductVersion }
           elseif (Get-Command 'AnyDesk' -ErrorAction SilentlyContinue) { 'found on PATH' }
           elseif (Get-Process -Name 'AnyDesk' -ErrorAction SilentlyContinue) { 'running (portable build)' }
           else { $null }
       } },
    @{ Name = 'Google Chrome'; Winget = 'Google.Chrome'; Targets = @('pc', 'laptop'); Required = @('pc', 'laptop')
       Check = {
           $paths = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
           $found = $paths | Where-Object { Test-Path $_ } | Select-Object -First 1
           if ($found) { (Get-Item $found).VersionInfo.ProductVersion } else { $null }
       } },
    @{ Name = 'Android platform-tools (adb)'; Winget = 'Google.PlatformTools'; Targets = @('laptop', 'pc'); Required = @('laptop')
       Check = { $v = Get-CommandOutput 'adb' @('version'); if ($v) { ($v -split "`n")[0] } else { $null } } },
    @{ Name = 'scrcpy'; Winget = 'Genymobile.scrcpy'; Targets = @('laptop', 'pc'); Required = @('laptop')
       Check = { $v = Get-CommandOutput 'scrcpy' @('--version'); if ($v) { ($v -split "`n")[0] } else { $null } } },
    # Pitch films (docs/analiza/07): frames are rendered in Chrome and encoded by ffmpeg on the pc.
    @{ Name = 'ffmpeg'; Winget = 'Gyan.FFmpeg'; Targets = @('pc', 'laptop'); Required = @('pc')
       Check = {
           $v = Get-CommandOutput 'ffmpeg' @('-version')
           if ($v) { (($v -split "`n")[0] -split ' Copyright')[0] }
           else {
               $exe = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Gyan.FFmpeg*\*\bin\ffmpeg.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
               if ($exe) { "found (not on PATH yet): $($exe.FullName)" } else { $null }
           }
       } }
)

Write-Host ""
Write-Host "=== BeyondFest setup :: target=$Target :: mode=$(if ($Install) { 'INSTALL' } else { 'REPORT ONLY' }) ===" -ForegroundColor Cyan

# --- Machine facts ----------------------------------------------------------
try {
    $os = Get-CimInstance Win32_OperatingSystem
    $cs = Get-CimInstance Win32_ComputerSystem
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
    $ramGb = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
    Add-Result 'machine' 'OS' 'info' "$($os.Caption) build $($os.BuildNumber)" $false
    Add-Result 'machine' 'CPU' 'info' "$($cpu.Name.Trim()) ($($cpu.NumberOfCores) cores / $($cpu.NumberOfLogicalProcessors) threads)" $false
    $gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) -join '; '
    Add-Result 'machine' 'GPU' 'info' "$gpus (pitch films render on the GPU in Chrome)" $false
    $minRam = if ($Target -eq 'pc') { 16 } else { 8 }
    $ramStatus = if ($ramGb -ge $minRam) { 'ok' } else { 'warn' }
    Add-Result 'machine' 'RAM' $ramStatus "$ramGb GB (target $Target expects >= $minRam GB)" $false
} catch {
    Add-Result 'machine' 'facts' 'warn' "could not read machine info: $($_.Exception.Message)" $false
}

$projectDrive = (Get-Location).Drive
if ($projectDrive) {
    $freeGb = [math]::Round($projectDrive.Free / 1GB, 1)
    $diskStatus = if ($freeGb -ge 20) { 'ok' } else { 'warn' }
    Add-Result 'machine' "Free disk ($($projectDrive.Name):)" $diskStatus "$freeGb GB free (want >= 20 GB)" $false
}

# --- winget -----------------------------------------------------------------
$winget = Get-Command winget -ErrorAction SilentlyContinue
if ($winget) {
    Add-Result 'machine' 'winget' 'ok' 'available' $false
} else {
    Add-Result 'machine' 'winget' 'missing' 'install "App Installer" from Microsoft Store; needed for -Install' $Install.IsPresent
}

# --- Tools ------------------------------------------------------------------
foreach ($t in $tools) {
    if ($Target -notin $t.Targets) { continue }
    $isRequired = $Target -in $t.Required
    $version = & $t.Check
    if (-not $version -and $Install -and $winget) {
        Write-Host "Installing $($t.Name) ($($t.Winget))..." -ForegroundColor Yellow
        & winget install --id $t.Winget --exact --silent --accept-package-agreements --accept-source-agreements | Out-Host
        Update-SessionPath
        $version = & $t.Check
    }
    if ($version) {
        Add-Result 'tool' $t.Name 'ok' $version $false
    } else {
        $hint = "winget install --id $($t.Winget) --exact"
        Add-Result 'tool' $t.Name 'missing' $hint $isRequired
    }
}

# --- dotnet-ef global tool ----------------------------------------------------
if (Get-Command dotnet -ErrorAction SilentlyContinue) {
    $ef = Get-CommandOutput 'dotnet' @('ef', '--version')
    if ((-not $ef -or $ef -match 'not found|Could not execute') -and $Install) {
        # Pinned to the 10.x line so the tool matches EF Core 10 on both machines.
        & dotnet tool install --global dotnet-ef --version '10.*' | Out-Host
        $ef = Get-CommandOutput 'dotnet' @('ef', '--version')
    }
    if ($ef -and $ef -notmatch 'not found|Could not execute') {
        Add-Result 'tool' 'dotnet-ef' 'ok' (($ef -split "`n") | Select-Object -Last 1).Trim() $false
    } else {
        Add-Result 'tool' 'dotnet-ef' 'missing' "dotnet tool install --global dotnet-ef --version '10.*'" ($Target -eq 'pc')
    }
}

# --- Claude Code (check only; installed with the official installer) ----------
$claude = Get-CommandOutput 'claude' @('--version')
if ($claude) {
    Add-Result 'tool' 'Claude Code' 'ok' $claude $false
} else {
    Add-Result 'tool' 'Claude Code' 'missing' 'install from https://code.claude.com/docs (official installer), then run: claude' ($Target -eq 'pc')
}

# --- Accounts and configuration (never print secret values) -------------------
$gitName = Get-CommandOutput 'git' @('config', '--global', 'user.name')
$gitMail = Get-CommandOutput 'git' @('config', '--global', 'user.email')
if ($gitName -and $gitMail) {
    Add-Result 'config' 'git identity' 'ok' "user.name set, user.email set" $false
} else {
    Add-Result 'config' 'git identity' 'missing' 'git config --global user.name "..." ; git config --global user.email "..."' $true
}

if (Get-Command gh -ErrorAction SilentlyContinue) {
    & gh auth status 1>$null 2>$null
    if ($LASTEXITCODE -eq 0) {
        Add-Result 'config' 'GitHub login (gh)' 'ok' 'authenticated' $false
    } else {
        Add-Result 'config' 'GitHub login (gh)' 'missing' 'run: gh auth login' ($Target -eq 'pc')
    }
}

if (Get-Command ngrok -ErrorAction SilentlyContinue) {
    $ngrokCheck = Get-CommandOutput 'ngrok' @('config', 'check')
    if ($LASTEXITCODE -eq 0) {
        Add-Result 'config' 'ngrok config' 'ok' 'config valid (authtoken presence not printed)' $false
    } else {
        Add-Result 'config' 'ngrok config' 'warn' 'run: ngrok config add-authtoken <token from dashboard.ngrok.com>' $false
    }
}

if (Get-Command tailscale -ErrorAction SilentlyContinue) {
    & tailscale status 1>$null 2>$null
    if ($LASTEXITCODE -eq 0) {
        Add-Result 'config' 'Tailscale' 'ok' 'connected' $false
    } else {
        Add-Result 'config' 'Tailscale' 'warn' 'open Tailscale and log in (same account on pc and laptop)' $false
    }
}

# --- OpenSSH Server (pc): lets the second team member work via VS Code Remote-SSH ---
# No runtime AI key is checked: the AI Game Master runs in scripted demo mode.
if ($Target -eq 'pc') {
    $sshd = Get-Service -Name sshd -ErrorAction SilentlyContinue
    $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $sshd -and $Install -and $isAdmin) {
        Add-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0' | Out-Null
        $sshd = Get-Service -Name sshd -ErrorAction SilentlyContinue
    }
    if ($sshd -and $Install -and $isAdmin -and $sshd.Status -ne 'Running') {
        Set-Service -Name sshd -StartupType Automatic
        Start-Service sshd
        $sshd = Get-Service -Name sshd -ErrorAction SilentlyContinue
    }
    if ($sshd -and $sshd.Status -eq 'Running') {
        Add-Result 'config' 'OpenSSH Server (sshd)' 'ok' 'running (teammate: VS Code Remote-SSH over Tailscale)' $false
    } elseif ($sshd) {
        Add-Result 'config' 'OpenSSH Server (sshd)' 'warn' 'installed but not running: Start-Service sshd; Set-Service sshd -StartupType Automatic (admin)' $false
    } else {
        $how = if ($isAdmin) { 'run setup with -Install' } else { 'run setup from an ADMIN terminal with -Install, or Settings > System > Optional features > OpenSSH Server' }
        Add-Result 'config' 'OpenSSH Server (sshd)' 'warn' "not installed - $how" $false
    }
}

# --- Phone (laptop, or pc with adb) -------------------------------------------
if (Get-Command adb -ErrorAction SilentlyContinue) {
    $devices = Get-CommandOutput 'adb' @('devices')
    $lines = @($devices -split "`n" | Where-Object { $_ -match '\tdevice\s*$' })
    if ($lines.Count -gt 0) {
        $model = Get-CommandOutput 'adb' @('shell', 'getprop', 'ro.product.model')
        Add-Result 'phone' 'adb device' 'ok' "connected: $model" $false
        $arcore = Get-CommandOutput 'adb' @('shell', 'pm', 'list', 'packages', 'com.google.ar.core')
        if ($arcore -match 'com.google.ar.core') {
            Add-Result 'phone' 'Google Play Services for AR' 'ok' 'installed (com.google.ar.core)' $false
        } else {
            Add-Result 'phone' 'Google Play Services for AR' 'missing' 'install from Play Store; if unavailable, this phone cannot be the AR demo phone' ($Target -eq 'laptop')
        }
    } else {
        $phoneBlocker = $false
        Add-Result 'phone' 'adb device' 'warn' 'no phone connected/authorized (USB debugging on, accept the RSA prompt)' $phoneBlocker
    }
}

# --- Power settings (pc) -------------------------------------------------------
if ($Target -eq 'pc') {
    if ($Install) {
        & powercfg /change standby-timeout-ac 0 | Out-Null
        & powercfg /change hibernate-timeout-ac 0 | Out-Null
        & powercfg /change monitor-timeout-ac 30 | Out-Null
        Add-Result 'power' 'sleep / hibernate on AC' 'ok' 'disabled (monitor off after 30 min)' $false
    } else {
        Add-Result 'power' 'sleep / hibernate on AC' 'info' 'will be disabled with -Install (powercfg)' $false
    }
    Add-Result 'power' 'Windows Update' 'manual' 'Settings > Windows Update > Pause updates (cover 11-13 Dec)' $false
    Add-Result 'power' 'Network' 'manual' 'prefer Ethernet; AnyDesk unattended access with strong password + 2FA' $false
}

# --- Report ---------------------------------------------------------------------
Write-Host ""
$results | Format-Table Area, Item, Status, Detail -AutoSize -Wrap | Out-Host

$blockers = @($results | Where-Object { $_.Blocker })
$missing = @($results | Where-Object { $_.Status -eq 'missing' -and -not $_.Blocker })
Write-Host ""
if ($blockers.Count -eq 0) {
    Write-Host "VERDICT: READY for $Target ($($missing.Count) optional item(s) missing)" -ForegroundColor Green
} else {
    Write-Host "VERDICT: NOT READY for $Target - $($blockers.Count) blocker(s):" -ForegroundColor Red
    $blockers | ForEach-Object { Write-Host "  - $($_.Item): $($_.Detail)" -ForegroundColor Red }
}

# Machine-readable summary for Claude (single line, last line of output).
$summary = [pscustomobject]@{
    target   = $Target
    install  = $Install.IsPresent
    ready    = ($blockers.Count -eq 0)
    blockers = @($blockers | ForEach-Object { $_.Item })
    missing  = @($missing | ForEach-Object { $_.Item })
}
Write-Output ("SETUP_SUMMARY " + ($summary | ConvertTo-Json -Compress))
