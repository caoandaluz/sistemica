# Sistemica, Etapa 1 (base: dados, casca, Tabela mestre e Ficha) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Primeira versão que o pesquisador abre e usa: instala o pacote do projeto, navega pela Tabela mestre com filtros, edita na célula com desfazer e refazer, e abre a Ficha do comentário com vídeo e transcrição sincronizados, tudo gravado como eventos que a reconstrução confere.

**Architecture:** Toda mudança passa por `lote.aplicar` no processo principal, que compõe eventos a partir de operações, aplica-os às tabelas de estado e grava o lote com o hash encadeado, numa transação só; desfazer e refazer são lotes compensatórios. A interface (React, sem Node) lê por consultas fechadas (`tabela.obter`, `comentario.obter`, `transcricao.obter`) e mantém a lógica de filtro, ordenação, destaques e sincronia em módulos puros testáveis em Node. O pacote do projeto (zip) é validado entrada por entrada e instalado na pasta local do aplicativo.

**Tech Stack:** o da Etapa 0 (Electron 45.5.0, electron-vite 6.0.0, React 19.3.1, TypeScript 7.0.2, Vitest 5.1.2, Playwright 1.65.1, zod 4.6.7, `node:sqlite`), mais @tanstack/react-virtual 3.14.28 (rolagem virtual), yauzl 3.4.0 (ler zip) e yazl 3.3.1 (gravar zip, só nos scripts e testes), com @types/yauzl 3.4.0 e @types/yazl 3.3.1.

**Spec:** `docs/superpowers/specs/2026-11-26-sistemica-design.md` (seção 14 prevalece; telas de referência em `C:\Users\alexa\Desktop\Pesquisa Rafa\app\telas-exemplo\6-planilha.png` e `3-ficha-do-comentario.png`), `docs/contratos.md` (v1.3 depois da Tarefa 1) e a organização do Fable em `docs/superpowers/specs/2026-11-26-extracheck-desenho-achados.md`. Estado de partida: `docs/etapa-0-relatorio.md`.

## Global Constraints

- Valem todas as restrições globais do plano da Etapa 0 (versões exatas, `npm ci`, só o principal mexe em `package.json`, `src/main/`, `src/preload/`, configs e CI; nenhum dado real no repositório; pragmas; CSP; mensagens de commit em português com `Co-Authored-By`).
- `docs/contratos.md` v1.3 é a autoridade para pacote, banco, eventos, desfazer e IPC. Mudança de contrato só pelo principal, com nova versão.
- Toda mudança de dado passa por `lote.aplicar`, `desfazer` ou `refazer`: uma ação do usuário = um lote = um passo de desfazer, inclusive ações em seleção múltipla (desenho 14, A7).
- Estado e eventos gravados na mesma transação; eventos nunca apagados nem editados; nada se apaga das tabelas de estado (`ativa = 0`), exceto `ator_comentario`, que é trocada inteira por `atores.mudar`.
- Edição de códigos (`codigo.*`, `categoria.renomear`) só com o modo administrador ligado, conferido no principal (pendência C1, mantida como o pesquisador pediu). Na interface, sem o modo: aviso "Ligue o modo administrador em Configurações para editar códigos".
- A interface nunca envia caminhos de arquivo; diálogos abertos pelo principal.
- Texto de comentário e de transcrição é não confiável: nunca `dangerouslySetInnerHTML`, `innerHTML`, links automáticos; destaques montados por fatias de texto.
- Interface em português do Brasil; textos de comentário e transcrição na língua original, nunca traduzidos. Nome da aba: **Tabela mestre** (desenho 14, C2).
- Laje e Eduardo distinguidos por cor **e** rótulo (C4): Laje `#2f6fb3` "Laje", Eduardo `#b3562f` "Eduardo".
- Ícone "i" com explicação curta em cada parte importante (componente único `Info`); botão Voltar em cada tela e passo.
- Depois de editar, a tabela não refiltra nem reclassifica sozinha; só "Atualizar" reaplica (E2). Linhas de altura fixa (32 px), texto longo truncado na célula.
- O áudio só toca quando o usuário aperta play; nenhum teste toca som (vídeos sempre `muted` nos testes).
- Desempenho (desenho 11): tabela com 4.335 linhas rola sem travar; abrir uma ficha em menos de 1 s; busca no vídeo em menos de 0,5 s.
- Subagentes não acrescentam dependências; se precisarem, param e pedem ao principal.

## Review Focus

1. **Linha que some depois de editar com filtro ativo** (mudar o estado de uma linha filtrada por "estado = não revisado"): a linha continua visível, com o valor novo, até o usuário clicar "Atualizar". Teste em `tests/e2e/tabela-edicao.spec.ts` (Tarefa 8).
2. **Ctrl+Z com o cursor num campo de texto** (comentário rápido ou anotação em edição): desfaz o texto digitado, não o último lote do programa; fora de campo de texto, desfaz o lote. Teste em `tests/e2e/tabela-edicao.spec.ts` (Tarefa 8).
3. **Fechar o programa com uma anotação sendo digitada**: o texto é gravado antes de fechar (descarga ao fechar, A7). Teste em `tests/e2e/ficha.spec.ts` (Tarefa 9).
4. **Comentário com bandeira, tom de pele e citação não encontrada no texto**: o destaque nunca parte um grafema; o código aparece mesmo assim, com a marca "citação não localizada". Teste em `tests/unit/renderer/destaques.test.ts` (Tarefa 9).
5. **Pacote malformado ou malicioso** (entrada `../x`, caminho absoluto, entrada fora da lista, 10 mil entradas, entrada maior que o declarado, SHA-256 divergente do manifesto): instalação recusada sem escrever nada fora da pasta provisória, e a provisória apagada. Teste em `tests/unit/main/pacote.test.ts` (Tarefa 4).

## Organização (Fable, achados, tabela de organização)

| Tarefa | Modelo | Esforço | Paralelo | Revisão |
|---|---|---|---|---|
| 1 Contratos v1.3 | principal (Opus 5.5) | high | não | principal |
| 2 Tipos compartilhados e dependências | principal | high | não | principal |
| 3 Motor de eventos, desfazer e reconstrução | principal | xhigh | com 6 | Opus em contexto novo, high (entra no Fable do fim da Etapa 2) |
| 4 Pacote, instalação, abertura e preferências | principal | high | com 7 | Opus em contexto novo, medium (junto com a 5) |
| 5 Consultas e catálogo IPC da Etapa 1 | principal | high | com 7 | idem |
| 6 Casca da interface | Sonnet 5.5 | medium | com 3 | portão automático (tipos, testes) |
| 7 Tabela mestre: grade, filtros, colunas | Sonnet 5.5 | medium | com 4 e 5 | Opus, medium |
| 8 Tabela mestre: edição, seleção, ações | Sonnet 5.5 | high | com 9, depois de 3, 5 e 7 | Opus, medium, mais ponta a ponta |
| 9 Ficha: quadros, destaques, anotações, categorias | Sonnet 5.5 | medium | com 8, depois de 5 e 7 | portão automático |
| 10 Ficha: vídeo e transcrição sincronizados | Sonnet 5.5 | high | depois de 9 | Opus, medium |
| 11 Ponta a ponta, dados reais e relatório | principal | high | não | — |

Cada subagente trabalha numa árvore git própria (`git worktree add ../sistemica-tN -b tarefa-N`), com `npm ci`, e só nos arquivos da sua tarefa. Fora desta etapa: pontos de salvamento, backups automáticos, restauração, trava de pasta, checagem ao abrir (Etapa 2); exportar da Tabela mestre, Histórico completo, Livro de códigos, Configurações completas (Etapa 4).

---

### Task 1: Contratos v1.3

Modelo: principal, esforço high.

**Files:**
- Modify: `docs/contratos.md`

**Interfaces:**
- Produces: as definições que as Tarefas 2 a 11 seguem.

