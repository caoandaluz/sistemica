; Instalador "com projeto" (scripts/instalador-projeto.cjs; docs/decisoes/instaladores.md). Só esta variante inclui
; este arquivo: o instalador comum continua de um clique, sem página.
; - instala sempre só para quem usa (por usuário, como o comum), sem a página de escolha do modo;
; - uma página com a caixa "Começar com o projeto da pesquisa", marcada por padrão;
; - em silêncio, /SEMPROJETO equivale a desmarcar a caixa;
; - sem a caixa, o pacote embutido (resources\projeto\Sistemica-projeto.zip) é apagado logo depois da cópia;
; - o electron-builder guarda uma cópia do próprio instalador em %LOCALAPPDATA%\sistemica-updater\installer.exe (para
;   atualização automática, que o Sistemica não usa) e não a apaga ao desinstalar: aqui ela teria os dados da pesquisa
;   e mais ~380 MB, então é apagada ao instalar e ao desinstalar.
; O arquivo precisa ficar em UTF-8 com BOM (o makensis lê assim os acentos).

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro sistemicaApagarCopiaDoInstalador
  !ifdef APP_INSTALLER_STORE_FILE
    Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    ${StdUtils.GetParentPath} $R0 "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    RMDir $R0
  !endif
!macroend

!macro customUnInstall
  !insertmacro sistemicaApagarCopiaDoInstalador
!macroend

!ifndef BUILD_UNINSTALLER
  Var SistemicaSemProjeto
  Var SistemicaCaixa

  !macro customInit
    StrCpy $SistemicaSemProjeto "0"
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/SEMPROJETO" $R1
    ${IfNot} ${Errors}
      StrCpy $SistemicaSemProjeto "1"
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    Page custom SistemicaPaginaProjeto SistemicaPaginaProjetoSair

    Function SistemicaPaginaProjeto
      !insertmacro MUI_HEADER_TEXT "Projeto da pesquisa" "Escolha se o Sistemica já começa com o projeto instalado."
      nsDialogs::Create 1018
      Pop $0
      ${If} $0 == error
        Abort
      ${EndIf}
      ${NSD_CreateCheckbox} 0 0 100% 28u "Começar com o projeto da pesquisa (tabela mestre, transcrições e os dois vídeos)"
      Pop $SistemicaCaixa
      ${NSD_AddStyle} $SistemicaCaixa ${BS_MULTILINE}
      ${If} $SistemicaSemProjeto == "1"
        ${NSD_Uncheck} $SistemicaCaixa
      ${Else}
        ${NSD_Check} $SistemicaCaixa
      ${EndIf}
      ${NSD_CreateLabel} 12u 34u -12u 56u `Ocupa cerca de 300 MB no disco. O projeto é preparado na primeira vez que o Sistemica abrir, em alguns segundos. Sem esta opção, ele pode ser instalado depois pelo botão "Abrir pacote", com o arquivo .zip do projeto.`
      Pop $0
      nsDialogs::Show
    FunctionEnd

    Function SistemicaPaginaProjetoSair
      ${NSD_GetState} $SistemicaCaixa $0
      ${If} $0 == ${BST_CHECKED}
        StrCpy $SistemicaSemProjeto "0"
      ${Else}
        StrCpy $SistemicaSemProjeto "1"
      ${EndIf}
    FunctionEnd
  !macroend

  !macro customInstall
    !insertmacro sistemicaApagarCopiaDoInstalador
    ${If} $SistemicaSemProjeto == "1"
      Delete "$INSTDIR\resources\projeto\Sistemica-projeto.zip"
      RMDir "$INSTDIR\resources\projeto"
    ${EndIf}
  !macroend
!endif
