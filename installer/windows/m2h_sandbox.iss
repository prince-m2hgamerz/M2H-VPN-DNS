#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

#define AppName "M.2.H VPN & DNS Sandbox"
#define AppExeName "m2h-vpndns.exe"
#define SourceDir "..\..\app\build\windows\x64\runner\Release"

[Setup]
AppId={{0B9E1C74-2D6A-4B3F-8A51-7F3D9C2E5A11}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=M.2.H Web Solution
DefaultDirName={localappdata}\M2HVPN-DNS-Sandbox
DefaultGroupName=M.2.H VPN & DNS Sandbox
DisableProgramGroupPage=yes
DisableDirPage=yes
OutputDir=..\..\dist\windows\sandbox
OutputBaseFilename=M2H-VPN-DNS-Sandbox-x64
SetupIconFile=..\..\app\windows\runner\resources\app_icon.ico
UninstallDisplayIcon={app}\{#AppExeName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
MinVersion=10.0
VersionInfoVersion={#AppVersion}.0

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Excludes: "*.pdb,*.lib,*.exp"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "m2h_cleanup.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "m2h_install.ps1"; DestDir: "{app}"; Flags: ignoreversion

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\m2h_cleanup.ps1"" -AppDir ""{app}"""; Flags: runhidden waituntilterminated; RunOnceId: "M2HSandboxCleanup"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\tunnel"
Type: filesandordirs; Name: "{app}\data"