- [ ] **Step 1: Acrescentar ao contrato, como v1.3:**
  1. **Seção 1.5 Pacote** (`.zip`): lista fechada de entradas aceitas (`manifesto.json`; `origem/` com `corpus_comentarios.csv`, `mestre.jsonl`, `mestre.csv`, `codigos.json`, `mapa-dos-videos.json`, `transcricao-L.json`, `transcricao-E.json`, `momentos-nao-casados.json`, `grupos-verificar.json`, `livro-de-codigos.md`; `midia/video-L.mp4`, `midia/video-E.mp4`; entradas de pasta só para `origem/` e `midia/`); tetos: 64 entradas, 64 MiB por arquivo de `origem/`, 2 GiB por vídeo, 3 GiB no total, contados nos bytes descompactados de fato; SHA-256 de cada arquivo conferido com o manifesto durante a extração; instalação em `<idProjeto>.instalando`, banco criado lá (contrato 2.1) e só então renomeada; `idProjeto` já instalado é recusado (`{ erro: 'ja-instalado' }`). Raiz dos projetos: Windows `%LOCALAPPDATA%\Sistemica\projetos`, macOS `app.getPath('appData')/Sistemica/projetos`.
  2. **Seção 2.4 Preferências** (`<userData>/preferencias.json`, gravado por arquivo provisório + rename): `{ formato: 1, nome: string, modoAdministrador: boolean, tamanhoFonte: 'normal' | 'grande', tema: 'claro' | 'escuro', ultimoProjeto: string | null, abertoEm: Record<idProjeto, string>, filtrosSalvos: Record<idProjeto, { nome: string; filtro: FiltroTabela }[]> }`, validado por zod; arquivo ilegível vira padrão e o original é guardado como `preferencias.json.invalido`.
  3. **Seção 3.2, semântica de aplicação de cada tipo** (frente e inverso), como na Tarefa 3, Step 3.
  4. **Seção 3.3, refazer**: refazer grava um lote que inverte o lote de desfazer (eventos do lote original, na ordem original), com `desfaz_lote` = número do lote de desfazer; descrição "Refazer: …"; mesma conferência de conflito.
  5. **Seção 4, canais novos ou mudados:** `tabela.linhas` (`{ alvos: Alvo[] }` → `LinhaTabela[]`, comum); `pilha.obter` (→ `PilhaEstado`, comum); `lote.aplicar`, `desfazer` e `refazer` passam a devolver também `alvos: Alvo[]` e `pilha: PilhaEstado`; `historico.consultar` aceita `{ alvo?: Alvo; pagina: number }` (50 por página, mais recentes primeiro); `livro.obter` na Etapa 1 devolve `CodigoInfo[]` com `comentarios` (nº de comentários com o código ativo); evento do principal `app.antesDeFechar` e canal `app.prontoParaFechar` (descarga ao fechar, prazo de 3 s); `reconstruir.conferir` volta `{ igual, diferencas: string[] }` (no máximo 50 diferenças).
  6. **Ganchos de teste** (só fora do instalador e com `SISTEMICA_TESTE=1`): `SISTEMICA_DADOS_APP` troca `userData` e a raiz dos projetos; `SISTEMICA_PACOTE` substitui o diálogo de `projeto.abrirPacote`.
  7. Tipos compartilhados citados (`LinhaTabela`, `Ficha`, `CodigoInfo`, `PilhaEstado`, `FiltroTabela`, `EventoResumo`) referidos a `src/compartilhado/tipos.ts` (Tarefa 2).

- [ ] **Step 2: Commit** `Contratos v1.3: pacote, preferências, semântica dos eventos, refazer e canais da Etapa 1`.

### Task 2: Tipos compartilhados e dependências

Modelo: principal, esforço high.

**Files:**
- Create: `src/compartilhado/tipos.ts`, `src/compartilhado/operacoes.ts`, `src/compartilhado/rotulos.ts`
- Modify: `package.json`, `package-lock.json`, `tsconfig.node.json`, `tsconfig.web.json`
- Test: `tests/unit/compartilhado/operacoes.test.ts`

**Interfaces:**
- Produces (`src/compartilhado/tipos.ts`, sem import de Node nem de Electron):
  - `VideoId = 'L' | 'E'`, `Alvo = { video: VideoId; id: string }`, `chaveAlvo(a: Alvo): string` (`'L:C0001'`).
  - Reexporta `Segmento` e `Marca` de `src/origem/tipos.ts` (módulo só de tipos, sem Node).
  - `EstadoRevisao = 'nao_revisado' | 'analisar' | 'nao_confiavel' | 'confiavel' | 'analisado'`; `Posicao = 'A' | 'C' | 'I'`; `Ironia = '' | 'a favor' | 'contra'`.
  - `LinhaTabela = { video; id; tipo: 'comentario' | 'resposta'; pai: string | null; autor: string; data: string; curtidas: number; texto: string; codigos: { aplicacaoId: number; codigo: string; camada: 'literal' | 'r17' }[]; posicao: Posicao; ironia: Ironia; estado: EstadoRevisao; comentarioRapido: string; atores: string[]; origem: string; regras: string[]; duvida: string; momentos: string[]; nAnotacoes: number; coordenada: boolean; grupos: string[] }` (`momentos` em rótulos `[hh:mm:ss–hh:mm:ss]`; só comentários elegíveis).
  - `AplicacaoFicha = { aplicacaoId: number; codigo: string; citacao: string; fonte: 'comentario' | 'video' | 'pai' | 'especialista' | 'programa'; regra: string; trechoVideo: string; camada: 'literal' | 'r17'; faixas: { inicio: number; fim: number }[]; citacaoLocalizada: boolean }` (faixas em pontos de código do texto do comentário).
  - `Ficha = { linha: LinhaTabela; pai: { id: string; autor: string; texto: string } | null; aplicacoes: AplicacaoFicha[]; atores: { ator: string; regra: string }[]; detalhe: { origemDeclarada: string; regraPosicao: string; trechoVideoPosicao: string; notaCodificador: string; tempoEscrito: string }; momentos: { ordem: number; inicio: number; fim: number; texto: string; base: string; segmentos: number[] }[]; anotacoes: { anotacaoId: number; autor: string; criadaEm: string; texto: string }[] }`.
  - `CodigoInfo = { id: string; nome: string; supercategoria: string; ordem: number; definicao: string; inclui: string; naoInclui: string; ativo: boolean; criadoPor: string; comentarios: number }`.
  - `PilhaEstado = { desfazer: string | null; refazer: string | null; ultimoLoteEm: string | null }`.
  - `ResultadoLote = { lote: number; avisos: string[]; alvos: Alvo[]; pilha: PilhaEstado }`; `Recusa = { recusado: true; motivo: string; pilha: PilhaEstado }`.
  - `EventoResumo = { n: number; lote: number; autor: string; criadoEm: string; tipo: string; alvo: string; antes: string; depois: string; descricaoLote: string }`.
  - `ColunaId = 'video' | 'id' | 'tipo' | 'autor' | 'data' | 'curtidas' | 'texto' | 'codigos' | 'posicao' | 'ironia' | 'estado' | 'comentarioRapido' | 'atores' | 'origem' | 'regras' | 'duvida' | 'momentos' | 'nAnotacoes' | 'grupos'`.
  - `Condicao = { coluna: ColunaId; tipo: 'valores'; valores: string[] } | { coluna: ColunaId; tipo: 'contem'; texto: string }`; `FiltroTabela = { modo: 'e' | 'ou'; condicoes: Condicao[] }` (sem parênteses aninhados, X1).
  - `Preferencias` como no contrato 2.4.
- Produces (`src/compartilhado/operacoes.ts`): `OperacaoZ` (zod, união discriminada pela seção 4 do contrato, com `texto` e `valor` de no máximo 10.000 caracteres, ids no padrão `^C\d{4}(\.R\d{2})?$`) e `type Operacao = z.infer<typeof OperacaoZ>`; `EntradaLoteZ = z.object({ descricao: z.string().min(1).max(300), operacoes: z.array(OperacaoZ).min(1).max(5000) })`.
- Produces (`src/compartilhado/rotulos.ts`): `ROTULO_ESTADO: Record<EstadoRevisao, string>` (`Não revisado`, `Analisar`, `Não confiável`, `Confiável`, `Analisado`), `ROTULO_POSICAO` (`alinhado`, `contrário`, `indeterminado`), `ROTULO_VIDEO` (`Laje`, `Eduardo`), `COR_VIDEO` (as duas cores das Global Constraints).

