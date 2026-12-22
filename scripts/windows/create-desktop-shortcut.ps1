# Puts a "Start A2IK" shortcut on your desktop that runs start-a2ik.cmd. Run once; running again replaces it.
$ErrorActionPreference = "Stop"
$target = Join-Path $PSScriptRoot "start-a2ik.cmd"
$desktop = [Environment]::GetFolderPath("Desktop")
$path = Join-Path $desktop "Start A2IK.lnk"
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($path)
$link.TargetPath = $target
$link.WorkingDirectory = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$link.IconLocation = "$env:SystemRoot\System32\shell32.dll,137"
$link.Description = "Start A2IK (database, updates and the app)"
$link.Save()
Write-Host "Created $path"
