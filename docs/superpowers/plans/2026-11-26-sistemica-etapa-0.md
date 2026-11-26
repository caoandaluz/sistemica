# Sistemica, Etapa 0 (provas) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provar, antes de construir as telas, tudo o que tem mais incerteza: casca Electron segura com instaladores Windows e Mac saindo do CI, vídeo com busca por um protocolo próprio, banco SQLite com as garantias de durabilidade nos três binários, preparação da pasta de projeto com paridade exata com os dados reais, e exportação xlsx que reproduz a planilha v1.4.

**Architecture:** Electron 45 com electron-vite (processo principal, preload, interface React). A interface é servida pelo esquema próprio `sistemica://app/` e os vídeos por `sistemica://midia/video/<id>`, sem porta aberta. Código puro de dados (leitura da origem, transcrição, momentos, manifesto, xlsx) fica em `src/origem/` e `src/exportar/`, sem dependência do Electron, testável com Vitest.

**Tech Stack:** Electron 45.5.0, electron-vite 6.0.0, electron-builder 26.18.0, @electron/fuses 2.1.3, React 19.3.1, TypeScript 7.0.2, Vite 8.4.0, Vitest 5.1.2, @playwright/test 1.65.1, zod 4.6.7, ExcelJS 4.4.0 (a confirmar na Tarefa 8), SQLite por `node:sqlite` ou better-sqlite3 13.2.0 (decidido na Tarefa 4).

**Spec:** `docs/superpowers/specs/2026-11-26-sistemica-design.md` (a seção 14 prevalece) e `docs/superpowers/specs/2026-11-26-extracheck-desenho-achados.md` (organização da construção).

## Global Constraints

