# Sistemica, Etapa 3 (Painel, Tabelas e gráficos, coluna lateral e Agrupar) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O pesquisador explora os resultados: um Painel com os números-chave e os quadros do desenho, a aba Tabelas e gráficos com tabelas cruzadas exportáveis, as nove janelas da coluna lateral (Bolhas, Agrupar, L × E, Vídeo, Juntos, Atores, Origem, Posição, Datas) e esquemas de agrupamento que se simulam, salvam e aplicam sem perder os códigos originais.

**Architecture:** Toda a análise é calculada na interface por módulos puros (`src/renderer/analise/`), sobre as linhas que a Tabela mestre já carrega (`LinhaTabela[]`) e o livro de códigos (`CodigoInfo[]`); um "recorte" (vídeo, com ou sem R17, esquema simulado ou ativo) entra em todas as contas, que contam códigos distintos por comentário, sem `SEM`, por união. Os gráficos são SVG desenhado pelo React; só o arranjo das bolhas vem do d3-hierarchy. O processo principal ganha a migração do banco para `user_version = 2` (tabela `ator_info`, coluna de data nos esquemas), os eventos `ator.classificar` e `esquema.ativar`, a sugestão de atores e o esquema "proposta do especialista" embutidos no programa (aplicados por evento, nunca por fora do registro), e dois canais de exportação que recebem dados prontos e validados da interface, sempre por diálogo do principal.

**Tech Stack:** o das Etapas 0 a 2, mais d3-hierarchy 3.1.2 e @types/d3-hierarchy 3.1.7.

**Spec:** `docs/superpowers/specs/2026-11-26-sistemica-design.md` (seções 7.1, 7.6, 8, 8.1 e 14 — A4, A10, A14, X1, C4, S6; a 14 prevalece), `docs/contratos.md` (v1.8 depois da Tarefa 1), telas `C:\Users\alexa\Desktop\Pesquisa Rafa\app\telas-exemplo\1-painel.png`, `5-bolhas.png`, `7-agrupar.png`, `8-agrupar-selecao.png`. Estado de partida: `docs/etapa-2-relatorio.md`. Extracheck do Fable de 29/11/2026 incorporado.

## Decisões do pesquisador (29/11/2026)

- **Sugestão de atores dentro do programa** (`src/origem/atores-sugestao.ts`: nome → país e tipo; sem texto de comentário nem contagem), ciente de que os nomes citados ficam no repositório privado. Para o resultado não depender da versão do programa sem rastro, a sugestão entra no banco **por evento**: na abertura para escrita, um lote `ator.classificar` (motivo "sugestão de atores <versão>", `desfazivel = 0`, fora da pilha) grava a sugestão de cada ator que não tem correção do pesquisador e cuja sugestão gravada difere da embutida.
- **Agrupar ou fundir por grupo**: cada grupo do esquema tem o seu modo.
- **Esquema "proposta do especialista" vem pronto**, embutido (`src/origem/esquema-proposta.ts`, só ids de código e nomes de grupo), criado como rascunho na primeira abertura para escrita de um projeto sem esquemas.
- Decisões do Claude (registradas em `docs/decisoes/revisao-etapa3.md`): limiar de 2% com `>=`, por vídeo, sempre com os dois vídeos; R17 ligado por padrão; exportar durante uma simulação é permitido, com a marca "simulação" no título e no rodapé.

## Global Constraints

