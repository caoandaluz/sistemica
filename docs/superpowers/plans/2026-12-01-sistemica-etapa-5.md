# Sistemica, Etapa 5 (instaladores finais, guia, pacote de entrega e revisão final do Fable) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar ao Rafael o Sistemica 1.0.0: instaladores finais do Mac (Apple Silicon e Intel) e do Windows, o pacote do projeto em zip, um guia curto de instalação e primeiro uso (PDF e HTML) e os SHA-256, numa pasta pronta para o Drive do Alexandre, depois de uma revisão final do Fable sobre o código das Etapas 4 e 5, das correções e da reconferência. Nada vai para o Rafael sem o "sim" do Alexandre.

**Architecture:** A Etapa 5 quase não escreve código de programa. Muda a versão para 1.0.0, fecha o contrato (v1.10) e liga o único canal que o contrato deixou para esta etapa, `diagnostico.exportar` (E4); `link.abrirExterno` sai do contrato porque nenhuma tela abre link. O guia é montado fora do programa: as telas reais saem de um ponta a ponta com o pacote **fictício** (`tests/e2e/guia-telas.spec.ts`, que pula sem o gancho), os passos do Mac e do Windows são ilustrações HTML renderizadas pelo Edge sem tela, e um script junta tudo num HTML autocontido e num PDF. Os instaladores saem do CI (mesmo procedimento da Tarefa 17 da Etapa 4: ramo de CI com a árvore igual, `workflow_dispatch`), e a pasta de entrega é montada em `D:\sistemica-tmp`.

