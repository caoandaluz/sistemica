# Sistemica, Etapa 4 (Importar e exportar, Histórico completo, Livro de códigos, Configurações) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O pesquisador leva o trabalho para fora e o traz de volta sem perder nada: exporta a tabela mestre (xlsx no formato v1.4, csv, ods, toda ou só a vista filtrada), o QDPX para o ATLAS.ti e o pacote do projeto (que reabre noutro computador); importa o xlsx exportado e o QDPX devolvido pelo ATLAS.ti, sempre com backup antes, validação e uma tela de diferenças comentário por comentário; consulta o histórico inteiro com filtros, reconstrói a partir da origem e exporta o registro; consulta o livro de códigos com regras, decisões de harmonização, contagens e exemplos e renomeia categorias; ajusta as configurações completas (7.10); troca a resposta de um grupo de Verificar com confirmação; e vê na Ficha o grupo do esquema ativo.

**Architecture:** Toda leitura pesada (exportar, analisar uma importação, montar o estado num evento, reconstruir, zipar o pacote) roda numa thread à parte (`worker_threads`, com `resourceLimits` e prazo; o padrão de `src/main/db/criar-em-trabalhador.ts`, entrada por `?modulePath`) sobre uma cópia instantânea (`VACUUM INTO` da conexão de escrita). O principal é dono das cópias, dos `.parcial` e da pasta temporária única dos trabalhos, e grava os arquivos de saída (só o pacote do projeto sai em fluxo da thread). A importação é uma comparação em três vias (estado no evento da exportação, arquivo, estado atual) feita por uma função pura comum ao xlsx e ao QDPX, sobre valores normalizados por uma regra única; o que o pesquisador escolhe vira **um** lote do motor (`comporLote`), validado de novo no principal, com backup `antes-importacao`, reconferência do último evento dentro da transação, um evento de registro `importacao.aplicar` e um passo de desfazer. Todo canal passa por um registro central de permissões (comum, administrador, grava). O banco continua `user_version = 2`.

**Tech Stack:** o das Etapas 0 a 3 (Electron 45.5.0, React 19.3.1, TypeScript 7.0.2, `node:sqlite`, zod 4.6.7, ExcelJS 4.4.0, SheetJS 0.20.3, yauzl 3.4.0, yazl 3.3.1, d3-hierarchy 3.1.2, Vitest 5.1.2, Playwright 1.65.1), mais `saxes` 5.0.1 em `devDependencies` (como todas as outras; já está no `package-lock.json` como dependência do ExcelJS) para ler o XML do QDPX.

**Spec:** `docs/superpowers/specs/2026-11-26-sistemica-design.md` (seções 7.5, 7.7 a 7.10, 9, 11, 12 item 4, 14 — A2, A6, A7, A11, A14, S7, S10, E1, E4, Q1, Q2, T1, T2, X1, C1; a 14 prevalece), `docs/contratos.md` (v1.9 depois da Tarefa 1). Estado de partida: `docs/etapa-3-relatorio.md`, `docs/decisoes/revisao-etapa3.md`, `docs/decisoes/revisao-etapa2.md`. Teste da ponte QDPX de 24/11/2026: `C:\Users\alexa\Desktop\Pesquisa Rafa\testes-qdpx\Resultado do teste da ponte QDPX.md` (só a estrutura dos arquivos foi lida). Extracheck do Fable de 30/11/2026 ("pronto com correções") incorporado; os ids (C1–C3, I1–I15, menores) aparecem entre colchetes nas tarefas.

## Decisões do Alexandre (30/11/2026)

- **D1 (V1): opção C, troca de resposta com confirmação.** Trocar a resposta de um grupo de Verificar quando algum comentário do grupo foi mexido à mão depois da resposta vigente: o programa mostra um aviso com esses comentários (rótulo de vídeo e ID, nunca texto) e pede confirmação. Confirmando, a troca vale para o **grupo inteiro**, inclusive os mexidos à mão (a correção manual é substituída; Ctrl+Z desfaz o lote inteiro). Cancelando, nada muda. "Muda só o que foi mudado se foi unitário. Se mudar um grupo muda o grupo." Regra exata na Tarefa 16, que deixa de ser condicional.
- **D2 (C1): A, mantido como pedido.** Adicionar e remover código só com o modo administrador. Nota honesta (observação do Fable): passar a B depois **não é uma linha**. Exige (1) `operacaoExigeAdmin` distinguir edição de um comentário de ação em massa (o motor teria de olhar quantos comentários o lote toca e de onde ele vem: Ficha, revisão rápida, célula da Tabela, "Ações nos selecionados", resposta em bloco, importação); (2) mudar quatro telas (`EditorCodigos`, `RevisaoRapida`, editor de célula da Tabela, `AcoesSelecionados`); (3) reescrever o Review Focus 5 da Etapa 2, os ponta a ponta da revisão e da tabela, e o texto de Configurações. Estimativa: uma tarefa pequena (meio dia), com revisão.
- **D3 (H1–H9): "texto sem os trechos".** O principal reescreve as nove decisões de harmonização **sem nenhuma citação nem trecho de comentário** e o texto fica embutido no programa (`src/origem/harmonizacao.ts`). Uma conferência mecânica prova que nenhum trecho entre aspas do arquivo original (4 palavras ou mais) aparece no texto embutido; ela roda só localmente contra o arquivo real e imprime só contagens. O texto vai inteiro para o Alexandre no relatório da etapa. Não há arquivo opcional novo no pacote.
- **D4: A, o pacote reabre**, com as condições do Fable (I11): o banco trazido nunca é adotado como está; é reconstruído a partir da origem e conferido (Tarefa 4). No mesmo computador, o pacote não restaura nada: o projeto já instalado dá `ja-instalado` (restaurar é pelos backups).
- **D5: A, coluna "Retirar".** Só `x` ou `X` (depois de `trim`) retira; vazio não faz nada; qualquer outro valor é erro do item.

## Decisões pendentes

| # | Decisão | Opções | Recomendação | Quem | Tarefa |
|---|---|---|---|---|---|
| D6 | A regra do D1 vale também para a **primeira** resposta de um grupo? Hoje (Etapa 2) a primeira resposta pula com aviso os comentários mexidos à mão desde a origem | **A** só a troca (o que foi decidido); **B** a primeira resposta também avisa, pede confirmação e, confirmada, vale para o grupo inteiro | **B**, pela frase "se mudar um grupo muda o grupo"; é o mesmo caminho de código (a confirmação desliga o pulo). **Decidido: B** (30/11; contrato v1.9) | Alexandre | 16 (Step 3) |
| F1 | **LibreOffice não está instalado** neste computador (conferido em 30/11: não há `soffice` nem pasta do LibreOffice; o Excel do Office 16 está em `C:\Program Files\Microsoft Office\root\Office16\EXCEL.EXE`, ativação não conferida; o ATLAS.ti 26.2.0.35442 está instalado) | **A** o Alexandre autoriza baixar e instalar o LibreOffice para gerar o fixture "salvo pelo LibreOffice"; **B** fica sem esse fixture e o roteiro manual T1/T2 cobre o LibreOffice no Mac do pesquisador | **A** (a ida e volta pelo LibreOffice é a que mais muda células, pela experiência comum) | Alexandre | 7 (Step 5), 17 |
| F2 | Ida e volta pelo Google Planilhas (8.4b) | só com a conta e a autorização do Alexandre | fazer na Tarefa 17 | Alexandre | 7, 17 |

Continuam abertas e não mudam o plano: A13 (conferência das respostas; os botões de resposta em bloco seguem desligados, e os testes usam a lista de conferidas e o gancho `SISTEMICA_CONFERIDAS`), S1 (Mac real), E5/S2, M1 (forma do merge da `etapa-3`).

## Decisões do Claude (registradas em `docs/decisoes/revisao-etapa4.md`, com o custo de cada uma)

- **Fora da janela = `worker_threads`** (E1 fala em processo utilitário), também para a análise da importação [I7]: o ExcelJS e o `saxes` são JavaScript puro, então uma falha de memória fica na thread (`resourceLimits`: 1.024 MiB de heap; `ERR_WORKER_OUT_OF_MEMORY` derruba só a thread) e o prazo de inatividade de 120 s (sem progresso, contados desde que o trabalho começa a rodar; contrato 4 v1.9) a termina. `utilityProcess` só traria proteção contra queda nativa, que nenhuma das duas bibliotecas tem. Custo: uma queda nativa na thread derrubaria o principal.
- **Pasta padrão das exportações**: a preferência `pastaExportacao` ou, sem ela, `Documentos/Sistemica` (a `exportacoes/` do desenho 5.2 ficou escondida nos dados do aplicativo desde o A1).
- **Vista filtrada**: Comentários e Códigos só com os comentários da vista, na ordem da vista; Contagens com as mesmas fórmulas; Excluídos só com o cabeçalho e a nota "Vista filtrada: os excluídos não entram"; a Leia primeiro diz "Vista filtrada: N de M comentários" e a descrição do filtro.
- **Marca da exportação** na aba oculta `_sistemica` e, de reserva, nas linhas da Leia primeiro; sem as duas, a importação é recusada. No QDPX, numa nota "Sistemica" e, de reserva, na descrição do conjunto de códigos "Sistemica" [I13].
- **Anotações na volta do xlsx**: só o texto acrescentado ao fim da célula vira **uma** `anotacao.criar`, depois de tirar o que já existe no estado atual (importar o mesmo arquivo duas vezes não duplica) [I6]; qualquer outra mudança na célula vira aviso. Célula de Anotações cortada na exportação (marca "… (cortado: veja na ficha)") nunca é importada [C3].
- **QDPX**: um documento por comentário elegível (nome `Laje C0001`), texto só nos `.txt`; supercategorias como códigos-pai não codificáveis; R17 como códigos próprios (`<nome> (R17)`), filhos de "Temas do vídeo (R17)" e reunidos num conjunto de códigos com esse nome; na volta, código R17 só se retira. Código novo do ATLAS.ti entra como `ATLAS-<n>`, na supercategoria do pai quando ele é uma das nossas, senão "Novos do ATLAS.ti". O usuário do ATLAS.ti de cada codificação vai no `motivo` do evento (`ATLAS.ti: <nome>`) [I13].
- **Frequência de backup**: 15, 30 ou 60 minutos (padrão 30); não há "desligado".
- **Linha nova da aba Códigos cuja citação não está no texto do comentário**: aceita, com aviso; **comentário que não está na aba Comentários do arquivo** (exportação da vista) mas existe no projeto: aceito, com aviso "fora da vista exportada" [menor].
- **Programa 0.3.0 abrindo um banco já tocado pela 0.4.0**: não há troca de `user_version`, então a 0.3.0 abre, mas desfazer ou reconstruir com um evento `qdpx.guid` falha nela. Registrado no relatório como "não volte para a 0.3.0 depois de importar um QDPX"; não vale uma migração [menor].

## Global Constraints