- [ ] **Step 1: Testes** de `OperacaoZ`: aceita cada tipo da seção 4; recusa tipo desconhecido, id de comentário fora do padrão, `video: 'X'`, texto acima do limite, campo a mais (`.strict()`); `chaveAlvo({ video: 'L', id: 'C0001' }) === 'L:C0001'`.
- [ ] **Step 2: Rodar e ver falhar; implementar; rodar e ver passar** (`npx vitest run tests/unit/compartilhado`).
- [ ] **Step 3: Dependências** com versão exata: `npm install --save-dev --save-exact @tanstack/react-virtual@3.14.28 yauzl@3.4.0 yazl@3.3.1 @types/yauzl@3.4.0 @types/yazl@3.3.1`; `npm audit --audit-level=high` sem achados; aprovar scripts de instalação só se algum for necessário (registrar). Incluir `src/compartilhado/**/*` nos dois `tsconfig`, e `src/origem/tipos.ts` e `src/origem/texto.ts` (puros, sem import de Node) no `tsconfig.web.json`, para a interface usar `limitesDeGrafema`.
- [ ] **Step 4: Commit** `Tipos e operações compartilhados; dependências da Etapa 1`.

### Task 3: Motor de eventos, desfazer e reconstrução

Modelo: principal, esforço xhigh. Revisão: Opus em contexto novo, high.

**Files:**
- Create: `src/main/db/motor.ts`, `src/main/db/aplicar.ts`, `src/main/db/pilha.ts`, `src/main/db/reconstruir.ts`
- Modify: `src/main/db/eventos.ts` (gravação do lote com hash encadeado)
- Test: `tests/unit/main/motor.test.ts`, `tests/unit/main/pilha.test.ts`, `tests/unit/main/reconstruir.test.ts`, `tests/paridade/motor.test.ts`

**Interfaces:**
- Consumes: `abrirBanco`, `Banco` (Etapa 0); `criarBancoDaOrigem` (Etapa 0); `hashEvento`, `HASH_INICIAL`; `Operacao`, `Alvo`, `PilhaEstado` (Tarefa 2).
- Produces:
  - `type Contexto = { autor: string; agora: () => string; admin: boolean }`.
  - `class ErroPermissao extends Error {}`; `class ErroOperacao extends Error {}`.
  - `aplicarLote(banco: Banco, entrada: { descricao: string; operacoes: Operacao[] }, ctx: Contexto): { lote: number; avisos: string[]; alvos: Alvo[] }` em `motor.ts`.
  - `aplicarEvento(banco: Banco, ev: EventoGravado, sentido: 'frente' | 'inverso'): void` em `aplicar.ts`, com `EventoGravado = { n: number; tipo: string; classe: 'dados' | 'registro'; alvo: string; antes: string; depois: string }`; `conferirAlvo(banco: Banco, ev: EventoGravado, esperado: 'antes' | 'depois'): boolean`.
  - `gravarLote(banco: Banco, cab: { autor: string; criadoEm: string; descricao: string; desfazivel: boolean; desfazLote: number | null }, eventos: { classe: 'dados' | 'registro'; tipo: string; alvo: string; antes: string; depois: string; motivo?: string }[]): { lote: number; primeiroEvento: number }` em `eventos.ts` (calcula `n`, lê o hash do último evento, encadeia).
  - `class Pilha { constructor(limite?: number /* 40 */); registrar(lote: number, descricao: string): void; desfazer(banco: Banco, ctx: Contexto): { lote: number; resumo: string; alvos: Alvo[] } | { recusado: true; motivo: string }; refazer(banco: Banco, ctx: Contexto): idem; estado(banco: Banco): PilhaEstado; zerar(): void }` em `pilha.ts`.
  - `conferirReconstrucao(pastaProjeto: string, banco: Banco): { igual: boolean; diferencas: string[] }` em `reconstruir.ts`.

- [ ] **Step 1: Testes do motor** (`tests/unit/main/motor.test.ts`, com o banco do projeto fictício montado como em `tests/unit/main/criar-banco.test.ts`):

```ts
test('mudar estado grava um lote, um evento, e muda o estado', () => { /* aplicarLote(..., [{ tipo: 'estado.mudar', alvo: L C0001, valor: 'confiavel' }]); comentario_estado.estado = 'confiavel'; evento 2 com antes '"nao_revisado"' e depois '"confiavel"'; lote 2 desfazivel 1 */ });
test('hash encadeado continua do evento 1', () => { /* hashEvento(hash do evento 1, campos do evento 2) === evento 2.hash */ });
test('operação já no estado final é pulada e volta em avisos', () => { /* mudar para o valor atual: nenhum evento; avisos.length === 1; se todas forem puladas, nenhum lote é gravado e lote === 0 */ });
test('códigos exigem modo administrador', () => expect(() => aplicarLote(b, { descricao: 'x', operacoes: [adicionar] }, { ...ctx, admin: false })).toThrow(ErroPermissao));
test('código novo recebe id a partir de 1.000.000', () => { /* primeiro 1000000, segundo 1000001; fonte 'especialista'; proveniencia 'evento:<n>' */ });
test('SEM sai ao acrescentar o primeiro tema (qualquer camada)', () => { /* comentário só com SEM: adicionar X gera, no mesmo lote, codigo.adicionar X e codigo.remover SEM */ });
test('SEM volta ao remover a última aplicação ativa, reativando a antiga', () => { /* remover o único código de um comentário que já teve SEM: reativa o mesmo aplicacaoId do SEM */ });
test('SEM novo com fonte programa quando nunca houve SEM', () => {});
test('comentário só com R17: remover uma das duas não traz SEM; remover as duas traz', () => {});
test('operação direta sobre SEM é recusada', () => expect(() => aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'codigo.adicionar', codigo: 'SEM', ... }] }, ctxAdmin)).toThrow(ErroOperacao));
test('atores.mudar troca a lista inteira, com ordem e regra', () => {});
test('anotação: criar, editar, remover (ativa = 0)', () => {});
test('codigo.criar e categoria.renomear', () => {});
test('erro no meio do lote não grava nada', () => { /* segunda operação com alvo inexistente: nenhum evento, nenhuma mudança na primeira */ });
test('lote de 500 operações em seleção é um lote só', () => {});
```

