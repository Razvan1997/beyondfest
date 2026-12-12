<#
Starts the always-on demo instance from a folder made by tools/demo/build.sh.

  powershell -NoProfile -ExecutionPolicy Bypass -File tools\demo\run.ps1 -App <folder> [-Port 5173]

It runs as Production, with a database of its own (next to the app folders, in data\), on the port
the public tunnel points to. The secrets are read from user-secrets on this machine and handed to
the process as environment variables: they are never printed and never written into the app folder.
#>
param(
    [Parameter(Mandatory = $true)][string]$App,
    [int]$Port = 5173
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$App = (Resolve-Path $App).Path
$data = Join-Path (Split-Path -Parent $App) 'data'
New-Item -ItemType Directory -Force -Path $data | Out-Null

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
foreach ($line in (& dotnet user-secrets list --project (Join-Path $root 'src\BeyondFest.Server'))) {
    $at = $line.IndexOf(' = ')
    if ($at -lt 1) { continue }
    $name = $line.Substring(0, $at)
    if ($name.StartsWith('Auth:')) {
        Set-Item -Path ('Env:' + $name.Replace(':', '__')) -Value $line.Substring($at + 3)
    }
}
if (-not $env:Auth__JwtSigningKey -or -not $env:Auth__AdminPassword) {
    throw 'Auth:JwtSigningKey or Auth:AdminPassword is not set in user-secrets on this machine.'
}

$env:ASPNETCORE_ENVIRONMENT = 'Production'
$env:ASPNETCORE_URLS = "http://127.0.0.1:$Port"
$env:ConnectionStrings__Default = 'Data Source=' + (Join-Path $data 'beyondfest.db')

Set-Location $App
& dotnet (Join-Path $App 'BeyondFest.Server.dll')
exit $LASTEXITCODE