- Valem todas as restrições globais das Etapas 0 a 2 (versões exatas, `npm ci`, CSP, pragmas, mensagens de commit em português com `Co-Authored-By`, subagentes não acrescentam dependências). Exceção registrada: a sugestão de atores e o esquema proposto entram no repositório (decisão do pesquisador).
- `docs/contratos.md` v1.8 é a autoridade. Mudança de contrato só pelo principal, com nova versão.
- **Contagens** (contrato 2.2): códigos distintos ativos por comentário, sem `SEM`; `literal` e `r17` separados; "sem R17" tira a camada `r17`. Um comentário conta uma vez por categoria, por supercategoria e por grupo (união, nunca soma). Os excluídos não estão em `LinhaTabela` e ficam fora de tudo.
- **Bases das porcentagens** (contrato 2.6, Tarefa 1): Laje e Eduardo sempre sobre os elegíveis do próprio vídeo; "os dois vídeos" sobre o total; posição e ironia por categoria sobre os comentários da categoria; recorte vazio mostra "sem dados", nunca `NaN`.
- **Esquema** (A14): aplicar é evento (`esquema.ativar`, admin, backup `antes-esquema` antes; falha do backup recusa); simular usa o mesmo cálculo sem gravar; a edição continua nos códigos originais; nenhuma conta altera dados. Ids nas contas com prefixo (`grupo:<id>`, `super:<nome>`, `cat:<codigo>`); nome de grupo único e diferente dos nomes de supercategoria.
- **Juntos** só como matriz (X1).
- Texto de comentário, nomes de categoria, de grupo e de ator são não confiáveis: só nó de texto; nada de `innerHTML`, `dangerouslySetInnerHTML` ou `.html()`; d3 só calcula posições; truncar por grafema (`Intl.Segmenter`), nunca por unidade UTF-16.
- Interface em português; "i" em **cada** quadro, gráfico e tabela; Voltar em cada janela; Laje `#2f6fb3` e Eduardo `#b3562f` por cor **e** rótulo; posição e grupos nunca só por cor; contraste 4,5:1; SVG com `role="img"` e `aria-label`; elementos clicáveis alcançáveis por teclado.
- Toda lista de comentários aberta de um gráfico usa o mesmo componente (`ListaComentarios`, virtualizada) e define a fila da Ficha.
- Todo arquivo exportado (tabela ou PNG) leva no título e no rodapé o recorte: vídeo, com ou sem R17, esquema ("ativo: <nome>" ou "simulação: <nome>"), número do último evento e data.
- Depois de todo lote, desfazer, refazer, restauração e `recarregarTudo`, a interface relê `esquema.ativo` e `atores.listar` (o `ResultadoLote` ganha `mudou: ('esquema' | 'atores')[]`).
- Desempenho (medido a partir da Tarefa 5 com o projeto sintético grande): cada tela desenha em até 1 s com 4.335 comentários; trocar o recorte em até 300 ms.
- Versão do programa: `0.3.0`.

## Review Focus

1. **Comentário com dois códigos da mesma supercategoria ou do mesmo grupo** conta uma vez (união); o Agrupar mostra "N marcações somadas, mas M comentários têm mais de uma". Teste em `tests/unit/renderer/analise/contagens.test.ts` (Tarefa 3).
2. **"Sem R17"**: comentário só com R17 passa a "sem tema" e o % com tema cai; religado, volta. Teste na Tarefa 3 e no Painel (Tarefa 5).
3. **Aplicar um esquema e desfazer** volta ao painel sem esquema na hora (sem recarregar); aplicar sem admin é recusado no principal; Tabela e Ficha seguem nos códigos originais. Testes nas Tarefas 2b e 9b.
4. **Rótulo comprido, emoji com modificador, bandeira, ou `<img onerror>`** em gráfico, lista e PNG exportado: texto, truncado sem partir grafema, nada executa, o PNG gera. Teste na Tarefa 4a (prova do PNG) e na 6.
5. **Ator corrigido pelo pesquisador** muda a janela na hora, entra no histórico, desfaz com Ctrl+Z; a sugestão (inclusive numa versão nova do programa) nunca sobrescreve uma correção. Testes nas Tarefas 2b e 8.
6. **Projeto instalado na Etapa 2 (banco v1) aberto pela 0.3.0**: migra com backup `antes-migracao`; se o backup falhar, abre só para leitura com motivo, e a leitura funciona (atores pela sugestão, reconstrução sem quebrar). Teste na Tarefa 2a.

## Organização

| Tarefa | Modelo | Esforço | Revisão |
|---|---|---|---|
| 1 Contratos v1.8, dependência, versão | principal (Opus 5.5) | high | Opus em contexto novo, high |
| 2a Migração v2 e abertura | Opus 5.5 | xhigh | Opus high + Fable no diff |
| 2b Eventos e canais: esquemas, atores, sugestão, proposta | Opus 5.5 | high | Opus high |
| 2c Canais de exportar | Opus 5.5 | high | Opus medium |
| 3 Núcleo de análise | Opus 5.5 | high | Opus high |
| 3b Gerador de projeto sintético grande | Sonnet 5.5 | medium | portão automático |
| 4a Base da interface de análise e prova do PNG | Opus 5.5 | high | Opus medium |
| 4b Componentes de gráfico | Sonnet 5.5 | high | Opus medium |
| 5 Painel | Sonnet 5.5 | high | Opus medium |
| 6 Tabelas e gráficos | Sonnet 5.5 | high | Opus medium |
| 7 Lateral: Bolhas, L × E, Posição, Origem, Datas | Sonnet 5.5 | high | Opus medium |
| 8 Lateral: Vídeo, Juntos, Atores | Sonnet 5.5 (lista de atores: principal) | high | Opus high |
| 9a Agrupar: edição, grupos, seleção, teclado | Opus 5.5 | high | Opus high |
| 9b Agrupar: impacto, sugestões, simular, salvar, aplicar, comparar | Opus 5.5 | high | Opus high |
| 10 Ponta a ponta, dados reais, relatório, instaladores | Opus 5.5 | high | revisão final do ramo (Fable) |

