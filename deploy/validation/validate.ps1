[CmdletBinding()]
param(
    [string[]]$Mode = @('all'),
    [string]$ScenarioFile = "$PSScriptRoot/scenarios.psd1"
)

. "$PSScriptRoot/common.ps1"
$plans = @(Get-ValidationPlans -Mode $Mode -ScenarioFile $ScenarioFile)
if (-not @($plans).Count) { throw 'No validation scenarios selected' }
foreach ($plan in $plans) {
    $name = $plan.Name
    $settings = $plan.Settings
    $projectName = 'validation-' + ($name.ToLower() -replace '[^a-z0-9_-]', '-') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
    Write-Host "Validating scenario: $name"
    $variables = Get-ScenarioEnvironment -Settings $settings -ProjectName $projectName -Validation
    Invoke-WithEnvironment -Variables $variables -Command {
        Invoke-ValidationScenario -Settings $settings -ProjectName $projectName
    }
    Write-Host "Scenario passed: $name"
}
