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

## Instalador "com projeto" (Windows, feito só nesta máquina)

27/11/2026. Pedido do Alexandre: o instalador dá a opção de começar com tudo (tabela mestre, transcrições e os dois vídeos), com os dados dentro do instalador.

**Como fazer.** Na raiz do repositório, com o pacote do projeto fora dele:

```
npm run instalador:projeto -- "C:\Users\alexa\Desktop\Pesquisa Rafa\app\pacote\Sistemica-pacote-teste.zip"
```

O script (`scripts/instalador-projeto.cjs`) faz o `electron-vite build` e chama o electron-builder com o `electron-builder.yml` mais quatro ajustes: o pacote como `extraResources` em `resources/projeto/Sistemica-projeto.zip`; o nome `Sistemica-<versão>-win-x64-com-projeto.exe`; o NSIS assistido em português (`build/installer-projeto.nsh`); o `.zip` fora do 7z do aplicativo (`preCompressedFileExtensions`: a lista padrão do electron-builder, que a opção substitui, mais `.zip`), porque já vem comprimido. Fusíveis (`afterPack`) e integridade do asar são os mesmos do comum. A saída padrão é `<pasta temporária>\release-projeto` (com `TMP=D:\sistemica-tmp`, `D:\sistemica-tmp\release-projeto`); `--saida <pasta>` troca. O script para com mensagem clara se o pacote não existe, não é `.zip`, ou se o pacote ou a saída estão dentro do repositório (pelo caminho real, que pega atalho ou junção para dentro dele). O `.gitignore` também ignora `*.exe`.

**Por que só Windows e só aqui.** Os dados da pesquisa nunca vão para o git nem para o GitHub. Os instaladores de Mac só são feitos nos runners do GitHub (Actions), então não há variante de Mac com o projeto: no Mac, o dmg comum mais o pacote `.zip` e "Abrir pacote". O CI continua fazendo só os instaladores comuns, sem mudança.

**O instalador.** Por usuário, como o comum (`perMachine: false`, sem pedir administrador; a página de escolha do modo é pulada por `customInstallMode`), atalhos na área de trabalho e no menu Iniciar. Uma página "Projeto da pesquisa" traz a caixa "Começar com o projeto da pesquisa (tabela mestre, transcrições e os dois vídeos)", marcada por padrão, e diz que ocupa cerca de 300 MB. Sem a caixa, o `.zip` é apagado da pasta do programa logo depois da cópia. Em silêncio: `/S` instala com o projeto; `/S /SEMPROJETO` sem. O electron-builder guarda uma cópia do instalador em `%LOCALAPPDATA%\sistemica-updater\installer.exe` (para atualização automática, que o Sistemica não usa) e não a apaga ao desinstalar; nesta variante ela teria os dados e mais 382 MB, então o `.nsh` a apaga ao instalar e ao desinstalar. (O instalador comum ainda deixa essa cópia, de ~107 MB; fica como pendência.)

**No programa.** Na partida, se existe `resources/projeto/*.zip` e esse pacote (nome, tamanho e data) ainda não foi tratado, o processo principal o instala com `instalarPacote`, o mesmo caminho de "Abrir pacote" (lista fechada, tetos, SHA-256, `.instalando` e então o nome final). A instalação começa logo depois que a janela aparece; o Início mostra "Preparando o projeto da pesquisa…" e, ao terminar, o projeto na lista, pronto para abrir (o pedido do nome continua antes de tudo). O resultado fica em `<userData>/projeto-embutido.json` e o mesmo pacote nunca é tentado de novo: instalado, já instalado (nada muda no projeto; o Início avisa uma vez que o existente foi mantido) ou recusado (o Início explica em português e oferece "Abrir pacote"). Esses avisos aparecem uma vez por sessão: não voltam ao voltar ao Início, nem depois de um "Abrir pacote" que deu certo. Falha de disco não é registrada: tenta de novo na partida seguinte. Depois de instalado (ou se já estava), o programa apaga o `.zip` da pasta do programa, para não ocupar o dobro do disco; um pacote recusado fica. Se um `.zip` já registrado como instalado reaparece (reinstalar com o mesmo instalador, ou uma versão nova feita com o mesmo pacote: o NSIS devolve o arquivo com a data original, então a chave é a mesma), ou se apagar falhou antes, ele é apagado na partida, sem instalar nada. Desinstalar não apaga os projetos nem o banco (`deleteAppDataOnUninstall: false`).

**Banco numa thread à parte.** Instalar um pacote (o embutido ou por "Abrir pacote") cria o banco num `worker_threads` (`src/main/db/criar-trabalhador.ts`, empacotado pelo electron-vite com `?modulePath`): com o projeto real, `criarBancoDaOrigem` no processo principal deixava a janela sem resposta por 3,4 s (maior ida e volta de IPC do renderizador, medida a cada 250 ms durante a instalação); com a thread, a maior foi de 0,4 a 0,75 s. O erro volta com o mesmo `code`/`errcode` (disco cheio continua sendo falha, origem ruim continua sendo pacote recusado); se a thread nem começa, a criação cai no caminho síncrono; se ela cai no meio, conta como falha (`ETRABALHADOR`).

**Prova (27/11/2026, nesta máquina).** Instalador de 382,1 MiB (pacote de 277,0 MiB), feito em 80 s. Instalado em silêncio numa pasta do D:, com os dados do programa isolados (`LOCALAPPDATA` trocado para a raiz dos projetos e `--user-data-dir` para as preferências, que o programa instalado respeita): com a caixa (padrão), 23 s para instalar e 13 a 17 s para o projeto ficar pronto depois de abrir o programa; banco com 4.335 estados de comentário, 7.937 aplicações e o evento 1; o `.zip` saiu da pasta do programa; a segunda partida não mexeu no banco; desinstalar (8 s) deixou o projeto. Com `/SEMPROJETO`, 22 s para instalar, nenhum `.zip` na pasta do programa e nenhum projeto ao abrir. Fumaça no binário desempacotado, fusíveis lidos de volta e asar adulterado recusado, como no comum.
