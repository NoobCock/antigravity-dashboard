param(
    [string]$OutFile = (Join-Path $PWD 'antigravity-pulse-diag.json'),
    [switch]$NoClipboard
)
$ErrorActionPreference = 'Continue'

function Hide-Secrets([string]$Text) {
    if ([string]::IsNullOrEmpty($Text)) { return $Text }
    $s = $Text -replace '(--(?:csrf_token|token|api[_-]?key|secret|password)(?:=|\s+)"?)([^\s"]+)', '$1[REDACTED]'
    if ($HOME) { $s = $s.Replace($HOME, '~') }
    if ($env:USERNAME) { $s = $s -replace [regex]::Escape($env:USERNAME), '[USER]' }
    return $s
}

function Read-SafeText([string]$Path, [int]$Tail = 0) {
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    try {
        if ($Tail -gt 0) {
            return @(Get-Content -LiteralPath $Path -Tail $Tail -Encoding UTF8 -ErrorAction Stop | ForEach-Object { Hide-Secrets "$_" })
        }
        return Hide-Secrets ([string](Get-Content -LiteralPath $Path -Raw -Encoding UTF8 -ErrorAction Stop))
    } catch {
        return "ERROR: $($_.Exception.Message)"
    }
}

$cimError = $null
$lsProcs = @()
$appProcs = @()
$sidecarProcs = @()
try {
    $allProcs = @(Get-CimInstance Win32_Process -ErrorAction Stop)
    foreach ($p in $allProcs) {
        $n = [string]$p.Name
        $cmd = [string]$p.CommandLine
        if ($n -match '^language_server') {
            $lsProcs += [pscustomobject]@{
                ProcessId  = $p.ProcessId
                Name       = $n
                Exe        = Hide-Secrets ([string]$p.ExecutablePath)
                CmdHidden  = ($null -eq $p.CommandLine -or $cmd -eq '')
                Standalone = [bool]($cmd -match '(?:^|\s)--standalone(?:\s|=|$)')
                HasCliCsrf = [bool]($cmd -match '--csrf_token')
                Args       = Hide-Secrets $cmd
            }
        } elseif ($n -match '^Antigravity\.exe$') {
            if ($cmd -notmatch '--type=') {
                $appProcs += [pscustomobject]@{
                    ProcessId = $p.ProcessId
                    Exe       = Hide-Secrets ([string]$p.ExecutablePath)
                    CmdHidden = ($null -eq $p.CommandLine -or $cmd -eq '')
                    Args      = Hide-Secrets $cmd
                }
            }
        } elseif ($cmd -match 'antigravity-pulse') {
            $sidecarProcs += [pscustomobject]@{
                ProcessId = $p.ProcessId
                Name      = $n
                Args      = Hide-Secrets $cmd
            }
        }
    }
} catch {
    $cimError = $_.Exception.Message
}

$pids = @($lsProcs | ForEach-Object { $_.ProcessId } | Where-Object { $_ })
$netstatLines = @()
$netstatError = $null
if ($pids.Count -gt 0) {
    try {
        $rawNet = @(netstat.exe -ano -p tcp 2>&1)
        $pidPattern = '^\s*TCP\s+\S+\s+(?:0\.0\.0\.0:0|\[::\]:0|\*:\*)\s+\S+\s+(' + ($pids -join '|') + ')\s*$'
        foreach ($line in $rawNet) {
            $str = "$line"
            if ($str -match $pidPattern) {
                $netstatLines += $str.Trim()
            }
        }
    } catch {
        $netstatError = $_.Exception.Message
    }
}

$tcpListen = @()
$tcpError = $null
if ($pids.Count -gt 0) {
    try {
        $tcpListen = @(Get-NetTCPConnection -State Listen -ErrorAction Stop |
            Where-Object { $pids -contains $_.OwningProcess } |
            Select-Object OwningProcess, LocalAddress, LocalPort)
    } catch {
        $tcpError = $_.Exception.Message
    }
}

