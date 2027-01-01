Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-ValidationPlans {
    param([string[]]$Mode, [string]$ScenarioFile)
    $scenarioPath = (Resolve-Path -LiteralPath $ScenarioFile).Path
    $configuration = Import-PowerShellDataFile -LiteralPath $scenarioPath
    if (-not $configuration.ContainsKey('Scenarios') -or -not $configuration.Scenarios.Count) {
        throw 'Scenario file must contain a nonempty Scenarios table'
    }
    $selected = @($Mode)
    if ('all' -in $Mode) {
        if ($Mode.Count -ne 1) { throw 'Select all or individual scenario names' }
        $selected = @(
            if ($configuration.ContainsKey('All')) { $configuration.All }
            else { $configuration.Scenarios.Keys | Sort-Object }
        )
    }
    if (-not $selected.Count) { throw 'No validation scenarios selected' }
    foreach ($name in $selected) {
        @{
            Name = $name
            Settings = Get-ScenarioSettings -Configuration $configuration -Name $name -BaseDirectory (Split-Path -Parent $scenarioPath)
        }
    }
}

function Get-ScenarioSettings {
    param([hashtable]$Configuration, [string]$Name, [string]$BaseDirectory)
    if (-not $Configuration.Scenarios.ContainsKey($Name)) { throw "Unknown scenario: $Name" }
    $settings = @{
        ComposeFile = '../compose.yaml'; ComposeOverrides = @()
        Profile = ''; Action = 'build'; Build = $true; WaitTimeout = 180
        StartServices = @(); BuildServices = @(); TestServices = @()
        JobServices = @(); HealthServices = @(); Endpoints = @(); PortVariables = @()
    }
    if ($Configuration.ContainsKey('Defaults')) {
        foreach ($key in $Configuration.Defaults.Keys) { $settings[$key] = $Configuration.Defaults[$key] }
    }
    foreach ($key in $Configuration.Scenarios[$Name].Keys) { $settings[$key] = $Configuration.Scenarios[$Name][$key] }
    if (-not $settings.ContainsKey('EnvironmentFile')) { throw "Scenario $Name must select EnvironmentFile" }
    if ($settings.Action -notin @('config', 'build', 'up', 'run')) { throw "Unsupported scenario action: $($settings.Action)" }
    if ($settings.Build -isnot [bool] -or [int]$settings.WaitTimeout -le 0) { throw "Invalid build/wait settings for scenario $Name" }
    foreach ($key in @('ComposeFile', 'EnvironmentFile', 'RuntimeEnvironmentFile')) {
        if ($settings.ContainsKey($key) -and -not [IO.Path]::IsPathRooted($settings[$key])) {
            $settings[$key] = [IO.Path]::GetFullPath((Join-Path $BaseDirectory $settings[$key]))
        }
    }
    $settings.ComposeOverrides = @($settings.ComposeOverrides | ForEach-Object {
        if ([IO.Path]::IsPathRooted($_)) { $_ }
        else { [IO.Path]::GetFullPath((Join-Path $BaseDirectory $_)) }
    })
    return $settings
}

function Get-ScenarioEnvironment {
    param([hashtable]$Settings, [string]$ProjectName, [switch]$Validation)
    # Let Compose read env values itself, without inherited values overriding them.
    $variables = @{}
    foreach ($line in (Get-Content -LiteralPath $Settings.EnvironmentFile)) {
        if ($line -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=') {
            $variables[$Matches[1]] = $null
        }
    }
    foreach ($name in @('COMPOSE_FILE', 'COMPOSE_PROFILES', 'COMPOSE_ENV_FILES')) { $variables[$name] = $null }
    $variables.COMPOSE_PROJECT_NAME = $ProjectName
    $variables.RUNTIME_ENV_FILE = $Settings.EnvironmentFile
    if ($Validation) {
        foreach ($name in $Settings.PortVariables) { $variables[$name] = '0' }
        # The network shared with the collector is the server's, not this run's.
        $variables.OBSERVABILITY_NETWORK_EXTERNAL = 'false'
        $variables.OBSERVABILITY_NETWORK_NAME = "${ProjectName}_observability"
    }
    return $variables
}

function Invoke-WithEnvironment {
    param([hashtable]$Variables, [scriptblock]$Command)
    $previous = @{}
    foreach ($name in $Variables.Keys) {
        $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        $value = if ($null -eq $Variables[$name]) { [NullString]::Value } else { [string]$Variables[$name] }
        [Environment]::SetEnvironmentVariable($name, $value, 'Process')
    }
    try { & $Command }
    finally {
        foreach ($name in $previous.Keys) {
            $value = if ($null -eq $previous[$name]) { [NullString]::Value } else { $previous[$name] }
            [Environment]::SetEnvironmentVariable($name, $value, 'Process')
        }
    }
}

function Invoke-Compose {
    param([hashtable]$Settings, [string]$ProjectName, [string[]]$Arguments)
    $options = @('compose', '--project-name', $ProjectName,
        '--env-file', $Settings.EnvironmentFile, '-f', $Settings.ComposeFile)
    foreach ($path in $Settings.ComposeOverrides) { $options += @('-f', $path) }
    if ($Settings.Profile) { $options += @('--profile', $Settings.Profile) }
    & docker @options @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Compose failed ($LASTEXITCODE): $($Arguments -join ' ')" }
}