Ordem: 1; 2a, 2b, 2c; 3, 3b; 4a, 4b; 5, 6, 7, 8, 9a, 9b; 10 — uma por vez. O Step 0 da Tarefa 8 (lista de atores e planilha) e o esquema proposto são feitos pelo principal logo depois da Tarefa 1. Árvore `D:\sistemica-tmp\etapa-3`, ramo `etapa-3`; temporários em `D:\sistemica-tmp`. Fora desta etapa: importar e exportar a tabela mestre e o QDPX, Histórico completo, Livro de códigos, Configurações completas, a Ficha mostrando o grupo do esquema ativo (Etapa 4).

---

### Task 1: Contratos v1.8, dependência, versão

Modelo: principal, esforço high.

**Files:** Modify `docs/contratos.md`, `package.json`, `package-lock.json`.

- [ ] **Step 1: Contrato v1.8** (muda o banco para `user_version = 2`):
  1. **Seção 2, v2**: `ator_info (ator TEXT PRIMARY KEY, pais TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL DEFAULT '' CHECK (tipo IN ('','pessoa','partido','governo','instituicao','outro')), fonte TEXT NOT NULL CHECK (fonte IN ('sugestao','pesquisador')))`; `ALTER TABLE esquema_agrupamento ADD COLUMN atualizado_em TEXT NOT NULL DEFAULT ''`; a coluna `situacao` passa a valer só `'rascunho'` (o ativo vive em `projeto_config` por evento). Banco novo nasce v2.
  2. **Seção 1.8 e 2, migração**: checagem (e) passa a recusar `user_version > 2`. Abrir para escrita um banco v1: depois de decidida a escrita e a trava, e antes do backup de abertura, `await criarBackup('antes-migracao')` (motivo novo, protegido pelo nome) e então, numa transação, o DDL, o `PRAGMA user_version = 2` e um evento de registro `projeto.migrar` (`antes {de: 1}`, `depois {para: 2}`). Backup que falha: não migra, solta a trava, reabre só para leitura com motivo "Não foi possível fazer a cópia de segurança antes de atualizar o banco. Libere espaço e abra de novo." Em só leitura, banco v1 abre como está: leituras de `ator_info` tratam a tabela ausente como vazia; a reconstrução trata tabela ausente no banco vivo como vazia.
  3. **Seção 3.2, tipos**: `ator.classificar` (dados; alvo `ator:<nome>`; antes/depois `{ pais, tipo, fonte }` ou `null`; frente grava ou apaga a linha); `esquema.ativar` (dados; alvo `projeto:esquema_ativo`; antes/depois = `Esquema` completo ou `null`; frente grava ou apaga `projeto_config('esquema_ativo')`); `projeto.migrar` (registro). Reconstruir compara `ator_info` e `projeto_config`. `ResultadoLote` e os resultados de desfazer/refazer/restaurar ganham `mudou: ('esquema' | 'atores')[]`.
  4. **Seção 2.5, esquema**: `Esquema = { formato: 1, nome: string (1–80), grupos: { id: string, nome: string (1–80, único, diferente dos nomes de supercategoria), modo: 'agrupar' | 'fundir', codigos: string[] (≥ 1; cada código em no máximo um grupo; nunca SEM) }[] (≤ 60) }`. `agrupar`: o grupo vira uma supercategoria que contém suas categorias; `fundir`: as categorias viram uma categoria com o nome do grupo, na supercategoria da categoria de menor `ordem` do livro (fusão pode cruzar supercategorias). Categorias fora de grupo ficam como estão. `esquema_agrupamento` guarda os esquemas salvos (até 50), fora do registro.
  5. **Seção 2.6, bases** (nova): a tabela de bases das Global Constraints; "temas presentes nas duas audiências" = categorias (do recorte, com o esquema) com `>= 2%` dos elegíveis em cada um dos dois vídeos, sempre com os dois vídeos, seguindo R17; "com pelo menos um tema" = comentários com ao menos uma categoria do recorte.
  6. **Seção 2.7, sugestões embutidas** (nova): `SUGESTAO_ATORES` e `ESQUEMA_PROPOSTO` no código; aplicação da sugestão por lote `ator.classificar` na abertura para escrita (regra da seção "Decisões"); o esquema proposto criado como rascunho quando o projeto não tem nenhum esquema salvo.
  7. **Seção 4, canais**: `esquema.listar` → `{ id, nome, atualizadoEm, conteudo }[]`; `esquema.salvar` `{ id?, conteudo }` → `{ id } | Recusa`; `esquema.apagar` `{ id }` → `{ ok } | Recusa` (recusado em só leitura); `esquema.ativo` → `Esquema | null`; `esquema.ativar` `{ id: number | null }` → `ResultadoLote | Recusa` (admin); `atores.listar` → `AtorInfo[]` (`{ ator, pais, tipo, fonte: 'sugestao' | 'pesquisador' | 'nenhuma' }`, todos os atores de `ator_comentario` mais os classificados); `atores.classificar` `{ ator, pais, tipo }` ou `{ ator, limpar: true }` (limpar volta à sugestão) → `ResultadoLote | Recusa` (comum, um passo); `exportar.tabela` `{ nome, formato: 'xlsx'|'csv', titulo, rodape, colunas, linhas }` com zod estrito: até 5.000 linhas, 100 colunas, 500 caracteres por célula, números finitos; `nome` saneado pelo principal (sem separadores, até 80 caracteres; aba até 31; extensão forçada); proteção contra fórmula em células e cabeçalhos (a mesma de `src/exportar/csv.ts`); `exportar.grafico` `{ nome, png }`: base64 até 8 MB conferido no tamanho da string antes de decodificar, decodificado por `nativeImage.createFromBuffer`, dimensões até 8.000 px, regravado com `toPNG()`. Os dois por diálogo do principal, com gancho de teste `SISTEMICA_EXPORTAR_PARA` (pasta) como os outros da seção 4.1. `estatisticas.consultar` e `esquema.simular` saem do contrato.