$appData = if ($env:APPDATA) { $env:APPDATA } else { Join-Path $HOME 'AppData\Roaming' }
$localData = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $HOME 'AppData\Local' }
$settingsPath = Join-Path $localData 'AntigravityPulse\settings.json'
$pluginDir = Join-Path $HOME '.gemini\config\plugins\antigravity-pulse'
$panelRoot = Join-Path $HOME '.gemini\antigravity\sidecar_data\antigravity-pulse\panel'

$logCandidates = @(
    (Join-Path $appData 'Antigravity\logs\language_server.log'),
    (Join-Path $HOME '.gemini\antigravity\logs\language_server.log')
)
if ($env:AG_PULSE_LOG) { $logCandidates = @($env:AG_PULSE_LOG) + $logCandidates }
if ($env:AG_PULSE_PROFILE) { $logCandidates += (Join-Path $env:AG_PULSE_PROFILE 'logs\language_server.log') }

$logsInfo = @()
foreach ($lp in ($logCandidates | Select-Object -Unique)) {
    $exists = Test-Path -LiteralPath $lp
    $item = if ($exists) { Get-Item -LiteralPath $lp -ErrorAction SilentlyContinue } else { $null }
    $listenLines = @()
    if ($exists) {
        try {
            $listenLines = @(Select-String -LiteralPath $lp -Pattern 'listening on|gateway\.go' -ErrorAction SilentlyContinue |
                Select-Object -Last 10 |
                ForEach-Object { Hide-Secrets "$($_.Line)" })
        } catch {}
    }
    $logsInfo += [pscustomobject]@{
        Path      = Hide-Secrets $lp
        Exists    = $exists
        SizeBytes = if ($item) { $item.Length } else { $null }
        LastWrite = if ($item) { $item.LastWriteTime.ToString('yyyy-MM-ddTHH:mm:ssK') } else { $null }
        Recent    = $listenLines
    }
}

$devPortFile = Join-Path $appData 'Antigravity\DevToolsActivePort'
$devPortInfo = [pscustomobject]@{
    Path      = Hide-Secrets $devPortFile
    Exists    = (Test-Path -LiteralPath $devPortFile)
    PortLine  = if (Test-Path -LiteralPath $devPortFile) { [string](Get-Content -LiteralPath $devPortFile -TotalCount 1 -ErrorAction SilentlyContinue) } else { $null }
}

$osLocale = try { (Get-WinSystemLocale).Name } catch { [System.Globalization.CultureInfo]::CurrentCulture.Name }

$report = [pscustomobject]@{
    GeneratedAt      = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ssK')
    OsVersion        = [System.Environment]::OSVersion.VersionString
    OsLocale         = $osLocale
    PluginManifest   = Read-SafeText (Join-Path $pluginDir 'plugin.json')
    PulseSettings    = Read-SafeText $settingsPath
    DevToolsPort     = $devPortInfo
    CimError         = $cimError
    AppProcesses     = $appProcs
    LanguageServers  = $lsProcs
    SidecarProcesses = $sidecarProcs
    NetstatListen    = $netstatLines
    NetstatError     = $netstatError
    TcpListen        = $tcpListen
    TcpError         = $tcpError
    LanguageLogs     = $logsInfo
    IntegrationState = Read-SafeText (Join-Path $panelRoot 'data\integration-state.json')
    KeepAliveState   = Read-SafeText (Join-Path $panelRoot 'data\keepalive-state.json')
    ActiveSidecar    = Read-SafeText (Join-Path $panelRoot 'data\active-sidecar.json')
    SidecarLogTail   = Read-SafeText (Join-Path $panelRoot 'logs\sidecar.log') -Tail 25
    WidgetLogTail    = Read-SafeText (Join-Path $panelRoot 'logs\widget.log') -Tail 25
}

$json = $report | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($OutFile, $json + "`n", [System.Text.UTF8Encoding]::new($false))
Write-Output $json
Write-Host ""
Write-Host "Saved diagnostic report to: $OutFile" -ForegroundColor Green
if (-not $NoClipboard -and (Get-Command Set-Clipboard -ErrorAction SilentlyContinue)) {
    try {
        Set-Clipboard -Value $json
        Write-Host "Copied diagnostic JSON to clipboard (Ctrl+V to paste)." -ForegroundColor Cyan
    } catch {}
}