- Valem todas as restrições das Etapas 0 a 3 (versões exatas, `npm ci`, CSP, pragmas, mensagens de commit em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, só o principal acrescenta dependências e muda `package.json`).
- **Dados da pesquisa nunca entram no repositório.** Testes com os geradores fictícios de `tests/` e fixtures fictícias em `tests/fixtures/`. Dado real só pelos ganchos `SISTEMICA_DADOS_REAIS`, `SISTEMICA_PACOTE_REAL` e `SISTEMICA_PROJETO_V1`, em testes locais que pulam sem eles. QDPX exportado do ATLAS.ti com o corpus real é dado da pesquisa: só estrutura e contagens. As decisões de harmonização entram só reescritas, sem trechos (D3).
- **Texto de comentário nunca é impresso, registrado, posto em mensagem de erro, aviso, descrição de lote, `motivo` de evento ou nome de arquivo.** Avisos e erros citam só o rótulo (`Laje C0001`), aba, linha, coluna ou id de código; nunca o `name` de uma `PlainTextSelection` (o ATLAS.ti põe ali o trecho) [I14]. Falha de leitura ou análise vai para `diario/erros.log` só com a classe e o código do erro [I14]. Avisos agregados: contagem mais os 20 primeiros rótulos ("e mais N") [menor].
- **Nunca abrir nem gravar o projeto real** em `C:\Users\alexa\AppData\Local\Sistemica\projetos\`. O SHA-256 do `projeto.sqlite` real é anotado na Tarefa 1 e conferido de novo depois de cada passo com dados reais (Tarefas 3, 7, 9 e 17); cópias só por cópia de arquivo, para `D:\sistemica-tmp`, sem abrir o caminho de AppData com o programa [menor].
- Atalhos nos testes de ponta a ponta sempre com `ControlOrMeta`; a checagem `scripts/checar-atalhos.mjs` (Tarefa 15, no CI) falha com `Control+`/`Meta+` em `tests/e2e`.
- Falha conhecida de ambiente: `tests/paridade/motor.test.ts` "aplicarLote de 1 operação em menos de 50 ms" falha no disco USB `D:` (registrar o tempo).
- `docs/contratos.md` v1.9 é a autoridade; mudança só pelo principal, com nova versão. **O banco continua `user_version = 2`; nenhuma migração nesta etapa.**
- Toda mudança de dado é lote do motor; uma ação do usuário = um passo de desfazer, inclusive uma importação inteira e uma troca de resposta confirmada. As permissões vivem num só lugar (`src/main/permissoes.ts`, Tarefa 2) e seguem o 7.10 à letra (D2 = A).
- Arquivo de fora (xlsx, QDPX, pacote, banco trazido no pacote) é entrada não confiável (S7): lido na thread, com tetos contados nos bytes reais; nome de entrada nunca vira caminho; entradas repetidas, cifradas ou iguais sem diferenciar maiúsculas recusam; XML com `<!DOCTYPE`/`<!ENTITY` ou que não é UTF-8 recusa.
- Exportações protegem contra fórmula como no contrato 4 (xlsx: texto sempre célula de texto, intacto; csv: apóstrofo de `PERIGOSO`, UTF-8 com BOM, `;` por padrão e `,` como opção). Todo arquivo de saída é gravado pelo principal como `.parcial` e renomeado com novas tentativas assíncronas.
- As exportações levam os códigos originais e o grupo do esquema ativo (A14), nunca a simulação.
- Interface em português; "i" em cada parte nova; Voltar em cada tela; Laje `#2f6fb3` e Eduardo `#b3562f` por cor **e** rótulo; contraste 4,5:1; teclado; texto vindo dos dados só como nó de texto.
- Desempenho (máquina de desenvolvimento, projeto sintético grande, `conferirTempo`): atraso do laço de eventos do principal (`monitorEventLoopDelay`, lido por gancho de teste) ≤ 100 ms durante exportação e análise, **fora da janela da cópia instantânea**, que pode chegar a 600 ms no disco USB [I10]; exportar o xlsx ≤ 20 s; analisar uma importação ≤ 15 s; aplicar o maior lote de importação (5.000 operações) ≤ 3 s; página do Histórico ≤ 300 ms com 50.000 eventos; Livro ≤ 1 s.
- Versão do programa: `0.4.0`.

## Review Focus

1. **Planilha exportada, aberta e salva sem mudança no Excel de verdade (e no LibreOffice, F1; no Google Planilhas, F2)**, depois reimportada: zero itens. Mexida (ordenada, filtrada, linha apagada, `_sistemica` perdida, uma célula mudada): só a célula mudada vira item; linha apagada nunca retira; a marca vem da Leia primeiro. Testes na Tarefa 7 com os fixtures reais.
2. **Importar depois de o projeto andar**: conflito desmarcado por padrão; o resto se aplica; um Ctrl+Z desfaz tudo; reconstruir continua igual. Tarefas 6 e 7.
3. **QDPX com emoji, bandeira, ZWJ, CRLF, a quebra final que o ATLAS.ti acrescenta, `sources/` minúsculo, arquivos renomeados, duas codificações no mesmo trecho e seleção sem codificação**: nada muda sem mudança; posições em pontos de código. Tarefas 8 e 9, sobre a volta real do ATLAS.ti com dados fictícios.
4. **Arquivo hostil** (DTD, bomba de zip, 100 mil entradas, `../x`, entradas repetidas ou cifradas, XML UTF-16, mesclagem gigante, `=HYPERLINK(...)`, 40 mil caracteres, banco SQLite malicioso no pacote): recusado ou erro do item; nada gravado fora do destino; nenhuma fórmula avaliada; a thread morre sem levar o principal. Tarefas 4, 7 e 9.
5. **Fechar o programa no meio de uma exportação ou análise**: sai em até 12 s, nenhum `.parcial` no destino, o destino anterior intacto e a pasta temporária dos trabalhos vazia. Tarefa 2.
6. **Renomear uma categoria**: o nome novo aparece na hora em todas as telas e exportações; nome repetido recusado; esquema ativo continua; Ctrl+Z volta. Tarefas 10 e 13.
7. **Trocar a resposta de um grupo com um comentário mexido à mão** (D1): primeiro o aviso com o rótulo; Cancelar não grava nada; Confirmar deixa o grupo inteiro como a resposta nova pede; Ctrl+Z devolve exatamente a correção manual. Tarefa 16.

## Organização

| Tarefa | Modelo | Esforço | Revisão |
|---|---|---|---|
| 1 Contratos v1.9, dependência, versão, harmonização reescrita | principal (Opus 5.5) | high | Opus em contexto novo, high + leitura do Fable no diff do contrato |
| 2 Trabalhos fora da janela, permissões centrais e saída | Opus 5.5 | xhigh | Opus high |
| 3 Exportar a tabela mestre | Opus 5.5 | high | Opus high |
| 4 Pacote do projeto, ida e volta | Opus 5.5 | xhigh | Opus high + Fable no diff |
| 5 Estado num evento, reconstruir e substituir | Opus 5.5 | xhigh | Opus high + Fable no diff |
| 6 Importação: três vias e aplicar | Opus 5.5 | xhigh | Opus high + Fable no diff |
| 7 Importar xlsx | Opus 5.5 (Step 5: principal) | xhigh | Opus high + Fable no diff |
| 8 Exportar QDPX e ida ao ATLAS.ti real | Opus 5.5 (Step 5: principal com o Alexandre) | xhigh | Opus high + Fable no diff |
| 9 Importar QDPX | Opus 5.5 | xhigh | Opus high + Fable no diff |
| 10 Canais de histórico, livro, renomear e preferências | Opus 5.5 | high | Opus high (motor e renomear) |
| 16 Verificar: troca de resposta com confirmação (D1) | Opus 5.5 | xhigh | Opus high |
| 11 Tela Importar e exportar | Opus 5.5 | high | Opus high |
| 12 Histórico completo | Sonnet 5.5 | high | Opus high (Reconstruir e Substituir) |
| 13 Livro de códigos | Sonnet 5.5 | high | Opus medium |
| 14 Configurações completas e grupo do esquema na Ficha | Sonnet 5.5 | high | Opus medium |
| 15 Menores escolhidos das Etapas 2 e 3 | Step 1 Opus 5.5 high; Steps 2–4 Sonnet 5.5 medium | — | Step 1 Opus medium; o resto portão automático |
| 17 Ponta a ponta, dados reais, relatório, CI, instaladores | principal (Opus 5.5) | high | revisão final do ramo (Fable) |

Ordem: 1; 2; 3; 4 (Steps 1–3); 5; 4 (Steps 4–6, que usam `montarEstado`); 6; 7; 8; 9; 10; 16; 11; 12; 13; 14; 15; 17 — uma por vez (todas mexem em `ipc.ts` ou `preload/*`).

**Permissões dos canais novos (depois da Tarefa 2):** `src/main/permissoes.ts` já tem a tabela inteira da seção 4.2 do contrato. Uma tarefa que registra um canal (no principal e no preload) **tira esse canal de `tests/apoio/canais-pendentes.ts`**, na mesma mudança; os testes de permissões conferem que os canais sem registro são exatamente os dessa lista. Ela só mexe em `permissoes.ts` se o contrato mudar a tabela. A Tarefa 17 confere que a lista ficou vazia. Árvore `D:\sistemica-tmp\etapa-4`, ramo `etapa-4`; temporários em `D:\sistemica-tmp`. Fora desta etapa: `diagnostico.exportar` e `link.abrirExterno` (Etapa 5), instaladores finais e revisão final do Fable sobre o código (Etapa 5), importar csv e ods (X1).

---

### Task 1: Contratos v1.9, dependência, versão, harmonização reescrita

Modelo: principal, esforço high. Revisão: Opus em contexto novo (high) e leitura do Fable no diff do contrato.

**Files:** Modify `docs/contratos.md`, `package.json`, `package-lock.json`; Create `src/origem/harmonizacao.ts`, `scripts/conferir-harmonizacao.ts`, `tests/paridade/harmonizacao.test.ts`.