- [ ] **Step 2:** `npm install --save-exact d3-hierarchy@3.1.2 @types/d3-hierarchy@3.1.7`; `npm audit --audit-level=high` sem achados; versão `0.3.0`.
- [ ] **Step 3:** revisão do diff do contrato por Opus em contexto novo (high).
- [ ] **Step 4: Commit** `Contratos v1.8: migração v2, atores, esquemas por grupo, bases e exportar; d3-hierarchy; versão 0.3.0`.

### Task 2a: Migração v2 e abertura

Modelo: Opus 5.5, xhigh. Revisão: Opus high e Fable no diff.

**Files:** Create `src/main/db/migracoes.ts`; Modify `src/main/db/criar.ts`, `src/main/projeto/projetos.ts` (checagem e), `src/main/ipc.ts` (`abrirEPreparar`), `src/main/backup/backups.ts` e `src/compartilhado/tipos.ts`/`rotulos.ts` (`antes-migracao`), `src/main/db/reconstruir.ts`; Test `tests/unit/main/migracoes.test.ts`.

**Interfaces:** `aplicarMigracoes(banco: Banco, ate: number): void` (pura, transacional; usada por `criar.ts` e pelos testes para fabricar um banco v1 com `ate = 1`); `migrarComBackup(banco, pastaProjeto, ctx): Promise<{ migrou: boolean } | { erro: string }>`; `tabelaExiste(banco, nome): boolean`.

- [ ] **Step 1: Testes** (Review Focus 6): banco v1 migra para v2 com backup `antes-migracao` protegido, evento `projeto.migrar`, eventos e estado intactos, cadeia de hash íntegra; segunda abertura não migra; banco novo nasce v2; backup falhando (espaço injetado 0) → abre só leitura com o motivo, nada muda no banco; v1 em só leitura (nuvem): abre, `tabelaExiste('ator_info') === false`, reconstrução `igual`; `user_version = 3` → `versao-nova`; matar o processo no meio da transação de migração → reabre v1 íntegro ou v2 íntegro.
- [ ] **Step 2:** implementar; `npm run tipos`, `npx vitest run`; ponta a ponta de abrir projeto (`ipc.spec.ts`, `projeto-embutido.spec.ts`, `salvamentos.spec.ts`).
- [ ] **Step 3: Commit** `Migração do banco para a v2 com backup e evento`.

### Task 2b: Eventos e canais: esquemas, atores, sugestão, proposta

Modelo: Opus 5.5, high. Revisão: Opus high.

