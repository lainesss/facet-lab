# Deployment

Requires Docker Compose and PowerShell 7. Run the commands below from `deploy/`, the folder of this file.

`compose.yaml` defines services, build targets, dependencies, healthchecks and volumes.
`validation/scenarios.psd1` selects env files, profiles, actions and services;
`Defaults` supplies shared settings, `Scenarios` defines modes, and `All` selects a full run.
Paths in scenarios are relative to that file. Env files contain application and Compose values.

## Local stack

Build images, start the `local` stack and wait for healthchecks.

```bash
  pwsh -NoProfile -File ./validation/run.ps1 -Mode local -Build
```

Stop and remove containers and networks; keep data volumes.

```bash
  pwsh -NoProfile -File ./validation/run.ps1 -Mode local -Action down
```

Remove containers, networks and Compose-managed volumes; keep built images.

```bash
  pwsh -NoProfile -File ./validation/run.ps1 -Mode local -Action clean
```

## Checks

Build and start the `ci` stack, wait for healthchecks, then run its test containers
and configured HTTP probes.

```bash
  pwsh -NoProfile -File ./validation/validate.ps1 -Mode ci
```

Test containers must exit with code `0`. Build, startup, health or test errors fail
validation. Temporary containers, networks and volumes are removed after the run,
including test failures; built images are retained. Pre-commit runs separately.

GitHub CI runs enabled pre-commit checks, then all scenarios from `All`.
