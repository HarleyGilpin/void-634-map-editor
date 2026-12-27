@echo off
setlocal
title Map maker
cd /d "%~dp0"

rem Gradle uses the Java of JAVA_HOME, and that is often an old one. So look for a JDK 21, and use it only in this window.
set "FOUND="
call :look "%JAVA_HOME%"
call :look "%JDK_HOME%"
for %%P in ("%ProgramFiles%" "%ProgramW6432%" "%LOCALAPPDATA%\Programs") do (
    for %%V in ("Eclipse Adoptium" "Java" "Microsoft" "Zulu" "Amazon Corretto" "BellSoft" "Semeru") do (
        for /d %%D in ("%%~P\%%~V\*21*") do call :look "%%~D"
    )
)
for /d %%D in ("%USERPROFILE%\.jdks\*21*") do call :look "%%~D"
for /f "delims=" %%J in ('where javac 2^>nul') do call :look "%%~dpJ.."

if not defined FOUND (
    echo The map maker needs Java 21, the JDK, and it is not on this computer.
    echo Get it from https://adoptium.net - choose version 21 and JDK. Then open this file again.
    pause
    exit /b 1
)
set "JAVA_HOME=%FOUND%"
rem Java opens a socket file in the temp folder, which Windows can refuse. Where the folder does not exist, it takes an ordinary connection.
set "JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=no-sockets %JAVA_TOOL_OPTIONS%"
call "%~dp0gradlew.bat" run
if errorlevel 1 pause
exit /b

:look
if defined FOUND exit /b
if "%~1"=="" exit /b
if not exist "%~1\bin\javac.exe" exit /b
findstr /r /b /c:"JAVA_VERSION=.21[^0-9]" "%~1\release" >nul 2>nul && set "FOUND=%~1"
exit /b