**Files:** Create `src/main/db/esquemas.ts`, `src/main/db/atores.ts`, `src/compartilhado/esquema.ts` (zod `EsquemaZ`, `type Esquema`, validação contra o livro), `src/origem/atores-sugestao.ts` (vazia aqui; preenchida pelo principal), `src/origem/esquema-proposta.ts` (preenchido pelo principal); Modify `src/main/db/aplicar.ts`, `src/main/db/pilha.ts`/`motor.ts`/`pontos.ts` (`mudou`), `src/main/ipc.ts`, `src/preload/*`, `src/compartilhado/tipos.ts`; Test `tests/unit/main/esquemas.test.ts`, `tests/unit/main/atores.test.ts`.

- [ ] **Step 1: Testes** com nomes fictícios: esquema — validação (SEM, código em dois grupos, inexistente, nome repetido ou igual a supercategoria, limites), salvar/listar/apagar, 50 salvos no máximo, ativar exige admin, backup `antes-esquema` antes (falha recusa), ativar + Ctrl+Z volta a `null` com `mudou: ['esquema']` (Review Focus 3), reconstruir igual; atores — classificar, reclassificar, limpar (volta à sugestão), desfazer; lote de sugestão na abertura só para atores sem correção do pesquisador e com sugestão diferente; versão nova da sugestão não toca correções (Review Focus 5); `atores.listar` com `fonte`; esquema proposto criado uma vez, só sem esquemas salvos, com códigos validados (código inexistente no livro é retirado com aviso no registro, sem texto).
- [ ] **Step 2:** implementar; tipos e vitest.
- [ ] **Step 3: Commit** `Esquemas por grupo, classificação de atores e sugestões embutidas`.

### Task 2c: Canais de exportar

Modelo: Opus 5.5, high. Revisão: Opus medium.

**Files:** Create `src/main/exportar/canais.ts`; Modify `src/main/ipc.ts`, `src/preload/*`; Test `tests/unit/main/exportar-canais.test.ts`.

- [ ] **Step 1: Testes**: xlsx (ExcelJS relê título, cabeçalho, linhas, rodapé; `=1+1` e `@x` como texto, também em cabeçalho); csv UTF-8 com BOM e `;`; nome `../a\b:c` saneado; recusa de 5.001 linhas, 101 colunas, célula de 501 caracteres, `NaN`; PNG: bytes que não são PNG recusados, PNG de 9.000 px recusado, string acima de 8 MB recusada antes de decodificar, PNG válido regravado.
- [ ] **Step 2:** implementar; gancho `SISTEMICA_EXPORTAR_PARA`.
- [ ] **Step 3: Commit** `Canais de exportar tabela e gráfico`.

### Task 3: Núcleo de análise

Modelo: Opus 5.5, high. Revisão: Opus high.

**Files:** Create `src/renderer/analise/recorte.ts`, `indice.ts`, `contagens.ts`, `cruzamentos.ts`, `coocorrencia.ts`, `atores.ts`, `origem.ts`, `tempo.ts`, `bases.ts`; Modify `src/compartilhado/tipos.ts` e `src/main/db/consultas.ts` (`LinhaTabela.momentosSeg: { inicio: number; fim: number }[]`); Test `tests/unit/renderer/analise/*.test.ts`, `tests/paridade/analise.test.ts`.

