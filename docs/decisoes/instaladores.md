# Instaladores e CI (Etapa 0, Tarefa 5)

26/11/2026. Prova: execução `45839671171` do workflow `build` (disparo manual), todos os jobs verdes.

## Alvos

| Alvo | Artefato | Runner do CI | Sistema do runner | Fumaça |
|---|---|---|---|---|
| Windows x64 | `Sistemica-<versão>-win-x64.exe` (NSIS por usuário, um clique) | `windows-latest` | Windows Server | `OK 0.0.1 node:sqlite sqlite-3.54.1 win32-x64 video-20s` |
| Mac Apple Silicon | `Sistemica-<versão>-mac-arm64.dmg` | `macos-latest` | macOS 26.7 arm64 | `OK … darwin-arm64 video-20s` |
| Mac Intel | `Sistemica-<versão>-mac-x64.dmg` | `macos-15-intel` (runner Intel nativo, sem Rosetta) | macOS 15.7 x86_64 | `OK … darwin-x64 video-20s` |

A fumaça abre o app sem janela, cria e confere um banco (pragmas, gravação e leitura), carrega a interface pelo esquema próprio e busca e toca, sem som, o vídeo de prova de 20 s.

## O que o CI confere

- **Windows:** testes de ponta a ponta; fumaça no binário desempacotado e no instalado; fusíveis lidos de volta; instala em silêncio, cria um arquivo em `%LOCALAPPDATA%\Sistemica\projetos`, desinstala, confere que o arquivo ficou, reinstala, instala por cima e confere de novo.
- **Mac:** testes de ponta a ponta; `codesign --verify --deep --strict` (resultado `valid on disk`, `Signature=adhoc`); fusíveis lidos de volta; fumaça com a arquitetura conferida.
- **Integridade do asar** (conferida à mão no Windows): trocar um byte do `app.asar` faz o app recusar abrir (`ASAR Integrity Violation`).
- `ELECTRON_RUN_AS_NODE=1` é ignorado (fusível `RunAsNode` desligado).

## Sistemas mínimos

Electron 45: Windows 10 ou mais novo (64 bits); macOS 12 (Monterey) ou mais novo, declarado em `minimumSystemVersion: '12.0'`. A pendência E5/S2 (sistema e máquina do Rafael) continua com o pesquisador.

## O que ainda não foi provado

- **Mac em máquina real:** só nos runners do GitHub. Sem assinatura da Apple, o primeiro uso exige abrir pelo caminho do macOS ("Abrir mesmo assim" em Ajustes > Privacidade e Segurança). Isso fica para a Etapa 5, com instruções no guia.
- **Windows com Controle Inteligente de Aplicativos** (pendência S2): sem certificado de assinatura, pode bloquear. Depende da máquina do Rafael.

## Gatilhos e custo

`push` em `main` roda só `verificar` e `windows`; `workflow_dispatch` e etiquetas `v*` incluem os dois Macs. O grupo de concorrência separa push e disparo manual, para um não cancelar o outro.