- [ ] **Step 0:** anotar o SHA-256 do `projeto.sqlite` real (só ler o arquivo para o hash) em `.superpowers/sdd/2026-11-30-sistemica-etapa-4/` (fora do git) [menor].
- [ ] **Step 1: Contrato v1.9** (não muda o banco):
  1. **2.3**: `qdpx_guid` passa a vir só de eventos `qdpx.guid`: "Reconstruir" e `montarEstado` não a copiam; ela entra nas tabelas comparadas [I5].
  2. **2.4, preferências**: `intervaloBackup: 15 | 30 | 60` (padrão 30) e `pastaExportacao: string | null` (só o diálogo `exportar.escolherPasta` grava; `preferencias.mudar` recusa).
  3. **2.7**: `HARMONIZACAO` embutida (`src/origem/harmonizacao.ts`: `{ id: 'H1'…'H9'; titulo: string; texto: string }[]`, reescrita sem trechos de comentário, conferida por `scripts/conferir-harmonizacao.ts`).
  4. **2.8 (nova), xlsx exportado**: abas da seção 9; colunas acrescentadas no fim: Comentários — `Estado de revisão`, `Comentário rápido`, `Anotações`, `Grupos do esquema ativo`; Códigos — depois de `ID da aplicação`, `Grupo do esquema ativo` e `Retirar`; Anotações cortada em 32.767 caracteres com a marca "… (cortado: veja na ficha)" [C3]; Leia primeiro com `Projeto`, `Último evento`, `Hash do último evento`, `Esquema ativo` e, na vista, `Vista filtrada`; `_sistemica` com `formato` 2, `idProjeto`, `ultimoEvento`, `hashUltimoEvento`, `vista`. Nome sugerido `Sistemica - tabela mestre - AAAA-MM-DD - e<n>[ - vista filtrada]`.
  5. **2.9 (nova), importação** (A11):
     - **Normalizador único de célula** [C3], aplicado igual à base, ao arquivo e ao atual antes de comparar e ao valor gravado: `richText` vira o texto concatenado; hiperlink vira o texto mostrado; escapes `_xHHHH_` decodificados; CRLF e CR viram LF; número vira texto (`String(n)`, sem notação científica até 15 dígitos); **data e fórmula são erro do item** (o resultado guardado nunca é lido); `trim` do início e do fim da célula inteira (espaços internos e NFC ficam como estão); vazio e célula ausente são `''`. `Posição` e `Estado de revisão` comparados sem maiúsculas nem acentos, contra os rótulos de `ROTULO_POSICAO` e `ROTULO_ESTADO`; desconhecido é erro do item [menor].
     - **O que se importa**: aba Códigos — linha sem `ID da aplicação` → `codigo.adicionar` (`fonte: 'especialista'`, `camada: 'literal'`); `Retirar` = `x`/`X` → `codigo.remover`; aba Comentários — `Posição`, `Estado de revisão`, `Comentário rápido`, texto acrescentado a `Anotações`. **Só se confere** (diferença vira aviso, com aba, linha e coluna) [I6]: texto, metadados, as colunas 0/1 de código, `Código` ou `Citação literal` mudados numa linha com `ID da aplicação`. **Erros do item** [I6]: `ID da aplicação` repetido (linha copiada), inexistente ou de outro comentário; `Retirar` com outro valor; código desconhecido ou `SEM`; citação com mais de 10.000 caracteres [I4].
     - Correspondência por vídeo + ID e por `ID da aplicação`; três vias por campo (`base ≠ arquivo` → muda; `atual = arquivo` → nada; `atual ≠ base` e `≠ arquivo` → conflito, desmarcado).
     - Marca obrigatória (`idProjeto` igual; hash do evento `ultimoEvento` igual ao do banco).
     - **Tetos** [I7]: arquivo até 64 MiB; até 64 entradas no zip; cada entrada descompactada até 128 MiB; total descompactado até 256 MiB; Comentários até 5.000 linhas, Códigos até 30.000, cada aba até 200 colunas e 1.000 mesclagens; célula até 32.767. Leitura em fluxo com parada ao passar de um teto; o ExcelJS recebe um zip remontado só com as entradas conferidas.
     - **Aplicar**: até 5.000 operações por importação (mais que isso, `Recusa` "Escolha no máximo 5.000 mudanças por vez") [I4]; a análise fica na memória do principal, uma por projeto, apagada ao fechar o projeto.
  6. **2.10 (nova), QDPX** (Q1, Q2) [C2, I1, I13]:
     - Documento por comentário elegível; o `.txt` só com LF (CRLF e CR do texto viram LF na ida; as posições são calculadas no texto com LF e convertidas de volta para o texto original na volta); posições em pontos de código.
     - **Uma `PlainTextSelection` por (documento, trecho)**, com uma `Coding` por aplicação daquele trecho; trecho = primeira ocorrência exata da citação no texto, senão o documento inteiro. GUID da seleção = v5 de `trecho:<v>:<id>:<ini>-<fim>`; GUID da `Coding` = v5 de `codificacao:<aplicacaoId>`; códigos v5 de `codigo:<id>` e `codigo:r17:<id>`; documentos v5 de `documento:<v>:<id>`; usuário "Sistemica". UUID v5 com `NAMESPACE_SISTEMICA` e nome `<idProjeto>|<tipo>|<chave>`.
     - `qdpx_guid` guarda só GUIDs vindos do ATLAS.ti e, como o `CHECK` de `tipo` só aceita `documento`, `codigo`, `selecao`, `usuario` e não há migração, as chaves novas usam um tipo existente com prefixo: `selecao` + `codificacao:<aplicacaoId>` (codificação criada no ATLAS.ti), `selecao` + `trecho:<v>:<id>:<ini>-<fim>`, `codigo` + `<id>` (código criado no ATLAS.ti), `usuario` + `<nome>`.
     - Conjuntos de documentos por vídeo, posição e estado (só na ida); conjunto de códigos "Temas do vídeo (R17)"; nota "Sistemica" e a descrição do conjunto de códigos "Sistemica" com o JSON da marca.
     - **Volta**: casa primeiro pela GUID da `Coding`; o que sobra, por (documento, código, trecho); só o que não casa vira acréscimo ou retirada. Retirada só é inferida em documento presente e com texto que confere; documento ausente, pai de supercategoria apagado ou conjunto R17 apagado geram um aviso com a contagem, nunca retirada [I1]. Codificação num código-pai de supercategoria (ou num pai renomeado) é aviso [menor]. Selection sem `Coding` é ignorada. Memos novos: um aviso. Caminhos no zip sem diferenciar maiúsculas; `internal://<arquivo>` por nome; `.docx` ignorados sem descompactar; quebra final ignorada na conferência do texto. Tetos: 20.000 entradas; `project.qde` até 64 MiB; `.txt` até 1 MiB; 512 MiB no total.
  7. **3.1** (corrige a frase sobre lotes de registro) [I3]: `desfazivel = 0` vale para lotes só com eventos de registro e para as exceções listadas (sugestão de atores, restaurar ponto); lote com eventos de registro **e** de dados (importação) é desfazível, e desfazer inverte só os de dados.
  8. **3.2**: `importacao.aplicar` passa a registro (alvo `arquivo:<sha256>`, `depois` `{ formato, arquivo, linhaDeBase, resumo }`), primeiro evento do lote; se nenhum evento de dados resulta, nada é gravado (`lote: 0`) [I3]. `qdpx.guid` (dados): frente grava ou apaga `qdpx_guid(tipo, chave)`; conferência pela coluna `guid`. `categoria.renomear`: 1 a 80 grafemas depois de `trim`, diferente (sem maiúsculas nem acentos) de outro código. `mudou` ganha `'livro'`. **`verificar.responder`** (D1): conflito nos inversos devolve `{ confirmar: true; comentarios: string[] /* rótulos, até 20 */; total: number }` sem gravar; com `confirmar: true`, grava o lote pela regra da Tarefa 16.
  9. **3.5**: motivo novo `reconstrucao` (protegido); corrigir "todo backup `.parcial` conferido" (a cópia `danificado` não é) e a frase do 2× repetida; `antes-importacao` logo antes de gravar a importação.
  10. **1.5, pacote** (D4 = A) [I11]: entradas opcionais `trabalho/projeto.sqlite` (até 512 MiB) e `trabalho/info.json`; com `trabalho/`, `midia/` pode faltar quando `comVideos: false`. O banco trazido nunca é adotado: o programa cria o banco da origem e copia dele só o registro (lotes, eventos, pontos, esquemas salvos validados por zod), reaplica os eventos e confere (Tarefa 4).
  11. **Seção 4, canais**, todos com entrada na tabela de permissões (4.2 nova, `PERMISSOES`): `exportar.planilha`, `exportar.qdpx`, `exportar.escolherPasta`, `projeto.exportarPacote`, `importar.analisar` `{ formato }` (admin), `importar.aplicar` `{ idAnalise, escolhidos }` (admin), `importar.descartar`, evento `tarefa.progresso`, `tarefa.cancelar`, `historico.buscar`, `historico.autores`, `historico.exportar`, `reconstruir.conferir` (com `idConferencia?`), `reconstruir.substituir` (admin), `livro.regras`, `livro.exemplos`, `verificar.responder` com `confirmar?`. Saem `exportar.xlsx/csv/ods` e `importar.xlsx.analisar`/`importar.qdpx.analisar`.
  12. **4.1, ganchos**: `SISTEMICA_EXPORTAR_PARA` vale para todos os canais de exportar; `SISTEMICA_IMPORTAR_DE` (arquivo) para `importar.analisar`; `__sistemicaAtrasoLaco` (atraso máximo do laço desde a última leitura); o canal de teste `teste.trabalhoLento` só existe com `SISTEMICA_TESTE=1` e fora do instalador [I9].
- [ ] **Step 2:** `npm install --save-dev --save-exact saxes@5.0.1` [I15]; `npm audit --audit-level=high` sem achados; versão `0.4.0`.
- [ ] **Step 3: Harmonização reescrita (D3), feita pelo principal, sem subagente e sem imprimir o original**: ler `C:\Users\alexa\Desktop\Pesquisa Rafa\analise\Decisoes de harmonizacao v1.4.md`; escrever `HARMONIZACAO` com as nove decisões em paráfrase própria, sem aspas, sem exemplos de comentário e sem nomes de pessoas que não sejam figuras públicas já citadas no livro. `scripts/conferir-harmonizacao.ts <original.md>`: extrai do original todo segmento entre `"…"`, `“…”`, `«…»` e `'…'`; normaliza (minúsculas, sem acentos, espaços únicos); conta quantos segmentos de 4 palavras ou mais existem e quantas sequências de 4 palavras de algum deles aparecem no texto embutido; imprime só as duas contagens; sai com erro se a segunda não for 0. `tests/paridade/harmonizacao.test.ts` roda o mesmo com `SISTEMICA_DADOS_REAIS` e pula sem ele. Conferir o SHA-256 do projeto real (inalterado).
- [ ] **Step 4:** revisão do contrato (Opus em contexto novo, high) e leitura do Fable no diff; corrigir antes da Tarefa 2.
- [ ] **Step 5: Commit** `Contratos v1.9, harmonização reescrita sem trechos, saxes e versão 0.4.0`.

### Task 2: Trabalhos fora da janela, permissões centrais e saída

Modelo: Opus 5.5, xhigh. Revisão: Opus high.

**Files:** Create `src/main/trabalho/trabalhador.ts`, `registro.ts`, `fila.ts`, `longas.ts`, `temporarios.ts`, `src/main/exportar/destino.ts`, `src/main/permissoes.ts`, `src/compartilhado/permissoes-texto.ts`; Modify `electron.vite.config.mts` (entrada `?modulePath`), `src/main/index.ts` (`will-quit`, limpeza na partida), `src/main/ipc.ts` (todo canal pelo registro central; `tarefa.cancelar`; `tarefa.progresso`; `serieAbertura` como longa), `src/main/exportar/canais.ts` (`gravarComParcial` sai daqui para `destino.ts`, com novas tentativas assíncronas) [I15], `src/main/backup/backups.ts` e `src/main/db/abrir.ts` (novas tentativas em `backupPara`/`rmSync` e no `copyFileSync` do `.restaurando`), `src/main/fumaca.ts` (confere que o canal de teste não existe), `src/preload/*`, `src/compartilhado/tipos.ts`; Test `tests/unit/main/trabalho.test.ts`, `destino.test.ts`, `permissoes.test.ts`, `tests/e2e/saida-longa.spec.ts`, `tests/e2e/permissoes.spec.ts`.

