# Sistemica, Etapa 2 (Revisão, Verificar, pontos de salvamento, backups e checagens ao abrir) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O pesquisador revisa só o que é duvidoso: a aba Revisão mostra os grupos de Verificar, a lista dos comentários desses grupos e a revisão rápida; as ampliações R10-H4 e R13-H3 se aprovam ou recusam em bloco; o trabalho fica protegido por pontos de salvamento com nome, backups automáticos conferidos e checagens ao abrir que ligam o modo só leitura quando algo não confere.

**Architecture:** Tudo o que muda dado continua passando por um lote do motor (`src/main/db/motor.ts`), agora com um compositor comum que serve a `lote.aplicar`, às respostas de Verificar e à restauração de ponto. Backups são cópias `VACUUM INTO` feitas numa thread à parte com conexão própria só de leitura, conferidas (`integrity_check` e SHA-256) antes de ganhar nome, com um arquivo `.json` ao lado que a listagem lê. A abertura do projeto passa por uma sequência fixa de checagens (trava, nuvem, versão, `quick_check`, cadeia de hash, SHA-256 da origem, vídeos) que decide entre abrir para escrita, abrir só em leitura ou oferecer a restauração guiada.

**Tech Stack:** o das Etapas 0 e 1 (Electron 45.5.0, electron-vite 6.0.0, React 19.3.1, TypeScript 7.0.2, Vitest 5.1.2, Playwright 1.65.1, zod 4.6.7, `node:sqlite`, @tanstack/react-virtual 3.14.28, yauzl 3.4.0, yazl 3.3.1). Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-11-26-sistemica-design.md` (seções 5.4, 7.4, 7.5 e 14; a 14 prevalece), `docs/contratos.md` (v1.6 depois da Tarefa 1; seções 1, 1.3, 3.3, 3.4, 3.5 e 4), tela de referência `C:\Users\alexa\Desktop\Pesquisa Rafa\app\telas-exemplo\4-revisao.png`. Estado de partida: `docs/etapa-1-relatorio.md` e `docs/decisoes/pendencias-etapa1.md`.

## Global Constraints

- Valem todas as restrições globais das Etapas 0 e 1 (versões exatas, `npm ci`, só o principal mexe em `package.json`, `src/main/`, `src/preload/`, configs e CI; nenhum dado real no repositório; pragmas; CSP; mensagens de commit em português com `Co-Authored-By`; subagentes não acrescentam dependências).
- `docs/contratos.md` v1.6 é a autoridade. Mudança de contrato só pelo principal, com nova versão.
- Uma ação do usuário = um lote = um passo de desfazer, inclusive responder a um grupo de Verificar (todas as operações do "não" num lote só) e "Salvar e próximo" da revisão rápida.
- Eventos nunca apagados nem editados; nada se apaga das tabelas de estado. Backups nunca são apagados antes de o novo passar na conferência; `antes-restauracao` nunca é apagado.
- O programa **não sugere revisar tudo**: a lista padrão da Revisão contém só os comentários de algum grupo de Verificar (desenho 7.4).
- Contam como revisados os estados `confiavel`, `nao_confiavel` e `analisado` (desenho 14, A13). Andamento = união dos grupos, sem contar duas vezes.
- Responder a uma pergunta ou ampliação vale no modo comum (desenho 7.10), mesmo quando as operações guardadas removem códigos. Adicionar ou remover código à mão continua exigindo o modo administrador (pendência C1).
- Restaurar ponto ou backup exige o modo administrador, exceto a restauração guiada de um banco danificado (contrato 3.5).
- Texto de comentário nunca vai para mensagem de erro, registro do console, nome de arquivo ou `diario/`.
- Interface em português; ícone "i" em cada parte nova; Voltar em cada tela; Laje e Eduardo por cor **e** rótulo.
- Nomes fixos (desenho 14, C2): aba **Revisão**; quadro de grupos **Verificar**; botão **Criar ponto de salvamento**.

## Review Focus

1. **Responder "não" a uma ampliação depois de o pesquisador já ter mexido num dos comentários** (removeu à mão o código R13-H3 de um comentário, ou mudou os atores de um comentário R10-H4): a operação daquele comentário é pulada e volta em `avisos` com o rótulo do comentário; as outras são aplicadas; trocar a resposta de volta para "sim" desfaz exatamente o que o "não" fez. Teste em `tests/unit/main/verificar.test.ts` (Tarefa 5).
2. **Abrir o projeto com o programa anterior ainda segurando o arquivo** (processo morto há poucos segundos no Windows, `database is locked`): a mensagem diz que o projeto ainda está sendo fechado e pede para tentar em alguns segundos, nunca "banco danificado". Teste em `tests/unit/main/checagens.test.ts` (Tarefa 3).
3. **Disco cheio ou pasta de cópias inacessível durante um backup**: o backup falha sem apagar nenhum backup antigo, sem deixar `.parcial`, e o trabalho continua; o aviso aparece uma vez. Teste em `tests/unit/main/backups.test.ts` (Tarefa 2).
4. **Restaurar um ponto antigo depois de várias ações, inclusive desfazer e refazer**: o estado fica igual ao do ponto, "reconstruir" continua dando igual, a pilha de desfazer fica vazia, e restaurar o ponto automático "antes de restaurar …" volta ao estado de antes. Teste em `tests/unit/main/pontos.test.ts` (Tarefa 4).
5. **Revisão rápida com o modo administrador desligado**: os códigos aparecem como etiquetas sem o "x" e sem "+ código", com o aviso do modo administrador; posição, estado e comentário da revisão gravam normalmente num lote só. Teste em `tests/e2e/revisao.spec.ts` (Tarefa 7).

## Decisões do pesquisador (28/11/2026)

- **Ampliações conferidas antes de ligar (A13).** Tudo é construído, mas "Aprovar todos" e "Recusar todos" de um grupo só ficam ligados quando o SHA-256 do JSON de `respostas` daquele grupo está na lista `RESPOSTAS_CONFERIDAS` de `src/main/db/conferidas.ts` (começa vazia; não é dado da pesquisa, só ids de grupo e hashes). O script `scripts/relatorio-respostas.ts` gera, fora do repositório, a planilha que o pesquisador confere, com o hash de cada grupo. Grupo não conferido mostra "Aguardando conferência do pesquisador" e o "i" explica.
- **R10-H4 com uma resposta só** para os 24 comentários (como no pacote).
- **"Comentário da revisão" vira anotação** (`anotacao.criar`, com autor e data).
- **"Aprovar todos (sim)" marca como Confiável** os membros do grupo cujo estado é `nao_revisado` (os outros são pulados com aviso, para não apagar uma decisão já tomada). As operações são compostas na hora da resposta (o `sim` guardado continua `[]`).

## Organização (com o extracheck do Fable de 28/11/2026)

| Tarefa | Modelo | Esforço | Ordem | Revisão |
|---|---|---|---|---|
| 1 Contratos v1.6 | principal (Opus 5.5) | high | primeiro | Opus em contexto novo, high, antes de liberar as outras |
| 2 Backups | Opus 5.5 | xhigh | depois de 1 | Opus em contexto novo, high, com os testes de morte |
| 3 Checagens ao abrir e restauração guiada | Opus 5.5 | high | depois de 2 | Opus em contexto novo, high |
| 5 Verificar no motor | Opus 5.5 | xhigh | depois de 3 | Opus em contexto novo, high |
| 4 Pontos de salvamento | Opus 5.5 | high | depois de 5 | Opus em contexto novo, high |
| 9 Pendências escolhidas da Etapa 1 | Step 1 Opus high; o resto Sonnet 5.5 medium | — | depois de 4 | Step 1 Opus; o resto portão automático |
| 6 Revisão: lista, grupos e respostas | Sonnet 5.5 | high | depois de 9 | Opus, medium |
| 7 Revisão rápida e fila da Ficha | Sonnet 5.5 | high | depois de 6 | Opus, medium, mais ponta a ponta |
| 8 Pontos, backups e avisos na interface | Sonnet 5.5 | high | com 6 e 7 | Opus, medium |
| 10 Ponta a ponta, dados reais, relatório e instalador | principal | high | por último | revisão final do ramo em contexto novo |

As Tarefas 2, 3, 5, 4 e 9 mexem em `ipc.ts`, `preload/*` e `aplicar.ts`: rodam uma depois da outra, no ramo `etapa-2` (árvore `D:\sistemica-tmp\etapa-2`), por subagentes Opus (exceção declarada à regra "só o principal mexe em `src/main/`"). As Tarefas 6, 7 e 8 são só interface e podem rodar em árvores próprias (`git worktree add D:\sistemica-tmp\etapa2-tN -b etapa2-tN etapa-2`), com `npm ci` (e `node node_modules/electron/install.js` se faltar o binário). Temporários em `D:\sistemica-tmp` (o C: enche). Fora desta etapa: Painel, gráficos e coluna lateral (Etapa 3); importar e exportar, Histórico completo (linha do tempo e filtros), Livro de códigos, Configurações completas (Etapa 4). As 9 perguntas de regra (`pergunta-1` a `pergunta-9`) continuam fora até o pesquisador conferir as operações (A13): a Revisão mostra o lugar delas com essa explicação.

---

### Task 1: Contratos v1.6

Modelo: principal, esforço high.

**Files:**
- Modify: `docs/contratos.md`

**Interfaces:**
- Produces: as definições que as Tarefas 2 a 10 seguem.

- [ ] **Step 1: Acrescentar ao contrato, como v1.6** (sem mudar o banco):
  1. **Seção 1, `instalacao.json`** na pasta do projeto: `{ formato: 1, videos: Record<'L'|'E', { bytes: number; mtimeMs: number } | null> }`, gravado ao fim da instalação (provisória + rename). Projeto instalado antes da v1.6 (sem o arquivo): na primeira abertura, o programa grava o arquivo com o tamanho e a data atuais dos vídeos cujo tamanho confere com o manifesto.
  2. **Seção 1, trava** `projeto.trava`: `{ formato: 1, pid: number, maquina: string, criadaEm: string, renovadaEm: string }` (ISO). Renovada a cada 30 s e ao voltar de suspensão (`powerMonitor` `resume`). Velha quando `renovadaEm` passou de 2 min, ou quando a máquina é esta e o `pid` não existe mais. Trava viva de outra máquina ou de outro processo desta máquina: abre só em leitura, motivo "O projeto está aberto em outra janela do Sistemica ou em outro computador." Apagada ao fechar o projeto.
  3. **Seção 1, ordem das checagens ao abrir** (a primeira que decide encerra): (a) manifesto (como hoje); (b) pasta em nuvem → só leitura; (c) trava: trava desta máquina com pid vivo diferente do nosso → `{ erro: 'em-uso' }` ("O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos."; o programa tem instância única, então esse pid é quase sempre o processo anterior morrendo; pid reutilizado deixa a mensagem por até 2 min, aceito e documentado); trava viva de outra máquina → só leitura; (d) banco que não abre: `SQLITE_BUSY`/`database is locked` → `em-uso`; `SQLITE_CANTOPEN`, `SQLITE_IOERR`, `EACCES`, `EPERM`, `EBUSY` → `{ erro: 'sem-acesso' }` ("Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo."); só `SQLITE_CORRUPT`, `SQLITE_NOTADB` e `quick_check` diferente de `ok` dão `banco-danificado`; (e) `user_version` maior que 1 → `{ erro: 'versao-nova' }`; (f) `PRAGMA quick_check` diferente de `ok` → `{ erro: 'banco-danificado', backups }`; (g) cadeia de hash (`n` contíguo, `hash_anterior` igual ao `hash` do anterior, `hash` recalculado igual) quebrada → só leitura, motivo "O registro de mudanças não confere.", com `backups`; (h) SHA-256 de algum arquivo de `origem/` diferente do manifesto → só leitura; (i) vídeos: tamanho diferente → indisponível; tamanho igual e data diferente de `instalacao.json` → disponível enquanto o SHA-256 é conferido em segundo plano (confere: atualiza a data em `instalacao.json`; não confere: desliga o vídeo e avisa). `banco-ausente` com backups na pasta também oferece a restauração guiada. Só leitura nunca grava nada na pasta (nem trava, nem `instalacao.json`, nem backup de abertura).
  4. **Seção 3.4, restaurar ponto**: antes de restaurar ponto ou backup, a interface descarrega as edições pendentes (o mesmo mecanismo de `app.antesDeFechar`). O lote dos inversos tem `desfazivel = 0` (não entra na pilha); cada inverso passa pela conferência da seção 3.3 e conflito recusa tudo (mensagem "Não foi possível restaurar: o registro não confere com o estado. Use Reconstruir."). O ponto automático tem nome `antes de restaurar <nome>`.
  5. **Seção 3.5, backups**: arquivo `backups/<AAAAMMDD-HHMMSS>-e<n>-<motivo>.sqlite` (hora local) com `<mesmo nome>.json` ao lado: `{ formato: 1, id, criadoEm, evento: number, motivo, bytes, sha256, protegido: boolean }`. `id` = nome sem extensão (`^\d{8}-\d{6}-e\d+-[a-z-]+(-\d+)?$`, `-<k>` quando repete no mesmo segundo). `.json` cujo `id` difere do nome é ignorado. A cópia sai da **conexão de escrita** (`VACUUM INTO ?`, como diz a seção 2; nenhum lote pode estar no meio, porque é a mesma thread); `integrity_check` e SHA-256 da cópia rodam numa thread à parte. Periódico: a cada 30 min, só se houve lote desde o último backup. Abertura: logo depois de abrir para escrita. Espelho: cópia do `.sqlite` e do `.json` para `<pastaCopias>/<idProjeto>/`, com a mesma rotação; falha no espelho não invalida o backup e vira aviso. Rotação depois de cada backup conferido: mantém os 20 mais recentes, o mais recente de cada dia dos últimos 30 dias e todo protegido; só apaga nomes que casam com a regex do `id`; `antes-restauracao` e `danificado` são protegidos pelo nome (não só pelo `.json`). Espaço livre exigido antes: 2× o tamanho do banco. Ao abrir para escrita, o programa apaga `*.parcial` e `*.restaurando` que sobraram e recria o `.json` de um `.sqlite` órfão que passe na conferência. Fechar o projeto, restaurar e sair esperam o backup em andamento terminar (`parar()` devolve promessa); todo rename e remoção no Windows tem novas tentativas (5 vezes, 200 ms) em `EPERM`/`EBUSY`.
  6. **Seção 3.5, restaurar backup**: com o projeto fechado e o backup em andamento terminado; backup `antes-restauracao` (protegido) do banco atual; se o banco atual não abre, copia o arquivo como `<data>-e0-danificado.sqlite` protegido, sem conferência; **o `projeto.sqlite-journal` que existir vai junto com essa cópia** (nunca fica ao lado do banco restaurado, senão o SQLite o aplicaria ao banco novo); confere o SHA-256 do escolhido; copia para `projeto.sqlite.restaurando`, `fsync`, renomeia por cima; acrescenta uma linha em `diario/restauracoes.log` (`<ISO>\t<autor>\t<id do backup>\t<id do antes-restauracao>`); reabre pela sequência de checagens; zera a pilha.
  7. **Seção 2.4, preferência nova** `pastaCopias: string | null` (padrão `null`), escolhida só pelo diálogo do principal (`backup.escolherPasta`); nunca aceita por `preferencias.mudar`. Na primeira abertura de um projeto para escrita sem `pastaCopias`, a interface oferece escolher a pasta ("Escolher pasta" / "Agora não"; "Agora não" não pergunta de novo nesta sessão).
  8. **Seção 3.2, `verificar.responder`** (corrige a 1.3): a resposta nova grava num só lote (a) os inversos dos eventos de dados do **lote da resposta vigente**, que é o lote mais recente sem `desfaz_lote` e sem `ponto.restaurar` cujo evento `verificar.responder` daquele grupo tem `depois` igual a `resposta_atual`; o evento `verificar.responder` desse lote não entra nos inversos; (b) um só evento `verificar.responder` com `antes` = resposta vigente e `depois` = nova; (c) as operações da resposta nova. Se `resposta_atual` não vem de nenhum lote assim (por exemplo, voltou por restauração de ponto), (a) fica vazio. Aplicação: frente `grupo_verificar.resposta_atual = depois` (`'sim'`, `'nao'` ou `NULL`), inverso `= antes`. O `sim` das ampliações é composto na hora: `estado.mudar` para `confiavel` dos membros com estado `nao_revisado`. Responder só é aceito para grupo com `respostas` cujo SHA-256 está em `RESPOSTAS_CONFERIDAS` (`'Este grupo aguarda a conferência do pesquisador.'`).
  8a. **Seção 2.3 (corrige)**: `grupo_verificar.resposta_atual` vem de eventos; "Reconstruir" copia `grupo_verificar` com `resposta_atual = NULL` e compara a coluna depois de aplicar os eventos. **Lista de atores de origem** de um alvo (para pular `atores.mudar` de comentário mexido à mão): o `antes` do primeiro evento `atores.mudar` daquele alvo (índice `evento_alvo`), ou a lista atual se não houver nenhum.
  9. **Seção 4, canais novos ou mudados**:
     - `projeto.abrir` → `RespostaAbrirProjeto = { somenteLeitura, motivo?, videoDisponivel, backups?: BackupInfo[] } | { erro: 'banco-danificado' | 'banco-ausente'; backups: BackupInfo[] } | { erro: 'em-uso' | 'sem-acesso' | 'versao-nova' }`.
     - `projeto.restaurarGuiado` `{ idProjeto, idBackup }` → `RespostaAbrirProjeto | { erro: 'recusado'; detalhe: string }` (comum; só aceito quando a última abertura daquele projeto nesta sessão deu `banco-danificado`, `banco-ausente` ou cadeia quebrada; fecha antes o projeto aberto em leitura).
     - `ponto.criar` `{ nome }` (1 a 120 caracteres depois de `trim`) → `{ id } | Recusa`; `ponto.listar` → `PontoInfo[]`; `ponto.restaurar` `{ id }` → `ResultadoLote | Recusa` (admin).
     - `backup.criar` → `{ ok: true; id } | { erro: string }` (motivo `manual`); `backup.listar` → `BackupInfo[]`; `backup.restaurar` `{ id }` → `RespostaAbrirProjeto | Recusa` (admin; a interface recarrega tudo); `backup.exportar` `{ id }` (diálogo) → `{ ok: true } | { erro: string }`; `backup.escolherPasta` (diálogo) → `{ pasta: string } | { erro: 'cancelado' }`; evento do principal `backup.aviso` (`string`, uma vez por motivo e sessão, sem texto de comentário). Ids de backup validados pela regex e resolvidos contra `listarBackups`, nunca concatenados em caminho.
     - `verificar.grupos` → `GrupoResumo[]`; `verificar.membros` `{ grupo }` → `Alvo[]`; `verificar.responder` `{ grupo, resposta: 'sim' | 'nao' | null }` → `ResultadoLote | Recusa` (comum).
     - `revisao.revisadosHoje` → `number` (comentários distintos cujo último `estado.mudar` de hoje, no fuso local, levou a um estado revisado).
  10. **Tipos compartilhados** novos em `src/compartilhado/tipos.ts` (Tarefa 2 os cria): `BackupInfo = { id: string; criadoEm: string; evento: number; motivo: MotivoBackup; bytes: number; protegido: boolean }`, `MotivoBackup = 'abertura' | 'periodico' | 'antes-importacao' | 'antes-esquema' | 'antes-restauracao' | 'manual' | 'danificado'`, `PontoInfo = { id: number; nome: string; evento: number; autor: string; criadoEm: string; automatico: boolean }`, `GrupoResumo = { id: string; titulo: string; explicacao: string; membros: number; temResposta: boolean; conferido: boolean; respostaAtual: 'sim' | 'nao' | null; operacoesNao: number }`, `RespostaAbrirProjeto` (acima; sai de `src/preload/api.d.ts` para `tipos.ts`).
  11. **Seção 1.3**: a lista de grupos conferidos (`RESPOSTAS_CONFERIDAS`, SHA-256 do JSON de `respostas` como guardado em `grupo_verificar.respostas`) e o relatório `scripts/relatorio-respostas.ts` (planilha fora do repositório).
  12. **Seção 3.1**: matar o processo no meio de um backup, de uma restauração de backup ou de `restaurarPonto` deixa o projeto abrível e igual ao de antes ou ao de depois (testes nas Tarefas 2 e 4).

- [ ] **Step 2: Revisão do diff do contrato** por um Opus em contexto novo (esforço high), com o desenho e este plano; corrigir o que ele apontar antes de liberar a Tarefa 2.

- [ ] **Step 3: Commit** `Contratos v1.6: backups, checagens ao abrir, trava, pontos e canais da Etapa 2`.

### Task 2: Backups

Modelo: principal, esforço high. Revisão: Opus em contexto novo, high.

**Files:**
- Create: `src/main/backup/backups.ts`, `src/main/backup/trabalhador-backup.ts`, `src/main/backup/agenda.ts`
- Modify: `src/compartilhado/tipos.ts`, `src/main/preferencias.ts` (`pastaCopias`), `src/main/ipc.ts`, `src/preload/index.ts`, `src/preload/api.d.ts`, `electron.vite.config.ts` (entrada do trabalhador, como `criar-trabalhador.ts`)
- Test: `tests/unit/main/backups.test.ts`, `tests/unit/main/agenda-backup.test.ts`

**Interfaces:**
- Consumes: `abrirBanco`, `backupPara`, `sincronizarArquivo`, `sincronizarPasta` (`src/main/db/abrir.ts`); padrão de thread de `src/main/db/criar-em-trabalhador.ts`.
- Produces (`backups.ts`):
  - `criarBackup(banco: Banco, pastaProjeto: string, motivo: MotivoBackup, opcoes?: { pastaCopias?: string | null; idProjeto?: string; agora?: Date; espacoLivre?: (pasta: string) => number }): Promise<{ info: BackupInfo; avisoEspelho?: string }>` — `VACUUM INTO` da conexão de escrita para `.parcial`, `integrity_check` e SHA-256 numa thread (`trabalhador-backup.ts`, conexão só de leitura na cópia), rename com novas tentativas, `.json`, espelho, rotação (do local e do espelho). Lança `ErroBackup` com `codigo: 'espaco' | 'conferencia' | 'disco'`.
  - `copiarBancoFechado(pastaProjeto: string, motivo: 'antes-restauracao' | 'danificado'): Promise<BackupInfo>` — para a restauração, com o projeto fechado (abre só leitura e faz `VACUUM INTO`; se não abre, cópia crua protegida com o `-journal` junto).
  - `listarBackups(pastaProjeto: string): BackupInfo[]` (mais recentes primeiro; ignora `.json` fora do esquema ou com `id` diferente do nome).
  - `limparSobras(pastaProjeto: string): void` (apaga `*.parcial` e `*.restaurando`; recria o `.json` de `.sqlite` órfão que passe na conferência).
  - `restaurarBackup(pastaProjeto: string, id: string, autor: string): Promise<{ antes: BackupInfo }>` — com o projeto fechado; sequência do contrato 3.5.
  - `exportarBackup(pastaProjeto: string, id: string, destino: string): void`.
  - `rotacionar(infos: BackupInfo[], agora: Date): string[]` (ids a apagar; função pura; nunca protegidos, nunca o mais recente).
  - `renomearComTentativas(de: string, para: string): void` e `removerComTentativas(caminho: string): void` (5 tentativas, 200 ms, em `EPERM`/`EBUSY`), usados também pela instalação e pela restauração.
  - `class ErroBackup extends Error { codigo }`.
- Produces (`agenda.ts`): `class AgendaBackup { constructor(o: { intervaloMs?: number /* 30 min */; fazer: (motivo: MotivoBackup) => Promise<void>; houveLoteDesde: () => boolean }); iniciar(): void; parar(): Promise<void> /* espera o backup em andamento */; aoAvisar(fn: (msg: string) => void): void }`.

- [ ] **Step 1: Testes de `rotacionar`** (puros, datas fixas): com 45 backups de hora em hora em 3 dias, mantém os 20 mais recentes mais o mais recente de cada dia; um `protegido` de 60 dias atrás nunca sai; nunca devolve o id mais recente.
- [ ] **Step 2: Testes de `criarBackup` e `listarBackups`** com o banco do projeto fictício (como em `tests/unit/main/criar-banco.test.ts`): o arquivo e o `.json` aparecem com `evento` = último `n` e `sha256` igual ao do arquivo; `integrity_check` ok na cópia; dois backups no mesmo segundo recebem ids distintos; com `pastaCopias` gravável o espelho tem os dois arquivos; com `pastaCopias` inexistente o backup vale e `avisoEspelho` vem preenchido; com espaço insuficiente (injetar `espacoLivre: () => 0` nas opções de teste) lança `ErroBackup` `espaco`, nenhum backup antigo some e não sobra `.parcial` (Review Focus 3).
- [ ] **Step 3: Teste de `restaurarBackup`**: depois de um backup, aplicar um lote e restaurar; o banco volta ao evento do backup, existe um `antes-restauracao` protegido com o lote novo, `diario/restauracoes.log` ganhou uma linha sem texto de comentário; backup com SHA-256 adulterado é recusado sem tocar `projeto.sqlite`; **com um `projeto.sqlite-journal` plantado** ao lado do banco, a restauração leva o diário junto com a cópia `danificado`/`antes-restauracao` e o banco restaurado abre igual ao backup (`quick_check` ok e mesmo último evento).
- [ ] **Step 4: Testes de sobras e de morte** (processo filho com `node` + `tsx`, como o teste de morte da Etapa 1): matar entre a cópia e o rename do backup → ao abrir de novo, nenhum `.parcial`, nenhum backup antigo a menos; matar no meio da restauração (depois do `.restaurando`, antes do rename) → o projeto abre com o banco de antes ou com o restaurado, nunca misturado, e `limparSobras` apaga o `.restaurando`; `.sqlite` órfão sem `.json` ganha o `.json`.
- [ ] **Step 5: Teste da agenda** com relógio falso (`vi.useFakeTimers()`): sem lote novo, nenhum backup periódico; com lote, um backup a cada 30 min; falha do `fazer` avisa uma vez por motivo; `parar()` resolve só depois que o backup em andamento termina.
- [ ] **Step 6: Rodar e ver falhar; implementar; rodar e ver passar** (`npx vitest run tests/unit/main/backups.test.ts tests/unit/main/agenda-backup.test.ts`).
- [ ] **Step 7: Canais** `backup.criar`, `backup.listar`, `backup.restaurar` (admin; para a agenda e espera, fecha o projeto, restaura e reabre; até a Tarefa 3, reabre com `abrirProjeto`), `backup.exportar`, `backup.escolherPasta`, evento `backup.aviso`; preferência `pastaCopias` no esquema zod (padrão `null`, recusada por `preferencias.mudar` com teste em `tests/e2e/ipc.spec.ts`, só gravada por `backup.escolherPasta`). A agenda começa quando um projeto abre para escrita (`limparSobras` e depois backup `abertura`) e para (esperando) quando ele fecha; `will-quit` adia a saída até `parar()` resolver (no máximo 10 s).
- [ ] **Step 8: Medir** o `VACUUM INTO` do banco real (tamanho do `projeto.sqlite` instalado) e registrar em `docs/decisoes/revisao-etapa2.md`; se passar de 500 ms, registrar como limitação para a Tarefa 10 decidir.
- [ ] **Step 9: `npm run tipos` e `npx vitest run`** sem falhas.
- [ ] **Step 10: Commit** `Backups conferidos, rotação, espelho e restauração`.

### Task 3: Checagens ao abrir e restauração guiada

Modelo: principal, esforço high. Revisão: Opus em contexto novo, high (junto com a Tarefa 2).

**Files:**
- Create: `src/main/projeto/checagens.ts`, `src/main/projeto/trava.ts`, `src/main/projeto/nuvem.ts`
- Modify: `src/main/projeto/projetos.ts`, `src/main/projeto/pacote.ts` (grava `instalacao.json`), `src/main/db/abrir.ts` (`busy_timeout` antes de `journal_mode`), `src/main/ipc.ts`, `src/main/index.ts` (`powerMonitor` `resume` renova a trava), `src/preload/*`
- Test: `tests/unit/main/checagens.test.ts`, `tests/unit/main/trava.test.ts`, `tests/unit/main/nuvem.test.ts`

**Interfaces:**
- Consumes: `listarBackups`, `restaurarBackup` (Tarefa 2); `hashEvento`, `HASH_INICIAL` (`eventos.ts`); `Manifesto`.
- Produces:
  - `trava.ts`: `adquirirTrava(pasta: string, agora?: Date): { ok: true; renovar(): void; soltar(): void } | { ok: false; motivo: string }`; `travaVelha(t: Trava, agora: Date, pidVivo: (pid: number) => boolean, maquina: string): boolean`.
  - `nuvem.ts`: `pastaEmNuvem(caminho: string, plataforma?: NodeJS.Platform): boolean` (pelo caminho: segmentos `OneDrive`, `Google Drive`, `GoogleDrive`, `My Drive`, `Meu Drive`, `iCloud Drive`, `Mobile Documents`, `Dropbox`, `CloudStorage`, sem diferenciar maiúsculas; no Windows também o atributo de arquivo de nuvem via `fs.statSync` não está disponível, então só o caminho, registrado como limitação).
  - `checagens.ts`: `conferirCadeia(banco: Banco): { ok: true } | { ok: false; evento: number }` (`n` contíguo, `hash_anterior`, `hash` recalculado com o lote); `conferirOrigem(pasta: string, m: Manifesto): string[]` (arquivos divergentes); `conferirVideos(pasta: string, m: Manifesto, o: { escrever: boolean }): { disponivel: Record<VideoId, boolean>; conferirDepois: VideoId[] }` (lê `instalacao.json`; cria só com `escrever`); `conferirVideoEmSegundoPlano(pasta: string, m: Manifesto, v: VideoId): Promise<boolean>`; `classificarErroAbertura(e: unknown): 'em-uso' | 'sem-acesso' | 'banco-danificado'`.
  - `projetos.ts`: `abrirProjeto(raiz: string, idProjeto: string): ProjetoAberto | { erro: 'manifesto-invalido'; detalhe: string } | { erro: 'em-uso' | 'sem-acesso' | 'versao-nova' } | { erro: 'banco-danificado' | 'banco-ausente'; backups: BackupInfo[] }`; `ProjetoAberto` ganha `trava: { renovar(): void; soltar(): void } | null` e `backups?: BackupInfo[]` quando só leitura por cadeia quebrada.

- [ ] **Step 1: Testes de `travaVelha` e `adquirirTrava`**: trava de outro pid vivo desta máquina → `em-uso`; pid morto desta máquina é velha; outra máquina com `renovadaEm` de 3 min atrás é velha, de 1 min não (só leitura); `soltar` apaga o arquivo; trava ilegível (JSON quebrado) conta como velha.
- [ ] **Step 2: Testes de `pastaEmNuvem`**: `C:\Users\a\OneDrive\x` e `/Users/a/Library/CloudStorage/GoogleDrive-a/x` sim; `C:\Users\a\AppData\Local\Sistemica\projetos\x` não.
- [ ] **Step 3: Testes de `abrirProjeto`** com o projeto fictício instalado numa pasta temporária: trava com o pid de um processo filho vivo (`process.execPath -e "setTimeout(()=>{},60000)"`) → `{ erro: 'em-uso' }` (Review Focus 2); banco aberto por outra conexão com `BEGIN EXCLUSIVE` e sem trava → `em-uso` em menos de 6 s; `classificarErroAbertura` com erros de `code` `SQLITE_CANTOPEN`, `EACCES` e `EBUSY` → `sem-acesso`, `SQLITE_CORRUPT` e `SQLITE_NOTADB` → `banco-danificado`; `PRAGMA user_version = 2` → `versao-nova`; um `evento.hash` alterado por fora → `somenteLeitura` com o motivo da cadeia e `backups`; um byte mudado em `origem/codigos.json` → `somenteLeitura`; vídeo com tamanho diferente → indisponível; vídeo com só a data mudada (`utimesSync`) → disponível e conferido em segundo plano, com `instalacao.json` atualizado; projeto sem `instalacao.json` → arquivo criado ao abrir para escrita e **não** criado em só leitura (nada novo na pasta); arquivo do banco truncado pela metade → `banco-danificado` com a lista de backups; banco apagado com backups na pasta → `banco-ausente` com a lista.
- [ ] **Step 4: Rodar e ver falhar; implementar; rodar e ver passar.**
- [ ] **Step 5: IPC**: `projeto.abrir` com as respostas novas; `projeto.restaurarGuiado` aceito só para o `idProjeto` cuja última abertura nesta sessão deu `banco-danificado`, `banco-ausente` ou cadeia quebrada, fecha o projeto aberto em leitura, chama `restaurarBackup` e reabre; canais que gravam recusam com o motivo quando `somenteLeitura`. Renovação da trava a cada 30 s com `setInterval` e no `resume`. `backup.restaurar` passa a reabrir por esta sequência.
- [ ] **Step 6: `npm run tipos`, `npx vitest run`** sem falhas.
- [ ] **Step 7: Commit** `Checagens ao abrir, trava de pasta, só leitura e restauração guiada`.

### Task 4: Pontos de salvamento

Modelo: Opus 5.5, esforço high, **depois da Tarefa 5**. Revisão: Opus em contexto novo, high.

**Files:**
- Create: `src/main/db/pontos.ts`
- Modify: `src/main/ipc.ts`, `src/preload/*`
- Test: `tests/unit/main/pontos.test.ts`

**Interfaces:**
- Consumes: `gravarLote`, `aplicarEvento`, `conferirAlvo`, `Contexto`, `Pilha.zerar()`.
- Produces: `criarPonto(banco: Banco, nome: string, ctx: Contexto, automatico?: boolean): { id: number; lote: number }`; `listarPontos(banco: Banco): PontoInfo[]` (mais recentes primeiro); `restaurarPonto(banco: Banco, id: number, ctx: Contexto): { lote: number; alvos: Alvo[]; pontoAutomatico: number }` (lança `ErroOperacao` com a mensagem do contrato em conflito).

- [ ] **Step 1: Testes**: `criarPonto` grava `ponto_salvamento` com `evento` = último `n` antes do `ponto.criar` e um lote `desfazivel = 0` com um evento de registro; nome vazio ou com mais de 120 caracteres é recusado; `restaurarPonto` depois de três lotes, um desfazer e um refazer deixa `comentario_estado`, `aplicacao`, `ator_comentario` e `anotacao` iguais a uma cópia feita no momento do ponto, cria antes o ponto automático `antes de restaurar <nome>`, grava um lote `desfazivel = 0` com os inversos e o `ponto.restaurar`, e `conferirReconstrucao` continua `igual`; restaurar o ponto automático volta ao estado anterior à restauração (Review Focus 4); restaurar um ponto sem eventos de dados depois dele grava só os eventos de registro; **atravessando Verificar**: responder "não" (grupo conferido no teste) → ponto → responder "sim" → restaurar o ponto → `resposta_atual` é `'nao'` e os códigos estão como depois do "não" → responder "sim" de novo inverte só os eventos do lote do "não" original (contrato 3.2, item 8) e a reconstrução continua igual.
- [ ] **Step 2: Teste de morte**: matar o processo no meio de `restaurarPonto` de 500 eventos → ao abrir, ou nada da restauração aparece, ou tudo; `integrity_check` ok e reconstrução igual.
- [ ] **Step 3: Rodar e ver falhar; implementar; rodar e ver passar.**
- [ ] **Step 4: IPC** `ponto.criar` (comum, recusa em só leitura e sem nome), `ponto.listar`, `ponto.restaurar` (admin; zera a pilha da sessão).
- [ ] **Step 5: Commit** `Pontos de salvamento com restauração por eventos compensatórios`.

### Task 5: Verificar no motor

Modelo: Opus 5.5, esforço xhigh. Revisão: Opus em contexto novo, high.

**Files:**
- Create: `src/main/db/verificar.ts`, `src/main/db/conferidas.ts`, `scripts/relatorio-respostas.ts`
- Modify: `src/main/db/motor.ts` (compositor comum), `src/main/db/aplicar.ts` (`verificar.responder` em `aplicarEvento` **e** em `estadoAtual`/`conferirAlvo`), `src/main/db/reconstruir.ts` (copia `grupo_verificar` com `resposta_atual = NULL` e compara a coluna), `src/main/db/consultas.ts` (`revisadosHoje`), `src/main/ipc.ts`, `src/preload/*`
- Test: `tests/unit/main/verificar.test.ts`, `tests/paridade/verificar.test.ts`

**Interfaces:**
- Consumes: a regra do SEM (`motor.ts`); `GrupoVerificar` e `Operacao` de `src/origem/grupos.ts` (as respostas guardadas em `grupo_verificar.respostas`, JSON).
- Produces:
  - `motor.ts`: `comporLote(banco: Banco, entrada: { descricao: string; operacoes: Operacao[] }, ctx: Contexto, opcoes: { admin: 'exigir' | 'dispensar'; antes?: (emitir: Emissor) => void; pularForaDaOrigem?: boolean }): { lote: number; avisos: string[]; alvos: Alvo[] }`, com `type Emissor = (tipo: string, alvo: string, antes: unknown, depois: unknown) => void`. **Recebe operações já validadas e aceita lista vazia** (o `sim` guardado é `[]`); o parse de `EntradaLoteZ` fica só em `aplicarLote`, que vira `parse` + `comporLote(..., { admin: 'exigir' })` sem mudar o comportamento (todos os testes da Etapa 1 passam sem mudança). Eventos emitidos por `antes` contam para "lote vazio" (um lote só com o `verificar.responder` é gravado). Com `pularForaDaOrigem`, `codigo.remover` só se aplica se a aplicação está ativa com o mesmo id, e `atores.mudar` só se a lista atual é igual à lista de origem (contrato 2.3, item 8a); `estado.mudar` do `sim` só se o estado atual é `nao_revisado`; senão a operação é pulada com o aviso `<Laje|Eduardo> <id>: mudou depois da preparação; não foi alterado` (ou `já tinha sido revisado; o estado ficou como estava`).
  - `verificar.ts`: `resumoGrupos(banco: Banco): GrupoResumo[]` (na ordem de `grupo_verificar.rowid`); `membrosDoGrupo(banco: Banco, grupo: string): Alvo[]`; `loteDaRespostaVigente(banco: Banco, grupo: string): number | null` (contrato 3.2, item 8); `responderGrupo(banco: Banco, grupo: string, resposta: 'sim' | 'nao' | null, ctx: Contexto, conferidas?: ReadonlyMap<string, string>): { lote: number; avisos: string[]; alvos: Alvo[] }`.
  - `conferidas.ts`: `RESPOSTAS_CONFERIDAS: ReadonlyMap<string /* grupo */, string /* sha256 do JSON de respostas como guardado */>` (vazia); `respostasConferidas(grupo: string, json: string, lista?: ReadonlyMap<string, string>): boolean`.
  - `scripts/relatorio-respostas.ts <pasta do projeto instalado> <saida.xlsx>`: uma aba por grupo com respostas (vídeo, ID, operação legível: "remover <código> (regra R13-H3, citação …)" ou "atores: antes → depois"), e uma aba "Conferência" com o SHA-256 de cada grupo. A saída tem de ficar fora do repositório (o script recusa caminho dentro dele).
  - `consultas.ts`: `revisadosHoje(banco: Banco, agora: Date): number`.

- [ ] **Step 1: Registrar as decisões** em `docs/decisoes/revisao-etapa2.md` (criar no formato de `revisao-etapa1.md`): lista de atores de origem pelo primeiro evento (contrato 2.3); lote da resposta vigente (3.2, item 8); conferência por SHA-256 (decisão do pesquisador); `sim` marca Confiável só os `nao_revisado`.
- [ ] **Step 2: Testes** (`tests/unit/main/verificar.test.ts`, projeto fictício com grupos `r10-h4` e `r13-h3` de respostas conhecidas; a lista de conferidas é passada no teste):

```ts
test('grupo não conferido recusa responder', () => { /* ErroOperacao 'Este grupo aguarda a conferência do pesquisador.' */ });
test('responder "nao" aplica as operações guardadas num lote só, no modo comum', () => { /* ctx.admin false; lote desfazivel 1; evento verificar.responder antes null depois "nao"; aplicações R13-H3 com ativa 0 */ });
test('responder "sim" marca Confiável só os nao_revisado', () => { /* um membro já 'analisar' fica 'analisar' e volta em avisos */ });
test('comentário que perde o último código ganha SEM no mesmo lote', () => { /* regra do SEM vale nas respostas */ });
test('operação de comentário mexido à mão é pulada e volta em avisos', () => { /* remover à mão (admin) uma aplicação R13-H3; responder "nao": aviso com "Laje C0007", as outras aplicadas (Review Focus 1) */ });
test('atores mexidos à mão: atores.mudar pulado', () => { /* atores.mudar manual antes; responder "nao" em r10-h4 pula esse alvo */ });
test('trocar "nao" por "sim" desfaz o "nao" num lote só', () => { /* códigos como antes do "nao"; resposta_atual "sim"; membros nao_revisado agora confiavel */ });
test('responder null limpa a resposta e desfaz as operações', () => {});
test('responder o mesmo valor é pulado com aviso e lote 0', () => {});
test('grupo sem respostas recusa responder', () => { /* ErroOperacao 'Este grupo não tem resposta em bloco.' */ });
test('desfazer a resposta volta tudo, inclusive resposta_atual', () => {});
test('reconstruir continua igual depois de responder e trocar a resposta', () => {});
test('resumoGrupos conta membros e operacoesNao', () => {});
test('revisadosHoje conta comentários distintos cujo último estado de hoje é revisado', () => { /* confiavel e depois analisar no mesmo dia não conta */ });
```

- [ ] **Step 3: Rodar e ver falhar; implementar `comporLote`, `verificar.responder` em `aplicar.ts`, `verificar.ts`, `conferidas.ts` e `revisadosHoje`; rodar e ver passar**, junto com toda a suíte da Etapa 1 (`npx vitest run`).
- [ ] **Step 4: Paridade** (`tests/paridade/verificar.test.ts`, pula sem `SISTEMICA_DADOS_REAIS`): com os dados reais, `resumoGrupos` dá os membros do contrato 1.3 (472, 24, 47, 73, 216, 222, 128, 159, 391, 118, 147); com `r13-h3` conferido no teste, responder "não" e depois `null` deixa o banco igual ao inicial (seis tabelas) e reconstrução igual.
- [ ] **Step 5: Script do relatório** e uma rodada nele com o projeto real instalado, saída em `C:\Users\alexa\Desktop\Pesquisa Rafa\app\conferencia-respostas.xlsx` (fora do repositório) para o pesquisador conferir.
- [ ] **Step 6: Gancho de teste** `SISTEMICA_CONFERIDAS` (`grupo=sha256,grupo=sha256` ou `*` para "todos os do pacote"), só com `SISTEMICA_TESTE=1` e fora do instalador; registrado no contrato 4.1.
- [ ] **Step 6b: IPC** `verificar.grupos`, `verificar.membros`, `verificar.responder` (canal de gravação; entra na pilha como um passo), `revisao.revisadosHoje`.
- [ ] **Step 7: Commit** `Verificar: respostas em bloco, compositor comum de lotes e contagem de revisados`.

### Task 6: Revisão: lista, grupos e respostas

Modelo: Sonnet 5.5, esforço high. Revisão: Opus, medium.

**Files:**
- Create: `src/renderer/revisao/Revisao.tsx`, `src/renderer/revisao/Cartoes.tsx`, `src/renderer/revisao/ListaRevisao.tsx`, `src/renderer/revisao/PainelVerificar.tsx`, `src/renderer/revisao/lojaRevisao.ts`, `src/renderer/revisao/filtroRevisao.ts`, `src/renderer/revisao/revisao.css`
- Modify: `src/renderer/casca/Casca.tsx` (aba `revisao`), `src/renderer/api.ts`, `src/renderer/api-simulada.ts`, `src/renderer/dados-simulados.ts`
- Test: `tests/unit/renderer/filtroRevisao.test.ts`, `tests/e2e/revisao.spec.ts`

**Interfaces:**
- Consumes: as linhas já carregadas da Tabela mestre (`lojaTabela`, que traz `grupos` e `estado`; carregar com a mesma função se ainda não carregou) e o caminho único de lotes da Etapa 1 (`estado/lotes.ts`, `avisarAlvosMudados`), para a Revisão e a Tabela nunca terem duas cópias das linhas; `verificar.grupos`, `verificar.responder`, `revisao.revisadosHoje`; `ROTULO_ESTADO`, `COR_VIDEO`, `Info`, `Voltar`.
- Produces:
  - `filtroRevisao.ts`: `linhasDaRevisao(linhas: LinhaTabela[], o: { grupo: string | 'todos'; busca: string; soPendentes: boolean }): LinhaTabela[]` (só linhas com algum grupo; busca no texto e no ID sem diferenciar acentos nem maiúsculas; `soPendentes` tira os revisados); `ehRevisado(e: EstadoRevisao): boolean`; `andamento(linhas: LinhaTabela[]): { total: number; revisados: number }` (união dos grupos).
  - `lojaRevisao.ts`: `{ grupo, busca, soPendentes, selecionados: Set<string>, vista: Alvo[] }` com `vista` = ordem mostrada (a fila da Tarefa 7).

- [ ] **Step 1: Testes de `filtroRevisao`**: comentário em dois grupos conta uma vez em `andamento`; `soPendentes` tira `confiavel`, `nao_confiavel` e `analisado`; busca "Lacron" acha "Lácron"; linha sem grupo nunca aparece.
- [ ] **Step 2: Rodar e ver falhar; implementar; rodar e ver passar.**
- [ ] **Step 3: Tela** como `4-revisao.png`, com os nomes do contrato: cartões "Para revisar" (andamento: `revisados de total`), "Perguntas de regra" ("aguardam conferência" e "i" explicando A13), "Ampliações" (membros de `r10-h4` e `r13-h3` e a resposta atual de cada), "Revisados hoje"; faixa de chips "Todos" + um chip por grupo de `verificar.grupos` com a contagem; busca; caixa "Só pendentes" (ligada por padrão); "Mudar estado dos selecionados" (um lote); lista virtualizada (linha de 48 px) com caixa de marcar, vídeo (cor e rótulo), ID, texto truncado, códigos, nomes dos grupos, marca "revisado" e os botões **Revisar** (abre a revisão rápida da Tarefa 7; até lá, desligado) e **Ficha completa**. Grupo com resposta mostra, acima da lista, a explicação, a resposta atual e os botões "Aprovar todos (sim)" ("i": marca como Confiável os que ainda não foram revisados), "Recusar todos (não)" e "Limpar resposta"; recusar mostra antes uma confirmação com `operacoesNao` ("N códigos ou atores vão sair"); o resultado mostra os `avisos`. Grupo com `conferido: false` mostra os botões desligados com "Aguardando conferência do pesquisador" e o "i" explicando. "i" em cada cartão, na faixa de grupos e nas respostas.
- [ ] **Step 4: Ponta a ponta** (`tests/e2e/revisao.spec.ts`, projeto fictício; o gancho de teste `SISTEMICA_CONFERIDAS` (só com `SISTEMICA_TESTE=1`, fora do instalador, registrado no contrato 4.1 pela Tarefa 5) dá a lista de grupos conferidos): a aba mostra só comentários com grupo; o chip de um grupo filtra; sem o gancho, os botões de resposta aparecem desligados; com ele, "Recusar todos" em `r13-h3` pede confirmação, remove os códigos e Ctrl+Z volta tudo num passo; mudar o estado de dois selecionados para "Confiável" some com eles da lista só depois de "Atualizar" (regra E2), e a Tabela mestre mostra o estado novo sem recarregar.
- [ ] **Step 5: `npm run tipos`, `npx vitest run`, `npx playwright test tests/e2e/revisao.spec.ts`.**
- [ ] **Step 6: Commit** `Revisão: cartões, grupos de Verificar, lista e respostas em bloco`.

### Task 7: Revisão rápida e fila da Ficha

Modelo: Sonnet 5.5, esforço high. Revisão: Opus, medium, mais ponta a ponta.

**Files:**
- Create: `src/renderer/revisao/RevisaoRapida.tsx`, `src/renderer/revisao/rascunhoRevisao.ts`, `src/renderer/estado/fila.ts`
- Modify: `src/renderer/revisao/ListaRevisao.tsx`, `src/renderer/ficha/Ficha.tsx` (fila), `src/renderer/tabela/TabelaMestre.tsx` (define a fila ao abrir a Ficha)
- Test: `tests/unit/renderer/rascunhoRevisao.test.ts`, `tests/e2e/revisao.spec.ts` (acrescenta)

**Interfaces:**
- Consumes: `comentario.obter` (texto, aplicações com `faixas`), `destaques.ts` (citações destacadas por fatias), `EditorCodigos`, `lote.aplicar`, `lojaRevisao.vista`.
- Produces:
  - `rascunhoRevisao.ts`: `type Rascunho = { remover: number[]; adicionar: string[]; posicao: Posicao; estado: EstadoRevisao; comentario: string }`; `operacoesDoRascunho(alvo: Alvo, inicial: Ficha, r: Rascunho): Operacao[]` (só o que mudou; comentário vira `anotacao.criar` quando não vazio, decisão registrada em `revisao-etapa2.md`); `descricaoDoRascunho(alvo: Alvo, ops: Operacao[]): string` (`Revisão rápida de L C0001`).
  - `estado/fila.ts`: `lojaFila = { origem: 'tabela' | 'revisao'; alvos: Alvo[] }`; `definirFila(origem, alvos)`. A Ficha usa `lojaFila.alvos` em `vizinhos` (hoje usa `lojaTabela.vista`); a Tabela mestre chama `definirFila('tabela', vista)` ao abrir a Ficha.

- [ ] **Step 1: Testes de `operacoesDoRascunho`**: rascunho igual ao inicial → `[]`; mudar posição e estado e escrever comentário → três operações na ordem posição, estado, anotação; remover duas aplicações → dois `codigo.remover`; comentário só com espaços não vira anotação.
- [ ] **Step 2: Rodar e ver falhar; implementar; rodar e ver passar.**
- [ ] **Step 3: Janela** "Revisão rápida · <Laje|Eduardo> <ID>" como em `4-revisao.png`: texto com as citações destacadas; o grupo pelo qual o comentário está na lista; códigos como etiquetas (com "x" e "+ código" só no modo administrador; sem ele, o aviso `MENSAGEM_ADMIN` no lugar); posição (alinhado, indeterminado, contrário); estado (Confiável, Não confiável, Analisar, Analisado); "Comentário da revisão (opcional)"; **Abrir ficha completa**, **Pular**, **Salvar e próximo** (um lote; sem mudança, só avança). Enter em "Salvar e próximo", Esc fecha sem gravar. O próximo segue `lojaRevisao.vista`; no fim da lista, fecha com o aviso "Fim da lista".
- [ ] **Step 4: Ponta a ponta**: Revisar → mudar posição e estado e escrever comentário → Salvar e próximo grava um lote e abre o seguinte; Ctrl+Z desfaz as três mudanças num passo; com o modo administrador desligado, a janela não tem "x" nem "+ código" e mostra o aviso (Review Focus 5); "Ficha completa" a partir da Revisão e depois "Próximo da fila" na Ficha seguem a ordem da Revisão.
- [ ] **Step 5: `npm run tipos`, `npx vitest run`, `npx playwright test`.**
- [ ] **Step 6: Commit** `Revisão rápida e fila da Ficha pela Revisão`.

### Task 8: Pontos, backups e avisos na interface

Modelo: Sonnet 5.5, esforço high. Revisão: Opus, medium.

**Files:**
- Create: `src/renderer/historico/Salvamentos.tsx`, `src/renderer/componentes/DialogoPonto.tsx`, `src/renderer/componentes/FaixaSoLeitura.tsx`
- Modify: `src/renderer/casca/Casca.tsx` (aba `historico` mostra `Salvamentos` e, abaixo, "A linha do tempo completa chega na etapa 4."), `src/renderer/casca/BarraTopo.tsx` (botão Criar ponto de salvamento), `src/renderer/ficha/FaixaCategorias.tsx` (o mesmo botão ligado), `src/renderer/telas/Configuracoes.tsx` (pasta de cópias), `src/renderer/telas/Inicio.tsx` (mensagens `em-uso`, `versao-nova` e restauração guiada), `src/renderer/estado/app.ts`
- Test: `tests/e2e/salvamentos.spec.ts`

**Interfaces:**
- Consumes: `ponto.*`, `backup.*`, `projeto.abrir`, `projeto.restaurarGuiado`, evento `backup.aviso`.

- [ ] **Step 0: Antes de restaurar** ponto ou backup, a interface roda a descarga das edições pendentes (as funções registradas por `aoAntesDeFechar`) e só então chama o canal; depois de `backup.restaurar` ou `projeto.restaurarGuiado`, recarrega tabela, ficha e pilha.
- [ ] **Step 1: Telas**: diálogo "Criar ponto de salvamento" (nome obrigatório, até 120 caracteres; Enter cria; "i" explicando que o ponto marca o estado atual e pode ser restaurado); seção "Pontos de salvamento" (nome, autor, data, automático marcado; Restaurar só no modo administrador, com confirmação "As mudanças feitas depois deste ponto serão revertidas. Antes, o programa cria o ponto 'antes de restaurar …'."); seção "Backups" (data, motivo em português, tamanho, protegido; "Fazer backup agora"; "Exportar…"; "Restaurar" só no modo administrador, com confirmação); em Configurações, "Pasta de cópias de segurança" com "Escolher…" e o caminho mostrado pelo principal; faixa amarela "Aberto só para leitura: <motivo>" acima do conteúdo quando `somenteLeitura`, com os botões de gravação desligados; aviso de `backup.aviso` no componente `Aviso`. Na primeira abertura para escrita sem `pastaCopias`, o convite "Escolha uma pasta para guardar cópias de segurança (pode ser no Google Drive ou no OneDrive)" com "Escolher pasta" e "Agora não". No Início: `em-uso` → "O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos."; `sem-acesso` → "Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo."; `versao-nova` → "Este projeto foi gravado por uma versão mais nova do Sistemica."; `banco-danificado`, `banco-ausente` ou só leitura por cadeia quebrada → lista de backups com "Restaurar este" (sem modo administrador).
- [ ] **Step 2: Ponta a ponta**: criar ponto pela barra do topo, mudar dois estados, restaurar o ponto (modo administrador) e conferir os estados de volta e o ponto automático na lista; "Fazer backup agora" acrescenta uma linha; corromper o banco do projeto fictício (truncar) e abrir → Início oferece o backup e, depois de restaurar, o projeto abre.
- [ ] **Step 3: `npm run tipos`, `npx vitest run`, `npx playwright test`.**
- [ ] **Step 4: Commit** `Pontos de salvamento, backups, só leitura e restauração guiada na interface`.

### Task 9: Pendências escolhidas da Etapa 1

Modelo: principal, esforço medium. Revisão: portão automático.

**Files:** os de cada item.

- [ ] **Step 1: Anotação num passo só** (Opus, high, com revisão): as gravações automáticas de uma mesma anotação durante a digitação viram um passo de desfazer. A entrada da pilha passa a guardar uma **lista de lotes** (`{ lotes: number[]; descricao }`); um lote novo de `anotacao.editar` da mesma anotação, do mesmo autor, a menos de 2 min do anterior e sem outro lote no meio, é acrescentado à entrada do topo (inclusive quando a entrada começou com o `anotacao.criar` dela). Desfazer compensa todos os lotes da entrada, do último ao primeiro, numa transação só (conflito em qualquer um recusa tudo); refazer faz o inverso. Testes em `tests/unit/main/pilha.test.ts`: criar + três gravações + Ctrl+Z volta ao estado de antes da criação; editar uma anotação existente em três gravações + Ctrl+Z volta ao texto de antes da primeira gravação; um lote de outro tipo no meio separa as entradas.
- [ ] **Step 2: Instalador "com projeto"**: antes de apagar um `.zip` já registrado, conferir se a pasta do projeto ainda existe; se não existe, instalar de novo. Teste em `tests/unit/main/embutido.test.ts`.
- [ ] **Step 3: `.gitattributes`** com `* text=auto eol=lf` e normalização (`git add --renormalize .`) num commit só, sem outras mudanças.
- [ ] **Step 4: Mensagens restantes**: erro ao ler transcrição aparece como "Não foi possível ler a transcrição", não "sem transcrição"; testes deixam de deixar pastas `sis-*`/`sistemica-*` em `%TEMP%` (limpeza em `afterAll`).
- [ ] **Step 5: Avisos "Chega na etapa N"**: trocar o texto de `EmBreve` para "Esta parte ainda está em construção e chega numa próxima versão." (o pesquisador estranhou "Chega na etapa 3"; o número da etapa não diz nada a quem usa).
- [ ] **Step 6: Atualizar `docs/decisoes/pendencias-etapa1.md`** marcando o que esta etapa fechou.
- [ ] **Step 7: Commit** por item.

### Task 10: Ponta a ponta, dados reais, relatório e instalador

Modelo: principal, esforço high.

- [ ] **Step 1:** suíte completa duas vezes seguidas (`npx vitest run`, `npx playwright test`); paridade com `SISTEMICA_DADOS_REAIS` (Tarefa 5, Step 4).
- [ ] **Step 2:** medidas com o pacote real: tempo do backup de abertura (meta: não travar a janela; maior intervalo entre quadros na Tabela durante o backup ≤ 100 ms), tempo de abrir com as checagens (meta: até 3 s, com SHA-256 da origem), tempo de restaurar um ponto com 500 eventos depois dele.
- [ ] **Step 3:** CI nos três alvos (`gh workflow run build.yml --ref <ramo>`), verde.
- [ ] **Step 4:** `docs/etapa-2-relatorio.md` no formato do relatório da Etapa 1 (como testar, o que foi construído, resultados, limitações, pendências); `docs/decisoes/revisao-etapa2.md` completo; contratos com a versão final.
- [ ] **Step 5:** instalador "com projeto" (`npm run instalador:projeto -- <pacote>`), instalado por cima do atual na máquina do desenvolvedor, conferindo que o projeto já instalado continua com as mudanças (o pacote embutido dá `ja-instalado`).
- [ ] **Step 6: Commit** `Etapa 2: relatório, decisões e contratos`.
