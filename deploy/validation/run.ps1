[CmdletBinding()]
param(
    [string]$Mode = 'local',
    [ValidateSet('up', 'down', 'clean', 'build', 'logs', 'ps')]
    [string]$Action = 'up',
    [switch]$Build,
    [string]$ProjectName,
    [string]$ScenarioFile = "$PSScriptRoot/scenarios.psd1"
)

. "$PSScriptRoot/common.ps1"
$plans = @(Get-ValidationPlans -Mode @($Mode) -ScenarioFile $ScenarioFile)
if ($plans.Count -ne 1) { throw 'Select exactly one scenario for manual stack management' }
$settings = $plans[0].Settings
if ($settings.ContainsKey('RuntimeEnvironmentFile')) {
    $settings.EnvironmentFile = $settings.RuntimeEnvironmentFile
}
if (-not $ProjectName) {
    $repositoryName = Split-Path -Leaf (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
    $ProjectName = ($repositoryName.ToLower() -replace '[^a-z0-9_-]', '-') + '-' + $Mode.ToLower()
    $ProjectName = $ProjectName.TrimStart('-', '_')
}
if ($ProjectName -notmatch '^[a-z0-9][a-z0-9_-]*$') { throw 'Invalid Compose project name' }
$variables = Get-ScenarioEnvironment -Settings $settings -ProjectName $ProjectName
Invoke-WithEnvironment -Variables $variables -Command {
    switch ($Action) {
        'up' {
            $arguments = @('up', '-d')
            $arguments += if ($Build) { '--build' } else { '--no-build' }
            Invoke-Compose -Settings $settings -ProjectName $ProjectName -Arguments ($arguments + $settings.StartServices)
            foreach ($job in $settings.JobServices) {
                Wait-ComposeJob -Settings $settings -ProjectName $ProjectName -Service $job
            }
            if ($settings.HealthServices.Count) {
                Invoke-Compose -Settings $settings -ProjectName $ProjectName -Arguments (
                    @('up', '-d', '--no-build', '--wait', '--wait-timeout', [string]$settings.WaitTimeout) + $settings.HealthServices
                )
            }
        }
        'build' { Invoke-Compose -Settings $settings -ProjectName $ProjectName -Arguments (@('build') + $settings.BuildServices) }
        'down' { Invoke-Compose -Settings $settings -ProjectName $ProjectName -Arguments @('down', '--remove-orphans') }
        'clean' { Invoke-Compose -Settings $settings -ProjectName $ProjectName -Arguments @('down', '--volumes', '--remove-orphans') }
        'logs' { Invoke-Compose -Settings $settings -ProjectName $ProjectName -Arguments @('logs', '--tail', '100') }
        'ps' { Invoke-Compose -Settings $settings -ProjectName $ProjectName -Arguments @('ps', '--all') }
    }
}