- [ ] **Step 2: Rodar e ver falhar** (`npx vitest run tests/unit/main/motor.test.ts`).
- [ ] **Step 3: Implementar `aplicar.ts`** com a semântica de cada tipo (contrato 3.2, que a Tarefa 1 fixou):
  - `codigo.adicionar` frente: se `depois.aplicacaoId` existe, `ativa = 1` (confere que codigo e camada batem); senão insere com esse id e `proveniencia = 'evento:<n>'`. Inverso: `ativa = 0`.
  - `codigo.remover` frente: `ativa = 0`; inverso: `ativa = 1`.
  - `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `origem.mudar` (`origem_declarada`), `comentario_rapido.mudar`: coluna = `depois` (frente) ou `antes` (inverso).
  - `atores.mudar`: apaga e regrava `ator_comentario` do alvo com a lista (frente `depois`, inverso `antes`).
  - `anotacao.criar` frente: insere com `anotacaoId`; inverso: `ativa = 0`. `anotacao.editar`: texto. `anotacao.remover` frente `ativa = 0`, inverso `ativa = 1`.
  - `codigo.criar` frente: insere; inverso `ativo = 0`. `categoria.renomear`: nome.
  - Eventos de classe `registro` não mudam estado.
  - `conferirAlvo` compara o estado atual do alvo com `antes` ou `depois` do evento (para desfazer, refazer e reconstruir).
- [ ] **Step 4: Implementar `motor.ts`**: valida com `EntradaLoteZ`; confere admin para `codigo.*` e `categoria.renomear`; para cada operação, lê o estado atual, monta `antes`/`depois` (JSON), pula a operação já no estado final (aviso em português: "L C0001 já estava como confiável"); aplica a regra do SEM do contrato 2.2 ao fim de cada comentário tocado; grava tudo com `gravarLote` e `aplicarEvento` dentro de `banco.transacao`. Ids novos: `max(id)` acima de 999.999 mais 1. Alvo inexistente ou código inexistente lança `ErroOperacao` (a transação desfaz tudo).
- [ ] **Step 5: Rodar e ver passar.**
- [ ] **Step 6: Testes da pilha** (`tests/unit/main/pilha.test.ts`):

```ts
test('desfazer grava lote com os inversos em ordem inversa e desfaz_lote preenchido', () => {});
test('refazer grava lote que inverte o de desfazer; estado volta ao de depois da ação', () => {});
test('ação nova esvazia a pilha de refazer', () => {});
test('limite de 40 lotes: o 41º empurra o mais antigo para fora', () => {});
test('conflito: se o alvo mudou depois, o desfazer é recusado inteiro, sem gravar nada', () => { /* ação A muda estado; ação B (fora da pilha, por outro caminho) muda de novo; desfazer A → recusado */ });
test('desfazer lote com SEM automático restaura o SEM', () => {});
test('estado(): descrição do próximo desfazer e refazer e criado_em do último lote', () => {});
test('lote de registro (desfazivel 0) nunca entra na pilha', () => {});
```

- [ ] **Step 7: Implementar `pilha.ts`** (pilha em memória, por sessão de projeto aberto; zera ao abrir outro projeto e depois de restaurar, que chega na Etapa 2).
- [ ] **Step 8: Testes da reconstrução** (`tests/unit/main/reconstruir.test.ts`):

```ts
test('banco recém-criado: igual', () => {});
test('depois de 200 ações aleatórias com desfazer e refazer (semente fixa 20261126): igual', () => { /* gerador pseudoaleatório próprio (mulberry32), sem dependência nova; ações sorteadas entre todos os tipos da Etapa 1 */ });
test('mudança feita por fora do registro (UPDATE direto): diferente, com a diferença descrita', () => { /* diferencas[0] cita tabela, alvo e coluna */ });
test('não toca no banco vivo nem na pasta do projeto', () => { /* monta em pasta temporária e apaga */ });
```

- [ ] **Step 9: Implementar `reconstruir.ts`**: copia `origem/` e `manifesto.json` para uma pasta temporária, `criarBancoDaOrigem`, aplica em ordem todos os eventos de dados (`n > 1`) do banco vivo com `aplicarEvento(..., 'frente')`, compara `aplicacao`, `comentario_estado`, `ator_comentario`, `anotacao`, `codigo` e `projeto_config` linha a linha (no máximo 50 diferenças descritas), apaga a pasta temporária.
- [ ] **Step 10: Paridade local** (`tests/paridade/motor.test.ts`, pulado sem `SISTEMICA_DADOS_REAIS`): no banco real, 50 ações sorteadas mais desfazer e refazer, `conferirReconstrucao` igual; `aplicarLote` de 1 operação em menos de 50 ms; `conferirReconstrucao` registra o tempo.
- [ ] **Step 11: Commit** `Motor de eventos: lotes, desfazer e refazer com conferência, reconstrução`.

### Task 4: Pacote, instalação, abertura do projeto e preferências

Modelo: principal, esforço high.

**Files:**
- Create: `src/main/projeto/pacote.ts`, `src/main/projeto/projetos.ts`, `src/main/projeto/raiz.ts`, `src/main/preferencias.ts`, `scripts/empacotar-projeto.ts`
- Test: `tests/unit/main/pacote.test.ts`, `tests/unit/main/projetos.test.ts`, `tests/unit/main/preferencias.test.ts`, `tests/unit/main/ajuda-pacote.ts`

**Interfaces:**
- Consumes: `Manifesto` (zod, `src/origem/manifesto.ts`); `criarBancoDaOrigem`, `abrirBanco`; `registrarMidia`, `limparRegistro`; `Pilha` (Tarefa 3); `Preferencias` (Tarefa 2).
- Produces:
  - `raizProjetos(): string` em `raiz.ts` (contrato 1.5; com o gancho `SISTEMICA_DADOS_APP` em teste).
  - `instalarPacote(zip: string, raiz: string): Promise<{ idProjeto: string } | { erro: 'ja-instalado' | 'invalido'; detalhe: string }>` em `pacote.ts`.
  - `empacotarProjeto(pastaProjeto: string, destinoZip: string): Promise<void>` em `scripts/empacotar-projeto.ts` (vídeos sem compressão; a mesma função é usada pelos testes por `tests/unit/main/ajuda-pacote.ts`).
  - `listarProjetos(raiz: string, prefs: Preferencias): { idProjeto: string; titulo: string; ultimaAbertura: string | null }[]` e `abrirProjeto(raiz: string, idProjeto: string): ProjetoAberto | { erro: 'banco-ausente' | 'manifesto-invalido'; detalhe: string }` em `projetos.ts`, com `ProjetoAberto = { idProjeto: string; pasta: string; banco: Banco; somenteLeitura: boolean; motivo?: string; videoDisponivel: Record<'L' | 'E', boolean>; pilha: Pilha }`; `fecharProjeto(p: ProjetoAberto): void`.
  - `lerPreferencias(arquivo: string): Preferencias`, `gravarPreferencias(arquivo: string, p: Preferencias): void`, `mudarPreferencia(arquivo: string, chave: keyof Preferencias, valor: unknown): Preferencias` em `preferencias.ts`.

- [ ] **Step 1: Testes do pacote (inclui Review Focus 5)**:

```ts
test('instala o pacote fictício: pasta final, banco criado, evento 1', async () => {});
test('mesmo idProjeto de novo: ja-instalado, nada muda', async () => {});
for (const caso of ['entrada ../fora.txt', 'entrada /abs.txt', 'entrada C:/x.txt', 'entrada origem/desconhecido.json', 'midia/video-X.mp4', '10.000 entradas', 'arquivo de origem com 65 MiB', 'SHA-256 do mestre.jsonl divergente', 'manifesto com campo a mais', 'sem manifesto'])
  test(`recusa: ${caso}`, async () => { /* { erro: 'invalido' }; nenhum arquivo fora de <raiz>/<id>.instalando; .instalando apagado; nada em <raiz>/<id> */ });