**Interfaces:**
- `type Recorte = { video: 'L' | 'E' | 'ambos'; comR17: boolean; esquema: Esquema | null; simulacao: boolean }`; `categoriasDoRecorte(livro, esquema): { categorias: { id: string; nome: string; supercategoria: string; codigos: string[] }[]; supercategorias: { id: string; nome: string }[] }` (ids com prefixo).
- `indexar(linhas, livro, recorte): Indice` (uma passada).
- `contagens.ts`: `numerosChave(ix)` → `{ comentarios, porVideo, comTema, temasNasDuas: { n, de }, comMomento, revisados }`; `porCategoria(ix)`, `porSupercategoria(ix)` → `{ id, nome, L, E, total, pctL, pctE }[]`; `porEstado(ix)`; `posicaoPorVideo(ix)`; `uniaoDeCategorias(ix, ids)` → `{ comentarios, marcacoes, comMaisDeUma, L, E, pctL, pctE }`.
- `cruzamentos.ts`: `cruzar(ix, linhas: 'categoria' | 'supercategoria', colunas: 'video' | 'posicao' | 'ironia' | 'camada'): Tabela` (`camada` = literal, R17, total, para "com e sem R17" do 7.6); `contagemPorComentario(ix)`; `Tabela = { titulo; colunas; linhas: { rotulo; valores: number[] }[] }`.
- `coocorrencia.ts`: `matriz(ix)`, `paresMaisFrequentes(ix, limite)` → `{ a, b, juntos, percentualDoMenor }[]`.
- `atores.ts`: `atoresPorPais(ix, info: AtorInfo[])`.
- `origem.ts`: `normalizarOrigem(texto)`: país antes de " (", códigos de duas letras por `Intl.DisplayNames('pt-BR', { type: 'region' })`, nomes comparados sem acento e caixa; não reconhecido fica como está e vai para o grupo "Outros (como escrito)".
- `tempo.ts`: `linhaDoTempoDoVideo(ix, video)` → `{ minuto, n }[]` (de `momentosSeg`); `porData(ix, 'dia' | 'semana')` (conferir o formato real de `data` na origem; dia no fuso do computador).
- `bases.ts`: porcentagens seguras (`null` em base 0).
- [ ] **Step 1: Testes** (Review Focus 1 e 2; agrupar e fundir por grupo, fusão cruzando supercategorias; ids com prefixo; SEM; bases; origem; minutos; matriz simétrica).
- [ ] **Step 2: Paridade** (pula sem dados reais): 4.335 (2.227 + 2.108); 735 com momento; 216 com R17; 12 só com R17; 118 com 6 ou mais; comentários sem tema; soma de `porCategoria` igual à contagem SQL de pares distintos sem SEM; cada categoria igual ao SQL; `temasNasDuas` contra o "11 de 33" da tela (se não bater, registrar o número e a regra no relatório, sem ajustar a regra).
- [ ] **Step 3: Commit** `Núcleo de análise`.

### Task 3b: Gerador de projeto sintético grande

Modelo: Sonnet 5.5, medium. Revisão: portão automático.

**Files:** Create `tests/apoio/projeto-grande.ts` (gera um pacote fictício com 4.335 comentários, 33 códigos, atores e origens variados, momentos e datas plausíveis, a partir de semente fixa; sem nenhum texto real); Test `tests/unit/apoio/projeto-grande.test.ts`.

- [ ] **Step 1:** gerador determinístico; teste que instala o pacote e confere os totais gerados.
- [ ] **Step 2: Commit** `Projeto sintético grande para testes de desempenho`.

### Task 4a: Base da interface de análise e prova do PNG

Modelo: Opus 5.5, high. Revisão: Opus medium.

**Files:** Create `src/renderer/analise/useAnalise.ts` (carrega a tabela se preciso, `carregarTabela` e trata `falhou`; livro; esquema ativo; recorte; índice memoizado; relê esquema e atores quando `mudou` chega), `src/renderer/analise/lojaRecorte.ts`, `src/renderer/graficos/Quadro.tsx` (título, "i", exportar, `ErrorBoundary` próprio), `src/renderer/graficos/exportarGrafico.ts` (SVG → `data:image/svg+xml` → canvas → PNG, estilos em atributos, fundo claro fixo, título e rodapé do recorte), `src/renderer/graficos/texto.ts` (truncar por grafema, largura estimada determinística), `src/renderer/componentes/ListaComentarios.tsx` (virtualizada, busca sem acento, olho → Detalhes, "Ficha" → `definirFila('grafico', alvos)`), `src/renderer/analise/BarraRecorte.tsx`; Modify `src/renderer/estado/fila.ts` (origem `'grafico'`), `src/renderer/estado/app.ts` (`recarregarTudo` relê esquema e atores); Test `tests/unit/renderer/graficos/texto.test.ts`, `tests/unit/renderer/useAnalise.test.ts`, `tests/e2e/exportar-png.spec.ts` (prova: um SVG com emoji, bandeira e `<img onerror>` vira PNG pelo canal, com o pacote de teste).

- [ ] **Step 1:** prova do PNG primeiro (CSP `img-src` com `data:`; nada de `blob:`); se não passar, parar e relatar.
- [ ] **Step 2:** o resto, com testes.
- [ ] **Step 3: Commit** `Base da análise na interface e exportar PNG`.

### Task 4b: Componentes de gráfico

Modelo: Sonnet 5.5, high. Revisão: Opus medium.

