# Run from PowerShell 7 after npm ci --prefix desktop.
param([ValidateRange(1, 15)][int] $Rounds = 5)
$ErrorActionPreference = "Stop"
if (-not $IsWindows) { throw "This benchmark uses Windows process counters." }
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$electron = Join-Path $repoRoot "desktop/node_modules/electron/dist/electron.exe"

function Get-TreeSample([int] $rootProcess) {
    $rows = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,KernelModeTime,UserModeTime,PrivatePageCount
    $ids = [Collections.Generic.HashSet[uint32]]::new()
    [void] $ids.Add($rootProcess)
    do {
        $added = $false
        foreach ($row in $rows) {
            if ($ids.Contains($row.ParentProcessId) -and $ids.Add($row.ProcessId)) { $added = $true }
        }
    } while ($added)
    $tree = @($rows | Where-Object { $ids.Contains($_.ProcessId) })
    $cpu = 0.0
    $private = 0.0
    foreach ($row in $tree) {
        $cpu += ([double]$row.KernelModeTime + [double]$row.UserModeTime) / 10000
        $private += [double]$row.PrivatePageCount / 1MB
    }
    [pscustomobject]@{ members = ($tree.ProcessId | Sort-Object) -join ","; privateMiB = $private; cpuMs = $cpu; count = $tree.Count }
}

function Measure-Electron {
    $tempBase = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $root = [IO.Directory]::CreateTempSubdirectory("workbench-host-bench-").FullName
    $projects = Join-Path $root "projects"
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.WorkingDirectory = $repoRoot
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.Environment["LOCAL_API_DESKTOP_DATA"] = $root
    $start.FileName = $electron
    $start.ArgumentList.Add("desktop")
    $process = $null
    try {
        $clock = [Diagnostics.Stopwatch]::StartNew()
        $process = [Diagnostics.Process]::Start($start)
        # Drain both streams so startup cannot block on a full output pipe.
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        do {
            if ($process.HasExited -or $clock.Elapsed.TotalSeconds -ge 45) { throw "Electron did not load the sample project" }
            Start-Sleep -Milliseconds 50
            $sample = Get-ChildItem -Path (Join-Path $projects "*/apis/*.json") -File -ErrorAction SilentlyContinue | Select-Object -First 1
        } until ($sample)
        $readyMs = $clock.Elapsed.TotalMilliseconds
        Start-Sleep -Seconds 2
        $first = Get-TreeSample $process.Id
        $idleClock = [Diagnostics.Stopwatch]::StartNew()
        Start-Sleep -Seconds 5
        $last = Get-TreeSample $process.Id
        $idleMs = $idleClock.Elapsed.TotalMilliseconds
        if ($first.members -ne $last.members) { throw "Electron process tree changed during the idle sample" }
        [pscustomobject]@{
            host = "electron"; readyMs = [Math]::Round($readyMs, 1); processes = $last.count
            privateMiB = [Math]::Round($last.privateMiB, 2)
            visibleIdleCpuMsPerSecond = [Math]::Round(($last.cpuMs - $first.cpuMs) * 1000 / $idleMs, 2)
        }
    } finally {
        if ($process) {
            if (-not $process.HasExited) { $process.Kill($true); $process.WaitForExit() }
            $process.Dispose()
        }
        $target = [IO.Path]::GetFullPath($root)
        if ([IO.Path]::GetDirectoryName($target) -ne $tempBase.TrimEnd([IO.Path]::DirectorySeparatorChar) -or
            -not [IO.Path]::GetFileName($target).StartsWith("workbench-host-bench-")) { throw "Unexpected fixture path" }
        for ($attempt = 0; ; $attempt++) {
            try { Remove-Item -LiteralPath $target -Recurse -Force; break } catch {
                if ($attempt -ge 8) { throw }
                Start-Sleep -Milliseconds 250
            }
        }
    }
}
$samples = @(for ($round = 0; $round -lt $Rounds; $round++) {
    Measure-Electron
})
ConvertTo-Json -InputObject $samples -Depth 3
