@echo off
setlocal
pushd "%~dp0.." || exit /b 1

set "runtimeArchitecture=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "runtimeArchitecture=%PROCESSOR_ARCHITEW6432%"

call :ensureNode
if errorlevel 1 goto failed

cd frontend
if not exist "node_modules\.bin\vite.cmd" (
    call npm.cmd ci
    if errorlevel 1 goto failed
)

call npm.cmd run dev -- --open
if errorlevel 1 goto failed

popd
exit /b 0

:failed
set "launcherExitCode=%errorlevel%"
echo [FACET LAB] Startup failed with exit code %launcherExitCode%. 1>&2
pause
popd
exit /b %launcherExitCode%

:ensureNode
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major === 24 && minor >= 15 ? 0 : 1)" >nul 2>&1
if not errorlevel 1 (
    where npm.cmd >nul 2>&1
    if not errorlevel 1 exit /b 0
)

if /i "%runtimeArchitecture%"=="AMD64" (
    set "RUNTIME_ARCHIVE=node-v24.15.0-win-x64"
    set "RUNTIME_SHA256=cc5149eabd53779ce1e7bdc5401643622d0c7e6800ade18928a767e940bb0e62"
) else if /i "%runtimeArchitecture%"=="ARM64" (
    set "RUNTIME_ARCHIVE=node-v24.15.0-win-arm64"
    set "RUNTIME_SHA256=c9eb7402eda26e2ba7e44b6727fc85a8de56c5095b1f71ebd3062892211aa116"
) else goto unsupported

set "RUNTIME_URL=https://nodejs.org/dist/v24.15.0"
set "RUNTIME_DIRECTORY=%RUNTIME_ARCHIVE%"
set "RUNTIME_EXE=node.exe"

:installRuntime
set "runtimeDirectory=%CD%\.cache\%RUNTIME_DIRECTORY%"
if not exist "%runtimeDirectory%\%RUNTIME_EXE%" (
    echo [FACET LAB] Installing %RUNTIME_DIRECTORY% in the project cache.
    powershell.exe -NoProfile -NonInteractive -Command ^
        "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue';" ^
        "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12;" ^
        "$cache = Join-Path (Get-Location).Path '.cache'; $name = $env:RUNTIME_ARCHIVE;" ^
        "$target = Join-Path $cache $env:RUNTIME_DIRECTORY; $temp = Join-Path $cache ([guid]::NewGuid());" ^
        "New-Item -ItemType Directory -Path $temp -Force | Out-Null;" ^
        "$temp = (Resolve-Path -LiteralPath $temp).ProviderPath;" ^
        "if ((Split-Path -Parent $temp) -ne $cache) { throw 'Invalid runtime staging path.' }" ^
        "try {" ^
        "    $archive = Join-Path $temp ($name + '.zip');" ^
        "    Invoke-WebRequest -UseBasicParsing -TimeoutSec 120 -Uri ($env:RUNTIME_URL + '/' + $name + '.zip') -OutFile $archive;" ^
        "    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $env:RUNTIME_SHA256) { throw 'Runtime archive checksum does not match.' }" ^
        "    $unpacked = Join-Path $temp 'unpacked'; Expand-Archive -LiteralPath $archive -DestinationPath $unpacked;" ^
        "    $source = Join-Path $unpacked $name;" ^
        "    if (!(Test-Path -LiteralPath $source)) { $source = $unpacked }" ^
        "    if (!(Test-Path -LiteralPath (Join-Path $source $env:RUNTIME_EXE))) { throw 'Runtime executable was missing from the archive.' }" ^
        "    try { [IO.Directory]::Move($source, $target) }" ^
        "    catch { if (!(Test-Path -LiteralPath (Join-Path $target $env:RUNTIME_EXE))) { throw } }" ^
        "} finally { Remove-Item -LiteralPath $temp -Recurse -Force }"
    if errorlevel 1 exit /b 1
)

set "PATH=%runtimeDirectory%;%PATH%"
exit /b 0

:unsupported
echo [FACET LAB] Automatic runtime setup requires x64 or ARM64 Windows. 1>&2
exit /b 1
