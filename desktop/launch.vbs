' SAKI desktop shortcut target: runs launch.ps1 with no console window.
' (A .lnk to powershell.exe would flash a console; wscript doesn't.)
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & here & "\launch.ps1""", 0, False