**Interfaces:**
- `type Progresso = { id: string; rotulo: string; feito: number; total: number | null }`.
- `registro.ts`: `TRABALHOS: Record<string, (entrada: unknown, ctx: { progresso(feito: number, total: number | null): void; cancelado(): boolean; pastaTemp: string }) => Promise<Uint8Array | object>` (entrada validada por zod dentro de cada trabalho; saída pequena volta como bytes transferidos; só `pacote-projeto` grava em fluxo, num `.parcial` cujo caminho o principal passa) [I8].
- `fila.ts`: `rodarTrabalho<R>(tipo, entrada, o: { rotulo: string; leitura: boolean; aoProgresso?(p: Progresso): void }): { id: string; resultado: Promise<R> }` (um por vez; `resourceLimits.maxOldGenerationSizeMb` 1.024; prazo de inatividade de 120 s sem progresso, contado desde que o trabalho começa a rodar, zerado a cada progresso; primeiro progresso com `feito: 0` ao começar; cancelar pede à thread, espera 2 s e termina [I8]; `ETRABALHADOR`, `ErroCancelado`, `ErroPrazo`); `cancelarTrabalho(id)`; `cancelarLeituras()` (fechar o projeto cancela os trabalhos de leitura e espera só os de escrita) [I8].
- `temporarios.ts`: `PREFIXO_TRABALHO = 'sistemica-trabalho-'`; `pastaDoTrabalho(): string`; `varrerTemporarios(agora?)` (na partida e na saída apaga as pastas com o prefixo, e também as de `sistemica-reconstruir-`) [I8]. O principal cria a cópia instantânea na pasta do trabalho e a apaga, com novas tentativas, depois que a thread sai, mesmo em falha ou cancelamento.
- `longas.ts`: `registrarLonga<T>(nome, p: Promise<T>, cancelar?: () => void): Promise<T>`; `esperarLongas(prazoMs: number | null): Promise<'terminaram' | 'canceladas'>`.
- `destino.ts`: `gravarComParcial(destino, escrever: (parcial) => Promise<void>)` (5 × 200 ms assíncronos em `EPERM`/`EBUSY`; falha apaga o `.parcial`); `gravarBytes(destino, bytes)`; `pastaInicialDoDialogo(prefs)`.
- `permissoes.ts` [I9]: `PERMISSOES: Record<string, { acesso: 'comum' | 'admin' | 'por-operacao'; grava: boolean }>` e, em `src/compartilhado/permissoes-texto.ts` (lido também pela interface), `DESCRICAO_ADMIN: { semAdmin: string[]; comAdmin: string[]; tambemAdmin: string[] }` (as frases do 7.10 e a das restaurações; um teste confere que cada canal ou operação `admin` de `PERMISSOES` aparece numa frase); `operacaoExigeAdmin(op)` (D2 = A: `codigo.*` e `categoria.renomear`); em `ipc.ts`, `canal()` recusa registrar um canal sem entrada (erro na partida) e aplica centralmente: admin desligado → `Recusa` antes de qualquer diálogo; `grava` em só leitura → `Recusa`.

- [ ] **Step 1: Testes de unidade**: progresso em ordem; erro com `code`; thread que morre → `ETRABALHADOR`; heap estourado → só a thread cai; prazo → `ErroPrazo`; cancelar cooperativo e, sem resposta em 2 s, terminado; depois de cancelar, falhar ou terminar, a pasta do trabalho não existe e o destino não tem `.parcial` [I8]; `varrerTemporarios` apaga só o que tem o prefixo; `esperarLongas(10_000)` com um trabalho preso cancela em ~10 s; `gravarComParcial` com `EPERM` nas 3 primeiras tentativas grava, com `EPERM` persistente apaga o `.parcial`, não toca o destino anterior e um `setInterval` de 50 ms continua batendo. Permissões: todo canal registrado tem entrada (o teste compara as listas) e os `admin` são exatamente `esquema.ativar`, `ponto.restaurar`, `backup.restaurar`, `reconstruir.substituir`, `importar.analisar`, `importar.aplicar`.
- [ ] **Step 2:** implementar; `will-quit` espera `esperarLongas(10_000)` (backup, abertura e restauração em série, trabalhos) e varre os temporários; fechar o projeto cancela as leituras, espera as escritas e só então para a renovação da trava.
- [ ] **Step 3: Ponta a ponta** [I9]: `permissoes.spec.ts` percorre `PERMISSOES`: com o modo administrador desligado, cada canal `admin` devolve `Recusa`, não abre diálogo (contador `__sistemicaChamadas` dos diálogos) e não grava (último evento e pasta do projeto iguais); com o projeto em só leitura, cada canal com `grava` faz o mesmo. `saida-longa.spec.ts` (Review Focus 5) com `teste.trabalhoLento`: fechar a janela → o processo sai em menos de 12 s, sem `.parcial` e com a pasta temporária vazia. A fumaça do instalador confere que `teste.trabalhoLento` não existe.
- [ ] **Step 4:** `npm run tipos`, `npx vitest run`, ponta a ponta de `exportar.spec.ts`, `exportar-png.spec.ts`, `ipc.spec.ts`.
- [ ] **Step 5: Commit** `Trabalhos fora da janela, permissões centrais e espera na saída`.

### Task 3: Exportar a tabela mestre

Modelo: Opus 5.5, high. Revisão: Opus high.

**Files:** Modify `src/exportar/modelo.ts`, `xlsx.ts`, `csv.ts`, `ods.ts` (cada um passa a devolver bytes), `src/main/trabalho/registro.ts`, `src/main/permissoes.ts`, `src/main/ipc.ts`, `src/preload/*`, `tests/paridade/xlsx.test.ts`, `tests/e2e/fazer-pacote.ts` e `tests/unit/main/projeto-teste.ts` (textos fictícios com CR, CRLF, emoji, ZWJ e URL nos campos importáveis) [C3]; Test `tests/unit/exportar/vista-esquema.test.ts`, `tests/e2e/exportar-mestre.spec.ts`.

**Interfaces:** `lerModelo(b: Banco, marca: Marca, o?: OpcoesModelo): Aba[]` com `OpcoesModelo = { vista?: Alvo[]; descricaoVista?: string; esquemaAtivo?: Esquema | null }`; trabalho `exportar-planilha`; canal `exportar.planilha`.

- [ ] **Step 1: Testes**: abas e colunas da v1.4 mais as do 2.8, nessa ordem; `Grupos do esquema ativo` com um esquema de dois grupos (um `fundir`) e vazio sem esquema; vista de 3 alvos fora de ordem (linhas na ordem da vista, Códigos só deles, Contagens com o total da vista, Excluídos com a nota, Leia primeiro "Vista filtrada: 3 de N"); `_sistemica` formato 2; Anotações acima de 32.767 caracteres cortada com a marca; csv com `,` e `;`; ods com o texto igual ao xlsx; `=1+1`, `@x`, emoji, ZWJ e quebras intactos no xlsx e no ods e com apóstrofo no csv; alvo inexistente na vista → recusa sem arquivo.
- [ ] **Step 2:** implementar (cópia instantânea na conexão de escrita, trabalho na thread com progresso por aba e a cada 500 linhas, bytes gravados pelo principal; funciona em só leitura, a cópia vai para a pasta temporária).
- [ ] **Step 3: Paridade** (pula sem dados reais): célula a célula igual à v1.4 até a última coluna dela; colunas novas no fim; tempo registrado; SHA-256 do projeto real conferido.
- [ ] **Step 4: Ponta a ponta** [I10]: exportar o xlsx do projeto sintético grande com a Tabela rolando; atraso do laço ≤ 100 ms fora da janela da cópia; pronto ≤ 20 s; o ExcelJS relê linhas e marca.
- [ ] **Step 5: Commit** `Exportar a tabela mestre: vista filtrada, grupo do esquema ativo e fora da janela`.

### Task 4: Pacote do projeto, ida e volta (D4 = A)

Modelo: Opus 5.5, xhigh. Revisão: Opus high e Fable no diff [I11].

**Files:** Create `src/main/projeto/exportarPacote.ts`, `src/main/projeto/bancoTrazido.ts`; Modify `src/main/projeto/pacote.ts`, `src/main/trabalho/registro.ts`, `src/main/permissoes.ts`, `src/main/ipc.ts`, `src/preload/*`; Test `tests/unit/main/exportar-pacote.test.ts`, `tests/unit/main/pacote.test.ts` (acrescenta), `tests/e2e/pacote-projeto.spec.ts`.

**Interfaces:**
- Consumes: `montarEstado` (Tarefa 5; esta tarefa vem antes na ordem, então a parte de reabrir — Steps 4 a 6 — roda **depois da Tarefa 5**).
- `montarPacoteDoProjeto(o: { pastaProjeto; copiaBanco; destinoParcial; comVideos; marca: Marca; versao: string }, ctx): Promise<void>` (trabalho `pacote-projeto`, em fluxo; ordem `manifesto.json`, `origem/*`, `midia/*` se `comVideos`, `trabalho/info.json`, `trabalho/projeto.sqlite`).
- `conferirBancoTrazido(arquivo: string): { ok: true; versao: 1 | 2 } | { ok: false; motivo: string }` (abre só leitura com `trusted_schema=OFF`, `cell_size_check=ON`, `mmap_size=0`; `quick_check`; `sqlite_master` **exatamente** igual ao do esquema v1 ou v2, sem gatilho nem visão) [I11].

- [ ] **Step 1: Testes de exportar**: entradas exatamente as da lista; `trabalho/projeto.sqlite` passa em `integrity_check`, tem o último evento da marca e cadeia íntegra; sem vídeos não há `midia/`; o banco vivo nunca é lido como arquivo (A2); destino sem permissão → `{ erro }` e nada fica; espaço livre conferido antes.
- [ ] **Step 2:** implementar `projeto.exportarPacote` (nome `Sistemica - projeto - AAAA-MM-DD - e<n>[ - com vídeos].zip`).
- [ ] **Step 3: Commit** `Exportar o pacote do projeto`.
- [ ] **Step 4 (depois da Tarefa 5): Testes de reabrir** [I11]: pacote com `trabalho/` instala com o mesmo último evento, a mesma cadeia e o mesmo estado; o banco instalado foi **montado** (a linha `n = 1` de `projeto.criar` é a do banco trazido, copiada por cima da criada da origem; `montarEstado(comRegistro)`); sem vídeos, `videoDisponivel` falso; recusam com motivo em português: `trabalho/projeto.sqlite` acima de 512 MiB, `quick_check` ruim, `sqlite_master` com uma tabela, índice, gatilho ou visão a mais, `user_version` 3, idProjeto diferente do manifesto, cadeia quebrada, evento que não se aplica, estado montado diferente das tabelas de estado do banco trazido, esquema salvo fora do `EsquemaZ`; entrada `trabalho/x` → `invalido`; idProjeto já instalado → `ja-instalado`.
- [ ] **Step 5:** implementar em `pacote.ts` (tudo dentro da `.instalando`; o banco trazido nunca vira o `projeto.sqlite`).
- [ ] **Step 6: Ponta a ponta**: exportar sem vídeos, apagar o projeto da pasta de dados de teste, abrir o pacote, conferir os estados e o aviso de vídeo; no mesmo computador, com o projeto instalado, `ja-instalado`. **Commit** `Pacote do projeto reabre pelo Abrir pacote, montado a partir da origem`.

### Task 5: Estado num evento, reconstruir e substituir

Modelo: Opus 5.5, xhigh. Revisão: Opus high e Fable no diff.

**Files:** Create `src/main/db/estado-no-evento.ts`; Modify `src/main/db/reconstruir.ts` (`qdpx_guid` em `TABELAS`, não copiada) [I5], `src/main/trabalho/registro.ts`, `src/main/backup/backups.ts`, `src/compartilhado/tipos.ts`/`rotulos.ts`, `src/main/permissoes.ts`, `src/main/ipc.ts`, `src/preload/*`; Test `tests/unit/main/estado-no-evento.test.ts`, `tests/unit/main/reconstruir.test.ts` (acrescenta).

**Interfaces:**
- `montarEstado(o: { pastaProjeto: string; copiaViva: string; ate: number | null; destino: string; comRegistro: boolean }): void` — banco da origem; copia `grupo_verificar` (com `resposta_atual = NULL`) e os esquemas salvos (cada um validado por `EsquemaZ`); aplica de frente os eventos de dados com `n <= ate`; **lança se algum evento não se aplica** [C1]; com `comRegistro`, copia `lote`, `evento` e `ponto_salvamento` como estão, **substituindo as linhas `n = 1` (lote e evento de `projeto.criar`) criadas pela origem** [C1]; nunca copia `qdpx_guid` [I5]. Trabalho `montar-estado`.
- `conferirReconstrucao` → `{ igual; diferencas; idConferencia?: string }`: `idConferencia` só quando **todos** os eventos se aplicaram, `conferirCadeia` do banco montado deu `ok` e `integrity_check` deu `ok` [C1]; o banco montado fica guardado (um só; apagado ao fechar o projeto, ao sair, numa conferência nova e depois de 1 h) [I12].
- `substituirPelaReconstrucao(idConferencia, ctx)`; `guardarComoBackup(pastaProjeto, arquivo, motivo: 'reconstrucao', evento): Promise<BackupInfo>`.