test('caminho de destino com acento e apóstrofo', async () => {});
```

- [ ] **Step 2: Implementar `pacote.ts`** com yauzl (`lazyEntries`, `validateEntrySizes: true`): lê a lista central, recusa antes de extrair se algo fugir da lista fechada ou dos tetos; extrai por fluxo, contando bytes reais e calculando SHA-256; confere com o manifesto; cria o banco na `.instalando`; renomeia. Qualquer erro apaga a `.instalando`. Duas instalações ao mesmo tempo são serializadas (fila em memória).
- [ ] **Step 3: `scripts/empacotar-projeto.ts`** (`npx tsx scripts/empacotar-projeto.ts --projeto <pasta> --destino <zip>`): recusa destino dentro do repositório.
- [ ] **Step 4: Testes de projetos e preferências**: listar com título do manifesto; abrir registra as mídias `L` e `E` com os caminhos do projeto; vídeo ausente → `videoDisponivel.L === false` e abre em escrita mesmo assim; banco ausente → erro; preferências: padrão quando não existe, gravação atômica, arquivo corrompido vira padrão e é guardado como `.invalido`, `mudarPreferencia` valida o valor (`modoAdministrador: 'sim'` é recusado).
- [ ] **Step 5: Implementar; rodar e ver passar** (`npx vitest run tests/unit/main/pacote.test.ts tests/unit/main/projetos.test.ts tests/unit/main/preferencias.test.ts`).
- [ ] **Step 6: Local, com dados reais**: empacotar `C:\Users\alexa\Desktop\Pesquisa Rafa\app\projeto-teste` para `C:\Users\alexa\Desktop\Pesquisa Rafa\app\pacote\Sistemica-pacote-teste.zip`; instalar numa raiz temporária; registrar tamanho do zip e tempo de instalação.
- [ ] **Step 7: Commit** `Pacote do projeto: validação, instalação, abertura e preferências`.

### Task 5: Consultas e catálogo IPC da Etapa 1

Modelo: principal, esforço high. Revisão (junto com a 4): Opus em contexto novo, medium.

**Files:**
- Create: `src/main/db/consultas.ts`, `src/main/ipc.ts`
- Modify: `src/main/index.ts`, `src/preload/index.ts`, `src/preload/api.d.ts`
- Test: `tests/unit/main/consultas.test.ts`, `tests/e2e/ipc.spec.ts`, `tests/e2e/ajuda.ts`

**Interfaces:**
- Consumes: Tarefas 2 a 4; `localizarCitacao` (`src/origem/texto.ts`); `lerTempoMomento`.
- Produces:
  - `linhasTabela(banco: Banco, alvos?: Alvo[]): LinhaTabela[]`, `ficha(banco: Banco, alvo: Alvo): Ficha`, `codigosComContagem(banco: Banco): CodigoInfo[]`, `historicoDoAlvo(banco: Banco, alvo: Alvo | undefined, pagina: number): EventoResumo[]` em `consultas.ts`.
  - `window.sistemica` (preload) com: `versao()`, `provaBanco()`, `preferencias.obter()`, `preferencias.mudar(chave, valor)`, `projeto.abrirPacote()`, `projeto.listar()`, `projeto.abrir(idProjeto)`, `projeto.mostrarPasta()`, `tabela.obter()`, `tabela.linhas(alvos)`, `comentario.obter(alvo)`, `transcricao.obter(video)`, `livro.obter()`, `lote.aplicar(entrada)`, `desfazer()`, `refazer()`, `pilha.obter()`, `historico.consultar(filtro)`, `reconstruir.conferir()`, `aoAntesDeFechar(fn: () => Promise<void>): () => void`; tipos em `src/preload/api.d.ts` importados de `src/compartilhado/tipos.ts`.
  - `tests/e2e/ajuda.ts`: `pacoteFicticio(): Promise<string>` (zip do projeto fictício numa pasta temporária, feito uma vez por execução) e `lancar(opcoes?: { pacote?: string; dadosApp?: string }): Promise<{ app: ElectronApplication; page: Page; dadosApp: string }>` (sempre `SISTEMICA_TESTE=1` e `SISTEMICA_DADOS_APP` temporário).

- [ ] **Step 1: Testes das consultas** (fictício): 48 linhas elegíveis em `linhasTabela`; códigos só ativos; `regras` = regras das aplicações ativas e da posição, ordenadas; `grupos` de `grupo_membro`; `ficha` de uma resposta traz o pai; faixas da citação em pontos de código (comentário com bandeira); citação vazia (SEM) com `citacaoLocalizada: false` e sem faixas; momentos com segmentos; `codigosComContagem` conta comentários distintos com o código ativo; `linhasTabela(banco, [alvo])` devolve só aquela linha depois de um lote; `ficha` em menos de 50 ms no banco real (paridade local).
- [ ] **Step 2: Implementar `consultas.ts`; rodar e ver passar.**
- [ ] **Step 3: Implementar `ipc.ts`**: cada canal valida a entrada com zod e confere o remetente (função `remetenteValido` atual, movida para cá); canais de dados exigem projeto aberto (`{ erro: 'sem-projeto' }`); `projeto.somenteLeitura` recusa `lote.aplicar`, `desfazer` e `refazer`; `ErroPermissao` vira `{ recusado: true, motivo }`; erros inesperados viram mensagem curta sem texto de comentário. Autor do lote = `preferencias.nome` (vazio é recusado: "Informe seu nome em Configurações"). Fechar a janela: o principal manda `app.antesDeFechar`, espera `app.prontoParaFechar` por até 3 s e então fecha o projeto e a janela. Com `SISTEMICA_TESTE` (fora do instalador), o principal conta as chamadas por canal em `globalThis.__sistemicaChamadas` (lido por `app.evaluate` nos testes).
- [ ] **Step 4: Ponta a ponta do IPC** (`tests/e2e/ipc.spec.ts`): instala o pacote fictício pelo gancho, abre, `tabela.obter` devolve 48 linhas; `lote.aplicar` com operação inválida é recusado pelo zod sem gravar; sem modo administrador, `codigo.adicionar` volta recusado; com o modo ligado, passa; `desfazer` e `refazer` devolvem a pilha; `reconstruir.conferir` igual; um `iframe` injetado na página (srcdoc) que chama `window.sistemica` não existe (o preload só vale para o quadro principal) e, se chamasse o canal, o remetente seria recusado.
- [ ] **Step 5: Rodar** `npx electron-vite build && npx playwright test tests/e2e/ipc.spec.ts`; Expected: PASS.
- [ ] **Step 6: Commit** `Consultas e catálogo IPC da Etapa 1, com descarga ao fechar`.

### Task 6: Casca da interface

Modelo: Sonnet 5.5, esforço medium (paralela à Tarefa 3; usa `window.sistemica` simulado até a Tarefa 5 entrar). Referência visual: `telas-exemplo\6-planilha.png` e `3-ficha-do-comentario.png` (coluna lateral, abas, barra do topo).

**Files:**
- Create: `src/renderer/estado/loja.ts`, `src/renderer/estado/navegacao.ts`, `src/renderer/componentes/Info.tsx`, `src/renderer/componentes/Voltar.tsx`, `src/renderer/componentes/Aviso.tsx`, `src/renderer/casca/Casca.tsx`, `src/renderer/casca/ColunaLateral.tsx`, `src/renderer/casca/BarraTopo.tsx`, `src/renderer/casca/EmBreve.tsx`, `src/renderer/telas/Inicio.tsx`, `src/renderer/telas/Configuracoes.tsx`, `src/renderer/estilo.css`, `src/renderer/api-simulada.ts` (só para desenvolvimento e testes de unidade)
- Modify: `src/renderer/App.tsx`, `src/renderer/main.tsx`
- Test: `tests/unit/renderer/navegacao.test.ts`, `tests/e2e/casca-interface.spec.ts` (depois da Tarefa 5)

**Interfaces:**
- Consumes: tipos da Tarefa 2; `window.sistemica` (Tarefa 5).
- Produces:
  - `criarLoja<T>(inicial: T): { obter(): T; definir(p: Partial<T> | ((s: T) => Partial<T>)): void; assinar(fn: () => void): () => void }` e o gancho `useLoja<T, R>(loja, seletor: (s: T) => R): R` (por `useSyncExternalStore`, sem biblioteca) em `loja.ts`.
  - `type Aba = 'painel' | 'tabela' | 'ficha' | 'revisao' | 'graficos' | 'importar' | 'historico' | 'livro'`; navegação com pilha de volta: `ir(destino: { aba: Aba; alvo?: Alvo }): void`, `voltar(): void`, `podeVoltar(): boolean`, `lojaNavegacao` em `navegacao.ts`.
  - `lojaApp` com `{ projeto: { idProjeto: string; somenteLeitura: boolean; videoDisponivel: Record<'L' | 'E', boolean> } | null; preferencias: Preferencias | null; pilha: PilhaEstado; aviso: { texto: string; acao?: { rotulo: string; destino: { aba: Aba; alvo?: Alvo } } } | null }`.
  - `<Info texto="..." />` (botão "i" acessível por teclado, balão com o texto, fecha com Esc); `<Voltar />`; `<Aviso />` (faixa temporária de 6 s).

- [ ] **Step 1: Testes de navegação** (`tests/unit/renderer/navegacao.test.ts`): `ir` empilha; `voltar` desempilha; voltar na primeira tela não faz nada; ir para a mesma aba e alvo não empilha de novo.
- [ ] **Step 2: Implementar a loja e a navegação; rodar e ver passar.**
- [ ] **Step 3: Implementar a casca**:
  - **Início** (sem projeto aberto): pergunta o nome na primeira vez (obrigatório, gravado em preferências); lista os projetos instalados (abrir com um clique); botão "Abrir pacote" com "i" explicando que o pacote é o arquivo .zip recebido do pesquisador.
  - **Casca** com projeto aberto: coluna lateral de ícones (Bolhas, L × E, Vídeo, Juntos, Atores, Origem, Posição, Datas e, embaixo, Configurações), cada um abrindo um painel "Chega na etapa 3" com Voltar; abas no topo na ordem do desenho 6; Painel, Revisão, Tabelas e gráficos, Importar e exportar, Histórico e Livro de códigos mostram `EmBreve` com a etapa em que chegam; Tabela mestre e Ficha recebem as telas das Tarefas 7 e 9.
  - **Barra do topo**: "Salvo às hh:mm" (de `pilha.ultimoLoteEm`); desfazer e refazer com a descrição no título do botão (desligados sem pilha); Atualizar (recarrega a tabela e a ficha abertas); "Criar ponto de salvamento" desligado com "i" "Chega na etapa 2"; nome de quem usa.
  - **Atalhos**: Ctrl+Z e Ctrl+Y (Cmd no Mac) chamam desfazer e refazer **só quando o foco não está num campo de texto** (`input`, `textarea`, `[contenteditable]`).
  - **Aviso de desfazer fora da tela**: se o lote desfeito toca um alvo que não está na tela, faixa "Desfeito: <descrição>" com botão "Abrir" que leva à ficha.
  - **Configurações mínimas** (coluna lateral, embaixo): nome, modo administrador (com "i" explicando o que liga), tamanho da fonte, tema claro/escuro; o resto "Chega na etapa 4".
  - Aplicar `tamanhoFonte` e `tema` por classes no `body`; contraste mínimo de 4,5:1 nas duas aparências.
- [ ] **Step 4: Ponta a ponta** (`tests/e2e/casca-interface.spec.ts`, depois da Tarefa 5): primeira abertura pede o nome; Abrir pacote (gancho) instala e abre; as abas e os ícones existem com rótulo acessível; Voltar volta; Ctrl+Z dentro de um `input` não chama `desfazer` (contador de chamadas pelo gancho de teste do principal).
- [ ] **Step 5: Commit** `Casca da interface: início, abas, coluna lateral, barra do topo, navegação e configurações mínimas`.

### Task 7: Tabela mestre: grade, filtros, classificar e colunas

Modelo: Sonnet 5.5, esforço medium (depois das Tarefas 5 e 6). Revisão: Opus, medium. Referência visual: `telas-exemplo\6-planilha.png`.

**Files:**
- Create: `src/renderer/tabela/colunas.ts`, `src/renderer/tabela/filtros.ts`, `src/renderer/tabela/ordenar.ts`, `src/renderer/tabela/localizar.ts`, `src/renderer/tabela/TabelaMestre.tsx`, `src/renderer/tabela/Grade.tsx`, `src/renderer/tabela/FiltroColuna.tsx`, `src/renderer/tabela/BarraFiltros.tsx`, `src/renderer/tabela/Detalhes.tsx`, `src/renderer/tabela/lojaTabela.ts`, `src/renderer/componentes/EditorCodigos.tsx`
- Test: `tests/unit/renderer/filtros.test.ts`, `tests/unit/renderer/ordenar.test.ts`, `tests/unit/renderer/localizar.test.ts`, `tests/e2e/tabela.spec.ts`, `tests/e2e/tabela-real.spec.ts`

**Interfaces:**
- Consumes: `LinhaTabela`, `FiltroTabela`, `Condicao`, `ColunaId`, `CodigoInfo`, rótulos (Tarefa 2); `window.sistemica.tabela.obter`, `livro.obter`, `preferencias` (Tarefa 5); loja e navegação (Tarefa 6).
- Produces:
  - `COLUNAS: { id: ColunaId; titulo: string; largura: number; valoresDe(l: LinhaTabela, codigos: Map<string, CodigoInfo>): string[]; texto(l: LinhaTabela, codigos: Map<string, CodigoInfo>): string }[]` em `colunas.ts` (`valoresDe` dá os valores de filtro: um por código, ator, regra, grupo, momento; um só para as demais; vazio vira `(vazio)`).
  - `aplicarFiltro(linhas: LinhaTabela[], f: FiltroTabela, codigos: Map<string, CodigoInfo>): LinhaTabela[]`; `contarValores(linhas: LinhaTabela[], coluna: ColunaId, codigos: Map<string, CodigoInfo>): { valor: string; n: number }[]` (ordem decrescente de n, depois alfabética) em `filtros.ts`.
  - `ordenar(linhas: LinhaTabela[], por: { coluna: ColunaId; sentido: 'asc' | 'desc' }[], codigos: Map<string, CodigoInfo>): LinhaTabela[]` (estável; compara com `Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })`; números como números) em `ordenar.ts`.
  - `localizarEmTudo(linhas: LinhaTabela[], termo: string, codigos: Map<string, CodigoInfo>): { indice: number; coluna: ColunaId }[]` (sem acento e sem caixa) em `localizar.ts`.
  - `<EditorCodigos codigos={CodigoInfo[]} marcados={Set<string>} somenteLeitura={boolean} aoAplicar={(marcados: Set<string>) => void} aoAbrirFicha?={() => void} />` em `src/renderer/componentes/EditorCodigos.tsx`: lista com procura, caixas de marcar agrupadas por supercategoria, "Abrir na ficha" e "Aplicar"; com `somenteLeitura`, só mostra, com o aviso do modo administrador. Usado pelas Tarefas 8 e 9.
  - `lojaTabela` com `{ linhas: LinhaTabela[]; filtro: FiltroTabela; ordem: { coluna: ColunaId; sentido: 'asc' | 'desc' }[]; colunasVisiveis: ColunaId[]; congeladas: number; vista: Alvo[] /* ordem visível, fixada até Atualizar */; selecionados: Set<string> }`, com `atualizarVista(): void` (reaplica filtro e ordem) e `substituirLinhas(novas: LinhaTabela[]): void` (troca linhas pelo alvo **sem** reaplicar filtro e ordem, E2).

- [ ] **Step 1: Testes dos módulos puros**:

```ts
test('filtro de valores: estado em [analisar, confiavel]', () => {});
test('filtro contém, sem acento e sem caixa: texto contém "imigracao" acha "Imigração"', () => {});
test('modo e × ou com duas condições', () => {});
test('coluna de vários valores (códigos): linha passa se algum valor está marcado', () => {});
test('(vazio) filtra linhas sem valor', () => {});
test('contarValores de códigos conta comentários, não aplicações (código repetido conta 1)', () => {});
test('ordenar por curtidas desc e depois por id asc é estável', () => {});
test('ordenar ids C0005 e C0005.R01 e C0010 em ordem natural', () => {});
test('localizar acha em texto, comentário rápido e nome de código', () => {});
```

- [ ] **Step 2: Rodar e ver falhar; implementar os módulos; rodar e ver passar.**
- [ ] **Step 3: Implementar a tela** como no `6-planilha.png`:
  - Grade com `@tanstack/react-virtual` (linhas de 32 px, cabeçalho fixo, colunas congeladas por `position: sticky`), colunas: nº da linha, caixa de seleção, ID, Vídeo (cor e rótulo), Tipo, Autor, Data e Curtidas (estas quatro escondidas por padrão), Texto (truncado), Códigos (etiquetas com o nome do código; R17 com marca "vídeo"), Posição, Ironia, Momento, Estado, Comentário rápido, Atores, Origem, Regras, Dúvida, Anotações, Grupos, e no fim os botões olho (Detalhes: texto inteiro, códigos com citação, momentos; fecha com Esc) e ficha (`ir({ aba: 'ficha', alvo })`).
  - Funil no cabeçalho de cada coluna: classificar A a Z e Z a A, limpar filtro da coluna, procurar, lista de valores com contagem e caixas de marcar ("selecionar tudo"), Cancelar e OK.
  - Barra: localizar em toda a tabela (destaca e leva à próxima ocorrência com Enter), Classificar (até três níveis), Filtros salvos (salvar, aplicar, apagar; em `preferencias.filtrosSalvos[idProjeto]`), Colunas (mostrar e esconder, ordem fixa), Congelar colunas (0 a 3 depois de ID); etiquetas das condições ativas com X, "Adicionar condição (e / ou)", "Limpar filtros"; contador "N de 4.335 · mostrando a a b"; "Exportar esta vista" desligado com "i" "Chega na etapa 4".
  - "i" na barra (como usar filtros), no funil e no contador.
  - Navegação por teclado: setas movem a célula ativa, Enter abre a edição (Tarefa 8), Espaço marca a linha.
- [ ] **Step 4: Ponta a ponta** (`tests/e2e/tabela.spec.ts`, fictício): 48 linhas; filtro de estado pelo funil reduz o contador; etiqueta aparece e o X limpa; classificar por curtidas; esconder e mostrar coluna; filtro salvo sobrevive a fechar e abrir o app; olho abre os detalhes; texto `<img src=x onerror=alert(1)>` aparece como texto (nenhum `img` na grade).
- [ ] **Step 5: Desempenho local** (`tests/e2e/tabela-real.spec.ts`, pulado sem o pacote real em `SISTEMICA_PACOTE_REAL`): instala o pacote real, abre a tabela, mede o tempo até a primeira linha visível (menos de 2 s), rola do topo ao fim em 40 passos e registra o maior intervalo entre quadros (menos de 100 ms), e o número de nós de linha no DOM (menos de 120).
- [ ] **Step 6: Commit** `Tabela mestre: grade virtual, filtros por coluna, classificar, colunas e filtros salvos`.

### Task 8: Tabela mestre: edição na célula, seleção múltipla, ações e localizar e substituir

Modelo: Sonnet 5.5, esforço high (depois das Tarefas 3, 5 e 7). Revisão: Opus, medium, mais ponta a ponta.

**Files:**
- Create: `src/renderer/tabela/edicao.ts`, `src/renderer/tabela/EditorEscolha.tsx`, `src/renderer/tabela/EditorTexto.tsx`, `src/renderer/tabela/AcoesSelecionados.tsx`, `src/renderer/tabela/LocalizarSubstituir.tsx`
- Modify: `src/renderer/tabela/Grade.tsx`, `src/renderer/tabela/TabelaMestre.tsx`, `src/renderer/tabela/lojaTabela.ts`
- Test: `tests/unit/renderer/edicao.test.ts`, `tests/e2e/tabela-edicao.spec.ts`

**Interfaces:**
- Consumes: `lote.aplicar`, `tabela.linhas`, `desfazer`, `refazer` (Tarefa 5); `lojaTabela.substituirLinhas` e `EditorCodigos` (Tarefa 7); `Operacao` (Tarefa 2).
- Produces (`edicao.ts`, puro):
  - `operacoesDeCodigos(linha: LinhaTabela, marcados: Set<string>): Operacao[]` (adiciona os marcados que faltam com `citacao: ''`, `fonte: 'especialista'`, `camada: 'literal'`; remove as aplicações literais dos desmarcados; nunca toca em R17 nem em `SEM`).
  - `operacoesEmSelecao(alvos: Alvo[], acao: { tipo: 'estado'; valor: EstadoRevisao } | { tipo: 'adicionarCodigo'; codigo: string } | { tipo: 'removerCodigo'; codigo: string } | { tipo: 'anotar'; texto: string }, linhas: Map<string, LinhaTabela>): Operacao[]`.
  - `substituirEm(linhas: LinhaTabela[], anotacoes: Map<string, { anotacaoId: number; texto: string }[]>, de: string, para: string, onde: { comentarioRapido: boolean; anotacoes: boolean }): { operacoes: Operacao[]; ocorrencias: number }`.
  - `descricaoDoLote(...)`: descrições em português, por exemplo "Estado de L C0474: confiável", "Estado de 12 comentários: analisar", "Códigos de E C0536".

- [ ] **Step 1: Testes de `edicao.ts`**: marcar um código novo gera um `codigo.adicionar` com citação vazia e fonte especialista; desmarcar remove só aplicações literais; código com duas aplicações literais desmarcado gera dois `codigo.remover`; R17 e SEM nunca entram; ação em seleção de 12 alvos gera 12 operações (as que já estão no estado final viram aviso no principal); substituir conta ocorrências e gera `comentario_rapido.mudar` e `anotacao.editar`.
- [ ] **Step 2: Rodar e ver falhar; implementar; rodar e ver passar.**
- [ ] **Step 3: Implementar a edição na grade** como no `6-planilha.png`:
  - Clique (ou Enter) na célula abre o editor; Enter confirma, Esc cancela.
  - Códigos: `EditorCodigos` (Tarefa 7), com `somenteLeitura` quando o modo administrador está desligado; "Aplicar" manda `operacoesDeCodigos`.
  - Posição e Estado: lista com os rótulos de `rotulos.ts`.
  - Comentário rápido: caixa de texto; Ctrl+Z dentro dela desfaz o texto (comportamento do próprio campo).
  - Depois de cada lote: `tabela.linhas(alvos)` e `substituirLinhas` (a linha fica onde está, com o valor novo, mesmo fora do filtro, E2); a barra do topo recebe a pilha.
  - Seleção: caixa por linha, Shift+clique para intervalo, Ctrl+clique para alternar, caixa no cabeçalho para todas as visíveis; "Ações nos selecionados": mudar estado, adicionar código, remover código, anotar; cada ação é um lote só; contador "N selecionados".
  - Localizar e substituir (só comentário rápido e anotações, com "i" dizendo por quê): mostra quantas ocorrências antes de confirmar; um lote só.
- [ ] **Step 4: Ponta a ponta (inclui Review Focus 1 e 2)** (`tests/e2e/tabela-edicao.spec.ts`):

```ts
test('editar estado com filtro ativo: a linha continua visível até Atualizar', async () => {});
test('Enter confirma e Esc cancela no comentário rápido', async () => {});
test('Ctrl+Z no campo desfaz o texto; fora do campo desfaz o lote', async () => {});
test('Ctrl+Y refaz', async () => {});
test('sem modo administrador, códigos ficam só para leitura com o aviso', async () => {});
test('com o modo, marcar um código cria a etiqueta e reconstruir.conferir continua igual', async () => {});
test('seleção de 3 linhas, mudar estado: um lote, um passo de desfazer', async () => {});
test('localizar e substituir em comentário rápido: um lote; desfazer volta tudo', async () => {});
```

- [ ] **Step 5: Commit** `Tabela mestre: edição na célula, seleção múltipla, ações e substituir, com desfazer`.

### Task 9: Ficha: quadros, destaques, anotações e categorias

Modelo: Sonnet 5.5, esforço medium (paralela à Tarefa 8, depois das Tarefas 5, 6 e 7). Referência visual: `telas-exemplo\3-ficha-do-comentario.png`.

**Files:**
- Create: `src/renderer/ficha/destaques.ts`, `src/renderer/ficha/Ficha.tsx`, `src/renderer/ficha/QuadroComentario.tsx`, `src/renderer/ficha/QuadroAnotacoes.tsx`, `src/renderer/ficha/FaixaCategorias.tsx`, `src/renderer/ficha/HistoricoFicha.tsx`, `src/renderer/ficha/fila.ts`, `src/renderer/ficha/anotacoesPendentes.ts`
- Test: `tests/unit/renderer/destaques.test.ts`, `tests/unit/renderer/fila.test.ts`, `tests/e2e/ficha.spec.ts`

**Interfaces:**
- Consumes: `Ficha`, `AplicacaoFicha` (Tarefa 2); `limitesDeGrafema` (`src/origem/texto.ts`, puro, pode ser importado pela interface); `comentario.obter`, `lote.aplicar`, `historico.consultar`, `aoAntesDeFechar` (Tarefa 5); `lojaTabela.vista` e `EditorCodigos` (Tarefa 7). Não depende da Tarefa 8: as operações de código da ficha são montadas aqui (adicionar: `codigo.adicionar` com `citacao: ''`, `fonte: 'especialista'`, `camada: 'literal'`; X do cartão: `codigo.remover` daquela aplicação).
- Produces:
  - `fatiasDestacadas(texto: string, aplicacoes: AplicacaoFicha[]): { texto: string; codigos: string[] }[]` em `destaques.ts` (une as faixas de todas as aplicações, ajusta cada borda ao limite de grafema mais próximo por fora, devolve fatias consecutivas que somadas dão o texto exato).
  - `vizinhos(vista: Alvo[], atual: Alvo): { anterior: Alvo | null; proximo: Alvo | null }` em `fila.ts` (se o atual não está na vista, anterior e próximo nulos).
  - `class AnotacoesPendentes { agendar(alvo: Alvo, anotacaoId: number | null, texto: string): void; descarregar(): Promise<void> }` em `anotacoesPendentes.ts` (grava 800 ms depois da última tecla e ao sair do campo; `descarregar` grava o que falta, usado no fechar).

- [ ] **Step 1: Testes (inclui Review Focus 4)**:

```ts
test('fatias somadas reproduzem o texto exato', () => {});
test('duas citações que se sobrepõem: a fatia comum leva os dois códigos', () => {});
test('borda no meio de uma bandeira é empurrada para fora: a bandeira fica inteira dentro do destaque', () => {});
test('citação não localizada não gera destaque', () => {});
test('tom de pele 👍🏽 nunca partido', () => {});
test('vizinhos no começo, no meio e no fim da vista', () => {});
```

- [ ] **Step 2: Rodar e ver falhar; implementar `destaques.ts` e `fila.ts`; rodar e ver passar.**
- [ ] **Step 3: Implementar a ficha** como no `3-ficha-do-comentario.png`:
  - Cabeçalho: Voltar, "Laje · C0301" (com a cor do vídeo), tipo (comentário de primeiro nível ou resposta), autor, data, curtidas; Anterior e "Próximo da fila" (pela vista atual da Tabela mestre).
  - Comentário (em cima à esquerda): texto com destaques por fatias (`<mark>` com o nome dos códigos no título), comentário-pai nas respostas, nota "trechos marcados = citações dos códigos" com "i".
  - Anotações (embaixo à esquerda): lista de anotações (autor, data, texto, editar, remover); caixa para nova anotação com `AnotacoesPendentes`; nota e dúvida do codificador; estado.
  - Faixa Categorias (largura inteira, embaixo): Posição, Ironia, Atores, Origem (cada um editável por lista ou campo, um lote por mudança); estados de revisão como botões (Confiável, Não confiável, Analisar, Analisado, com o atual marcado e "i" definindo os cinco); cartões dos códigos literais com nome, supercategoria, fonte, regra e "citação não localizada" ou "sem citação" quando for o caso, com X para remover; temas do vídeo (R17) num grupo separado; "Adicionar código" (`EditorCodigos` da Tarefa 7); botões Desfazer, Refazer, Atualizar, Histórico da ficha (eventos do alvo, mais recentes primeiro), "Ver no livro de códigos" desligado com "Chega na etapa 4", "Criar ponto de salvamento" desligado com "Chega na etapa 2". Edição de códigos com as regras do modo administrador.
  - Os quadros de Vídeo e Transcrição (à direita) ficam reservados para a Tarefa 10, com o mesmo tamanho.
  - Ao chegar pela navegação, `comentario.obter` e a ficha aparece por inteiro de uma vez.
- [ ] **Step 4: Ponta a ponta (inclui Review Focus 3)** (`tests/e2e/ficha.spec.ts`): abre pela Tabela mestre; citações destacadas; resposta mostra o pai; mudar estado pela faixa grava e o Desfazer da faixa volta; Próximo da fila segue a ordem da tabela filtrada; anotação digitada e a janela fechada em seguida: ao reabrir, a anotação está lá; Histórico da ficha lista os eventos do comentário; texto com `<img onerror>` aparece como texto.
- [ ] **Step 5: Commit** `Ficha: comentário com destaques, anotações, faixa de categorias e fila`.

### Task 10: Ficha: vídeo e transcrição sincronizados

Modelo: Sonnet 5.5, esforço high (depois da Tarefa 9). Revisão: Opus, medium.

**Files:**
- Create: `src/renderer/ficha/sincronia.ts`, `src/renderer/ficha/QuadroVideo.tsx`, `src/renderer/ficha/QuadroTranscricao.tsx`
- Modify: `src/renderer/ficha/Ficha.tsx`
- Test: `tests/unit/renderer/sincronia.test.ts`, `tests/e2e/ficha-video.spec.ts`, `tests/e2e/ficha-real.spec.ts`

**Interfaces:**
- Consumes: `Segmento` (reexportado em `src/compartilhado/tipos.ts`, Tarefa 2); `transcricao.obter` (Tarefa 5); `Ficha.momentos`; `lojaApp.projeto.videoDisponivel`.
- Produces (`sincronia.ts`, puro):
  - `segmentoNoInstante(segs: Segmento[], t: number): number | null` (busca binária; entre dois segmentos, o anterior; antes do primeiro, nulo).
  - `inicioDoMomento(m: Ficha['momentos'][number], segs: Segmento[]): number` (início do primeiro segmento casado; sem segmento, o início do próprio momento).
  - `class Seguidor { constructor(aoMudar: (id: number | null) => void); tempo(t: number): void; usuarioRolou(): void; voltarASeguir(): void; get seguindo(): boolean }` (rolagem automática suspensa quando o usuário rola, E3).

- [ ] **Step 1: Testes**: segmento no instante exato do início, no meio, no buraco entre segmentos, antes do primeiro e depois do último; 941 segmentos em menos de 1 ms por consulta; momento casado e não casado; `Seguidor` para de avisar depois de `usuarioRolou` e volta com `voltarASeguir`.
- [ ] **Step 2: Rodar e ver falhar; implementar; rodar e ver passar.**
- [ ] **Step 3: Implementar os quadros** como no `3-ficha-do-comentario.png`:
  - Vídeo (em cima à direita): um só `<video>` com `src="sistemica://midia/video/<L|E>"`, `preload="metadata"`, nunca `autoplay`; ao abrir a ficha, posiciona parado em `inicioDoMomento` do primeiro momento; botões dos momentos ("09:05 Foro de São Paulo no governo") com "sem trecho correspondente na transcrição" quando não casar; controles padrão; vídeo indisponível: quadro com o aviso "Vídeo não encontrado no projeto; a transcrição continua disponível".
  - Transcrição (embaixo à direita): segmentos do vídeo com tempo e texto, marcas como etiquetas discretas (recuperado, só na legenda, língua); o segmento do instante destacado e rolado para o meio; rolagem do usuário suspende o seguimento e mostra "voltar a seguir"; clicar num segmento leva o vídeo àquele instante (`currentTime`), sem dar play.
  - "i" nos dois quadros explicando a sincronia nos dois sentidos.
- [ ] **Step 4: Ponta a ponta** (`tests/e2e/ficha-video.spec.ts`, fictício, vídeo sempre `muted`): ficha de um comentário com momento abre com o vídeo parado no início do trecho; clicar num segmento move o vídeo (`seeked`, diferença menor que 0,5 s); mover o vídeo (`currentTime`) destaca o segmento certo; rolar a transcrição mostra "voltar a seguir"; botão de momento leva ao tempo; projeto sem vídeo (arquivo removido antes de abrir) mostra o aviso e a transcrição.
- [ ] **Step 5: Desempenho local** (`tests/e2e/ficha-real.spec.ts`, pulado sem `SISTEMICA_PACOTE_REAL`): abrir a ficha de 20 comentários com momento a partir da tabela; do clique até a ficha montada com o segmento destacado, menos de 1 s em cada um; busca pelo segmento em menos de 0,5 s.
- [ ] **Step 6: Commit** `Ficha: vídeo e transcrição sincronizados nos dois sentidos`.

### Task 11: Ponta a ponta da etapa, dados reais e relatório

Modelo: principal, esforço high.

**Files:**
- Create: `tests/e2e/etapa1.spec.ts`, `docs/etapa-1-relatorio.md`
- Modify: `.github/workflows/build.yml` (se os testes novos pedirem tempo maior), `docs/superpowers/plans/2026-11-26-sistemica-etapa-1.md` (marcar o que ficou de fora)

- [ ] **Step 1: Ponta a ponta da etapa** (`tests/e2e/etapa1.spec.ts`, fictício): primeira abertura (nome) → Abrir pacote → Tabela mestre → filtrar → editar estado e código (com o modo administrador) → desfazer e refazer → ficha → anotação → vídeo e transcrição → fechar e abrir de novo: tudo como deixado; `reconstruir.conferir` igual.
- [ ] **Step 2: Matar o processo no meio** (`app.process().kill('SIGKILL')` logo depois de mandar um lote de 500 operações): ao reabrir, o banco passa no `integrity_check` e o lote está inteiro ou ausente, nunca pela metade; `reconstruir.conferir` igual.
- [ ] **Step 3: Dados reais, local**: rodar `tests/e2e/tabela-real.spec.ts` e `tests/e2e/ficha-real.spec.ts` com o pacote real; registrar os tempos.
- [ ] **Step 4: CI**: `git push`, `gh workflow run build.yml`, `gh run watch`; todos os jobs verdes, nos três alvos.
- [ ] **Step 5: Revisões** da tabela de organização (Opus em contexto novo para as Tarefas 3, 4 e 5; Opus medium para 7, 8 e 10), com os achados tratados e registrados em `docs/decisoes/revisao-etapa1.md`.
- [ ] **Step 6: Relatório** `docs/etapa-1-relatorio.md`: o que o pesquisador pode testar e como (baixar o instalador do artefato do CI, instalar, Abrir pacote com `Pesquisa Rafa\app\pacote\Sistemica-pacote-teste.zip`), resultados, tempos medidos, limitações, pendências (C1, E5/S2, A13, Mac real, Google Planilhas) e o que chega na Etapa 2.
- [ ] **Step 7: Commit e push** `Etapa 1: ponta a ponta, dados reais e relatório`.
