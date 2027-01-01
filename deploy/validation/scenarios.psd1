@{
    Defaults = @{
        ComposeFile = '../compose.yaml'
        Build = $true
        WaitTimeout = 180
        BuildServices = @('frontend')
        StartServices = @('frontend')
        JobServices = @()
        HealthServices = @('frontend')
        PortVariables = @('FRONTEND_PORT')
        Endpoints = @(
            @{ Service = 'frontend'; Port = 80; Path = '/' }
        )
    }
    All = @('ci', 'local')
    Scenarios = @{
        ci = @{
            EnvironmentFile = '../environments/ci/.env.ci'
            Profile = 'ci'
            Action = 'up'
            TestServices = @('frontend_tests')
        }
        local = @{
            EnvironmentFile = '../environments/local/.env.local'
            Profile = 'local'
            Action = 'up'
        }
    }
}