- [ ] **Step 1: Testes**: `montarEstado` com `ate` = evento de um ponto dá as tabelas de estado de uma cópia daquele momento (depois de desfazer, refazer, resposta de Verificar, esquema, ator e `qdpx.guid`); `ate` nulo dá `igual`; com `comRegistro` a cadeia confere; `UPDATE` por fora em `comentario_estado` → diferente com `idConferencia` → `substituir` (admin) cria `antes-restauracao` e `reconstrucao` protegidos, troca o banco pela restauração existente, escreve no `diario/restauracoes.log`, zera a pilha, nova conferência `igual`; **percorrendo `sqlite_master`, toda tabela do banco substituído é igual à do anterior fora das linhas consertadas** [I12]; **evento que não se aplica → `igual: false` sem `idConferencia`, e `substituir` recusa** [C1]; `substituir` com o último evento mudado, `idConferencia` vencido ou de outra conferência, sem admin ou em só leitura → `Recusa` sem mexer em nada; o banco guardado some ao fechar o projeto e numa nova conferência [I12]; `qdpx.guid`: `conferirAlvo` acusa conflito quando a linha mudou por fora, e desfazer/refazer de um lote com `qdpx.guid` voltam a tabela [I5].
- [ ] **Step 2:** implementar (conferência na thread; `substituir` grava o banco montado como backup `reconstrucao` e chama a restauração).
- [ ] **Step 3:** `npm run tipos`, `npx vitest run` (inclusive os testes de morte), ponta a ponta de `salvamentos.spec.ts`.
- [ ] **Step 4: Commit** `Estado num evento, reconstrução conferida e substituir pela reconstrução`.

### Task 6: Importação: três vias e aplicar

Modelo: Opus 5.5, xhigh. Revisão: Opus high e Fable no diff.

**Files:** Create `src/main/importar/estado.ts`, `normalizar.ts`, `comparar.ts`, `aplicar.ts`, `sessao.ts`; Modify `src/main/db/motor.ts` (emissor de registro, `depois`, `motivoDe`), `src/main/db/aplicar.ts` (`qdpx.guid`; `importacao.aplicar` registro), `src/main/db/pilha.ts` (lote com registro), `src/compartilhado/tipos.ts`; Test `tests/unit/main/importar-normalizar.test.ts`, `importar-comparar.test.ts`, `importar-aplicar.test.ts`.

**Interfaces:**
- `normalizar.ts` [C3]: `normalizarCelula(v: unknown /* CellValue do ExcelJS ou string */): { valor: string } | { erro: 'data' | 'formula' | 'tipo' }`; `normalizarTexto(s: string): string` (a mesma regra para base e atual); `lerPosicao(s)`, `lerEstado(s)` → valor ou `null`.
- `estado.ts`: `EstadoComparavel` (por comentário: posição, estado, comentário rápido, anotações, aplicações com `id`, `codigo`, `citacao`, `camada`, `ativa`; e os códigos com `nome`, `supercategoria`, `ativo`); `lerEstadoComparavel(b)`.
- `comparar.ts`: `EstadoArquivo` (campos por comentário, `anotacoesAcrescentadas`, `retirar: Set<number>`, `novas`, `renomear`, `criar`, `guids`, `motivos`, `avisos`, `erros`); `compararTresVias(base, arquivo, atual): { itens: ItemComOperacoes[]; avisos: string[] }` (pura).
- `ItemImportacao = { id; alvo: Alvo | null; codigo: string | null; tipo; situacao: 'muda' | 'conflito'; base; arquivo; atual: string; marcado: boolean; dependeDe: string[] }` [I2]; `ItemComOperacoes = ItemImportacao & { operacoes: Operacao[]; guids: { tipo; chave; guid }[]; motivo?: string }`; `AnaliseImportacao` (como na v1.9, mais `eventoAtual`, `hashAtual`); `AnaliseGuardada = Omit<AnaliseImportacao, 'idAnalise' | 'itens'> & { itens: ItemComOperacoes[] }`.
- `aplicar.ts`: `aplicarImportacao(banco, pastaProjeto, analise: AnaliseGuardada, escolhidos: ReadonlySet<string>, ctx, o: { criarBackup(): Promise<void>; projetoAberto(): boolean })`: valida cada operação vinda da thread com `OperacaoZ` no principal [I4]; recusa se um escolhido depende de um não escolhido (`Recusa` com os rótulos) [I2]; ordena `codigo.criar` → `categoria.renomear` → o resto [I2]; backup `antes-importacao`; recusa se o projeto fechou durante o backup (`recusaDoProjeto`) [I4]; **dentro da transação, reconfere número e hash do último evento contra a análise** (como `ativarEsquema` em `src/main/db/esquemas.ts`) [I4]; mais de 5.000 operações → `Recusa`.
- `motor.ts`: `comporLote` ganha `registro?: (emitir: Emissor) => void` (eventos de registro que **não** contam para "lote vazio") [I3], `depois?: (emitir, novasAplicacoes: ReadonlyMap<number, number>) => void` e `motivoDe?: (indiceOperacao: number) => string` [I13].

- [ ] **Step 1: Testes de `normalizarCelula`** [C3]: `richText`, hiperlink, `_x000D_`, CRLF, CR, número, data (erro), fórmula com resultado guardado (erro, sem ler o resultado), espaços nas pontas; `lerPosicao(' Contrário ')` → `C`; `lerEstado('nao confiavel')` → `nao_confiavel`; `lerEstado('talvez')` → `null`.
- [ ] **Step 2: Testes de `compararTresVias`**: arquivo igual à base → zero itens; mudança só no arquivo → `muda`; nos dois e igual → nada; diferente → `conflito` desmarcado; `retirar` de aplicação já inativa → nada e aviso; nova aplicação igual a uma ativa → nada; código desconhecido ou `SEM` → erro; aplicação num código criado pelo arquivo tem `dependeDe` com o item do `codigo.criar`; avisos com mais de 20 rótulos agregados.
- [ ] **Step 3: Testes de `aplicarImportacao`**: um lote desfazível com o `importacao.aplicar` primeiro e as operações (com a regra do SEM); `codigo.criar` antes da aplicação que depende dele mesmo escolhidos fora de ordem; escolher a aplicação sem o `codigo.criar` → `Recusa`; **só itens que viram nada (já no estado final) → `lote: 0`, nenhum evento, e o backup fica** [I3]; backup falhando → `Recusa`; último evento mudado durante o backup (um lote gravado pelo teste no `criarBackup` falso) → `Recusa` [I4]; projeto fechado durante o backup → `Recusa` [I4]; operação adulterada vinda da thread (citação com 10.001 caracteres) → `Recusa`; 5.001 operações → `Recusa`; Ctrl+Z desfaz tudo e o registro fica; refazer; `qdpx.guid` com o `aplicacaoId` novo; `motivo` `ATLAS.ti: <nome>` nos eventos; reconstruir `igual` (Review Focus 2); sem admin → `Recusa`. Medir o lote de 5.000 operações (≤ 3 s).
- [ ] **Step 4:** implementar.
- [ ] **Step 5: Commit** `Importação: normalizador, três vias e aplicação num lote`.

### Task 7: Importar xlsx

Modelo: Opus 5.5, xhigh (Step 5: principal). Revisão: Opus high e Fable no diff.

**Files:** Create `src/main/importar/zip-seguro.ts`, `ler-xlsx.ts`, `analisar.ts`, `tests/fixtures/xlsx/` (fixtures salvos pelo Excel e pelo LibreOffice, F1, e `LEIA-ME.md`); Modify `src/main/projeto/pacote.ts` (regras de zip compartilhadas) [I7], `src/main/trabalho/registro.ts`, `src/main/permissoes.ts`, `src/main/ipc.ts`, `src/preload/*`; Test `tests/unit/main/zip-seguro.test.ts`, `importar-xlsx.test.ts`, `tests/paridade/importar.test.ts`.