**Files:** Create `src/renderer/graficos/BarrasDuplas.tsx`, `BarraEmpilhada.tsx` (padrão ou texto além da cor), `Matriz.tsx` (tabindex móvel e setas), `LinhaDoTempo.tsx`, `Bolhas.tsx` (`pack` sem nós de valor zero; o círculo da supercategoria rotulado com a **união**, não a soma); Test `tests/unit/renderer/graficos/*.test.ts` (com `react-dom/server`: texto perigoso sai como texto; bolhas sem sobreposição para 33 categorias; matriz navegável).

- [ ] **Step 1:** componentes e testes.
- [ ] **Step 2: Commit** `Componentes de gráfico`.

### Task 5: Painel

Modelo: Sonnet 5.5, high. Revisão: Opus medium.

**Files:** Create `src/renderer/painel/Painel.tsx`, `painel.css`; Modify `Casca.tsx`; Test `tests/e2e/painel.spec.ts`.

- [ ] **Step 1:** como `1-painel.png`: cartões (comentários com Laje e Eduardo; "Com pelo menos um tema" com legenda correta: "os demais não têm categoria do livro", sem citar "apoio"; temas nas duas audiências, com a regra no "i"; momento do vídeo; revisão: % da união de Verificar, dúvidas e perguntas abertas lidas de `verificar.grupos`); quadros Supercategorias (barras duplas em % por vídeo), Posição em relação ao vídeo, Categorias com mais incidência (12, "ver todas"), Estado da revisão ("Ir para a revisão"), Atores mais citados (8, clique → Atores), **Verificar** (grupos, atalho para cada um). "i" em cada quadro; barra do recorte; clique numa barra abre a lista.
- [ ] **Step 2: Ponta a ponta** com o projeto fictício (números) e com o sintético grande (tempo ≤ 1 s; recorte ≤ 300 ms); Review Focus 2.
- [ ] **Step 3: Commit** `Painel`.

### Task 6: Tabelas e gráficos

Modelo: Sonnet 5.5, high. Revisão: Opus medium.

**Files:** Create `src/renderer/graficos/TabelasGraficos.tsx`; Modify `Casca.tsx`; Test `tests/e2e/graficos.spec.ts`.

- [ ] **Step 1:** índice e um quadro por análise: código × vídeo, código × posição, código × ironia, código × camada (literal, R17, total), supercategoria × vídeo, coocorrência, atores por país, origem por vídeo, contagem de categorias por comentário; tabela e, quando cabe, gráfico; "i"; exportar xlsx, csv, png, com o recorte no título e no rodapé.
- [ ] **Step 2: Ponta a ponta**: exportar xlsx (gancho `SISTEMICA_EXPORTAR_PARA`) e conferir linhas e rodapé; Review Focus 4.
- [ ] **Step 3: Commit** `Tabelas e gráficos`.

### Task 7: Lateral: Bolhas, L × E, Posição, Origem, Datas

Modelo: Sonnet 5.5, high. Revisão: Opus medium.

**Files:** Create `src/renderer/lateral/Janela.tsx`, `Bolhas.tsx`, `LxE.tsx`, `Posicao.tsx`, `Origem.tsx`, `Datas.tsx`; Modify `Casca.tsx`, `ColunaLateral.tsx` (acrescenta **Agrupar** depois de Bolhas), `src/renderer/estado/navegacao.ts` (`Lateral` ganha `'agrupar'`), `Icones.tsx`; Test `tests/e2e/lateral.spec.ts`.

- [ ] **Step 1:** Bolhas como `5-bolhas.png` (entrar na supercategoria, chave de supercategorias, filtro de vídeo, lista ao lado com nomes completos para teclado); L × E (barras espelhadas em %, número ao lado, ordenar por total ou diferença); Posição (por categoria, com ironia); Origem (por vídeo, "sem origem" e "Outros (como escrito)" separados); Datas (dia/semana). Clique abre a lista.
- [ ] **Step 2: Ponta a ponta** de cada janela.
- [ ] **Step 3: Commit** `Lateral: Bolhas, L × E, Posição, Origem e Datas`.

### Task 8: Lateral: Vídeo, Juntos, Atores

Modelo: Sonnet 5.5, high (Step 0: principal). Revisão: Opus high.

**Files:** Create `src/renderer/lateral/Video.tsx`, `Juntos.tsx`, `Atores.tsx`; Test `tests/e2e/lateral.spec.ts`.

