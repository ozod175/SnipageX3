; Hooks personalizados del instalador NSIS (se referencian desde package.json > build > nsis > include).
; Mantener este fichero en ASCII (sin tildes) para que makensis lo lea igual en cualquier PC.

!macro customInstall
  ; El motor nativo de Prisma (SQLite) necesita el runtime "Visual C++ 2015-2022 (x64)".
  ; Muchos Windows recien instalados no lo traen. Si hay un vc_redist.x64.exe en build\redist
  ; (se copia a resources\redist) se instala en silencio; si no, se avisa al usuario.
  SetRegView 64
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  ${If} $0 != 1
    ${If} ${FileExists} "$INSTDIR\resources\redist\vc_redist.x64.exe"
      DetailPrint "Instalando Microsoft Visual C++ Redistributable (x64)..."
      ExecWait '"$INSTDIR\resources\redist\vc_redist.x64.exe" /install /quiet /norestart' $1
    ${Else}
      MessageBox MB_OK|MB_ICONEXCLAMATION "Snipage X3 necesita 'Microsoft Visual C++ Redistributable 2015-2022 (x64)', que no esta instalado en este equipo.$\r$\n$\r$\nDescargalo e instalalo desde: https://aka.ms/vs/17/release/vc_redist.x64.exe$\r$\n$\r$\nSin el, la aplicacion no podra abrir su base de datos."
    ${EndIf}
  ${EndIf}
!macroend