**Interfaces:**
- `zip-seguro.ts` [I7]: `conferirEntradas(lista, t)` (repetidas, cifradas, iguais sem diferenciar maiúsculas, `..`, absolutas, `\`; usada também por `pacote.ts`); `lerZip(bytes, t: { entradas; porArquivo; total; ignorar?; caixa? }): Map<string, Buffer>` (bytes reais; XML, `.rels` e `.qde` com `<!DOCTYPE`/`<!ENTITY` ou declarados em outra codificação que não UTF-8, ou com BOM UTF-16 → recusa); `remontarZip(entradas): Buffer`.
- `ler-xlsx.ts`: `lerPlanilhaExportada(bytes): Promise<{ marca: Marca; arquivo: EstadoArquivo }>` — primeiro uma passada em fluxo (`stream.xlsx.WorkbookReader` sobre o zip remontado) que para ao passar dos tetos de linhas, colunas e mesclagens; depois a leitura completa; colunas achadas pelo cabeçalho; cada valor pelo `normalizarCelula`.
- `analisar.ts`: trabalho `analisar-importacao` (`{ formato; caminhoArquivo; pastaProjeto; copiaViva }`): **lê o arquivo dentro da thread** [I7]; monta a base com `montarEstado(ate = marca.ultimoEvento)` só se o último evento mudou; compara; devolve `AnaliseGuardada`.

- [ ] **Step 1: Testes de `zip-seguro`** (Review Focus 4): 257 entradas no xlsx (65 no pacote); descompacta além do teto declarado pequeno; `../x`, `/x`, `a\b`; entrada repetida; `A.xml` e `a.xml`; entrada cifrada; `<!DOCTYPE`; XML UTF-16 → recusa cada um.
- [ ] **Step 2: Testes de importar** (projeto fictício exportado pela Tarefa 3 e mexido com ExcelJS; Review Focus 1 e 4; cada caso de [I6] com aba, linha e coluna na mensagem):
  - sem mudança → zero itens; linhas ordenadas ao contrário → zero; linha apagada em Códigos → nada e aviso com a contagem;
  - `x` e `X` em `Retirar` → `codigo.remover`; `sim` em `Retirar` → erro do item; `x` numa aplicação de `SEM` → erro do item;
  - linha nova com código conhecido → `codigo.adicionar`; com citação fora do texto → aceita com aviso; para comentário fora da aba Comentários de uma vista exportada (existente e elegível) → aceita com aviso "fora da vista exportada"; para comentário excluído ou inexistente → erro; código desconhecido → erro;
  - **linha desalinhada** (contrato 2.9) → erro do item e nada da linha: em Comentários, `Texto original` diferente da base; em Códigos, `Código` diferente do código daquele `ID da aplicação` (com um `x` em `Retirar`, o `x` é ignorado) ou `Vídeo` + `ID` de outro comentário; célula preenchida à direita da última coluna com cabeçalho → só aviso, a linha importa;
  - `Citação literal` mudada numa linha com `ID da aplicação` → aviso, nada; linha copiada (ID repetido) ou ID inexistente → erro; vídeo + ID repetido em Comentários → erro, as duas linhas ignoradas; coluna 0/1 mudada em Comentários → aviso, nada;
  - `TRUE` ou `#N/A` numa coluna importada → erro; na coluna `Curtidas` (só conferida) → aviso;
  - posição, estado e comentário rápido mudados → três itens; `Contrário` com espaço e sem acento vale; estado desconhecido → erro;
  - texto acrescentado em Anotações → uma `anotacao.criar`; **o mesmo arquivo importado duas vezes → a segunda não traz a anotação de novo** (também com uma anotação de várias linhas; linhas tiradas por já existirem → aviso com a contagem); anotação existente editada → aviso; célula cortada com a marca → aviso, nada;
  - `_sistemica` apagada → marca da Leia primeiro; as duas apagadas → `Recusa`; outro projeto ou hash diferente → `Recusa`;
  - `=HYPERLINK("x")` em Comentário rápido → erro "fórmula não é importada"; data → erro;
  - vista filtrada reimportada → os de fora não aparecem;
  - nenhuma mensagem nem `diario/erros.log` contém texto de comentário (procura os textos do fixture) e um XML malformado com uma cadeia reconhecível não a repete em lugar nenhum [I14]; uma planilha com 6.000 linhas para antes de ler tudo; thread que estoura a memória → `Recusa` e o principal segue.
- [ ] **Step 3:** implementar; canal `importar.analisar` (diálogo ou `SISTEMICA_IMPORTAR_DE`; o principal só passa o caminho) e `importar.aplicar`/`importar.descartar`.
- [ ] **Step 4: Paridade** (pula sem dados reais): exportar o projeto real copiado e reimportar → zero itens e zero erros; tempo da análise; SHA-256 do projeto real conferido.
- [ ] **Step 5 (principal, local) [C3]: fixtures de programas de verdade**, todos do projeto fictício: (a) o xlsx exportado aberto e salvo sem mudança pelo Excel deste computador (automação COM do `Excel.Application` por PowerShell: abrir, salvar como xlsx, fechar; se o Excel não estiver ativado, registrar e fazer à mão com o Alexandre); (b) o mesmo, com três mudanças feitas pela automação (posição, um `x` em Retirar, uma linha nova em Códigos); (c) com F1 = A, salvo pelo LibreOffice (`soffice --headless --convert-to xlsx`); (d) com F2 autorizado, baixado do Google Planilhas. Testes: (a), (c), (d) → zero itens; (b) → exatamente os três itens. Se algum der itens a mais, corrigir o normalizador (e o contrato 2.9), nunca o teste. `LEIA-ME.md` diz como cada fixture foi feito.
- [ ] **Step 6: Commit** `Importar a planilha exportada em três vias, com fixtures do Excel`.

### Task 8: Exportar QDPX e ida ao ATLAS.ti real

Modelo: Opus 5.5, xhigh (Step 5: principal com o Alexandre). Revisão: Opus high e Fable no diff.

**Files:** Create `src/exportar/qdpx.ts`, `guid.ts`, `xml.ts`, `tests/apoio/fazer-qdpx.ts`, `tests/fixtures/qdpx/LEIA-ME.md`, `tests/fixtures/qdpx/ida-ficticio.qdpx`, `tests/fixtures/qdpx/volta-atlas-ficticio.qdpx` (Step 5); Modify `src/main/trabalho/registro.ts`, `src/main/permissoes.ts`, `src/main/ipc.ts`, `src/preload/*`; Test `tests/unit/exportar/guid.test.ts`, `qdpx.test.ts`, `tests/unit/exportar/fixture-qdpx.test.ts`.

**Interfaces:** `uuidV5(nome, namespace): string`; `NAMESPACE_SISTEMICA`; `guidDe(b, idProjeto, tipo, chave): string` (`qdpx_guid` vence); `paraLF(texto): { texto: string; mapa: (posLF: number) => number }`; `pontosAte(texto, indiceUtf16): number`; `montarQdpx(b, marca): { qde: string; fontes: { nome: string; texto: string }[] }`; trabalho `exportar-qdpx` (devolve os bytes do zip); canal `exportar.qdpx`.

- [ ] **Step 1: Testes**: `uuidV5` com o vetor do RFC (`python.org` no namespace DNS → `886313e1-3b8a-5372-9b90-0c9aee199e5d`); duas exportações iguais dão o mesmo `project.qde` (sem datas); XML relido com `saxes`, sem texto de comentário nem citação, com `&<>"'` escapados nos nomes; documentos = elegíveis; `.txt` só com LF; **duas aplicações de códigos diferentes com a mesma citação → uma `PlainTextSelection` com duas `Coding`** de GUIDs `codificacao:<id>` [C2]; duas do mesmo código no mesmo trecho → uma `Coding`, com o GUID da de menor `aplicacaoId`; citação vazia → documento inteiro; GUIDs pela tabela de identidades do contrato 2.10 com `NAMESPACE_SISTEMICA`; citação depois de emoji, bandeira e ZWJ → posições em pontos; citação ausente → documento inteiro; R17 → código `(R17)` e conjunto; `SEM` fora; conjuntos de vídeo, posição e estado; nota e descrição do conjunto "Sistemica" com a marca [I13].
- [ ] **Step 2:** implementar.
- [ ] **Step 3:** `tests/apoio/fazer-qdpx.ts` gera `ida-ficticio.qdpx` do projeto fictício (com CR, CRLF, emoji, bandeira, ZWJ, duas aplicações no mesmo trecho e uma com citação ausente).
- [ ] **Step 4: Corpus inteiro, só local** [I13]: exportar o QDPX do projeto real copiado; registrar tamanho, documentos, seleções por citação, documentos inteiros e tempo (só números); SHA-256 do projeto real conferido.
- [ ] **Step 5 (principal com o Alexandre): ATLAS.ti 26.2 real** [I13, C2]: importar `ida-ficticio.qdpx` (Arquivo › Importar ou a integração MCP), com um usuário de teste; fazer as mudanças: acrescentar um código, retirar um código, renomear uma categoria, criar um código novo num trecho parcial depois de um emoji e de uma bandeira, apagar uma das duas codificações do trecho duplo, e criar um memo; exportar como `volta-atlas-ficticio.qdpx`. Conferir no arquivo (só estrutura) a regra de fim de linha e a presença da nota e da descrição da marca. No fixture: tirar as entradas `.docx`, trocar o `name` de cada `User` por "Pessoa de teste" e anotar no LEIA-ME [I14]. Teste `fixture-qdpx.test.ts`: todo `User` se chama "Pessoa de teste", não há `.docx`, e nenhum outro atributo de nome de pessoa.
- [ ] **Step 6: Commit** `Exportar QDPX, ida e volta pelo ATLAS.ti real com dados fictícios`.

### Task 9: Importar QDPX

Modelo: Opus 5.5, xhigh. Revisão: Opus high e Fable no diff.

**Files:** Create `src/main/importar/ler-qdpx.ts`, `qdpx-para-arquivo.ts`; Modify `src/main/importar/analisar.ts`; Test `tests/unit/main/importar-qdpx.test.ts`.

**Interfaces:** `lerQdpx(bytes): QdpxLido` (`saxes`; `marca` da nota ou da descrição do conjunto; `documentos`, `codigos` com `pai`, `selecoes: { guid; documento; inicio; fim; codificacoes: { guid; codigo; usuario }[] }[]`, `usuarios`; nunca guarda o `name` das seleções) [I14]; `qdpxParaEstadoArquivo(l, base, b: { idProjeto; guids }): EstadoArquivo`.

- [ ] **Step 1: Testes contra `volta-atlas-ficticio.qdpx` real** (Review Focus 3) [I13]: dá exatamente **quatro mudanças** — acrescentar, retirar (a codificação apagada do trecho duplo; a outra fica), renomear e o código novo (que aparece como dois itens, o `codigo.criar` e a aplicação, ligados por `dependeDe`) — **e um aviso** pelo memo; a citação parcial sai exata; o `motivo` leva o usuário de teste; nada mais muda.
- [ ] **Step 2: Testes com `ida-ficticio.qdpx` mexido por script**: relido sem mudança → zero itens; seleção sem `Coding` → ignorada; documento ausente → um aviso com a contagem e nenhuma retirada [I1]; documento com texto diferente → aviso e pulado; pai de supercategoria apagado ou conjunto R17 apagado → aviso, nenhuma retirada [I1]; codificação num código-pai → aviso; codificação nova em código R17 → aviso; `sources/` minúsculo e nomes internos trocados → lidos; sem nota e sem descrição "Sistemica" → `Recusa`; `<!DOCTYPE` → `Recusa`; 20.001 entradas → `Recusa`; `.docx` gigante declarado não é descompactado; `name` de seleção com uma cadeia reconhecível nunca aparece em aviso, erro ou `diario/erros.log` [I14]; **reaproveitar `ATLAS-<n>`**: importar o código novo, Ctrl+Z, Ctrl+Y, Ctrl+Z e importar de novo → o mesmo id `ATLAS-<n>` volta (o `codigo.criar` com `antes: null` reativa a linha inativa), reconstruir `igual`; usuário do ATLAS.ti com caracteres de controle e mais de 80 grafemas → `motivo` e chave `usuario` de `qdpx_guid` com o mesmo nome limpo e cortado.
- [ ] **Step 3:** implementar e ligar `importar.analisar` com `formato: 'qdpx'`.
- [ ] **Step 4: Commit** `Importar o QDPX devolvido pelo ATLAS.ti`.

### Task 10: Canais de histórico, livro, renomear e preferências

Modelo: Opus 5.5, high. Revisão: Opus high (motor e renomear).

**Files:** Create `src/main/db/historico.ts`, `src/main/db/livro.ts`, `src/origem/livro-md.ts`; Modify `src/main/db/motor.ts` (validação de `categoria.renomear`, `mudou: 'livro'`), `src/main/preferencias.ts`, `src/main/backup/agenda.ts`, `src/main/permissoes.ts`, `src/main/ipc.ts`, `src/preload/*`, `src/compartilhado/tipos.ts`, `src/renderer/estado/app.ts`, `tests/fixtures/projeto-ficticio/livro-de-codigos.md` (seção "Regras de aplicação" fictícia, R1 a R3) e o que guarda o SHA-256 dele (o manifesto do pacote fictício gerado por `tests/e2e/fazer-pacote.ts` e qualquer número de paridade fictícia gravado) [menor]; Test `tests/unit/main/historico.test.ts`, `livro.test.ts`, `tests/unit/origem/livro-md.test.ts`, `tests/unit/main/preferencias.test.ts`, `tests/unit/main/motor.test.ts`.

**Interfaces:**
- `historico.ts`: `FiltroHistorico = { autor?; tipos?: string[]; alvo?: Alvo; de?: string; ate?: string }`; `buscarHistorico(b, f, cursor: number | null): { lotes: LoteResumo[]; proximo: number | null }` (50 lotes por página, mais recentes primeiro, **paginação por faixa de `n`** (`lote.n < cursor`), nunca `OFFSET`) [menor]; `LoteResumo = { n; autor; criadoEm; descricao; desfazivel; desfazLote: number | null; eventos: EventoResumo[] }`; `autoresDoHistorico(b)`; trabalho `exportar-registro` (colunas Nº, Lote, Data e hora, Pessoa, Tipo, Alvo, Antes, Depois, Motivo, Descrição do lote, Desfaz o lote, Hash; célula acima de 32.000 caracteres cortada; proteção contra fórmula do contrato 4).
- `livro-md.ts`: `lerRegras(md): RegraLivro[]` (`{ id; titulo; texto }`, as linhas `| Rn | … |` da tabela "Regras de aplicação").
- `livro.ts`: `regrasDoLivro(pastaProjeto): { regras: RegraLivro[]; harmonizacao: RegraLivro[] }` (harmonização de `HARMONIZACAO`); `exemplosDoCodigo(b, codigo, limite = 3): ExemploCodigo[]` (`{ alvo; citacao; camada }`: **citações das aplicações**, literais antes, por id).

- [ ] **Step 1: Testes**: histórico — filtros por autor, tipo, alvo, datas e combinados; passo agrupado com `desfazLote`; cursor; **com 50.000 eventos sintéticos, uma página em ≤ 300 ms** [menor]; registro exportado em csv e xlsx com hash igual ao do banco e **autor `=x` e descrição de lote `@x` protegidos** (apóstrofo no csv, célula de texto no xlsx) [menor]. Livro — `lerRegras` com e sem a tabela; exemplos. Renomear — vazio, 81 grafemas, repetido sem acento → `Recusa`; `mudou: ['livro']` ao renomear e ao desfazer; esquema ativo continua (Review Focus 6). Preferências — `intervaloBackup` 45 recusado; `pastaExportacao` recusada por `preferencias.mudar`; trocar o intervalo reprograma a agenda.
- [ ] **Step 2:** implementar; `historico.consultar` (Ficha) fica como está.
- [ ] **Step 3: Commit** `Histórico com filtros e cursor, regras e exemplos do livro, renomear categoria e preferências`.

### Task 16: Verificar: troca de resposta com confirmação (D1)

Modelo: Opus 5.5, xhigh. Revisão: Opus high. Roda depois da Tarefa 10.

**Files:** Modify `src/main/db/verificar.ts`, `src/main/ipc.ts`, `src/preload/*`, `src/compartilhado/tipos.ts`, `src/renderer/revisao/PainelVerificar.tsx`, `src/renderer/estado/lotes.ts`; Test `tests/unit/main/verificar.test.ts`, `tests/e2e/revisao.spec.ts`.

**Regra** (contrato 3.2, v1.9, depois da revisão da Tarefa 1; D1 = C e D6 = B). Uma só definição e um só caminho, na primeira resposta e na troca:
- Dentro da transação, sempre compor (a') no lugar de (a) e o (c) forçado. (a'): para cada evento de dados que (a) inverteria, em ordem inversa, um evento do mesmo tipo que leva o alvo ao valor de **antes daquele evento**, com `antes` = valor **atual** (Ctrl+Z devolve exatamente o que havia). (c) forçado: as operações da resposta nova sem o pulo de "mexido à mão"; o `estado.mudar` do "sim" continua só para membros `nao_revisado` (definição do "sim", decidida em 28/11).
- **Conflito**: um evento forçado sobrescreve um valor atual que não é nem o pressuposto (em (a'), o `depois` do evento compensado; em (c), a origem: lista de atores de origem, aplicação ativa) nem o alvo. Os de (c) são avaliados depois de (a'). Atual = alvo → nada, contado ("já estava").
- Aplicações são binárias: reativar uma já ativa ou desativar uma já inativa é "já estava", nunca conflito. **Exceção, citação corrigida à mão**: desativar uma aplicação X já inativa quando o comentário tem outra aplicação ativa do mesmo código e da mesma camada **acrescentada depois da origem** (`aplicacaoId >= 1.000.000` e `fonte = 'especialista'`) é conflito; confirmado, essas acrescentadas também são desativadas (Ctrl+Z as devolve); nunca conta como "já estava". Aplicação da origem nunca é varrida. `SEM` fica de fora.
- Sem confirmação válida (sem `confirmar`, ou `confirmar` diferente do último evento atual) e com conflito: desfazer a transação, nada gravado, e devolver `PedidoConfirmacao` `{ confirmar: true; evento; comentarios; total }` (`evento` = último evento agora; rótulos sem repetição, na ordem dos eventos forçados, até 20). `confirmar` velho com conflito → pedido novo recalculado. **Sem conflito agora**, com `confirmar` velho, atual ou ausente: grava o lote como sempre (pedido só volta com conflito). Com `confirmar` = último evento atual: grava o lote composto.
- A regra do SEM corre no fim. `avisos`: "N mudanças já estavam como a resposta pede" e "Mudanças substituídas em: <rótulos>", que são exatamente os comentários do pedido confirmado (agregados: até 20 e "e mais N").
- Estados de revisão: na troca **para** o "sim", nenhum estado posto à mão volta a Não revisado; na troca **a partir** do "sim", quem o "sim" levou a Confiável volta a Não revisado (sem pergunta se ainda está Confiável; com conflito se o estado foi mudado depois).

- [ ] **Step 1: Testes** (lista de conferidas passada no teste; as respostas em bloco seguem desligadas no programa até A13):
  - **Reativar à mão não é conflito**: "não" → reativar à mão, em D, o código que o "não" retirou → trocar para "sim" sem `confirmar` → grava sem pedido, com o aviso "1 mudança já estava como a resposta pede".
  - **Troca com conflito**: com o "sim" vigente, mexer à mão em três comentários: A (levado a Confiável pelo "sim") → Analisar; B → outros atores (B tem `atores.mudar` guardado no "não"); C → corrigir a citação (retirar a aplicação X que o "não" retira e acrescentar o mesmo código e camada com outra citação). Trocar para "não" sem `confirmar` → `PedidoConfirmacao` com **dois rótulos (A e B) mais o caso da citação corrigida (C)**, `total: 3`, `evento` = último evento, e nada gravado.
  - Gravar um lote qualquer e confirmar com o `evento` velho → pedido novo, recalculado, e nada gravado. Com o conflito desfeito à mão antes (todos os três), confirmar com o `evento` velho → grava sem pedido.
  - **Aplicação da origem não é varrida**: a origem tem A1 e A2 do mesmo código no mesmo comentário; a resposta retira A1; o pesquisador já retirou A1 à mão → sem conflito, "já estava", e A2 continua ativa.
  - Confirmar com o `evento` atual → A volta a Não revisado; B fica com a lista guardada; C fica sem X e sem a aplicação acrescentada à mão. Os avisos trazem os mesmos três rótulos como substituídos e nenhum deles como "já estava".
  - Ctrl+Z devolve exatamente as três correções manuais; reconstruir dá `igual`; trocar de novo inverte só o que o lote confirmado gravou.
  - Na troca para "sim", um estado posto à mão (Analisar) fica como está.
  - Sem conflito, nenhuma confirmação (comportamento da Etapa 2); a recusa antiga (mensagem com a lista) some.
- [ ] **Step 2:** implementar. Na Revisão, `PedidoConfirmacao` abre um diálogo com Confirmar / Cancelar e o foco em Cancelar; Confirmar reenvia com `confirmar: <evento>`. Texto:
  - na primeira resposta: "Estes comentários foram mexidos à mão, ou por uma importação, desde a preparação: … Responder vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.";
  - na troca: "Estes comentários foram mexidos à mão, ou por outra resposta ou importação: … Trocar a resposta vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.".
  - "e mais N" quando `total` passa de 20; um pedido recalculado reabre o diálogo.
- [ ] **Step 3 (D6 = B, decidido): primeira resposta.** Grupo sem resposta; B com atores trocados à mão desde a origem e C com a citação corrigida → "não" sem `confirmar` → pedido com B e C; confirmado, vale para o grupo inteiro; Ctrl+Z devolve as duas correções. "Sim" como primeira resposta com um membro em Analisar → sem pedido, e o membro fica em Analisar.
- [ ] **Step 4: Ponta a ponta** (Review Focus 7; `SISTEMICA_CONFERIDAS`): o diálogo com os rótulos, Cancelar sem gravar, Confirmar e `ControlOrMeta+z`.
- [ ] **Step 5: Commit** `Verificar: troca de resposta com confirmação vale para o grupo inteiro`.

### Task 11: Tela Importar e exportar

Modelo: Opus 5.5, high. Revisão: Opus high.

**Files:** Create `src/renderer/importar/ImportarExportar.tsx`, `Diferencas.tsx`, `lojaImportacao.ts`, `importar.css`, `src/renderer/componentes/Progresso.tsx`; Modify `Casca.tsx`, `src/renderer/tabela/TabelaMestre.tsx`, `src/renderer/estado/fila.ts` (origem `'importacao'`), `src/renderer/api-simulada.ts`; Test `tests/unit/renderer/lojaImportacao.test.ts`, `tests/e2e/importar-exportar.spec.ts`.

**Interfaces:** `lojaImportacao`: `{ analise; escolhidos: Set<string>; filtro: 'todos' | 'conflitos' | 'erros'; agrupada }`; `alternar(id)` marca junto as dependências e desmarca junto os dependentes [I2]; `marcarSemConflito()`.

- [ ] **Step 1: Testes da loja** (primeiro, antes da tela): marcar a aplicação de um código novo marca o `codigo.criar`; desmarcar o `codigo.criar` desmarca as aplicações; conflitos começam desmarcados; contagem de operações escolhidas e o teto de 5.000.
- [ ] **Step 2:** tela. **Exportar**: Tabela mestre (xlsx, csv com separador, ods; toda ou a vista filtrada da Tabela), QDPX, Pacote do projeto (com ou sem vídeos, tamanho estimado), cada um com "i"; progresso com Cancelar. **Importar** (só com o modo administrador): xlsx e QDPX, descarregando antes as edições pendentes (como antes de restaurar), porque `eventoAtual` e `hashAtual` vêm da cópia instantânea da análise (contrato 2.9); **Diferenças**: resumo, filtro, lista virtualizada por comentário, caixa por item ligada às dependências, "na exportação", "no arquivo", "agora", "Ver na ficha", "Marcar todos os sem conflito", "Aplicar N mudanças" → confirmação (backup antes; um passo de Ctrl+Z) → resultado; Descartar. Ctrl+Z não age com a confirmação aberta.
- [ ] **Step 3:** Exportar na Tabela mestre (toda ou só a vista).
- [ ] **Step 4: Ponta a ponta**: exportar a vista pela Tabela; mexer no xlsx no teste, importar, aplicar, ver a Tabela mudada, `ControlOrMeta+z` volta num passo; sem admin não há importar; Cancelar durante a exportação não deixa arquivo.
- [ ] **Step 5: Commit** `Tela Importar e exportar com diferenças e progresso`.

### Task 12: Histórico completo

Modelo: Sonnet 5.5, high. Revisão: Opus high (Reconstruir e Substituir).

**Files:** Create `src/renderer/historico/LinhaDoTempo.tsx`, `descreverEvento.ts`, `Reconstruir.tsx`, `historico.css`; Modify `Casca.tsx` (`Historico`), `Salvamentos.tsx` (uma recarga só); Test `tests/unit/renderer/descreverEvento.test.ts`, `tests/e2e/historico.spec.ts`.

**Interfaces:** `descreverEvento(e: EventoResumo, livro): string` (uma frase por tipo do contrato 3.2; anotação e citação cortadas por grafema em 80); `ROTULO_TIPO_EVENTO`.

- [ ] **Step 1: Testes de `descreverEvento`**: um caso por tipo; desconhecido → "Mudança (<tipo>)".
- [ ] **Step 2:** tela: filtros (pessoa, tipo, comentário, de e até) como etiquetas; lotes com "Carregar mais" (cursor); passo agrupado de anotação como **um** item; desfazer e refazer marcados; comentário abre a Ficha; Salvamentos; Reconstruir: "Conferir com a origem" (progresso) → igual, ou diferenças e, só com `idConferencia` e o modo administrador, "Substituir pelo reconstruído" com confirmação; "Exportar o registro" com os filtros atuais. "i" em cada parte.
- [ ] **Step 3: Ponta a ponta**: lotes de duas pessoas → filtros; exportar o registro; conferir `igual`.
- [ ] **Step 4: Commit** `Histórico completo: linha do tempo com filtros, reconstruir e exportar o registro`.

### Task 13: Livro de códigos

Modelo: Sonnet 5.5, high. Revisão: Opus medium.

**Files:** Create `src/renderer/livro/LivroDeCodigos.tsx`, `DialogoRenomear.tsx`, `livro.css`; Modify `Casca.tsx`, `src/renderer/ficha/FaixaCategorias.tsx` ("Ver no livro de códigos"), `src/renderer/estado/navegacao.ts`, `src/renderer/estado/fila.ts` (origem `'livro'`); Test `tests/e2e/livro.spec.ts`.

- [ ] **Step 1:** tela: busca; supercategorias com os códigos; cada código com definição, inclui, não inclui, "N comentários" (lista com a fila `'livro'`), até três exemplos com o "i" "São citações de aplicações deste código, as primeiras pela ordem do programa; não são exemplos escolhidos pelo livro" [menor], e "Renomear" (admin); "Regras de aplicação" (R1 a R20 do pacote) e "Decisões de harmonização" (H1 a H9 embutidas, com o "i" "Texto reescrito a partir das decisões de harmonização v1.4, sem trechos de comentários"); `SEM` sem Renomear.
- [ ] **Step 2: Ponta a ponta** (Review Focus 6): renomear e ver o nome novo na Tabela, na Ficha e no Painel; repetido recusado no diálogo; `ControlOrMeta+z`; "Ver no livro de códigos" da Ficha; "N comentários" e a fila.
- [ ] **Step 3: Commit** `Livro de códigos: definições, regras, harmonização, exemplos e renomear`.

### Task 14: Configurações completas e grupo do esquema na Ficha

Modelo: Sonnet 5.5, high. Revisão: Opus medium.

**Files:** Modify `src/renderer/telas/Configuracoes.tsx`, `src/renderer/ficha/FaixaCategorias.tsx`, `src/renderer/ficha/Ficha.tsx` (usa `DESCRICAO_ADMIN` de `src/compartilhado/permissoes-texto.ts`); Test `tests/e2e/configuracoes.spec.ts`, `tests/e2e/ficha.spec.ts`.

- [ ] **Step 1: Configurações**: nome; modo administrador com as duas listas **geradas de `DESCRICAO_ADMIN`** (as frases do 7.10 e a linha "Restaurar pontos e backups e substituir pela reconstrução também pedem o modo administrador") [menor]; frequência de backup; pasta de exportação ("Escolher…", "Usar a padrão"); letra; tema; pasta de cópias; sai "As demais configurações chegam numa próxima versão".
- [ ] **Step 2: Ficha**: com esquema ativo, "Grupo: <nome> (agrupar|fundir)" em cada código (`esquemaVigente`) e "Esquema ativo: <nome>" no topo; na simulação, segue o ativo (A14), dito no "i".
- [ ] **Step 3: Ponta a ponta**: frequência gravada; listas do administrador; aplicar esquema e ver o grupo; `ControlOrMeta+z` e some.
- [ ] **Step 4: Commit** `Configurações completas e o grupo do esquema ativo na Ficha`.

### Task 15: Menores escolhidos das Etapas 2 e 3

Modelo: Step 1 Opus 5.5 high; Steps 2 a 4 Sonnet 5.5 medium. Revisão: Step 1 Opus medium; o resto portão automático.

| Achado | Destino | Motivo |
|---|---|---|
| E3 2a: trava não renovada durante o `antes-migracao` | fica | 0,5 s contra 2 min; a migração não volta |
| E3 2c: rename do exportado sem teste; `EPERM` segura a thread ~800 ms | **Tarefa 2** | caminho de todas as exportações |
| E3 3: UF repetida no mesmo comentário, sem teste | **Step 2** | teste de uma linha |
| E3 4a: `JSON.stringify` do esquema a cada desenho; `url()` no PNG | fica | tempos muito abaixo das metas; nenhum gráfico usa `url()` |
| E3 6: atores sem lista por vídeo; seleção de país ou ator não fecha | **Step 2** | coerência com o M-3 |
| E3 7: saída forçada do e2e pode ser pulada; foco das Bolhas | **Step 2** | o foco no `body` deixa Ctrl+Z agir |
| E3 8: "Confirmar sugestão" desligado sem motivo | **Step 2** | acessibilidade |
| E3 9b: teste do foco do último "Desfazer no rascunho" | **Step 2** | só teste |
| E3 ramo: " (cópia)" ao montar o diálogo | fica | o principal recusa o repetido |
| E3 ramo: recusa de Substituir anunciada duas vezes | **Step 2** | leitor de tela |
| E3 ramo: evento que só reordena códigos via IPC | fica | sem caminho pela interface |
| E3 ramo: prazo do `ipc.spec.ts` fora do `conferirTempo` | fica | prazo do programa |
| E3 M-9: teste no ajudante, não no canal | fica | não determinístico; o ajudante é o caminho único |
| E3 paridade/motor 50 ms no `D:` | fica | ambiente |
| E2 contrato: `danificado` e frase do 2× | **Tarefa 1** | texto |
| E2 saída: `will-quit` e trava | **Tarefa 2** | mesma espera das operações novas |
| E2 novas tentativas em `backupPara` e no `.restaurando` | **Tarefa 2** | `substituir` usa a restauração |
| E2 espelho: órfão sem `.json`; cópia síncrona | fica | raro; 3,7 MB |
| E2 testes: só leitura recusa `backup.criar`/`restaurar` | **Tarefa 2** | o teste central de permissões cobre |
| E2 testes: conflito no segundo lote de um passo agrupado | **Step 1** | desfazer com vários lotes |
| E2 testes: e2e de ponto em só leitura e em conflito; "Abrir ficha completa"; parada do teste de morte | fica | cobertos por unidade; raros |
| E2 trava: outro dono só registra; trava apagada à mão | fica | instância única |
| E2 abertura: reabertura do ramo de corrida fora do `try` | **Step 1** | conserto pequeno |
| E2 abertura: diário quente em só leitura na nuvem | fica | documentado |
| E2 Verificar: sem índice `evento(lote)` | fica | exigiria migração |
| E2 Verificar: `SEM` em `codigo.remover` guardado | fica | respostas desligadas até A13; rever na conferência |
| E2 Verificar: `relatorio-respostas` sem `realpath` | **Step 1** | a saída nunca pode cair no repositório |
| E2 Verificar: corrida de pasta temporária entre testes | **Step 1** | prefixos únicos |
| E2 Revisão: resultado depois de Ctrl+Z; foco no `body` depois de "Descartar" | **Step 3** | Ctrl+Z por trás |
| E2 Revisão: carga dupla; papéis ARIA; pergunta de descarte | fica | acessibilidade fina na Etapa 5 |
| E2 interface: N "Desfazer" por passo agrupado; Salvamentos duas vezes | **Tarefa 12** | tela refeita |
| E2 interface: recusa de `backup.restaurar` sem `somenteLeitura`; `entradaInvalida` duplicada | **Step 1** | pequenos |
| E2 mensagens: falha no `.parcial` como "acessar o banco" | **Step 1** | a importação faz backup antes |
| E2 desfazer: Ctrl+Z por trás de diálogo com foco no `body` | **Step 3** | telas novas com confirmações |
| E2 desfazer: gravação dupla na descarga da Revisão rápida | fica | correto e testado |

- [ ] **Step 1 (Opus):** conflito no segundo lote de um passo agrupado; reabertura do ramo de corrida no `try`; `somenteLeitura` na recusa de `backup.restaurar`; `entradaInvalida` única; mensagem do `.parcial` ("Não foi possível gravar a cópia de segurança. Confira o espaço livre no disco."); `realpath` no relatório; prefixos temporários únicos.
- [ ] **Step 2 (Sonnet):** os itens do Step 2 da tabela.
- [ ] **Step 3 (Sonnet):** Ctrl+Z não age com diálogo aberto nem com o foco no `body` vindo de um diálogo recém-fechado (e2e com a confirmação da importação e o renomear); resultado de Verificar some depois de Ctrl+Z; foco depois de "Descartar".
- [ ] **Step 4 (Sonnet) [menor]:** `scripts/checar-atalhos.mjs` (no CI, depois de `checar-dados`) falha com `'Control+`, `'Meta+` ou `modifiers: ['Control']`/`['Meta']` em `tests/e2e`; consertar os sites que ele achar (hoje: `agrupar.spec.ts` 424, 428, 436, 852; `lateral.spec.ts` 709, 712, 724, 738; `revisao.spec.ts` 340, conferindo que o programa aceita Cmd naquele atalho; exceção só com o comentário `// atalho-ok: <motivo>`).
- [ ] **Step 5:** atualizar as listas de menores em `revisao-etapa2.md` e `revisao-etapa3.md`. **Commit** por step.

### Task 17: Ponta a ponta, dados reais, relatório, CI, instaladores

Modelo: principal (Opus 5.5), high.

- [ ] **Step 1:** SHA-256 do projeto real igual ao da Tarefa 1.
- [ ] **Step 2:** suíte completa duas vezes; paridade com dados reais (falha conhecida registrada). Critério de aceite: `tests/apoio/canais-pendentes.ts` está vazio (todo canal da tabela 4.2 está registrado no principal e no preload) e os testes de permissões (`permissoes.test.ts`, `permissoes.spec.ts`) passam sem pular nenhum canal.
- [ ] **Step 3:** `tests/e2e/etapa4-real.spec.ts` (local, `SISTEMICA_PACOTE_REAL`, dados em `D:\sistemica-tmp`): exportar xlsx, csv, ods, QDPX e pacote (tempos e tamanhos); reimportar o xlsx sem mudança → zero itens; uma mudança → um item; reabrir o pacote numa pasta de dados vazia; Histórico; Livro; atraso do laço. Só números impressos. SHA-256 conferido.
- [ ] **Step 4:** abrir uma cópia de projeto da 0.3.0 pela 0.4.0: abre sem migração, exporta e importa.
- [ ] **Step 5: Roteiro manual T1/T2** [C3] em `docs/roteiro-planilhas.md`: abrir, salvar sem mudar e reimportar no Excel (Windows e Mac), LibreOffice e Google Planilhas; mudar uma célula em cada e reimportar; o que conferir (zero itens; um item; acentos, emojis e quebras intactos; `=`/`@` como texto). Feito aqui com o Excel; LibreOffice se F1 = A; Google se F2 autorizado; Mac fica para o pesquisador (S1).
- [ ] **Step 6:** CI nos três alvos verde (ramo para CI como na Etapa 3; nunca empurrar `main`), com `checar-atalhos`.
- [ ] **Step 7:** `docs/etapa-4-relatorio.md` (como testar, construído, resultados, limitações — inclusive "no mesmo computador o pacote não restaura: dá `ja-instalado`" e "não volte para a 0.3.0 depois de importar um QDPX" — e pendências), **com o texto inteiro de H1 a H9 embutido para o Alexandre conferir** e as contagens da conferência mecânica; `docs/decisoes/revisao-etapa4.md`; contrato final.
- [ ] **Step 8:** instalador "com projeto" e dmg em `D:\sistemica-tmp\release-etapa4`, sem instalar; SHA-256 do projeto real conferido.
- [ ] **Step 9: Commit** `Etapa 4: relatório, decisões e contratos`.