- [ ] **Step 0 (principal, logo depois da Tarefa 1):** lista de atores distintos do projeto real com número de menções (fora do repositório; nunca imprimir texto de comentário); sugestão de país e tipo para todos, por conhecimento público, marcando "incerto" e apelidos ambíguos; planilha `C:\Users\alexa\Desktop\Pesquisa Rafa\app\atores-sugestao.xlsx` para o pesquisador conferir; `src/origem/atores-sugestao.ts` com nome → país e tipo; `src/origem/esquema-proposta.ts` com os quatro grupos do desenho (Alinhamento transnacional da direita, Nacionalismo, Valores e pautas morais, Conspiração) e seus códigos.
- [ ] **Step 1:** Vídeo (linha do tempo por vídeo, eixo pela duração lida do próprio vídeo; clique num minuto abre a lista e um tocador pequeno parado no minuto, sem som automático; vídeo indisponível mostra aviso); Juntos (matriz navegável; célula abre a interseção); Atores (por país, contagem por vídeo, temas ligados; país e tipo editáveis; marca "sugestão" ou "corrigido"; "Voltar à sugestão").
- [ ] **Step 2: Ponta a ponta**: Review Focus 5; minuto abre a lista certa; célula abre a interseção.
- [ ] **Step 3: Commit** `Lateral: Vídeo, Juntos e Atores`.

### Task 9a: Agrupar: edição, grupos, seleção, teclado

Modelo: Opus 5.5, high. Revisão: Opus high.

**Files:** Create `src/renderer/agrupar/edicaoEsquema.ts`, `lojaAgrupar.ts`, `Agrupar.tsx`, `ListaCategorias.tsx`, `Grupos.tsx`; Test `tests/unit/renderer/edicaoEsquema.test.ts`, `tests/e2e/agrupar.spec.ts`.

- [ ] **Step 1:** funções puras (`criarGrupo`, `moverParaGrupo`, `tirarDoGrupo`, `renomearGrupo`, `mudarModo`, `juntarGrupos`, `apagarGrupo`) com as regras do contrato 2.5 e testes.
- [ ] **Step 2:** tela como `7-agrupar.png`/`8-agrupar-selecao.png`: lista por supercategoria com busca e seleção múltipla (Ctrl/Shift), já usadas apagadas; arrastar para grupo ou "Novo grupo" **e** caminho por teclado ("Adicionar a ▾"); grupos com nome editável, modo (Agrupar/Fundir) por grupo, nº pela união, Laje e Eduardo em %, "N comentários têm mais de uma"; barra de seleção (Criar grupo, Adicionar a, Fundir, Ver comentários, Limpar seleção). Teste de ponta a ponta pelo teclado e arrasto simulado por eventos.
- [ ] **Step 3: Commit** `Agrupar: edição de grupos`.

### Task 9b: Agrupar: impacto, sugestões, simular, salvar, aplicar, comparar

Modelo: Opus 5.5, high. Revisão: Opus high.

**Files:** Create `src/renderer/agrupar/Impacto.tsx`, `Sugestoes.tsx`, `Comparar.tsx`; Modify `Agrupar.tsx`, `lojaRecorte.ts` (simulação); Test `tests/e2e/agrupar.spec.ts`.

- [ ] **Step 1:** Impacto (total, marcações × comentários, peso de cada categoria, aviso acima de 60%, concentração por vídeo, antes e depois no painel); Sugestões (pares mais frequentes com % do menor, "Ver" e "Criar grupo"); seletor de esquema (novo, salvos com o proposto, ativo); Simular (todas as telas usam o rascunho até "Parar simulação", aviso fixo no topo); Salvar; Aplicar (admin, confirmação: os códigos originais ficam); Comparar dois esquemas. "i" em cada parte.
- [ ] **Step 2: Ponta a ponta**: salvar, simular (Painel muda), aplicar, Ctrl+Z (Review Focus 3); Tabela segue nos códigos originais; o esquema proposto aparece na lista.
- [ ] **Step 3: Commit** `Agrupar: impacto, sugestões e esquemas`.

### Task 10: Ponta a ponta, dados reais, relatório, instaladores

Modelo: Opus 5.5, high.

- [ ] **Step 1:** suíte completa duas vezes; paridade com dados reais; medidas com o pacote real (telas ≤ 1 s, recorte ≤ 300 ms, migração de um projeto da Etapa 2).
- [ ] **Step 2:** CI nos três alvos verde (empurrar só `etapa-3`).
- [ ] **Step 3:** `docs/etapa-3-relatorio.md`, `docs/decisoes/revisao-etapa3.md`, contrato final.
- [ ] **Step 4:** instalador "com projeto" e dmg em `D:\sistemica-tmp\release-etapa3`, sem instalar.
- [ ] **Step 5: Commit** `Etapa 3: relatório, decisões e contratos`.
