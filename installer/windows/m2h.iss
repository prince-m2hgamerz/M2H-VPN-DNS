#ifndef AppVersion
  #define AppVersion "1.1.2"
#endif

#define AppName "M.2.H VPN & DNS"
#define AppPublisher "M.2.H Web Solution"
#define AppExeName "m2h-vpndns.exe"
#define SourceDir "..\..\app\build\windows\x64\runner\Release"

[Setup]
AppId={{9D3A7E41-5C2B-4F86-A1D0-6B8E2F4C9A57}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppCopyright=Copyright (C) 2026 M.2.H Web Solution
DefaultDirName={autopf}\M2H VPN & DNS
DefaultGroupName=M.2.H VPN & DNS
DisableProgramGroupPage=yes
OutputDir=..\..\dist\releases\v{#AppVersion}\windows
OutputBaseFilename=M2H-VPN-DNS-Setup-{#AppVersion}-x64
SetupIconFile=..\..\app\windows\runner\resources\app_icon.ico
UninstallDisplayIcon={app}\m2h.ico
UninstallDisplayName={#AppName} {#AppVersion}
LicenseFile=..\..\LICENSE
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
MinVersion=10.0
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany={#AppPublisher}
VersionInfoProductName={#AppName}
VersionInfoProductVersion={#AppVersion}
VersionInfoDescription=M.2.H VPN & DNS Setup

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional icons:"
Name: "startup"; Description: "Start M.2.H VPN & DNS when Windows starts"; GroupDescription: "Startup:"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Excludes: "*.pdb,*.lib,*.exp"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "m2h.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "m2h_cleanup.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "m2h_install.ps1"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"; IconFilename: "{app}\m2h.ico"; AppUserModelID: "M2H.VPNDNS"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; IconFilename: "{app}\m2h.ico"; Tasks: desktopicon; AppUserModelID: "M2H.VPNDNS"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "M2HVPNDNS"; ValueData: """{app}\{#AppExeName}"""; Flags: uninsdeletevalue; Tasks: startup

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\m2h_install.ps1"" -AppDir ""{app}"""; Flags: runhidden waituntilterminated; StatusMsg: "Adding Windows Defender Firewall allow rules..."
Filename: "{app}\{#AppExeName}"; Description: "Launch M.2.H VPN & DNS"; Flags: nowait postinstall skipifsilent runasoriginaluser

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\m2h_cleanup.ps1"" -AppDir ""{app}"""; Flags: runhidden waituntilterminated; RunOnceId: "M2HCleanup"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\tunnel"
Type: files; Name: "{localappdata}\M2H\recovery.json"

[Code]
const
  SHCNE_ASSOCCHANGED = $08000000;
  SHCNF_IDLIST = $0000;

procedure SHChangeNotify(wEventId: Longint; uFlags: Cardinal; dwItem1, dwItem2: Longint);
  external 'SHChangeNotify@shell32.dll stdcall';

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, 0, 0);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, 0, 0);
end;