- Versões exatas fixadas no `package.json` (sem `^`), `package-lock.json` versionado, instalação por `npm ci`.
- Só o agente principal acrescenta dependências e mexe em `package.json`, `src/main/`, `src/preload/`, `electron-builder.yml`, `electron.vite.config.ts` e `.github/workflows/`.
- Nenhum dado real da pesquisa no repositório: só `tests/fixtures/` (fictício). Testes de paridade com dados reais rodam só localmente, quando a variável `SISTEMICA_DADOS_REAIS` aponta para `C:\Users\alexa\Desktop\Pesquisa Rafa`; no CI eles são pulados.
- `BrowserWindow`: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `spellcheck: false`, sem `webviewTag`.
- Rede bloqueada: toda requisição cujo esquema não seja `sistemica:` (ou `devtools:` na build de desenvolvimento) é cancelada; CSP `default-src 'self' sistemica:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' sistemica: data:; media-src sistemica:; connect-src 'none'; object-src 'none'; frame-src 'none'`.
- Fusíveis na build final: `RunAsNode` off, `EnableNodeOptionsEnvironmentVariable` off, `EnableNodeCliInspectArguments` off, `OnlyLoadAppFromAsar` on, `EnableEmbeddedAsarIntegrityValidation` on, `GrantFileProtocolExtraPrivileges` off, `EnableCookieEncryption` on. A build de teste (Playwright) difere só em `EnableNodeCliInspectArguments` on.
- Pragmas do banco: `journal_mode=DELETE`, `synchronous=FULL`, `fullfsync=ON` (só macOS), `foreign_keys=ON`, `trusted_schema=OFF`.
- Texto de comentário é sempre não confiável: nunca `dangerouslySetInnerHTML`, nunca `innerHTML`.
- Interface em português do Brasil; textos de comentários e transcrições na língua original, sem tradução.
- Mensagens de commit em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Comentários com emojis compostos** (bandeiras, tom de pele, seletor de variação): posições de citação e de QDPX contadas em pontos de código, não em unidades UTF-16; uma bandeira não pode partir um destaque ao meio. Teste em `tests/unit/origem/texto.test.ts` (Tarefa 6).
2. **Caminho do projeto com acento, espaço e nome longo** (`C:\Users\João\Área de Trabalho\Projeto Sistemica – teste\`): abrir banco, servir vídeo e calcular manifesto funcionam igual. Teste em `tests/unit/main/abrir-banco.test.ts` (Tarefa 4) e `tests/unit/origem/manifesto.test.ts` (Tarefa 7).
3. **Requisição de faixa fora do arquivo ou malformada** (`Range: bytes=999999999-`, `bytes=abc`, sem cabeçalho): resposta 416 ou 200 completo, nunca exceção que derrube o processo. Teste em `tests/unit/main/faixa.test.ts` (Tarefa 3).
4. **Pedido de mídia com identificador desconhecido ou com `..`** (`sistemica://midia/video/../../segredo`): 404, sem tocar o disco fora do registro. Teste em `tests/unit/main/protocolo-midia.test.ts` (Tarefa 3).
5. **Texto de comentário que começa com `=`, `@`, `+`, `-` ou contém quebra de linha e emoji**: no xlsx, célula do tipo texto com o conteúdo idêntico. Teste em `tests/unit/exportar/xlsx.test.ts` (Tarefa 8).

---

### Task 1: Contratos (documento)

Modelo: agente principal (Opus 5.5), esforço high. Revisado pelo Fable junto com este plano antes da Tarefa 2.

**Files:**
- Create: `docs/contratos.md`

**Interfaces:**
- Produces: as definições que as etapas 1 a 4 seguem.

- [ ] **Step 1: Escrever `docs/contratos.md` com quatro seções**
  1. Formato da pasta de projeto (`projeto.sqlite`, `origem/`, `midia/`, `backups/`, `diario/`, `manifesto.json`) e o esquema zod do `manifesto.json` (versão do formato, SHA-256 e tamanho de cada arquivo de origem, tamanho e data de cada vídeo).
  2. Esquema do banco v1: tabelas `comentario`, `codigo`, `aplicacao` (id próprio), `comentario_estado`, `anotacao`, `ator_comentario`, `momento`, `evento`, `lote`, `ponto_salvamento`, `esquema_agrupamento`, `grupo_verificar`, `grupo_membro`, `qdpx_guid`; chaves, índices, `user_version = 1`.
  3. Eventos: lista fechada de tipos (`codigo.adicionar`, `codigo.remover`, `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `atores.mudar`, `origem.mudar`, `comentario_rapido.mudar`, `anotacao.criar`, `anotacao.editar`, `categoria.renomear`, `esquema.ativar`, `importacao.aplicar`, `desfazer`, `ponto.criar`, `ponto.restaurar`), conteúdo de cada um (antes, depois, alvo), número sequencial, lote, autor, versão do conteúdo, encadeamento por hash; regra do "SEM" (A4); semântica de lote e desfazer (A7) e de restauração (A3).
  4. Catálogo IPC: cada canal com nome, entrada (esquema zod), saída, quem pode chamar (modo comum ou administrador); nenhum canal recebe caminho de arquivo (S4).

- [ ] **Step 2: Commit**

```bash
git add docs/contratos.md
git commit -m "Contratos: pasta de projeto, banco, eventos e IPC"
```

### Task 2: Casca Electron segura

Modelo: principal (Opus 5.5), esforço high.

**Files:**
- Create: `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`, `electron.vite.config.ts`, `src/main/index.ts`, `src/main/seguranca.ts`, `src/preload/index.ts`, `src/renderer/index.html`, `src/renderer/main.tsx`, `src/renderer/App.tsx`, `vitest.config.ts`, `playwright.config.ts`
- Test: `tests/unit/main/seguranca.test.ts`, `tests/e2e/casca.spec.ts`

**Interfaces:**
- Produces: `aplicarSeguranca(sessao: Session): void` e `criarJanela(): BrowserWindow` em `src/main/seguranca.ts`; `window.sistemica.versao(): Promise<string>` exposto pelo preload (único canal da Etapa 0 além dos de prova); `bloquearNavegacao(contents: WebContents): void`.

- [ ] **Step 1: Escrever os testes de unidade**

```ts
// tests/unit/main/seguranca.test.ts
test('CSP fixa', () => expect(CSP).toBe("default-src 'self' sistemica:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' sistemica: data:; media-src sistemica:; connect-src 'none'; object-src 'none'; frame-src 'none'"));
test('esquemas permitidos', () => {
  expect(requisicaoPermitida('sistemica://app/index.html')).toBe(true);
  expect(requisicaoPermitida('https://fonts.googleapis.com/x')).toBe(false);
  expect(requisicaoPermitida('file:///C:/Windows/win.ini')).toBe(false);
});
test('opções da janela', () => expect(opcoesJanela().webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false }));
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/main/seguranca.test.ts`
Expected: FAIL (módulo inexistente)

- [ ] **Step 3: Implementar `src/main/seguranca.ts`**

Exportar `CSP`, `requisicaoPermitida(url: string): boolean`, `opcoesJanela(): BrowserWindowConstructorOptions`, `aplicarSeguranca(sessao)` (CSP por `onHeadersReceived`, cancela pelo `onBeforeRequest` o que `requisicaoPermitida` recusa, `setPermissionRequestHandler` e `setPermissionCheckHandler` negando tudo), `bloquearNavegacao(contents)` (`will-navigate` e `setWindowOpenHandler` negam). `src/main/index.ts`: `app.requestSingleInstanceLock()` (segunda instância só foca a primeira), `app.enableSandbox()`, carrega `sistemica://app/index.html` (a Tarefa 3 registra o esquema; nesta tarefa, em desenvolvimento, carregar pelo servidor do electron-vite).

- [ ] **Step 4: Rodar os testes de unidade**

Run: `npx vitest run tests/unit/main/seguranca.test.ts`
Expected: PASS

- [ ] **Step 5: Escrever o teste de ponta a ponta**

```ts
// tests/e2e/casca.spec.ts
test('abre, mostra a versão e não faz requisição de rede', async () => {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, SISTEMICA_TESTE: '1' } });
  const page = await app.firstWindow();
  const externas: string[] = [];
  page.on('request', r => { if (!r.url().startsWith('sistemica:')) externas.push(r.url()); });
  await expect(page.getByTestId('versao')).toHaveText(/^\d+\.\d+\.\d+$/);
  expect(await page.evaluate(() => window.open('https://example.com'))).toBeNull();
  expect(externas).toEqual([]);
  await app.close();
});
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npx electron-vite build && npx playwright test tests/e2e/casca.spec.ts`
Expected: 1 passed

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json tsconfig*.json electron.vite.config.ts vitest.config.ts playwright.config.ts src tests
git commit -m "Casca Electron segura (CSP, rede bloqueada, sandbox, instância única)"
```

### Task 3: Protocolo próprio com vídeo por faixa

Modelo: principal (Opus 5.5), esforço high.

**Files:**
- Create: `src/main/faixa.ts`, `src/main/protocolo.ts`, `src/main/midia-registro.ts`, `tests/fixtures/midia/teste-20s.mp4` (gerado pelo script da Tarefa 6, H.264 + AAC, 20 s, `-movflags +faststart`)
- Modify: `src/main/index.ts` (registrar o esquema antes do `ready`), `src/renderer/App.tsx` (elemento de vídeo de prova)
- Test: `tests/unit/main/faixa.test.ts`, `tests/unit/main/protocolo-midia.test.ts`, `tests/e2e/video.spec.ts`

**Interfaces:**
- Consumes: `aplicarSeguranca` (Tarefa 2).
- Produces: `interpretarFaixa(cabecalho: string | null, tamanho: number): { inicio: number; fim: number } | 'invalida' | null`; `registrarMidia(id: string, caminhoAbsoluto: string): void`; `caminhoDaMidia(id: string): string | undefined`; `tratarPedido(req: Request): Promise<Response>` para `sistemica://midia/video/<id>` e `sistemica://app/<arquivo>`.

- [ ] **Step 1: Testes de unidade da faixa (inclui Review Focus 3)**

```ts
test('faixa aberta', () => expect(interpretarFaixa('bytes=100-', 1000)).toEqual({ inicio: 100, fim: 999 }));
test('faixa fechada', () => expect(interpretarFaixa('bytes=0-499', 1000)).toEqual({ inicio: 0, fim: 499 }));
test('sufixo', () => expect(interpretarFaixa('bytes=-200', 1000)).toEqual({ inicio: 800, fim: 999 }));
test('sem cabeçalho', () => expect(interpretarFaixa(null, 1000)).toBeNull());
test('fora do arquivo', () => expect(interpretarFaixa('bytes=999999999-', 1000)).toBe('invalida'));
test('malformada', () => expect(interpretarFaixa('bytes=abc', 1000)).toBe('invalida'));
test('várias faixas não são suportadas', () => expect(interpretarFaixa('bytes=0-1,5-6', 1000)).toBe('invalida'));
```

- [ ] **Step 2: Testes do protocolo (inclui Review Focus 4)**

```ts
test('id desconhecido = 404', async () => expect((await tratarPedido(new Request('sistemica://midia/video/X'))).status).toBe(404));
test('travessia = 404', async () => expect((await tratarPedido(new Request('sistemica://midia/video/../../segredo'))).status).toBe(404));
test('faixa válida = 206 com Content-Range', async () => {
  registrarMidia('T', caminhoFixture('midia/teste-20s.mp4'));
  const r = await tratarPedido(new Request('sistemica://midia/video/T', { headers: { Range: 'bytes=0-99' } }));
  expect(r.status).toBe(206);
  expect(r.headers.get('Content-Range')).toMatch(/^bytes 0-99\/\d+$/);
  expect((await r.arrayBuffer()).byteLength).toBe(100);
});
test('faixa inválida = 416', async () => { /* Range: bytes=999999999- */ });
test('caminho com acento e espaço (Review Focus 2)', async () => { /* copia o fixture para uma pasta temporária 'Área de Trabalho – teste' e serve com 206 */ });
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx vitest run tests/unit/main/faixa.test.ts tests/unit/main/protocolo-midia.test.ts`
Expected: FAIL

- [ ] **Step 4: Implementar**

`protocol.registerSchemesAsPrivileged([{ scheme: 'sistemica', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])` antes do `ready`; `protocol.handle('sistemica', tratarPedido)`. A resposta 206 é montada à mão com `fs.createReadStream(caminho, { start, end })` convertido em `ReadableStream` (não depender de `net.fetch` para faixas). `Content-Type: video/mp4`, `Accept-Ranges: bytes`. O id só é aceito se casar `^[A-Za-z0-9_-]{1,32}$` e estiver no registro. `sistemica://app/` serve só arquivos de `out/renderer`, resolvendo e conferindo que o caminho final continua dentro dessa pasta.

- [ ] **Step 5: Rodar os testes de unidade**

Expected: PASS

- [ ] **Step 6: Teste de ponta a ponta da busca**

```ts
test('vídeo busca para 00:00:12 e dispara seeked', async () => {
  // App.tsx em modo de teste registra o fixture como 'T' e mostra <video data-testid="video" src="sistemica://midia/video/T">
  const ok = await page.getByTestId('video').evaluate((v: HTMLVideoElement) => new Promise(res => {
    v.addEventListener('seeked', () => res(Math.abs(v.currentTime - 12) < 0.5), { once: true });
    v.currentTime = 12;
  }));
  expect(ok).toBe(true);
});
```

Run: `npx electron-vite build && npx playwright test tests/e2e/video.spec.ts`
Expected: 1 passed

- [ ] **Step 7: Prova local com o vídeo real de 47 min (fora do repositório)**

Run: `npx vitest run tests/paridade/video-real.test.ts` com `SISTEMICA_DADOS_REAIS` definido; o teste serve `videos\uZIhM5ARXNs_720p.mp4`, pede `bytes=150000000-150000999` e confere 206 com 1.000 bytes.
Expected: PASS (pulado sem a variável)

- [ ] **Step 8: Commit**

```bash
git commit -am "Protocolo sistemica:// com vídeo por faixa"
```

### Task 4: Banco SQLite com durabilidade

Modelo: principal (Opus 5.5), esforço high.

**Files:**
- Create: `src/main/db/abrir.ts`, `docs/decisoes/sqlite.md`
- Test: `tests/unit/main/abrir-banco.test.ts`

**Interfaces:**
- Produces: `abrirBanco(caminho: string, opcoes?: { somenteLeitura?: boolean }): Banco` com `Banco = { exec(sql: string): void; prepare(sql: string): Instrucao; pragma(nome: string): unknown; fechar(): void }`; `backupPara(banco: Banco, destino: string): Promise<{ sha256: string; integro: boolean }>`.

- [ ] **Step 1: Decidir o motor**

Verificar se `node:sqlite` existe no processo principal do Electron 45.5.0 sem flag (`process.versions.node`; `require('node:sqlite')` dentro de `app.whenReady`) e se ele expõe backup (`backup()` ou `VACUUM INTO`). Critério: usar `node:sqlite` se carregar sem flag e suportar `VACUUM INTO`; senão, better-sqlite3 13.2.0 com `@electron/rebuild` no CI. Registrar a decisão, a versão do Node embutido e o motivo em `docs/decisoes/sqlite.md`.

- [ ] **Step 2: Testes**

```ts
test('pragmas de durabilidade', () => {
  const b = abrirBanco(tmp('Área de Trabalho – teste/projeto.sqlite')); // Review Focus 2
  expect(b.pragma('journal_mode')).toBe('delete');
  expect(b.pragma('synchronous')).toBe(2); // FULL
  expect(b.pragma('foreign_keys')).toBe(1);
  expect(b.pragma('trusted_schema')).toBe(0);
});
test('somente leitura recusa escrita', () => { /* abrirBanco(..., { somenteLeitura: true }).exec('CREATE TABLE x(a)') lança */ });
test('backup íntegro com sha256', async () => {
  const r = await backupPara(b, tmp('backups/b1.sqlite'));
  expect(r.integro).toBe(true);
  expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
});
```

- [ ] **Step 3: Rodar e ver falhar; implementar; rodar e ver passar**

Run: `npx vitest run tests/unit/main/abrir-banco.test.ts`
Expected: FAIL, depois PASS. `fullfsync=ON` só quando `process.platform === 'darwin'`. Backup por `VACUUM INTO` (ou API de backup), depois `PRAGMA integrity_check` na cópia aberta em leitura, depois SHA-256.

- [ ] **Step 4: Prova no app**

`App.tsx` em modo de teste chama o canal de prova `prova.banco` (no catálogo da Tarefa 1), que cria um banco temporário, grava e lê uma linha e devolve os pragmas; o teste de fumaça da Tarefa 5 confere o retorno nos três alvos.

- [ ] **Step 5: Commit**

```bash
git add src/main/db docs/decisoes/sqlite.md tests/unit/main/abrir-banco.test.ts
git commit -m "Banco SQLite com pragmas de durabilidade e backup íntegro"
```

### Task 5: Instaladores e CI

Modelo: principal (Opus 5.5), esforço high.

**Files:**
- Create: `electron-builder.yml`, `scripts/fusiveis.cjs` (afterPack), `scripts/checar-dados.mjs`, `.github/workflows/build.yml`
- Modify: `src/main/index.ts` (flag `--fumaca`)
- Test: o próprio workflow

**Interfaces:**
- Consumes: Tarefas 2 a 4.
- Produces: artefatos `Sistemica-<versao>-win-x64.exe` (NSIS por usuário, `perMachine: false`, `oneClick: false`, `deleteAppDataOnUninstall: false`), `Sistemica-<versao>-mac-arm64.dmg` e `Sistemica-<versao>-mac-x64.dmg`.

- [ ] **Step 1: `--fumaca`**

Com `--fumaca`, o app abre sem janela visível, executa `prova.banco` e o carregamento de `sistemica://app/index.html`, escreve `OK <versao> <motor-sqlite>` na saída padrão e sai com código 0 (código 1 em qualquer falha).

- [ ] **Step 2: Fusíveis e assinatura ad hoc**

`scripts/fusiveis.cjs` aplica os fusíveis das Global Constraints com `flipFuses` e, no macOS, `resetAdHocDarwinSignature: true`. `electron-builder.yml`: `mac.identity: null` não é usado; usar assinatura ad hoc explícita (`identity: "-"`) se a versão exigir; registrar o que funcionou em `docs/decisoes/instaladores.md`.

- [ ] **Step 3: `scripts/checar-dados.mjs`**

Falha (código 1) se algum arquivo versionado fora de `tests/fixtures/` tiver extensão de dado (`.sqlite .jsonl .xlsx .qdpx .csv .ods .zip .mp4 .m4a`), mais de 2 MB, ou se algum arquivo versionado contiver o padrão `autor_\d{4}` fora de `tests/fixtures/`.

- [ ] **Step 4: Workflow `.github/workflows/build.yml`**

Gatilhos: `push` em `main` e `workflow_dispatch`. Ações fixadas por SHA. Jobs: `verificar` (ubuntu: `npm ci`, `node scripts/checar-dados.mjs`, `npm audit --audit-level=high`, `npx tsc --noEmit`, `npx vitest run`); `windows` (windows-latest: build, `electron-builder --win nsis --x64`, executa o app desempacotado com `--fumaca` e exige `OK`); `mac` (matriz macos-14 arm64 e macos-13 x64: build, `electron-builder --mac dmg`, `codesign --verify --deep --strict` no `.app`, executa com `--fumaca`). Artefatos enviados com retenção de 7 dias.

- [ ] **Step 5: Rodar no GitHub**

Run: `git push` e `gh run watch` (com `gh` em `C:\Program Files\GitHub CLI\gh.exe`)
Expected: os quatro jobs verdes; três instaladores nos artefatos.

- [ ] **Step 6: Commit**

```bash
git commit -am "Instaladores Windows e Mac no CI com fusíveis, assinatura ad hoc e teste de fumaça"
```

### Task 6: Projeto fictício

Modelo: Haiku 5.5, esforço medium (paralelo às Tarefas 2 a 5). O principal confere a lista de casos.

**Files:**
- Create: `tests/fixtures/projeto-ficticio/corpus_comentarios.csv`, `tests/fixtures/projeto-ficticio/mestre.jsonl`, `tests/fixtures/projeto-ficticio/transcricoes/L.md`, `tests/fixtures/projeto-ficticio/transcricoes/E.md`, `tests/fixtures/projeto-ficticio/mapa-dos-videos.json`, `scripts/gerar-video-teste.mjs`, `tests/fixtures/midia/teste-20s.mp4`, `tests/fixtures/projeto-ficticio/LEIA-ME.md`

**Interfaces:**
- Produces: projeto fictício com o mesmo formato dos arquivos reais (cabeçalhos do CSV: `video,id,tipo,autor,data,curtidas,respostas,parte,arquivo,n_palavras,exclusao,possivel_acao_coordenada,autores_mesmo_texto,amostra,texto`; chaves do `mestre.jsonl` como na Tarefa 7), 40 comentários (20 por vídeo), autores `ficticio_01`… (nunca `autor_\d{4}`).

- [ ] **Step 1: Escrever os 40 comentários cobrindo esta lista fechada**

emoji simples; bandeira; emoji com tom de pele; seletor de variação; texto começando com `=`, `@`, `+`, `-`; quebra de linha; texto de 9.700 caracteres; `<img src=x onerror=alert(1)>`; `javascript:alert(1)`; URL; resposta com pai; comentário excluído "sem palavras"; excluído "cumprimento sem conteudo"; código "SEM"; mesmo código duas vezes (literal e R17); citação com " ... "; citação que aparece duas vezes no texto; 16 momentos num só comentário; momento que não casa com segmento; registro sem `momento_video` nem `duvida` (formato do padrão-especialista, com `texto` e `rodada`); `atores_por_regra`; ironia a favor e contra; as três posições; `harmonizacao` e `extracheck` preenchidos.

- [ ] **Step 2: Transcrições fictícias** no formato real (cabeçalho, `## Transcrição`, linhas `[hh:mm:ss–hh:mm:ss] texto`, uma linha `⟦recuperado⟧`, uma linha com etiqueta `[inglês]`, seção `## Conferência 1` no fim).

- [ ] **Step 3: `scripts/gerar-video-teste.mjs`** gera `teste-20s.mp4` com ffmpeg (`testsrc` 640x360 + `sine`, H.264 baseline, AAC, `-movflags +faststart`, menos de 1 MB).

- [ ] **Step 4: Commit**

```bash
git add tests/fixtures scripts/gerar-video-teste.mjs
git commit -m "Projeto fictício de teste"
```

### Task 7: Leitura da origem e preparação da pasta de projeto, com paridade

Modelo: Sonnet 5.5, esforço high (paralelo às Tarefas 2 a 5, depois da 6). O principal confere os números.

**Files:**
- Create: `src/origem/tipos.ts`, `src/origem/texto.ts`, `src/origem/corpus.ts`, `src/origem/mestre.ts`, `src/origem/transcricao.ts`, `src/origem/momentos.ts`, `src/origem/manifesto.ts`, `src/origem/estatisticas.ts`, `scripts/preparar-projeto.ts`
- Test: `tests/unit/origem/*.test.ts`, `tests/paridade/origem.test.ts`

**Interfaces:**
- Consumes: formato da pasta de projeto e esquema do manifesto (Tarefa 1).
- Produces:
  - `lerCorpus(caminhoCsv: string): Comentario[]` (CSV com BOM, aspas, quebras de linha dentro de campo);
  - `lerMestre(caminhoJsonl: string): RegistroMestre[]` (validação zod tolerante: `momento_video` e `duvida` opcionais com padrão `[]` e `""`; `harmonizacao`, `extracheck`, `atores_por_regra`, `texto`, `rodada` opcionais);
  - `lerTranscricao(caminhoMd: string, video: 'L' | 'E'): Segmento[]` com `Segmento = { id: number; inicio: number; fim: number; texto: string; marcas: string[] }` (segundos; `marcas` guarda `recuperado`, `só na legenda`, etiquetas de língua);
  - `resolverMomentos(momentos: Momento[], segmentos: Segmento[]): { segmentoIds: number[]; casou: boolean }[]`;
  - `pontosDeCodigo(texto: string): string[]` e `localizarCitacao(texto: string, citacao: string): { inicio: number; fim: number }[]` (em pontos de código; citação com " ... " vira várias faixas);
  - `calcularManifesto(pastaOrigem: string): Manifesto`;
  - `estatisticas(registros: RegistroMestre[]): { comentarios: number; porVideo: Record<'L'|'E', number>; aplicacoes: number; paresDistintos: number; comR17: number; comDuvida: number; comMomento: number; seisOuMais: number }`;
  - `prepararProjeto(origem: { pesquisa: string }, destino: string): RelatorioPreparacao` (copia os arquivos de origem para `destino/origem/`, os vídeos para `destino/midia/`, grava `transcricao-L.json`, `transcricao-E.json`, `momentos-nao-casados.json` e `manifesto.json`).

- [ ] **Step 1: Testes de unidade com o projeto fictício (inclui Review Focus 1)**

```ts
test('bandeira é um ponto de código só', () => expect(pontosDeCodigo('a🇧🇷b')).toEqual(['a', '🇧🇷', 'b']));
test('tom de pele não parte', () => expect(pontosDeCodigo('👍🏽')).toHaveLength(1));
test('citação com reticências vira duas faixas', () => expect(localizarCitacao('x AAA y BBB z', 'AAA ... BBB')).toEqual([{ inicio: 2, fim: 5 }, { inicio: 8, fim: 11 }]));
test('citação depois de bandeira conta em pontos de código', () => expect(localizarCitacao('🇧🇷 viva', 'viva')).toEqual([{ inicio: 2, fim: 6 }]));
test('registro do padrão-especialista sem momento_video', () => expect(lerMestre(fixture('mestre.jsonl')).find(r => r.rodada)!.momento_video).toEqual([]));
test('transcrição: marcas e segundos', () => { const s = lerTranscricao(fixture('transcricoes/L.md'), 'L'); expect(s[0].inicio).toBe(0); expect(s.some(x => x.marcas.includes('recuperado'))).toBe(true); });
test('momento não casado é relatado', () => expect(resolverMomentos([{ tempo: '[00:28:32–00:28:44]', texto: 'x', base: 'retoma uma fala' }], segs).at(0)!.casou).toBe(false));
test('estatísticas do fictício', () => expect(estatisticas(lerMestre(fixture('mestre.jsonl'))).comentarios).toBe(38)); // 40 menos 2 excluídos
```

- [ ] **Step 2: Rodar e ver falhar; implementar; rodar e ver passar**

Run: `npx vitest run tests/unit/origem`
Expected: FAIL, depois PASS.

- [ ] **Step 3: Teste de paridade com os dados reais (local, pulado no CI)**

```ts
// tests/paridade/origem.test.ts — pula se !process.env.SISTEMICA_DADOS_REAIS
test('números iguais aos entregues ao especialista', () => {
  const e = estatisticas(lerMestre(path.join(R, 'analise/corpus/mestre.jsonl')));
  expect(e).toEqual({ comentarios: 4335, porVideo: { L: 2227, E: 2108 }, aplicacoes: 7937, paresDistintos: 7916, comR17: 216, comDuvida: 472, comMomento: 735, seisOuMais: 118 });
});
test('1.066 momentos, 2 não casam', () => { /* resolverMomentos em todos: 1064 casam; os 2 que não casam são E C2067 e E C2174 */ });
test('todas as 7.425 citações de fonte comentário são localizáveis', () => { /* 6.840 exatas + 585 por partes */ });
test('corpus: 4.590 comentários, 255 excluídos', () => { /* lerCorpus */ });
```

Run: `SISTEMICA_DADOS_REAIS="C:\Users\alexa\Desktop\Pesquisa Rafa" npx vitest run tests/paridade/origem.test.ts`
Expected: PASS

- [ ] **Step 4: `scripts/preparar-projeto.ts`** gera uma pasta de projeto real fora do repositório (`C:\Users\alexa\Desktop\Pesquisa Rafa\app\projeto-teste\`) e imprime o relatório (contagens, momentos não casados, SHA-256).

Run: `npx tsx scripts/preparar-projeto.ts --pesquisa "C:\Users\alexa\Desktop\Pesquisa Rafa" --destino "C:\Users\alexa\Desktop\Pesquisa Rafa\app\projeto-teste"`
Expected: relatório com 4.335 comentários e 2 momentos não casados; `manifesto.json` validado pelo esquema da Tarefa 1.

- [ ] **Step 5: Commit**

```bash
git add src/origem scripts/preparar-projeto.ts tests/unit/origem tests/paridade
git commit -m "Leitura da origem, transcrição, momentos, manifesto e preparação do projeto, com paridade"
```

### Task 8: Exportação xlsx reproduzindo a v1.4

Modelo: Sonnet 5.5, esforço medium (depois da Tarefa 7). O principal decide a biblioteca.

**Files:**
- Create: `src/exportar/xlsx.ts`, `docs/decisoes/xlsx.md`
- Test: `tests/unit/exportar/xlsx.test.ts`, `tests/paridade/xlsx.test.ts`

**Interfaces:**
- Consumes: `lerCorpus`, `lerMestre`, `estatisticas` (Tarefa 7).
- Produces: `exportarXlsx(registros: RegistroMestre[], corpus: Comentario[], destino: string, opcoes: { idProjeto: string; ultimoEvento: number }): Promise<void>` com as abas e colunas da v1.4 (Leia primeiro, Comentários, Códigos, Contagens com fórmulas, Livro de códigos, Excluídos), mais as colunas "Estado de revisão", "Comentário rápido" e "Anotações", e uma aba oculta `_sistemica` com `idProjeto` e `ultimoEvento` (A11).

- [ ] **Step 1: Decidir a biblioteca**

Comparar ExcelJS 4.4.0 com o pacote `xlsx` (SheetJS) da CDN oficial quanto a: célula de texto preservada sem apóstrofo, fórmulas `COUNTIFS` com nome de aba acentuado, estilos (Arial, cabeçalho, congelar, filtro automático), fluxo por partes para 250 mil células, vulnerabilidades conhecidas. Registrar em `docs/decisoes/xlsx.md`.

- [ ] **Step 2: Testes (inclui Review Focus 5)**

```ts
test('texto perigoso fica texto, idêntico', async () => {
  await exportarXlsx(regsFicticios, corpusFicticio, tmp('a.xlsx'), { idProjeto: 'p', ultimoEvento: 0 });
  const c = await celula(tmp('a.xlsx'), 'Comentários', idDe('=SOMA(A1)'), 'Texto original');
  expect(c.tipo).toBe('texto');
  expect(c.valor).toBe('=SOMA(A1)');
});
test('emoji, bandeira e quebra de linha sobrevivem', async () => { /* valor idêntico ao do corpus */ });
test('aba _sistemica oculta com idProjeto e ultimoEvento', async () => { /* estado 'hidden' e valores */ });
test('Contagens usa COUNTIFS sobre a aba Comentários', async () => { /* fórmula em D3 */ });
```

- [ ] **Step 3: Rodar e ver falhar; implementar; rodar e ver passar**

Run: `npx vitest run tests/unit/exportar`
Expected: FAIL, depois PASS.

- [ ] **Step 4: Paridade com a v1.4 (local)**

```ts
// compara, célula a célula, as abas Comentários (exceto as 3 colunas novas), Códigos, Livro de códigos e Excluídos
// com C:\Users\alexa\Desktop\contexto rafael\Analise dos comentarios - Laje e Eduardo - v1.4.xlsx
test('igual à v1.4', async () => expect(await diferencas(gerado, referencia)).toEqual([]));
```

Run: `SISTEMICA_DADOS_REAIS=... npx vitest run tests/paridade/xlsx.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/exportar docs/decisoes/xlsx.md tests/unit/exportar tests/paridade/xlsx.test.ts
git commit -m "Exportação xlsx igual à v1.4, com proteção de texto e marca de linha de base"
```

### Task 9: Relatório da Etapa 0

Modelo: principal (Opus 5.5), esforço medium.

**Files:**
- Create: `docs/etapa-0-relatorio.md`

- [ ] **Step 1: Escrever o relatório** com: decisões (motor SQLite, biblioteca xlsx, assinatura ad hoc), resultados dos testes de unidade, ponta a ponta, paridade e CI (links dos artefatos), o que não pôde ser provado sem Mac real (instruções curtas para quem tiver um Mac: baixar o dmg do artefato, abrir pelo caminho do macOS dele, rodar `--fumaca`), e as pendências para o pesquisador (C1, E5/S2, A13).

- [ ] **Step 2: Commit e push**

```bash
git add docs/etapa-0-relatorio.md
git commit -m "Relatório da Etapa 0"
git push
```