function Get-ComposeModel {
    param([hashtable]$Settings, [string]$ProjectName)
    $json = Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments @('config', '--format', 'json')
    return (($json -join "`n") | ConvertFrom-Json -AsHashtable)
}

function Assert-ValidationModel {
    param([hashtable]$Model, [hashtable]$Settings, [string]$ProjectName)
    # Cleanup removes volumes, so validation must own its temporary resources.
    if ($Model.name -ne $ProjectName) { throw 'Unexpected Compose project name' }
    foreach ($kind in @('volumes', 'networks')) {
        if (-not $Model.ContainsKey($kind)) { continue }
        foreach ($resource in $Model[$kind].Values) {
            if (($resource.ContainsKey('external') -and $resource.external) -or
                (-not $resource.name.StartsWith("$ProjectName`_") -and $resource.name -ne "0-$ProjectName")) {
                throw "Validation $kind must belong to the temporary project"
            }
        }
    }
    foreach ($service in $Model.services.Values) {
        if ($service.ContainsKey('container_name')) { throw 'Validation services must not fix container_name' }
    }
    foreach ($endpoint in $Settings.Endpoints) {
        if ($endpoint.ContainsKey('CheckScript')) { throw 'Endpoint CheckScript is not supported; use a TestServices container' }
    }
}

function Wait-ComposeJob {
    param([hashtable]$Settings, [string]$ProjectName, [string]$Service)
    $deadline = [DateTime]::UtcNow.AddSeconds([int]$Settings.WaitTimeout)
    do {
        $output = Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments @('ps', '--all', '--format', 'json', $Service)
        try { $records = @(($output -join "`n") | ConvertFrom-Json) }
        catch { $records = @($output | ForEach-Object { $_ | ConvertFrom-Json }) }
        if (-not $records.Count) { throw "Job was not created: $Service" }
        $complete = $true
        foreach ($job in $records) {
            if ($job.State -ne 'exited') { $complete = $false; continue }
            if ([int]$job.ExitCode -ne 0) { throw "Job failed: $Service ($($job.ExitCode))" }
        }
        if ($complete) { return }
        Start-Sleep -Seconds 1
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Job timed out: $Service"
}

function Test-ScenarioEndpoint {
    param([hashtable]$Settings, [string]$ProjectName, [hashtable]$Endpoint)
    if ($Endpoint.ContainsKey('CheckScript')) { throw 'Endpoint CheckScript is not supported; use a TestServices container' }
    $published = Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments @('port', $Endpoint.Service, [string]$Endpoint.Port)
    $address = ($published | Select-Object -First 1).Trim()
    if ($address -notmatch ':(\d+)$') { throw "Unexpected published address: $address" }
    $url = "http://127.0.0.1:$($Matches[1])$($Endpoint.Path)"
    $response = Invoke-WebRequest -Uri $url -TimeoutSec 10 -SkipHttpErrorCheck
    $expected = if ($Endpoint.ContainsKey('Status')) { [int]$Endpoint.Status } else { 200 }
    if ([int]$response.StatusCode -ne $expected) { throw "Endpoint check failed: $url" }
}

function Invoke-ValidationScenario {
    param([hashtable]$Settings, [string]$ProjectName)
    $cleanup = $false
    $failed = $false
    $model = Get-ComposeModel -Settings $Settings -ProjectName $ProjectName
    if ($Settings.Action -in @('up', 'run')) {
        Assert-ValidationModel -Model $model -Settings $Settings -ProjectName $ProjectName
    }
    try {
        if ($Settings.Action -eq 'config') { return }
        if ($Settings.Build -or $Settings.Action -eq 'build') {
            Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments (@('build') + $Settings.BuildServices + $Settings.TestServices)
        }
        if ($Settings.Action -eq 'build') { return }
        $cleanup = $true
        if ($Settings.Action -eq 'up') {
            if (-not $Settings.StartServices.Count) { throw 'Action up requires StartServices' }
            Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments (@('up', '-d', '--no-build') + $Settings.StartServices)
            foreach ($job in $Settings.JobServices) { Wait-ComposeJob -Settings $Settings -ProjectName $ProjectName -Service $job }
            if ($Settings.HealthServices.Count) {
                Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments (@('up', '-d', '--no-build', '--wait', '--wait-timeout', [string]$Settings.WaitTimeout) + $Settings.HealthServices)
            }
        }
        foreach ($service in $Settings.TestServices) {
            $arguments = @('run', '--rm', '-T', '--interactive=false')
            if ($Settings.Action -eq 'up') { $arguments += '--no-deps' }
            Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments ($arguments + $service)
        }
        foreach ($endpoint in $Settings.Endpoints) { Test-ScenarioEndpoint -Settings $Settings -ProjectName $ProjectName -Endpoint $endpoint }
    }
    catch {
        $failed = $true
        if ($cleanup) {
            try { Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments @('logs', '--no-color', '--tail', '100') }
            catch { Write-Warning 'Could not collect container logs' }
        }
        throw
    }
    finally {
        if ($cleanup) {
            try { Invoke-Compose -Settings $Settings -ProjectName $ProjectName -Arguments @('down', '--volumes', '--remove-orphans') }
            catch {
                if (-not $failed) { throw }
                Write-Warning "Cleanup also failed: $_"
            }
        }
    }
}
