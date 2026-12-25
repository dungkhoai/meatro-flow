; Bộ cài Windows (Inno Setup). Dùng: cargo build --release rồi: iscc /DVersion=0.6.0 packaging\windows.iss
[Setup]
AppId=dev.meatroflow.app-r
AppName=Meatro Flow R
AppVersion={#Version}
DefaultDirName={autopf}\Meatro Flow R
DefaultGroupName=Meatro Flow R
DisableProgramGroupPage=yes
; Cài cho riêng người dùng, không cần quyền quản trị.
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\target\dist
OutputBaseFilename=Meatro-Flow-R-{#Version}-win-x64
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\meatro-flow-r.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Files]
Source: "..\target\release\meatro-flow-r.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\target\release\mflow.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Meatro Flow R"; Filename: "{app}\meatro-flow-r.exe"
Name: "{autodesktop}\Meatro Flow R"; Filename: "{app}\meatro-flow-r.exe"; Tasks: desktop

[Tasks]
Name: desktop; Description: "Tạo biểu tượng ngoài màn hình"; Flags: unchecked

[Run]
Filename: "{app}\meatro-flow-r.exe"; Description: "Mở Meatro Flow R"; Flags: nowait postinstall skipifsilent