**Tech Stack:** o das Etapas 0 a 4, sem dependência nova (Electron 45.5.0, React 19.3.1, TypeScript 7.0.2, `node:sqlite`, zod 4.6.7, yazl 3.3.1, Vitest 5.1.2, Playwright 1.65.1, electron-builder 26.18.0), mais o Microsoft Edge já instalado nesta máquina (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`) para as ilustrações e o PDF.

**Spec:** `docs/superpowers/specs/2026-11-26-sistemica-design.md` (seções 3, 10, 11, 12 item 5 e 14: S1, S2, S5, S8, E4, E5, A13; a 14 prevalece), `docs/contratos.md` (v1.10 depois da Tarefa 1). Estado de partida: `docs/etapa-4-relatorio.md` (limitações e pendências), `docs/decisoes/revisao-etapa4.md`, o relatório e o ledger da Tarefa 17 (`.superpowers/sdd/2026-11-30-sistemica-etapa-4/task-17-report.md`, `progress.md`). Guia anterior do Mac, base do texto e das ilustrações: `D:\sistemica-tmp\fotos\email-mac.html` e `D:\sistemica-tmp\fotos\guia.html`.

**Sem extracheck do Fable neste plano** (decisão do Alexandre): cada tarefa tem a revisão do Opus; o Fable entra só na Tarefa 2, a revisão final única das Etapas 4 e 5 (a "revisão final do ramo" que a Tarefa 17 da Etapa 4 previa passa para cá).


> **Ajustes de 01/12/2026 (decisões do Alexandre, valem por cima do texto abaixo):**
> - **Revisões.** A revisão final da Etapa 4 é feita por dois revisores Opus em paralelo (processo principal; tela e conformidade), enquanto as Tarefas 1 e 3 andam. Os achados Críticos e Importantes são corrigidos no ramo `etapa-4` e juntados no `etapa-5`; os Menores ficam registrados como limitações. A Tarefa 2 (Fable) continua sendo a revisão final única, mas passa a cobrir as Etapas 4 e 5 depois das Tarefas 1 e 3 e das correções do Opus, e a Tarefa 4 corrige o que ela achar.
> - **P1 = A** (o Alexandre confere a planilha antes da Tarefa 5). **P3 resolvida**: a ida e volta real foi feita em 01/12 (fixtures e gancho no `etapa-4`, commit `4ed2d8d`, mais o defeito do pai fora do arquivo, corrigido). **P4 = A** (sem o instalador "com projeto" do Windows). **P5 = B** (um commit só, "Versão 1.0.0", com a etiqueta `v1.0.0`). P2 e P6 continuam com o Alexandre.
> - **`cross-spawn` 7.1.2** no `package-lock.json` (commit `e3fb8a8` da Etapa 4): aprovado pelo Alexandre.

## Ponto de partida

- A Tarefa 17 da Etapa 4 fechada: commit `Etapa 4: relatório, decisões e contratos` no ramo `etapa-4`, CI verde nos três alvos, `D:\sistemica-tmp\release-etapa4` com o instalador "com projeto" e o dmg. **Não começar antes disso**: outro agente está na árvore `D:\sistemica-tmp\etapa-4`.
- Ramo `etapa-5` a partir da ponta do `etapa-4`, árvore `D:\sistemica-tmp\etapa-5`; ledger em `.superpowers/sdd/2026-12-01-sistemica-etapa-5/` (fora do git). Numa árvore nova: `npm ci`, depois `node node_modules/electron/install.js` se o binário do Electron faltar, e `npm approve-scripts` se o npm 11 pedir.
- O M1 (forma de juntar o `etapa-4` na `main`) continua com o Alexandre e não bloqueia: a junção das duas etapas acontece na Tarefa 6, com o "sim" dele.

## Decisões pendentes

| # | Decisão | Opções | Recomendação | Quem | Tarefa |
|---|---|---|---|---|---|
| P1 | **A13**: conferir `Desktop\Pesquisa Rafa\app\conferencia-respostas.xlsx` **antes da build final**. Os hashes ficam dentro do programa: ligar as respostas em bloco depois da entrega exige um instalador 1.0.1 | **A** conferir antes da Tarefa 5 (a 1.0.0 sai com os botões ligados nos grupos aprovados); **B** entregar desligado, e o guia explica | **A**, se couber hoje; senão **B** | Alexandre | 5 (Step 1), 3 (texto) |
| P2 | **H**: ler H1 a H9 no fim de `docs/etapa-4-relatorio.md`. O texto também fica dentro do programa | aprovar; pedir mudança antes da Tarefa 5 | ler antes da Tarefa 5 | Alexandre | 4 |
| P3 | **Q-ATLAS**: resultado da ida e volta real (`C:\Users\alexa\Downloads\teste-atlas-sistemica\ROTEIRO.md`), em andamento | com os arquivos devolvidos, o teste da volta real roda e o que falhar entra nas correções | trazer os arquivos antes da Tarefa 4 | Alexandre | 4 (Step 2) |
| P4 | Instalador "com projeto" do Windows na entrega | **A** não (o Rafael usa Mac; o Windows recebe o `.exe` comum mais o zip, como o Mac); **B** sim, mais 383 MiB | **A** | Alexandre | 6 |
| P5 | Forma de juntar na `main` (M1 da Etapa 4 mais a Etapa 5) e a etiqueta `v1.0.0` | **A** dois commits "squash" (Etapa 4, depois Etapa 5), como a Etapa 3, e a etiqueta no segundo; **B** um commit só, "Versão 1.0.0" | **A** | Alexandre | 6 |
| P6 | Subir a pasta, o texto do e-mail e para quem vai | só com o "sim" explícito, depois de ver a pasta pronta | — | Alexandre | 6 |

## Decisões do Claude (registradas em `docs/decisoes/revisao-etapa5.md`)

- **`link.abrirExterno` sai do contrato.** Nenhuma tela abre link (o crédito mostra o e-mail como texto); o S5 continua valendo (`window.open` negado, nenhuma navegação externa). Custo: se uma versão futura quiser um link, o canal volta com a confirmação do S5.
- **Contrato v1.10**, e não 2.0: o banco não muda (`user_version` continua 2), e a numeração do contrato não acompanha a do programa. A v1.10 diz que é a versão do programa 1.0.0.
- **Telas do guia só com o pacote fictício gerado na hora** (`pacoteFicticio()`), sem gancho para apontar outro pacote: assim nenhum dado da pesquisa pode cair numa imagem. O nome do projeto nas imagens é o do fictício; o texto do guia diz que no computador do Rafael aparece "Laje e Eduardo".
- **Os passos do Windows também são ilustrações**: fotografar o aviso real do SmartScreen exigiria instalar o programa neste computador.
- **Instaladores da entrega = os artefatos do CI** (testados lá: fumaça, fusíveis, assinatura ad hoc, instalar, desinstalar e reinstalar no Windows), renomeados para nomes que o Rafael reconhece. O SHA-256 é calculado depois de renomear (o conteúdo não muda).
- **O zip do projeto é o mesmo de 26/11** (`Desktop\Pesquisa Rafa\app\pacote\Sistemica-pacote-teste.zip`, 290.454.533 B), com que a Tarefa 17 provou a 0.4.0, renomeado `Sistemica-projeto-Laje-e-Eduardo.zip`, o nome do guia anterior.

## Global Constraints

- Valem todas as restrições das Etapas 0 a 4 (versões exatas, `npm ci`, CSP, pragmas, mensagens de commit em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, só o principal acrescenta dependências e muda `package.json` e `docs/contratos.md`).
- **Dados da pesquisa nunca entram no repositório.** Telas do guia só com o pacote fictício. As imagens e o PDF gerados ficam fora do repositório, em `D:\sistemica-tmp\entrega-1.0.0`; no repositório ficam só o modelo do guia, as ilustrações em HTML e os scripts.
- **Texto de comentário nunca é impresso, registrado, posto no diagnóstico, numa mensagem, num nome de arquivo ou numa imagem do guia.**
- **Nunca abrir nem gravar o projeto real** em `C:\Users\alexa\AppData\Local\Sistemica\` (nem pelo programa, nem por script). O SHA-256 do `projeto.sqlite` real (`9bc0b2d0…766126`, em `.superpowers/sdd/2026-11-30-sistemica-etapa-4/sha-projeto-real.txt`) é conferido antes e depois de cada passo com dados reais (Tarefa 5).
- **Não instalar nada** (nem o Sistemica 1.0.0 neste computador, nem programa novo) sem perguntar ao Alexandre.
- **Nada vai para o Rafael, para o Drive ou para a `main` sem o "sim" do Alexandre.** Empurrar o ramo de CI `etapa-5-ci` está autorizado (como na Etapa 4); `main` e etiqueta, não.
- Versão do programa: `1.0.0`. macOS mínimo `12.0`; alvos `win-x64`, `mac-arm64`, `mac-x64`.
- O texto do guia, do LEIA-ME e do e-mail segue a skill `escrita-sem-vicios-de-ia` e o tom do guia de 28/11 (frases curtas, um passo por vez, nomes dos botões em negrito exatamente como aparecem na tela).
- Atalhos nos ponta a ponta com `ControlOrMeta`; no guia, Ctrl+Z no Windows e ⌘ Command+Z no Mac.

## Review Focus

1. **O Rafael já tem a 0.0.1 no Mac, com o projeto da Etapa 1 (banco v1) e talvez trabalho feito.** Instalar a 1.0.0 por cima substitui o app, o macOS pede a liberação de novo, e a primeira abertura migra o banco com o backup `antes-migracao`, sem perder nada. Prova: `etapa3-real` (migração de uma cópia v1) com a build 1.0.0 na Tarefa 5; o guia tem o caminho "Já usa o Sistemica" (Tarefa 3).
2. **Abrir o pacote de novo com o projeto já instalado** dá "já instalado": a mensagem tem de dizer o que fazer, sem jargão, e o guia diz que o zip só serve num computador novo. Tela capturada na Tarefa 3 (`03-ja-instalado.png`); o revisor lê o texto.
3. **O diagnóstico não pode levar texto de comentário nem caminho com o nome do usuário.** Teste na Tarefa 1 com textos marcadores no projeto fictício e um caminho de projeto com acento e espaço.
4. **Instalador entregue diferente do revisado** (artefato de outro commit, versão errada no nome, SHA-256 que não confere depois de subir). Tarefa 5 confere a árvore do ramo de CI contra a do `etapa-5`, a versão na fumaça (`OK 1.0.0`) e os nomes; Tarefa 6 confere `SHA256SUMS.txt` e, depois do upload, o tamanho (e o hash, se o conector do Drive der) de cada arquivo.
5. **Chip errado ou Windows que barra sem botão**: o guia diz como saber se o Mac é Apple ou Intel (menu Apple › Sobre este Mac › "Chip") e o que fazer quando o Controle Inteligente de Aplicativos bloqueia sem "Executar assim mesmo" (parar e mandar um print ao Alexandre). Tarefa 3; o revisor confere contra as ilustrações.

## Organização

| Tarefa | Modelo | Esforço | Revisão | Tempo |
|---|---|---|---|---|
| 1 Versão 1.0.0, contrato v1.10 e `diagnostico.exportar` | Steps 1–2 principal (Opus 5.5); Steps 3–6 Opus 5.5 | high | Opus medium | 1 h 15 |
| 2 Revisão final do Fable (Etapas 4 e 5) | Fable | xhigh | — (é a revisão) | 1 h a 1 h 30 |
| 3 Guia: telas, ilustrações, texto, PDF e lista da primeira abertura | Steps 1–2 Sonnet 5.5; Steps 3–6 principal (Opus 5.5) | high | Opus medium (o guia contra o programa) | 2 h |
| 4 Correções da revisão final, volta real do ATLAS.ti e reconferência | Opus 5.5 | xhigh | Fable (mesma conversa da Tarefa 2) + Opus high | 1 h 30 a 2 h 30 |
| 5 Build final: A13, testes, CI, instaladores e relatório | principal (Opus 5.5) | high | Opus medium no relatório | 1 h 30 (uma hora é espera do CI) |
| 6 Pasta de entrega, aprovação e envio | principal (Opus 5.5) | medium | o Alexandre | 45 min mais a espera do "sim" |

Ordem: 1; depois 2 e 3 em paralelo (a 3 não mexe em `src/`); 4 depois da 2; 5 depois da 3 e da 4; 6. Caminho crítico ≈ 7 h (1 → 2 → 4 → 5 → 6).

---

### Task 1: Versão 1.0.0, contrato v1.10 e `diagnostico.exportar`

Modelo: Steps 1–2 principal; Steps 3–6 Opus 5.5, high. Revisão: Opus medium.

**Files:** Modify `package.json`, `package-lock.json` (só o campo de versão, por `npm version 1.0.0 --no-git-tag-version`), `docs/contratos.md`, `README.md` (se citar a versão), `src/main/ipc.ts`, `src/main/permissoes.ts`, `src/preload/*`, `src/compartilhado/tipos.ts`, `src/renderer/telas/Configuracoes.tsx`, `src/renderer/telas/Inicio.tsx`, testes que fixam `0.4.0` como versão do programa; Create `src/main/diagnostico.ts`; Test `tests/unit/main/diagnostico.test.ts`, `tests/e2e/diagnostico.spec.ts`.

**Interfaces:**
- Produces: canal `diagnostico.exportar`: entrada `Nada` (diálogo de salvar do principal; com `SISTEMICA_EXPORTAR_PARA`, sem diálogo); saída `{ ok: true } | { erro: 'cancelado' } | { erro: string }`; `PERMISSOES['diagnostico.exportar'] = { acesso: 'comum', grava: false }`; funciona com e sem projeto aberto e em só leitura.
- `montarDiagnostico(o: { projeto: { pasta: string; banco: Banco; somenteLeitura: boolean; motivo?: string } | null; agora: Date }): Promise<Uint8Array>` em `src/main/diagnostico.ts` (zip pelo yazl).
- Produces para a Tarefa 3: os rótulos exatos dos botões "Exportar diagnóstico" (Configurações e tela de início).

- [ ] **Step 1 (principal): versão.** `npm version 1.0.0 --no-git-tag-version`; procurar `0.4.0` em `src`, `tests`, `scripts`, `README.md` e trocar só onde é a versão do programa (não em fixture que registra a versão que a gerou).
- [ ] **Step 2 (principal): contrato v1.10.** Linha no histórico de versões: "v1.10 (Etapa 5, programa 1.0.0): `diagnostico.exportar` (4, 4.2); `link.abrirExterno` sai (nenhuma tela abre link; o S5 continua). A v1.10 não muda o banco (`user_version` continua 2). **A v1.10 é a versão do programa 1.0.0.**" Seção 4: a linha de `diagnostico.exportar` com a forma acima e o conteúdo do zip:
  - nome sugerido `Sistemica - diagnostico - AAAA-MM-DD.zip` (regras de nome da seção 4);
  - `diagnostico.json`: `{ formato: 1; geradoEm; programa: app.getVersion(); electron; sqlite; sistema: process.platform; arquitetura: process.arch; versaoSistema: os.release(); memoriaGiB; idioma: app.getLocale(); projeto: null | { idProjeto; userVersion; somenteLeitura; motivoSomenteLeitura: string | null; comentarios; aplicacoes; lotes; ultimoEvento; cadeia: 'ok' | 'quebrada'; quickCheck: 'ok' | 'falhou'; videos: { L: boolean; E: boolean }; backups: { motivo; evento; bytes }[]; espacoLivreMiB } }`;
  - do projeto aberto, se existirem: `diario/erros.log`, `diario/erros.log.1`, `diario/restauracoes.log`, copiados como estão (já só têm classe e código);
  - **nunca**: texto de comentário, transcrição, citação, anotação, nome do usuário, preferências, caminho de arquivo, nome de código.
  Seção 4.2: tirar a linha "Etapa 5" e pôr `diagnostico.exportar` | comum | não. **Commit** `Versão 1.0.0 e contratos v1.10`.
- [ ] **Step 3: Testes de unidade** (`diagnostico.test.ts`), com o projeto fictício numa pasta temporária com acento e espaço no nome (`pastaTemporaria` com o prefixo `diag teste ação-`; nada fixo em `D:`, o teste roda no CI) e um comentário trocado por um texto marcador (`MARCADOR-DIAG-7f3a`) e uma anotação marcadora:
  - o zip tem exatamente `diagnostico.json` e os logs que existem;
  - nenhum byte do zip (descompactado) contém o marcador, o nome do usuário de teste, o caminho da pasta do projeto nem `os.homedir()`;
  - `projeto: null` sem projeto aberto; `somenteLeitura: true` com o motivo num projeto aberto só para leitura;
  - `cadeia: 'quebrada'` depois de um `UPDATE` por fora num evento; `quickCheck` e contagens batem com o banco;
  - `erros.log` de 300 KiB (rodou) leva também o `.1`.
- [ ] **Step 4:** implementar (leitura numa cópia instantânea como as exportações; gravação pelo `gravarComParcial` de `src/main/exportar/destino.ts`). Botão **Exportar diagnóstico** em Configurações, numa seção "Ajuda", com "i": "Gera um arquivo para mandar ao Alexandre quando algo der errado. Leva só números e o registro de erros, nunca o texto dos comentários." O mesmo botão, pequeno, ao lado do crédito na tela de início (`Inicio.tsx`), para quando o projeto não abre.
- [ ] **Step 5: Ponta a ponta** `diagnostico.spec.ts`: com `SISTEMICA_EXPORTAR_PARA`, o botão da tela de início (sem projeto) e o de Configurações (com projeto) gravam o zip; o JSON tem `programa: '1.0.0'`; nada de `.parcial` no destino. `permissoes.spec.ts` e `permissoes.test.ts` passam sem pular canal; `tests/apoio/canais-pendentes.ts` continua vazio. A fumaça (`src/main/fumaca.ts`) imprime `OK 1.0.0`.
- [ ] **Step 6:** `npm run tipos`, `npx vitest run`, `npm run build` e os ponta a ponta `diagnostico`, `permissoes`, `configuracoes`, `sobre`, `fechar-e-inicio`. **Commit** `Exportar diagnóstico (E4) em Configurações e na tela de início`.

### Task 2: Revisão final do Fable (Etapas 4 e 5)

Modelo: Fable, xhigh. Só leitura: não edita, não roda o programa com dados reais, não empurra nada. Começa depois do commit da Tarefa 1.

**Files:** Create (fora do git) `.superpowers/sdd/2026-12-01-sistemica-etapa-5/fable-final.diff` e `fable-final-achados.md`.

- [ ] **Step 1 (principal): preparar.** `git diff 5c47c56..<ponta do etapa-5> -- src scripts tests electron-builder.yml electron.vite.config.mts package.json .github` em `fable-final.diff` (5c47c56 = a `main`, Etapa 3). Brief do Fable, sem as conclusões das revisões por tarefa: o diff; o desenho (seções 2, 3, 5.6, 11 e 14); `docs/contratos.md` v1.10; `docs/etapa-4-relatorio.md` (Limitações e Pendências); a lista de "decisões já tomadas, não reabrir sem motivo novo" (`docs/decisoes/revisao-etapa4.md`, seção de decisões, e a seção Decisões do Claude deste plano); o fato de o programa ir para um MacBook Air M2 com macOS 15.3.1, sem assinatura paga, nunca testado num Mac real.
- [ ] **Step 2: Revisão.** O Fable responde, cada uma com evidência (arquivo:linha):
  1. Algum caminho perde ou corrompe dado (importação, pacote com o trabalho, reconstruir e substituir, backups, saída com trabalho em andamento, migração v1 → v2 da 0.0.1)?
  2. Texto de comentário pode vazar para log, mensagem, nome de arquivo, motivo de evento ou o diagnóstico?
  3. Um arquivo hostil (xlsx, QDPX, pacote, banco trazido) escapa dos tetos, do processo isolado ou da pasta de destino?
  4. Instalador, fusíveis, assinatura ad hoc e `electron-builder.yml` servem para o macOS 15 em Apple Silicon e para o Windows sem certificado?
  5. O que pode falhar só no Mac e que os testes no Windows não pegam (`fullfsync`, `utilityProcess`, diálogos de arquivo, caminhos sem diferenciar maiúsculas, Cmd nos atalhos, pasta de dados em `~/Library/Application Support`, permissões de pasta em Documentos)?
  6. Permissões centrais: algum canal escapa da tabela 4.2?
- [ ] **Step 3: Saída** em `fable-final-achados.md`: veredito (**pronto** / **pronto com correções** / **não pronto**); achados Crítico, Importante e Menor, cada um com arquivo:linha, o que acontece com o Rafael, a correção sugerida e o teste que o prende. **Não pronto** → o principal para e leva ao Alexandre antes da Tarefa 4.

### Task 3: Guia: telas, ilustrações, texto, PDF e lista da primeira abertura

Modelo: Steps 1–2 Sonnet 5.5, high; Steps 3–6 principal (Opus 5.5), high. Revisão: Opus medium, lendo o guia contra o programa (cada nome de botão e de aba confere com a tela capturada). Não mexe em `src/`.

**Files:** Create `tests/e2e/guia-telas.spec.ts`, `docs/guia/ilustracoes.html`, `docs/guia/guia.html` (modelo com `{{tela:<nome>}}`, `{{ilus:<id>}}` e `{{versao}}`), `scripts/guia/montar-guia.mjs`, `docs/roteiro-primeira-abertura-mac.md`. Saída fora do git: `D:\sistemica-tmp\entrega-1.0.0\guia\` (`telas/`, `ilus/`, `Guia do Sistemica 1.0.0.html`, `Guia do Sistemica 1.0.0.pdf`).

**Interfaces:**
- Consumes: os rótulos de "Exportar diagnóstico" (Tarefa 1); `lancar`, `pacoteFicticio`, `entrarNoProjeto`, `esperarBackupDeAbertura` de `tests/e2e/ajuda.ts`.
- Produces: `node scripts/guia/montar-guia.mjs <pasta-telas> <saida>` → o HTML autocontido (imagens em `data:`) e o PDF.

- [ ] **Step 1: `guia-telas.spec.ts`** (pula sem `SISTEMICA_GUIA_TELAS=<pasta de saída>`; a pasta tem de estar fora do repositório, conferida por `realpath`). Usa só `pacoteFicticio()`, janela de 1440 × 900, `page.screenshot` só do conteúdo (sem a moldura do sistema). Telas, nesta ordem: `01-nome`, `02-abrir-pacote`, `03-ja-instalado` (abrir o mesmo pacote de novo), `04-inicio-projeto`, `05-painel`, `06-tabela`, `07-ficha` (com o vídeo fictício parado num ponto da transcrição), `08-revisao`, `09-verificar-aguardando` (um grupo com "Aguardando conferência do pesquisador", sem o gancho `SISTEMICA_CONFERIDAS`), `10-importar-exportar`, `11-historico`, `12-livro`, `13-configuracoes` (modo administrador e "Exportar diagnóstico" à vista), `14-sobre` (mostra 1.0.0). Cada tela espera o estado pronto (sem "carregando").
- [ ] **Step 2:** rodar com `npm run build` e `SISTEMICA_GUIA_TELAS=D:\sistemica-tmp\entrega-1.0.0\guia\telas`; conferir as 14 imagens (abrir cada uma) e o `03-ja-instalado` (texto da mensagem, Review Focus 2). **Commit** `Guia: telas reais com o pacote fictício`.
- [ ] **Step 3 (principal): ilustrações** em `docs/guia/ilustracoes.html`, a partir de `D:\sistemica-tmp\fotos\guia.html` (mesmo estilo; cada quadro `<div class="f" id="…">`, mostrado sozinho quando o endereço termina em `#<id>`, 760 px de largura). Mac: `mac-arquivos` (a pasta do Drive), `mac-chip` (Sobre este Mac, "Chip Apple M2"), `mac-arrastar` (dmg → Aplicativos), `mac-substituir` (o Mac pergunta se substitui o Sistemica antigo: **Substituir**), `mac-bloqueio` ("A Apple não pôde verificar…"), `mac-privacidade` (Ajustes do Sistema › Privacidade e Segurança › **Abrir Mesmo Assim**), `mac-confirmar`. Windows: `win-smartscreen` ("O Windows protegeu o computador" → **Mais informações**), `win-executar` (**Executar assim mesmo**), `win-bloqueado` (Controle Inteligente de Aplicativos, sem botão). Toda ilustração leva a etiqueta "ilustração".
- [ ] **Step 4 (principal): texto** em `docs/guia/guia.html`, curto (8 a 10 páginas no PDF), com a skill `escrita-sem-vicios-de-ia`:
  1. **O que tem na pasta** e qual arquivo serve para cada computador (Mac com chip Apple, Mac com Intel, Windows); baixar pelo Google Chrome (o Safari abre o zip sozinho e o programa não o acha).
  2. **Já usa o Sistemica no Mac** (Review Focus 1): fechar o programa, abrir o dmg novo, arrastar e **Substituir**, liberar de novo em Privacidade e Segurança, abrir e clicar em **Laje e Eduardo**. O projeto e o trabalho continuam; a primeira abertura atualiza o projeto, faz uma cópia de segurança antes e leva alguns segundos. Não precisa abrir o zip de novo.
  3. **Primeira vez no Mac**: os passos do guia de 28/11 (arrastar, bloqueio, Abrir Mesmo Assim, senha, abrir de novo).
  4. **No Windows**: Mais informações → Executar assim mesmo; sem esse botão (Controle Inteligente de Aplicativos), parar e mandar um print ao Alexandre (Review Focus 5).
  5. **Primeiro uso**: nome, **Abrir pacote**, escolher `Sistemica-projeto-Laje-e-Eduardo.zip`, esperar sem fechar. Abrir o zip com o projeto já instalado mostra "já instalado": é normal, o zip só serve num computador novo (Review Focus 2).
  6. **As telas principais**, um parágrafo e uma imagem cada (05 a 14), com a nota "imagens com dados de exemplo; no seu computador aparecem os comentários da pesquisa"; o "i", Ctrl+Z ou ⌘ Command+Z, o modo administrador.
  7. **O que ainda está desligado ou tem limite**: respostas em bloco de Verificar com "Aguardando conferência do pesquisador" até o Alexandre conferir a planilha (P1 = B; com P1 = A, só os grupos não aprovados); no ATLAS.ti, citações com reticências podem marcar um trecho maior que a citação; restaurar é pelas cópias de segurança em Histórico › Salvamentos, não pelo zip; não instalar uma versão antiga por cima; a primeira abertura depois de atualizar é mais lenta.
  8. **Se algo der errado**: **Exportar diagnóstico** (Configurações, ou a tela de início), um print, e mandar os dois ao Alexandre.
  9. **Lista da primeira abertura** (anexo, para o Rafael marcar e devolver): modelo do Mac e versão do macOS; qual dmg; o dmg abriu; arrastou e substituiu; apareceu o bloqueio; Abrir Mesmo Assim apareceu e funcionou; apareceu "danificado" (se sim, parar); a tela do nome ou o projeto apareceu; quanto tempo levou a primeira abertura; Tabela com 4.335 comentários; um vídeo toca na Ficha; Ctrl/⌘+Z desfaz uma mudança de estado; exportar o xlsx e abrir no Excel ou Numbers; Exportar diagnóstico gerou o arquivo.
- [ ] **Step 5 (principal): `docs/roteiro-primeira-abertura-mac.md`**, para o Alexandre: a mesma lista, com o que cada resposta errada significa e o que fazer (por exemplo, "danificado" → o Alexandre decide se manda o comando `xattr -dr com.apple.quarantine /Applications/Sistemica.app`, com a explicação; dmg errado para o chip; abertura acima de 30 s → pedir o diagnóstico). Fecha S1 e E5/S2 quando a lista voltar.
- [ ] **Step 6 (principal): montar.** `montar-guia.mjs`: para cada quadro, Edge sem tela (`--headless=new --user-data-dir=D:\sistemica-tmp\guia-edge --screenshot=… --window-size=760,<altura> file:///…/ilustracoes.html#<id>`) → `ilus/<id>.png`; troca os marcadores do modelo pelas imagens em `data:` e pela versão do `package.json`; `--print-to-pdf --no-pdf-header-footer` → o PDF. Conferir o PDF página a página (abrir as imagens das páginas). **Commit** `Guia de instalação e primeiro uso, ilustrações e lista da primeira abertura`.

### Task 4: Correções da revisão final, volta real do ATLAS.ti e reconferência

Modelo: Opus 5.5, xhigh. Revisão: o Fable da Tarefa 2 (mesma conversa, só sobre o diff das correções) e Opus high.

**Files:** os que os achados apontarem; `docs/decisoes/revisao-etapa5.md` (Create); `docs/contratos.md` só pelo principal, se uma correção mudar o contrato (esclarecimento dentro da v1.10).

- [ ] **Step 1 (principal): triagem** em `revisao-etapa5.md`: todo Crítico e Importante entra; Menor entra se cabe em 15 min com teste, senão fica registrado com o motivo. Item que muda o que o Rafael vê ou exige decisão vai para o Alexandre antes de corrigir.
- [ ] **Step 2: Volta real do ATLAS.ti (P3).** Com os arquivos devolvidos pelo Alexandre (pasta do `ROTEIRO.md`), rodar `importar-qdpx-real.test.ts` (gancho e caminho no `task-9-report.md` da Etapa 4). Só contagens e ids no console. O que falhar vira achado Importante desta tarefa. Sem os arquivos até aqui, registrar "Q-ATLAS em aberto" no relatório e seguir.
- [ ] **Step 3:** para cada achado aceito, primeiro o teste que falha (o que o Fable indicou), depois a correção, depois o teste passando. Um commit por achado ou grupo pequeno, `Revisão final: <assunto>`.
- [ ] **Step 4:** `npm run tipos`, `npx vitest run`, `npm run build`, ponta a ponta inteiro (`npx playwright test --workers=1`).
- [ ] **Step 5: Reconferência**: diff das correções ao Fable (mesma conversa) e ao Opus high; repetir até os dois aprovarem. Se alguma tela mudou, marcar para a Tarefa 5 refazer as capturas.

### Task 5: Build final: A13, testes, CI, instaladores e relatório

Modelo: principal (Opus 5.5), high. Revisão: Opus medium no relatório.

**Files:** Modify `src/main/db/conferidas.ts` (só com P1 = A), `docs/contratos.md` (linha final), `.superpowers/sdd/…/` (ledger); Create `docs/etapa-5-relatorio.md`. Saída fora do git: `D:\sistemica-tmp\release-1.0.0\`.

- [ ] **Step 1: A13 (só com P1 = A).** Depois do "aprovado" do Alexandre, com os hashes da aba "Conferência" de `conferencia-respostas.xlsx` (só ids de grupo e hashes; gerados por `scripts/relatorio-respostas.ts`), preencher `RESPOSTAS_CONFERIDAS` com os grupos aprovados. Conferir com `tests/paridade/verificar.test.ts` (`SISTEMICA_DADOS_REAIS`) que os hashes casam com os do pacote real. Com P1 = B, nada muda.
- [ ] **Step 2:** SHA-256 do projeto real igual ao da Etapa 4. Suíte completa uma vez (`npx vitest run`; `npm run build`; `npx playwright test --workers=1`); paridade com os dados reais uma vez (falha conhecida do `D:` registrada); ponta a ponta reais `etapa4-real` e `etapa3-real` (o da migração de uma cópia v1, Review Focus 1) com a build 1.0.0, dados em `D:\sistemica-tmp`. Só números. SHA-256 conferido de novo.
- [ ] **Step 3: CI.** Ramo `etapa-5-ci` = `main` + um commit com a árvore exatamente igual à do `etapa-5` (`git commit-tree`, conferindo o hash da árvore), empurrado com `--force`; `gh workflow run build.yml --ref etapa-5-ci`; esperar verde nos três alvos (`verificar`, `windows`, `mac` arm64 e x64). Falha → corrigir no `etapa-5` (Tarefa 4, Step 3) e repetir.
- [ ] **Step 4: Artefatos.** `gh run download <id> -D D:\sistemica-tmp\release-1.0.0\ci` (os artefatos vencem em 7 dias); conferir os nomes `Sistemica-1.0.0-win-x64.exe`, `Sistemica-1.0.0-mac-arm64.dmg`, `Sistemica-1.0.0-mac-x64.dmg`; no log do CI, `OK 1.0.0` na fumaça dos três, `Signature=adhoc` e fusíveis nos dois Macs, instalar/desinstalar/reinstalar no Windows (Review Focus 4). SHA-256 e tamanho de cada um no ledger.
- [ ] **Step 5:** se a Tarefa 4 mudou alguma tela, refazer as capturas (Tarefa 3, Step 2) e o guia (Tarefa 3, Step 6); em todo caso, conferir que o PDF diz 1.0.0.
- [ ] **Step 6: Relatório** `docs/etapa-5-relatorio.md`: o que mudou (versão, diagnóstico, contrato v1.10), resultado da revisão final do Fable e das correções, Q-ATLAS, A13 (ligado em quais grupos ou desligado), CI (número da execução) e instaladores (nome, tamanho, SHA-256), limitações que continuam (as da Etapa 4 que valem para o Rafael), pendências (S1 e E5/S2 até a lista da primeira abertura voltar). Linha final do contrato: "A v1.10 é a versão final do programa 1.0.0 (data)". **Commit** `Etapa 5: versão 1.0.0, relatório e contratos`; atualizar o `etapa-5-ci` com a mesma árvore só se o relatório mudou algo fora de `docs/` (não deve).

### Task 6: Pasta de entrega, aprovação e envio

Modelo: principal (Opus 5.5), medium. Revisão: o Alexandre.

**Files:** fora do git, `D:\sistemica-tmp\entrega-1.0.0\Sistemica 1.0.0\`.

- [ ] **Step 1: Montar a pasta**:
  ```
  Sistemica 1.0.0\
    LEIA-ME.txt
    Guia do Sistemica 1.0.0.pdf
    Guia do Sistemica 1.0.0.html
    Mac com chip Apple (M1, M2, M3, M4)\Sistemica-1.0.0-Mac.dmg
    Mac com Intel\Sistemica-1.0.0-Mac-Intel.dmg
    Windows\Sistemica-1.0.0-Windows.exe
    Projeto da pesquisa\Sistemica-projeto-Laje-e-Eduardo.zip
    SHA256SUMS.txt
  ```
  Os instaladores por cópia dos artefatos do CI; o zip por cópia de `Desktop\Pesquisa Rafa\app\pacote\Sistemica-pacote-teste.zip`, conferindo antes que o SHA-256 é o que a Tarefa 17 usou (`b18ba7ac…ab602`). `SHA256SUMS.txt` no formato do `sha256sum` (hash, dois espaços, caminho relativo com `/`); conferir com `sha256sum -c` dentro da pasta. `LEIA-ME.txt`: qual arquivo para qual computador, "comece pelo guia", e como conferir um hash no Mac (`shasum -a 256 <arquivo>`) e no Windows (`certutil -hashfile <arquivo> SHA256`).
- [ ] **Step 2: Rascunho do e-mail** em `D:\sistemica-tmp\entrega-1.0.0\email-rafael.html` (com `{{LINK}}`), no tom do e-mail de 28/11: o que é a 1.0.0, que o trabalho feito continua, o caminho "Já usa" e o "Primeira vez", o pedido da lista da primeira abertura e de um print se algo sair diferente.
- [ ] **Step 3: Pedir ao Alexandre, numa mensagem só** (decisões P4, P5, P6): a lista da pasta com tamanhos e hashes; o caminho do PDF para ele ler; o texto do e-mail; onde subir (sugestão: subpasta "Sistemica 1.0.0" na pasta "Programa" do Drive, que está com "qualquer pessoa com o link pode editar" desde 28/11); a forma de juntar na `main` e a etiqueta `v1.0.0`; se quer a 1.0.0 instalada neste computador. **Parar até o "sim".**
- [ ] **Step 4 (só com o "sim"): subir.** Pelo conector do Drive se ele aceitar arquivos desse tamanho (o zip tem 277 MiB); senão, o Alexandre arrasta a pasta no navegador. Depois, conferir no Drive o tamanho de cada arquivo e, se os metadados trouxerem `sha256Checksum` ou `md5Checksum`, o hash contra o local (Review Focus 4).
- [ ] **Step 5 (só com o "sim"): e-mail.** Criar o rascunho no Gmail com o link real e o destinatário que o Alexandre indicar; enviar só com um segundo "pode mandar" dele, ou ele mesmo envia.
- [ ] **Step 6 (só com o "sim"): `main` e etiqueta** na forma de P5; `git push origin main` e `git push origin v1.0.0`; o CI da etiqueta roda os três alvos de novo (conferir verde, sem trocar os arquivos já entregues). Apagar o ramo remoto `etapa-5-ci` e, com a confirmação dele, as árvores `etapa-4` e `etapa-5`.
- [ ] **Step 7:** quando a lista da primeira abertura voltar, registrar S1 e E5/S2 no relatório (commit `Etapa 5: resultado da primeira abertura no Mac`) ou abrir uma 1.0.1 com o que falhou.
