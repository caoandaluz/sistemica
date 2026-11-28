# Contratos do Sistemica (v1.7)

26/11/2026. Definem o que as etapas 0 a 4 seguem. Mudança aqui exige nova versão deste documento e, quando tocar o banco, uma migração (`user_version`). v1.1 incorpora a rodada 2 do extracheck do Fable (achados B1 a B21); v1.2, a rodada 3 (R3-1 a R3-6); v1.3: Etapa 1 — pacote, preferências, semântica dos eventos, refazer, canais. A v1.3 não muda o banco. v1.4 (fim da Etapa 1): registra decisões tomadas na implementação — alcance da regra do SEM, forma das respostas de `projeto.abrirPacote` e de desfazer/refazer, ganchos de teste do processo principal. A v1.4 não muda o banco. v1.5: instalador "com projeto" do Windows, feito só na máquina do desenvolvedor, com o pacote embutido instalado na partida pelo mesmo caminho de "Abrir pacote"; canal `projeto.embutido`; gancho `SISTEMICA_PROJETO_EMBUTIDO`; criação do banco numa thread à parte. A v1.5 não muda o banco. v1.6 (Etapa 2): `instalacao.json`, trava `projeto.trava` e ordem das checagens ao abrir (seções 1.6 a 1.8); grupos conferidos (`RESPOSTAS_CONFERIDAS`) e regra de `verificar.responder` com o lote da resposta vigente (seções 1.3, 2.3 e 3.2); restaurar ponto (3.4); formato, rotação, espelho e restauração de backups (3.5); preferência `pastaCopias` (2.4); canais novos ou mudados de abertura, restauração guiada, pontos, backups, Verificar e Revisão (4); gancho `SISTEMICA_CONFERIDAS` (4.1); tipos compartilhados novos. A v1.6 não muda o banco (`user_version` continua 1). v1.7 (fim da Etapa 2): alinha o texto ao que a Etapa 2 implementou — manifesto ruim vira `manifesto-invalido`, sem restauração guiada (1.8, a); sobra de restauração em só leitura e `SQLITE_READONLY_ROLLBACK` como `em-uso` (1.8); nuvem só pelo caminho (1); o aviso de vídeo desligado sai por `backup.aviso`; esperas pelo backup em andamento, ordem da restauração, diário posto de lado e backup `manual` protegido (3.5); `SemProjeto` nos canais de backup e a recusa de Verificar com todos os comentários em conflito (3.2 e 4). A v1.7 não muda o banco (`user_version` continua 1).

## 1. Pasta de projeto

O programa instala o projeto, a partir de um pacote `.zip` ("Abrir pacote"), numa pasta local que ele controla (fora de perfil móvel):
- Windows: `%LOCALAPPDATA%\Sistemica\projetos\<idProjeto>\`
- macOS: `~/Library/Application Support/Sistemica/projetos/<idProjeto>/`

Na primeira abertura de um projeto para escrita sem `pastaCopias` (seção 2.4), a interface oferece escolher uma **pasta visível de cópias de segurança** (pode ser sincronizada); o programa espelha nela cada backup que passou na conferência (B12; seção 3.5).

```
<idProjeto>/
  projeto.sqlite           banco de trabalho
  projeto.trava            trava de uso (ver 1.7)
  instalacao.json          tamanho e data dos vídeos instalados (ver 1.6)
  manifesto.json           ver 1.1
  origem/                  somente leitura depois de instalada
    corpus_comentarios.csv
    mestre.jsonl
    mestre.csv             colunas derivadas (tempo_escrito_no_comentario, regras_usadas, n_correcoes) já calculadas; no banco, tempo_escrito e n_correcoes_origem têm coluna e regras_usadas é derivada do estado (regras das aplicações ativas e `regra_posicao`, sem as dos atores, como em `consolidar.py`), com o mestre.csv como prova de paridade
    codigos.json           ver 1.4
    mapa-dos-videos.json
    transcricao-L.json     segmentos (ver 1.2)
    transcricao-E.json
    momentos-nao-casados.json
    grupos-verificar.json  ver 1.3
    livro-de-codigos.md
  midia/
    video-L.mp4
    video-E.mp4
  backups/                 ver 3.5
  diario/                  restauracoes.log (só acréscimo) e erros.log (rotativo, sem texto de comentário)
```

O pacote `.zip` tem a mesma estrutura sem `projeto.sqlite`, `projeto.trava`, `instalacao.json`, `backups/` e `diario/`. Ao instalar, o programa confere o manifesto (inclusive o SHA-256 dos vídeos, uma única vez), cria o banco a partir da origem (seção 2.1) e grava o evento 1 (`projeto.criar`). Ao fim da instalação, grava o tamanho e a data dos vídeos instalados em `instalacao.json` (seção 1.6), para a conferência rápida ao abrir.

Se a pasta do projeto estiver sob OneDrive, Google Drive, iCloud Drive ou Dropbox, o projeto abre só em leitura, com explicação (seção 1.8, b). (v1.7) A detecção é só pelo caminho: algum segmento com o nome da pasta de nuvem (`OneDrive`, `Google Drive`, `My Drive`, `iCloud Drive`, `Mobile Documents`, `Dropbox`, `CloudStorage` e afins, sem diferenciar maiúsculas, inclusive seguido de espaço, hífen ou parêntese, como `OneDrive - Empresa`). Limitação registrada: o atributo de arquivo de nuvem do Windows não é lido (não aparece em `fs.statSync` e exigiria dependência nativa), então uma pasta sincronizada com nome fora desses não é detectada.

### 1.1 manifesto.json

```ts
const Manifesto = z.object({
  formato: z.literal(1),
  idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/),
  criadoEm: z.string().datetime(),
  videos: z.object({ L: z.object({ idYoutube: z.literal('eQu9JgSWQkQ') }), E: z.object({ idYoutube: z.literal('uZIhM5ARXNs') }) }),
  origem: z.record(z.string(), z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().nonnegative() })),
  midia: z.record(z.enum(['L', 'E']), z.object({ arquivo: z.string(), bytes: z.number().int().positive(), sha256: z.string().regex(/^[0-9a-f]{64}$/) })),
  numeros: z.object({ comentarios: z.number().int(), aplicacoes: z.number().int(), paresDistintos: z.number().int(), segmentos: z.object({ L: z.number().int(), E: z.number().int() }) }),
}).strict();
```

Ao abrir: origem textual com SHA-256 diferente bloqueia a escrita; vídeo ausente ou com tamanho diferente abre sem aquele vídeo, com aviso; tamanho igual e data diferente da de `instalacao.json` leva à conferência em segundo plano (seção 1.8, h e i).

### 1.2 Transcrição

```ts
type Segmento = { id: number; inicio: number; fim: number; texto: string; marcas: Marca[] } // segundos
type Marca = 'recuperado' | 'so-legenda' | `lingua:${string}`   // vocabulário único (B11), ex.: 'lingua:inglês'
```

Números de paridade: L 184 segmentos, E 941.

### 1.3 grupos-verificar.json

Nasce na preparação do pacote (Etapa 0, Tarefa 7b). Regra de cada grupo, sobre `mestre.jsonl` (registro `r`, aplicações `r.codigos`) e `corpus_comentarios.csv`, com o número de paridade (R3-3):

| id | Membros | Paridade |
|---|---|---|
| `duvidas` | `r.duvida` não vazio | 472 |
| `r10-h4` | alguma aplicação com `regra == 'R10-H4'` (15) ou algum ator com `atores_por_regra[ator] == 'R10-H4'` (9) | 24 |
| `r13-h3` | alguma aplicação com `regra == 'R13-H3'` | 47 |
| `divergencias` | os comentários de `divergencias-concordancia.json` (lista) | 73 |
| `r17` | alguma aplicação com `regra == 'R17'` | 216 |
| `video-r8-r9-r16` | alguma aplicação com `fonte == 'vídeo'` e `regra != 'R17'`, ou `r.regra_posicao == 'R9'` | 222 |
| `ironia` | `r.ironia` não vazio | 128 |
| `contrario` | `r.posicao == 'C'` | 159 |
| `raros` | algum código entre `ATAQUE-ID`, `BEMMAL`, `PRESO`, `PUNIR`, `SEG` (os de concordância mais baixa no ICR) | 391 |
| `seis-ou-mais` | 6 ou mais códigos distintos, sem `SEM` | 118 |
| `coordenada` | `possivel_acao_coordenada == 'sim'` no corpus | 147 |

As 9 perguntas de regra (`pergunta-1` a `pergunta-9`, até 230 comentários no total) **não nascem na Etapa 0** e continuam fora: entram depois que o pesquisador conferir membros e respostas (A13). As duas ampliações (`r10-h4` e `r13-h3`) têm respostas guardadas, mas a resposta em bloco só fica ligada para o grupo conferido (`RESPOSTAS_CONFERIDAS`, abaixo; v1.6). Se uma regra escrita não der o número, o agente para e pergunta, sem ajustar a regra.

**Respostas** (R3-2; corrigido na v1.6): a composição do lote de `verificar.responder` (inversos das operações da resposta vigente, um só evento `verificar.responder` e as operações da resposta nova) está na seção 3.2. Os inversos passam pela conferência da seção 3.3; se falhar, recusa tudo. Cada operação guardada só é aplicada se o alvo ainda está como na origem (aplicação ativa com o mesmo id; atores iguais à lista de atores de origem da seção 2.3); senão é pulada e volta em `avisos`. Os ids de aplicação usados nas respostas saem da mesma função que numera as aplicações no banco (`numerarAplicacoes`, Tarefa 4b), e um teste cruza os ids de `grupos-verificar.json` com os do banco.

**Grupos conferidos** (v1.6): `RESPOSTAS_CONFERIDAS` (`src/main/db/conferidas.ts`) é a lista de pares grupo → SHA-256 do JSON de `respostas` como guardado em `grupo_verificar.respostas`; começa vazia e não tem dado da pesquisa. Responder só é aceito para grupo cujo SHA-256 está na lista (seção 3.2). O script `scripts/relatorio-respostas.ts` gera, com o projeto instalado, a planilha que o pesquisador confere (operações de cada grupo e o SHA-256 de cada um); a planilha fica fora do repositório.

```ts
type GrupoVerificar = {
  id: string; titulo: string; explicacao: string;
  membros: { video: 'L' | 'E'; id: string }[];         // congelados
  respostas?: { sim: Operacao[]; nao: Operacao[] }       // só perguntas e ampliações; conferidas pelo pesquisador (A13); o `sim` das ampliações é composto na hora (seção 3.2)
}
```

`Operacao` é a mesma união da seção 4 (B6). Aplicações de origem são referidas pelo id fixo da seção 2.1.

### 1.4 codigos.json

```ts
type CodigoOrigem = { id: string; nome: string; supercategoria: string; ordem: number; definicao: string; inclui: string; naoInclui: string }
```
34 códigos (inclui `SEM`), na ordem da planilha v1.4, dada por uma lista fixa de ids em `src/origem/codigos.ts` (não é dado sensível); nomes e definições vêm do `livro-de-codigos.md` (R3-6).

### 1.5 Pacote

O pacote é um `.zip`. Lista fechada de entradas aceitas; qualquer outra recusa o pacote inteiro:
- `manifesto.json`;
- em `origem/`: `corpus_comentarios.csv`, `mestre.jsonl`, `mestre.csv`, `codigos.json`, `mapa-dos-videos.json`, `transcricao-L.json`, `transcricao-E.json`, `momentos-nao-casados.json`, `grupos-verificar.json`, `livro-de-codigos.md`;
- em `midia/`: `video-L.mp4`, `video-E.mp4`;
- entradas de pasta só para `origem/` e `midia/`.

Tetos, contados nos bytes descompactados de fato (não no tamanho declarado no zip):
- 64 entradas;
- 64 MiB por arquivo de `origem/`;
- 2 GiB por vídeo;
- 3 GiB no total.

O SHA-256 de cada arquivo é conferido com o manifesto durante a extração. Arquivo que passa de um teto ou não confere interrompe a instalação.

Instalação: extrai para `<idProjeto>.instalando`, cria o banco lá (seção 2.1) e só então renomeia para `<idProjeto>`. `idProjeto` já instalado é recusado (`{ erro: 'ja-instalado' }`).

Raiz dos projetos (a mesma da seção 1):
- Windows: `%LOCALAPPDATA%\Sistemica\projetos`
- macOS: `app.getPath('appData')/Sistemica/projetos`

#### Pacote embutido (v1.5)

O instalador "com projeto" do Windows leva o pacote em `resources/projeto/Sistemica-projeto.zip` (vale qualquer `*.zip` dessa pasta; o primeiro em ordem de nome). Ele é feito só na máquina do desenvolvedor (`npm run instalador:projeto -- <pacote.zip>`); o CI e os instaladores de Mac nunca levam dados. Na partida (exceto `--fumaca`), se esse pacote ainda não foi tratado, o processo principal o instala com a mesma instalação desta seção (lista fechada, tetos, SHA-256, `.instalando` e então o nome final), começando logo depois que a janela aparece (ou em 10 s). O resultado fica em `<userData>/projeto-embutido.json`:

```ts
{ formato: 1, pacotes: Record<string /* "<nome>|<bytes>|<mtimeMs inteiro>" */, { resultado: 'instalado' | 'ja-instalado' | 'invalido'; idProjeto?: string; em: string /* ISO */ }> }
```

O mesmo pacote nunca é tentado de novo; erro de disco não é registrado e a próxima partida tenta outra vez. Depois de `instalado` ou `ja-instalado`, o programa apaga o `.zip` da pasta do programa; se um `.zip` cuja chave já está registrada como `instalado` ou `ja-instalado` reaparece (reinstalação: o NSIS devolve a data original), ele é apagado na partida, sem instalar nada. Pacote recusado (`invalido`) fica. No instalador, a caixa "Começar com o projeto da pesquisa (tabela mestre, transcrições e os dois vídeos)", marcada por padrão, decide se o `.zip` fica; em silêncio, `/SEMPROJETO` a desmarca. Desinstalar não apaga projetos nem o banco.

No processo principal, a criação do banco na instalação de um pacote (o embutido e "Abrir pacote") roda numa thread à parte (`worker_threads`), com o mesmo `code`/`errcode` no erro; se a thread não começa, cai no caminho síncrono; se ela cai no meio, a instalação falha como erro de disco (`ETRABALHADOR`), não como pacote recusado.

### 1.6 instalacao.json (v1.6)

```ts
{ formato: 1, videos: Record<'L' | 'E', { bytes: number; mtimeMs: number } | null> }
```

Gravado ao fim da instalação (arquivo provisório + rename), na pasta do projeto. Toda gravação posterior também é por provisória + rename. Projeto instalado antes da v1.6 (sem o arquivo): vale como se as duas entradas fossem `null` (seção 1.8, i); o vídeo cujo tamanho confere com o manifesto tem o SHA-256 conferido em segundo plano e, se confere, o programa grava o arquivo com o tamanho e a data atuais dele; os outros ficam `null`. Abertura só em leitura não grava o arquivo (seção 1.8).

### 1.7 Trava (v1.6)

`projeto.trava`:

```ts
{ formato: 1, pid: number, maquina: string, criadaEm: string /* ISO */, renovadaEm: string /* ISO */ }
```

`maquina` = `os.hostname()`.

- Renovada a cada 30 s e ao voltar de suspensão (`powerMonitor`, evento `resume`).
- Velha quando `renovadaEm` passou de 2 min, ou quando a máquina é esta e o `pid` não existe mais. Trava velha não impede a abertura.
- Trava viva de outra máquina: abre só em leitura, motivo "O projeto está aberto em outra janela do Sistemica ou em outro computador." Trava viva de outro processo desta máquina cai antes na seção 1.8, c (`em-uso`), que decide primeiro.
- Apagada ao fechar o projeto.

### 1.8 Checagens ao abrir (v1.6)

`projeto.abrir` passa por esta ordem; a primeira que decide encerra:

- (a) manifesto (seção 1.1), v1.7: ausente (`ENOENT`), JSON inválido, fora do esquema ou de outro projeto → `{ erro: 'manifesto-invalido' }`, mensagem "O arquivo de descrição deste projeto (manifesto.json) está ausente ou foi alterado. Reinstale o projeto pelo pacote." Sem backups e sem restauração guiada: restaurar o banco não conserta o manifesto. Qualquer outro erro ao ler o manifesto (antivírus, permissão) → `{ erro: 'sem-acesso' }`. (Até a v1.6, manifesto ruim dava `banco-danificado` com os backups.)
- (b) pasta em nuvem (seção 1) → só leitura.
- (c) trava (seção 1.7): trava **viva** desta máquina com pid vivo diferente do nosso → `{ erro: 'em-uso' }`, mensagem "O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos." O programa tem instância única, então esse pid é quase sempre o processo anterior morrendo; pid reutilizado deixa a mensagem por até 2 min (aceito). Trava viva de outra máquina → só leitura.
- (v1.7) depois de (b) e (c) e antes de qualquer conexão abrir o banco: a sobra de uma restauração de backup interrompida (`projeto.sqlite.restaurando` e/ou `projeto.sqlite-journal.restaurando`, seção 3.5) se resolve. Aberta só para leitura (nuvem ou trava de outra máquina), a sobra não pode ser resolvida (resolver grava) e a abertura recusa com `{ erro: 'sem-acesso' }`, sem mexer em nada. Uma sobra que não se resolve (arquivo preso, diário no lugar e outro de lado ao mesmo tempo) também dá `sem-acesso`.
- (d) antes de tentar abrir o banco: `projeto.sqlite` não existe → `{ erro: 'banco-ausente', backups }` (com backup restaurável na pasta, oferece a restauração guiada; sem nenhum, v1.7, mensagem "O banco deste projeto não foi encontrado e não há cópia de segurança. Reinstale o projeto pelo pacote."). Depois, banco que não abre: `SQLITE_BUSY`, `SQLITE_LOCKED` ou `database is locked` → `{ erro: 'em-uso' }`; (v1.7) `SQLITE_READONLY_ROLLBACK` (776: diário quente que a conexão só de leitura não desfaz, quase sempre de outro programa gravando agora) → `{ erro: 'em-uso' }`, nunca a restauração guiada; `SQLITE_CANTOPEN`, `SQLITE_IOERR`, `SQLITE_PERM`, `EACCES`, `EPERM`, `EBUSY` → `{ erro: 'sem-acesso' }`, mensagem "Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo."; o resto (disco cheio, erro sem código) também é `sem-acesso`; só `SQLITE_CORRUPT`, `SQLITE_NOTADB` e `quick_check` diferente de `ok` dão `banco-danificado`. (v1.7) Durante as checagens a conexão usa `busy_timeout=3000` (no Windows a espera real passa ~1,5× disso: `em-uso` em ~5 s); depois, volta aos 5000 da seção 2.
- (e) `user_version` maior que 1 → `{ erro: 'versao-nova' }`.
- (f) `PRAGMA quick_check` diferente de `ok` → `{ erro: 'banco-danificado', backups }`.
- (g) cadeia de hash (seção 3.1: `n` contíguo, `hash_anterior` igual ao `hash` do anterior, `hash` recalculado igual) quebrada → só leitura, motivo "O registro de mudanças não confere.", com `backups`.
- (h) SHA-256 de algum arquivo de `origem/` diferente do manifesto → só leitura.
- (i) vídeos: tamanho diferente do manifesto → indisponível. Tamanho igual e data diferente da de `instalacao.json`, ou entrada `null`, ou `instalacao.json` ausente → disponível enquanto o SHA-256 é conferido em segundo plano contra o manifesto. Confere: grava `bytes` e `mtimeMs` atuais daquele vídeo em `instalacao.json`; não confere: desliga o vídeo e avisa pelo evento `backup.aviso` (seção 4; v1.7). Em só leitura a conferência roda igual, mas nada é gravado (o vídeo que confere fica disponível nesta sessão, e `instalacao.json` fica como estava).

A restauração guiada é `projeto.restaurarGuiado` (seção 4). Só leitura nunca grava nada na pasta: nem trava, nem `instalacao.json`, nem backup de abertura.

## 2. Banco v1 (`user_version = 1`)

Uma única conexão de escrita, no processo principal. Pragmas: `journal_mode=DELETE`, `synchronous=FULL`, `fullfsync=ON` (macOS), `foreign_keys=ON`, `trusted_schema=OFF`, `busy_timeout=5000`. Leituras pesadas (exportação, análise de importação, backup) leem de uma cópia instantânea feita com `VACUUM INTO ?` (parâmetro ligado) para arquivo temporário (B10).

```sql
CREATE TABLE comentario (
  video TEXT NOT NULL CHECK (video IN ('L','E')), id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('comentario','resposta')), pai TEXT,
  autor TEXT NOT NULL, data TEXT NOT NULL, curtidas INTEGER NOT NULL, texto TEXT NOT NULL,
  exclusao TEXT NOT NULL DEFAULT '', coordenada INTEGER NOT NULL DEFAULT 0, autores_mesmo_texto INTEGER NOT NULL DEFAULT 0,
  amostra TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id)
) WITHOUT ROWID;

CREATE TABLE codigo (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, supercategoria TEXT NOT NULL, ordem INTEGER NOT NULL,
  definicao TEXT NOT NULL DEFAULT '', inclui TEXT NOT NULL DEFAULT '', nao_inclui TEXT NOT NULL DEFAULT '',
  criado_por TEXT NOT NULL DEFAULT 'origem', ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE aplicacao (
  id INTEGER PRIMARY KEY,                      -- origem: 1..7937 na ordem do mestre.jsonl (linha, depois posição em "codigos"); novas: >= 1_000_000
  video TEXT NOT NULL, comentario TEXT NOT NULL, codigo TEXT NOT NULL REFERENCES codigo(id),
  citacao TEXT NOT NULL DEFAULT '', fonte TEXT NOT NULL CHECK (fonte IN ('comentario','video','pai','especialista','programa')),
  regra TEXT NOT NULL DEFAULT '', trecho_video TEXT NOT NULL DEFAULT '',
  camada TEXT NOT NULL CHECK (camada IN ('literal','r17')),
  proveniencia TEXT NOT NULL,                  -- 'origem:<origem_registro>' ou 'evento:<n>'
  ativa INTEGER NOT NULL DEFAULT 1,            -- 0 = desativada por evento (nunca apagada)
  FOREIGN KEY (video, comentario) REFERENCES comentario(video, id)
);
CREATE INDEX aplicacao_comentario ON aplicacao (video, comentario) WHERE ativa = 1;
CREATE INDEX aplicacao_codigo ON aplicacao (codigo) WHERE ativa = 1;

CREATE TABLE comentario_estado (
  video TEXT NOT NULL, id TEXT NOT NULL,
  posicao TEXT NOT NULL CHECK (posicao IN ('A','C','I')), ironia TEXT NOT NULL DEFAULT '' CHECK (ironia IN ('','a favor','contra')),
  origem_declarada TEXT NOT NULL DEFAULT '', regra_posicao TEXT NOT NULL DEFAULT '', trecho_video_posicao TEXT NOT NULL DEFAULT '',
  duvida TEXT NOT NULL DEFAULT '', nota_codificador TEXT NOT NULL DEFAULT '',
  origem_registro TEXT NOT NULL DEFAULT '', n_correcoes_origem INTEGER NOT NULL DEFAULT 0, tempo_escrito TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'nao_revisado' CHECK (estado IN ('nao_revisado','analisar','nao_confiavel','confiavel','analisado')),
  comentario_rapido TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id), FOREIGN KEY (video, id) REFERENCES comentario(video, id)
) WITHOUT ROWID;

CREATE TABLE ator_comentario (video TEXT NOT NULL, id TEXT NOT NULL, ordem INTEGER NOT NULL, ator TEXT NOT NULL, regra TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id, ordem), FOREIGN KEY (video, id) REFERENCES comentario(video, id)) WITHOUT ROWID;
CREATE TABLE momento (video TEXT NOT NULL, id TEXT NOT NULL, ordem INTEGER NOT NULL, inicio REAL NOT NULL, fim REAL NOT NULL, texto TEXT NOT NULL, base TEXT NOT NULL, segmentos TEXT NOT NULL,
  PRIMARY KEY (video, id, ordem), FOREIGN KEY (video, id) REFERENCES comentario(video, id)) WITHOUT ROWID;
CREATE TABLE anotacao (id INTEGER PRIMARY KEY, video TEXT NOT NULL, comentario TEXT NOT NULL, autor TEXT NOT NULL, criada_em TEXT NOT NULL, texto TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (video, comentario) REFERENCES comentario(video, id));

CREATE TABLE lote (
  n INTEGER PRIMARY KEY, autor TEXT NOT NULL, criado_em TEXT NOT NULL, descricao TEXT NOT NULL,
  desfazivel INTEGER NOT NULL,                 -- 0 para lotes só com eventos de registro (B3)
  desfaz_lote INTEGER REFERENCES lote(n)
);
CREATE TABLE evento (
  n INTEGER PRIMARY KEY, lote INTEGER NOT NULL REFERENCES lote(n),
  classe TEXT NOT NULL CHECK (classe IN ('dados','registro')),
  tipo TEXT NOT NULL, versao INTEGER NOT NULL DEFAULT 1,
  alvo TEXT NOT NULL, antes TEXT NOT NULL, depois TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '',
  hash_anterior TEXT NOT NULL, hash TEXT NOT NULL
);
CREATE INDEX evento_alvo ON evento (alvo);
CREATE TABLE ponto_salvamento (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, evento INTEGER NOT NULL REFERENCES evento(n), autor TEXT NOT NULL, criado_em TEXT NOT NULL, automatico INTEGER NOT NULL DEFAULT 0);
CREATE TABLE esquema_agrupamento (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, modo TEXT NOT NULL CHECK (modo IN ('agrupar','fundir')), conteudo TEXT NOT NULL, situacao TEXT NOT NULL CHECK (situacao IN ('rascunho','aplicado')));
CREATE TABLE projeto_config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);  -- só o esquema ativo (por evento)
CREATE TABLE grupo_verificar (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, explicacao TEXT NOT NULL, respostas TEXT, resposta_atual TEXT);
CREATE TABLE grupo_membro (grupo TEXT NOT NULL REFERENCES grupo_verificar(id), video TEXT NOT NULL, id TEXT NOT NULL,
  PRIMARY KEY (grupo, video, id), FOREIGN KEY (video, id) REFERENCES comentario(video, id)) WITHOUT ROWID;
CREATE TABLE qdpx_guid (tipo TEXT NOT NULL CHECK (tipo IN ('documento','codigo','selecao','usuario')), chave TEXT NOT NULL, guid TEXT NOT NULL, PRIMARY KEY (tipo, chave)) WITHOUT ROWID;
```

**Preferências do aplicativo, fora do banco** (B9): nome de quem usa, modo administrador, pasta de cópias de segurança, tamanho da fonte, tema. Ficam no arquivo de preferências do usuário do sistema (formato na seção 2.4). O nome é copiado em cada lote.

### 2.1 Criação do banco a partir da origem

- Copia `comentario` do CSV (todos, inclusive excluídos, com o motivo), `codigo` de `codigos.json`, `comentario_estado`, `ator_comentario` (na ordem original), `momento` e `aplicacao` de `mestre.jsonl` e `mestre.csv`.
- Aplicações de origem recebem ids 1..N na ordem do `mestre.jsonl` (linha a linha; dentro da linha, na ordem de `codigos`), por uma função única `numerarAplicacoes(registros)`, usada também pela Tarefa 7b. N = 7.937 nos dados reais.
- `fonte` da origem é gravada sem acento: `comentário` → `comentario`, `vídeo` → `video`, `pai` → `pai` (7.425 / 492 / 20). `camada = 'r17'` quando `fonte == 'vídeo'` e `regra == 'R17'` (387 aplicações; como em `consolidar.py`), senão `'literal'`. A regra de cada ator vem de `atores_por_regra` (vazia se ausente).
- A origem **não é normalizada**: aplicações `SEM` ficam como vieram (559), e comentários sem tema nem `SEM` (15 nos dados reais) também.
- `qdpx_guid`: GUIDs determinísticos (UUID v5 de `idProjeto` + tipo + chave); só os vindos do ATLAS.ti são gravados, por evento.

### 2.2 Regra do "SEM" (B2)

- Age só ao **compor** um lote a partir de operações do usuário. Desfazer, refazer, restaurar e reconstruir aplicam os eventos como estão.
- Ao compor, em qualquer camada (R3-1; na origem o `SEM` está sempre sozinho, e os 12 comentários só com R17 não têm `SEM`): se o lote acrescenta ou reativa uma aplicação diferente de `SEM` num comentário que tem `SEM` ativo, acrescenta `codigo.remover` desse `SEM`; se, ao fim do lote, o comentário não tem nenhuma aplicação ativa (nenhuma camada), acrescenta `codigo.adicionar` de `SEM` reativando a aplicação `SEM` antiga daquele comentário, se existir, ou criando uma nova com `fonte='programa'`.
- Alcance (v1.4): a regra só olha os comentários cujas aplicações o lote mudou (acrescentou, removeu ou reativou). Mudar posição, ironia, estado, origem, comentário rápido, atores ou anotações não cria nem remove `SEM`, porque a origem não é normalizada (seção 2.1) e um comentário sem tema não deve ganhar `SEM` por outra edição.
- `lote.aplicar` recusa operação direta sobre `SEM`.
- Contagens contam códigos distintos ativos por comentário, sem `SEM`, separando `literal` e `r17`.

### 2.3 Tabelas fora do registro (B16)

`qdpx_guid` (só os do ATLAS.ti entram por evento), `esquema_agrupamento` em rascunho, `grupo_verificar` e `grupo_membro` (vêm da origem) não nascem de eventos. "Reconstruir" copia essas tabelas do banco atual.

Exceção (v1.6, corrige a v1.5): `grupo_verificar.resposta_atual` vem de eventos (`verificar.responder`, seção 3.2). "Reconstruir" copia `grupo_verificar` com `resposta_atual = NULL` e compara a coluna depois de aplicar os eventos.

**Lista de atores de origem** de um alvo (v1.6; para pular o `atores.mudar` de uma resposta quando o comentário foi mexido à mão, seção 1.3): o `antes` do primeiro evento `atores.mudar` daquele alvo (índice `evento_alvo`), ou a lista atual se não houver nenhum.

### 2.4 Preferências

Arquivo `<userData>/preferencias.json`, gravado por arquivo provisório + rename.

```ts
type Preferencias = {
  formato: 1;
  nome: string;
  modoAdministrador: boolean;
  tamanhoFonte: 'normal' | 'grande';
  tema: 'claro' | 'escuro';
  ultimoProjeto: string | null;
  abertoEm: Record<idProjeto, string>;
  filtrosSalvos: Record<idProjeto, { nome: string; filtro: FiltroTabela }[]>;
  pastaCopias: string | null;   // v1.6; padrão null
}
```

Validado por zod. Arquivo ilegível (JSON quebrado ou fora do esquema) vira o padrão, e o original é guardado como `preferencias.json.invalido`; se esse já existe, como `preferencias.json.invalido-<data e hora>`, sem apagar o anterior (v1.4). Erro de leitura do disco (arquivo em uso, sem permissão) não conta como ilegível: o programa tenta de novo e, se falhar, recusa a ação sem mexer no arquivo (v1.4). `pastaCopias` (v1.6) é a pasta de cópias de segurança (seções 1 e 3.5): escolhida só pelo diálogo do principal (`backup.escolherPasta`), nunca aceita por `preferencias.mudar`; arquivo sem o campo continua válido e vale `null`. Na primeira abertura de um projeto para escrita sem `pastaCopias`, a interface oferece escolher a pasta ("Escolher pasta" / "Agora não"; "Agora não" não pergunta de novo nesta sessão). `FiltroTabela` está em `src/compartilhado/tipos.ts` (seção 4).

## 3. Eventos, lotes e desfazer

### 3.1 Princípios
- Toda mudança acontece por um lote, na **mesma transação** que muda as tabelas de estado. Se falha, nada muda.
- Eventos nunca são apagados nem editados; migrações nunca reescrevem eventos, e versões antigas de conteúdo são lidas para sempre.
- Cada evento é autossuficiente: `antes` e `depois` bastam para desfazer ou refazer.
- **Classes** (B3): eventos de **dados** (mudam o estado da análise; são desfazíveis e compensados na restauração) e de **registro** (`projeto.criar`, `ponto.criar`, `ponto.restaurar`; nunca desfeitos nem compensados). A coluna da seção 3.2 diz a classe de cada tipo. A operação `codigo.reativar` da seção 4 gera um evento `codigo.adicionar` com o `aplicacaoId` existente.
- **Hash** (B7): `hash = sha256(hash_anterior ‖ campos)`, em que `campos` é a concatenação, sem nova serialização, dos bytes guardados de: n, lote, autor do lote, criado_em do lote, desfaz_lote do lote, classe, tipo, versao, alvo, antes, depois, motivo; cada campo precedido pelo seu tamanho em bytes (decimal) e `:`; campo nulo (como `desfaz_lote` vazio) entra como `0:`, sem bytes. O primeiro evento usa `hash_anterior = '0' × 64`. Falha da cadeia ao abrir leva a somente leitura com restauração guiada.
- (v1.6) Matar o processo no meio de um backup, de uma restauração de backup ou de uma restauração de ponto deixa o projeto abrível e igual ao de antes ou ao de depois.

### 3.2 Tipos

| Tipo | Classe | alvo | antes / depois |
|---|---|---|---|
| `projeto.criar` | registro | idProjeto | `{}` / `{ formato, numeros }` |
| `codigo.adicionar` | dados | `L:C0001` | `null` / `{ aplicacaoId, codigo, citacao, fonte, regra, trecho_video, camada }`; com `aplicacaoId` existente reativa a linha; com id novo insere com aquele id |
| `codigo.remover` | dados | `L:C0001` | `{ aplicacaoId, ... }` / `null` (desativa) |
| `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `origem.mudar`, `comentario_rapido.mudar` | dados | `L:C0001` | valor anterior / novo |
| `atores.mudar` | dados | `L:C0001` | lista ordenada anterior (com regra) / nova |
| `anotacao.criar`, `anotacao.editar`, `anotacao.remover` | dados | `L:C0001` | `null` ou `{ anotacaoId, autor, criada_em, texto }` / idem |
| `codigo.criar` | dados | `codigo:<id>` | `null` / `{ id, nome, supercategoria, ordem, definicao }` |
| `categoria.renomear` | dados | `codigo:<id>` | nome anterior / novo |
| `esquema.ativar` | dados | `projeto:esquema_ativo` | conteúdo completo do esquema anterior / novo |
| `verificar.responder` | dados | `grupo:<id>` | resposta vigente / nova (`'sim'`, `'nao'`, `null`); um só por lote, depois dos inversos das operações da resposta vigente e antes das operações da nova (abaixo) |
| `qdpx.guid` | dados | `qdpx:<tipo>:<chave>` | guid anterior / novo |
| `importacao.aplicar` | dados | `arquivo:<sha256>` | `{}` / `{ arquivo, linhaDeBase: { idProjeto, ultimoEvento, hashUltimoEvento }, resumo }` |
| `ponto.criar` | registro | `ponto:<id>` | `null` / `{ nome, evento, automatico }` |
| `ponto.restaurar` | registro | `ponto:<id>` | `{ eventoAtual }` / `{ eventoDoPonto }` |

Um lote de desfazer contém os eventos inversos (antes e depois trocados), em ordem inversa, e tem `desfaz_lote` preenchido.

**Aplicação de cada tipo** (frente = aplicar o evento; inverso = aplicar o evento com `antes` e `depois` trocados):
- `codigo.adicionar` frente: se `depois.aplicacaoId` existe, `ativa = 1` (confere que codigo e camada batem); senão insere com esse id e `proveniencia = 'evento:<n>'`. Inverso: `ativa = 0`.
- `codigo.remover` frente: `ativa = 0`; inverso: `ativa = 1`.
- `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `origem.mudar` (`origem_declarada`), `comentario_rapido.mudar`: coluna = `depois` (frente) ou `antes` (inverso).
- `atores.mudar`: apaga e regrava `ator_comentario` do alvo com a lista (frente `depois`, inverso `antes`).
- `anotacao.criar` frente: insere com `anotacaoId`; inverso: `ativa = 0`. `anotacao.editar`: texto. `anotacao.remover` frente `ativa = 0`, inverso `ativa = 1`.
- `codigo.criar` frente: insere; inverso `ativo = 0`. `categoria.renomear`: nome.
- `verificar.responder` (v1.6): frente `grupo_verificar.resposta_atual = depois` (`'sim'`, `'nao'` ou `NULL`); inverso `= antes`.
- Eventos de classe `registro` não mudam estado.

**`verificar.responder`** (v1.6, corrige a 1.3). A resposta nova grava num só lote, nesta ordem:
- (a) os inversos, em ordem inversa, dos eventos de dados que vêm **depois** do evento `verificar.responder` daquele grupo no **lote da resposta vigente**. Esses eventos são as operações da resposta vigente, inclusive os de `SEM` e os `estado.mudar` compostos com elas. O próprio `verificar.responder` e os eventos antes dele não entram: um lote de resposta também guarda os inversos da resposta anterior, e eles não podem ser invertidos de novo (senão, a partir da terceira resposta, uma resposta antiga voltaria). O **lote da resposta vigente** (corrigido na revisão da Tarefa 5) é o lote original de resposta que ainda está valendo; um lote desfeito ou revertido por restauração não conta. Acha-se reaplicando, na ordem de `n`, os lotes que têm um `verificar.responder` daquele grupo e os lotes com `ponto.restaurar`: um lote original (sem `desfaz_lote`) passa a ser o vigente; um lote que desfaz um lote que aplicou um original (o próprio original ou um refazer) devolve o vigente que havia antes daquele lote; um lote que refaz (desfaz um desfazer) torna vigente o original a que a cadeia de desfazer e refazer leva; um lote com `ponto.restaurar` devolve o vigente que havia no ponto, porque a restauração inverte todos os eventos de dados depois dele (é o resultado desta mesma reaplicação feita só com os lotes cujos eventos têm `n` até o `evento` do ponto, lido de `depois.eventoDoPonto` do `ponto.restaurar` ou de `ponto_salvamento.evento`). Uma restauração para um ponto depois da última resposta do grupo, portanto, não muda o vigente. Sem vigente (nada respondido, nenhuma resposta valendo no ponto restaurado, ou se o `verificar.responder` do vigente não leva à `resposta_atual`), (a) fica vazio;
- (b) um só evento `verificar.responder`, com `antes` = resposta vigente e `depois` = nova;
- (c) as operações da resposta nova (seção 1.3), inclusive os eventos de `SEM` compostos com elas (seção 2.2). O `sim` das ampliações é composto na hora: `estado.mudar` para `confiavel` dos membros com estado `nao_revisado` (os outros são pulados com aviso).

Responder só é aceito para grupo com `respostas` cujo SHA-256 está em `RESPOSTAS_CONFERIDAS` (seção 1.3); senão recusa com `'Este grupo aguarda a conferência do pesquisador.'`.

(v1.7) Conflito nos inversos de (a) (um comentário do grupo mexido à mão depois da resposta vigente) recusa a troca inteira, sem gravar nada, com uma mensagem que lista **todos** os comentários em conflito, pelo rótulo do vídeo e o id (nunca o texto), na ordem dos inversos, até 20, e "e mais N" para o resto: `<Laje|Eduardo> <id>, … mudaram depois da resposta atual; a resposta do grupo não foi trocada.` (com um só: `… mudou depois …`).

Ids novos, ao compor um lote:
- aplicação: `max(id)` acima de 999.999 mais 1 (a primeira é 1.000.000);
- `anotacaoId`: `max(id)` mais 1.

Operação cujo alvo já está no estado final é pulada e volta em `avisos`. Se todas as operações forem puladas, nenhum lote é gravado (`lote: 0`).

### 3.3 Desfazer e refazer (B8)
- Pilha de até 40 passos desfazíveis por sessão (desde a abertura do projeto). Importação e aplicação de esquema são um passo só. Gravações seguidas da mesma anotação (a criação ou uma edição e as edições de `anotacao.editar` que vêm logo depois, do mesmo autor, a menos de 2 min uma da outra e sem outro lote no meio) contam como um passo só: desfazer e refazer compensam esses lotes juntos, do último ao primeiro, numa transação só, e conflito em qualquer um recusa tudo.
- Uma ação nova esvazia a pilha de refazer.
- Ao aplicar cada evento inverso, o programa confere que o estado atual do alvo é igual ao `depois` do evento; se algum não for, o lote inteiro é recusado, com mensagem.
- Refazer grava um lote que inverte o lote de desfazer: os eventos do lote original, na ordem original, com `desfaz_lote` = número do lote de desfazer. Descrição "Refazer: …". Num passo agrupado (as gravações seguidas de uma anotação), desfazer e refazer gravam um lote para cada lote do passo, cada um com o seu `desfaz_lote`. Mesma conferência de conflito: o estado atual de cada alvo tem de ser igual ao `depois` do evento do lote de desfazer; senão, o lote inteiro é recusado.
- A pilha zera depois de restaurar ponto ou backup e depois de "reconstruir".

### 3.4 Pontos de salvamento (B3)
- Criar ponto grava `ponto_salvamento` (número do último evento) e o evento de registro `ponto.criar`.
- Restaurar ponto: o programa primeiro cria sozinho o ponto `antes de restaurar <nome>` (automático); depois grava um lote com os inversos de **todos os eventos de dados** com n maior que o do ponto, em ordem inversa, inclusive os de lotes de desfazer, mais o evento de registro `ponto.restaurar`. Pontos e preferências não são afetados.
- (v1.6) Antes de restaurar ponto ou backup, a interface descarrega as edições pendentes (o mesmo mecanismo de `app.antesDeFechar`, seção 4).
- (v1.6) O lote dos inversos tem `desfazivel = 0` (não entra na pilha), embora tenha eventos de dados (exceção à nota de `lote.desfazivel` da seção 2). Cada inverso passa pela conferência da seção 3.3; conflito recusa tudo, com a mensagem "Não foi possível restaurar: o registro não confere com o estado. Use Reconstruir."

### 3.5 Backups
- Arquivo (v1.6): `backups/<AAAAMMDD-HHMMSS>-e<n>-<motivo>.sqlite` (hora local; `n` = último evento), com `<mesmo nome>.json` ao lado:

  ```ts
  { formato: 1, id, criadoEm, evento: number, motivo, bytes, sha256, protegido: boolean }
  ```

  `id` = nome sem extensão, `^\d{8}-\d{6}-e\d+-[a-z-]+(-\d+)?$` (`-<k>` quando repete no mesmo segundo). `.json` cujo `id` difere do nome é ignorado. Motivos: `abertura`, `periodico`, `antes-importacao`, `antes-esquema`, `antes-restauracao`, `manual`, `danificado` (`MotivoBackup`, seção 4).
- Cópia: sai da **conexão de escrita** com `VACUUM INTO ?` (seção 2; nenhum lote pode estar no meio, porque é a mesma thread), exceto o `antes-restauracao` da restauração de backup (abaixo); `PRAGMA integrity_check` e SHA-256 da cópia rodam numa thread à parte.
- Quando: periódico a cada 30 min, só se houve lote desde o último backup; abertura logo depois de abrir para escrita; `manual` por `backup.criar`.
- Espelho: depois de conferido, cópia do `.sqlite` e do `.json` para `<pastaCopias>/<idProjeto>/` (seção 2.4), com a mesma rotação. Falha no espelho não invalida o backup e vira aviso (`backup.aviso`).
- Rotação, depois de cada backup conferido: mantém os 20 mais recentes, o mais recente de cada dia dos últimos 30 dias e todo protegido; só apaga nomes que casam com a regex do `id`; `antes-restauracao`, `danificado` e (v1.7) `manual` são protegidos pelo nome (não só pelo `.json`); o `.json` do `manual` nasce com `protegido: true`, e um `manual` de antes da v1.7 com `protegido: false` no `.json` vale como protegido. Nada é apagado antes de o novo passar na conferência. Espaço livre exigido antes do backup: 2× o tamanho do banco.
- Todo backup é gravado como `backups/<id>.sqlite.parcial` e só é renomeado para `<id>.sqlite` depois de conferido; `projeto.sqlite.restaurando` fica ao lado de `projeto.sqlite` (restauração, abaixo).
- Com menos de 2× o tamanho do banco livre, o backup falha com o código `espaco` e um `backup.aviso`, e nada é apagado.
- Ao abrir para escrita, o programa apaga `backups/*.parcial` que sobraram e recria o `.json` de um `.sqlite` órfão que passe na conferência. (v1.7) A sobra de uma restauração interrompida se resolve antes de qualquer conexão abrir o banco (seção 1.8): com `projeto.sqlite.restaurando` e o diário posto de lado (`projeto.sqlite-journal.restaurando`), o rename não aconteceu, então o diário volta para o lado do banco de antes (o SQLite desfaz a transação interrompida ao abrir) e o `.restaurando` sai; só o `.restaurando`, ele sai; só o diário de lado, ele é do banco antigo já trocado e sai sem ser aplicado.
- (v1.7) Sair do programa (inclusive fechar a janela, que é única e sai do programa) espera o backup em andamento por no máximo 10 s; fechar o projeto, restaurar e abrir outro projeto esperam sem prazo (`parar()` devolve promessa). Todo rename e remoção no Windows tem novas tentativas (5 vezes, 200 ms) em `EPERM`/`EBUSY`.
- Restaurar backup (v1.6; ordem corrigida na v1.7), com o projeto fechado e o backup em andamento terminado:
  1. confere o SHA-256 do backup escolhido (backup que não confere é recusado sem criar cópia nenhuma, porque uma cópia protegida nunca seria apagada) e resolve uma restauração anterior interrompida, como na abertura;
  2. backup `antes-restauracao` (protegido) do banco atual, por uma conexão aberta só para essa cópia (`VACUUM INTO ?`), porque o projeto está fechado; com `banco-ausente`, este passo é pulado. Se o banco atual não abre, copia o arquivo como `<data>-e0-danificado.sqlite` (protegido), sem conferência, com `.json` (`protegido: true`, `evento: 0`, `sha256` calculado do arquivo bruto); o `projeto.sqlite-journal` que existir vai junto com essa cópia (nunca fica ao lado do banco restaurado, senão o SQLite o aplicaria ao banco novo). A cópia `danificado` aparece em `backup.listar`, mas nunca é oferecida para restaurar nem tratada como órfã. (v1.7) Banco em uso recusa com a mensagem de em uso; falha ao gravar a cópia (o `.parcial`) depois de o banco já ter sido lido recusa com "Não foi possível gravar a cópia de segurança antes de restaurar. Confira o espaço livre no disco." (disco cheio: a mensagem de espaço); nos dois casos nada muda;
  3. copia para `projeto.sqlite.restaurando`, `fsync`, confere de novo o SHA-256 (é o arquivo que entra no lugar), põe de lado o diário do banco antigo como `projeto.sqlite-journal.restaurando` (a cópia dele já foi com a do passo 2), renomeia por cima de `projeto.sqlite` e então apaga o diário posto de lado;
  4. acrescenta uma linha em `diario/restauracoes.log`: `<ISO>\t<autor>\t<id do backup>\t<id do antes-restauracao>` (no lugar do `antes-restauracao`, o id da cópia `danificado` quando foi ela; vazio quando o passo 2 foi pulado);
  5. reabre pela sequência de checagens (seção 1.8);
  6. zera a pilha de desfazer.
- Restaurar backup exige modo administrador (`backup.restaurar`), exceto a restauração guiada de banco danificado, ausente ou com cadeia quebrada (`projeto.restaurarGuiado`, seção 4).

## 4. Catálogo IPC

Regras: a interface nunca envia caminhos; todo diálogo de arquivo é aberto pelo principal; cada canal valida a entrada com zod no principal e confere `event.senderFrame` (só a janela principal, origem `sistemica://app`); não há canal genérico. "Admin" = recusado no principal se o modo administrador (preferência do aplicativo) estiver desligado.

```ts
type Alvo = { video: 'L' | 'E'; id: string }
type Operacao =
  | { tipo: 'codigo.adicionar'; alvo: Alvo; codigo: string; citacao: string; fonte: 'especialista'; camada: 'literal' }
  | { tipo: 'codigo.remover'; alvo: Alvo; aplicacaoId: number }
  | { tipo: 'codigo.reativar'; alvo: Alvo; aplicacaoId: number }
  | { tipo: 'posicao.mudar'; alvo: Alvo; valor: 'A' | 'C' | 'I' }
  | { tipo: 'ironia.mudar'; alvo: Alvo; valor: '' | 'a favor' | 'contra' }
  | { tipo: 'estado.mudar'; alvo: Alvo; valor: 'nao_revisado' | 'analisar' | 'nao_confiavel' | 'confiavel' | 'analisado' }
  | { tipo: 'origem.mudar'; alvo: Alvo; valor: string }
  | { tipo: 'comentario_rapido.mudar'; alvo: Alvo; valor: string }
  | { tipo: 'atores.mudar'; alvo: Alvo; valor: { ator: string; regra: string }[] }
  | { tipo: 'anotacao.criar'; alvo: Alvo; texto: string }
  | { tipo: 'anotacao.editar' | 'anotacao.remover'; alvo: Alvo; anotacaoId: number; texto?: string }
  | { tipo: 'codigo.criar'; id: string; nome: string; supercategoria: string }
  | { tipo: 'categoria.renomear'; codigo: string; nome: string }
```
O principal calcula `antes`. Operação cujo alvo já está no estado final é pulada e volta em `avisos`; se todas forem puladas, `lote: 0` (seção 3.2).

Os tipos compartilhados citados abaixo e na seção 2.4 (`LinhaTabela`, `Ficha`, `CodigoInfo`, `PilhaEstado`, `FiltroTabela`, `EventoResumo`) estão em `src/compartilhado/tipos.ts` (Tarefa 2 da Etapa 1); este contrato não os repete. `ResultadoLote` e `Recusa` também estão lá.

Tipos compartilhados novos (v1.6; a Tarefa 2 da Etapa 2 os cria em `src/compartilhado/tipos.ts`; `RespostaAbrirProjeto` sai de `src/preload/api.d.ts` para lá):

```ts
type MotivoBackup = 'abertura' | 'periodico' | 'antes-importacao' | 'antes-esquema' | 'antes-restauracao' | 'manual' | 'danificado'
type BackupInfo = { id: string; criadoEm: string; evento: number; motivo: MotivoBackup; bytes: number; protegido: boolean }
type PontoInfo = { id: number; nome: string; evento: number; autor: string; criadoEm: string; automatico: boolean }
type GrupoResumo = { id: string; titulo: string; explicacao: string; membros: number; temResposta: boolean; conferido: boolean; respostaAtual: 'sim' | 'nao' | null; operacoesNao: number }
type RespostaAbrirProjeto =
  | { somenteLeitura: boolean; motivo?: string; videoDisponivel: Record<'L' | 'E', boolean>; backups?: BackupInfo[] }
  | { erro: 'banco-danificado' | 'banco-ausente'; backups: BackupInfo[] }
  | { erro: 'em-uso' | 'sem-acesso' | 'versao-nova' | 'manifesto-invalido' }   // manifesto-invalido: v1.7
```

| Canal | Entrada | Saída | Permissão |
|---|---|---|---|
| `app.versao` | — | `string` | comum |
| `prova.banco` (Etapa 0 e `--fumaca`) | — | `{ motor, versaoSqlite, pragmas, ok }` | comum |
| `preferencias.obter` / `preferencias.mudar` | — / `{ chave, valor }` | — | comum (o modo administrador liga por aqui, sem senha); `preferencias.mudar` nunca aceita `pastaCopias` (v1.6) |
| `projeto.abrirPacote` | — (diálogo) | `{ idProjeto } \| { erro: 'cancelado' \| 'invalido' \| 'falha'; detalhe? } \| { erro: 'ja-instalado'; detalhe; idProjeto }` (o `idProjeto` permite à interface oferecer abrir o projeto já instalado) — `detalhe` em português, sem texto de comentário; `falha` = erro de disco ou permissão, não pacote ruim (v1.4) | comum |
| `projeto.embutido` | — ou `{ esperar: true }` | `{ estado: 'nenhum' } \| { estado: 'instalando' } \| { estado: 'pronto'; idProjeto } \| { estado: 'ja-instalado'; idProjeto } \| { estado: 'erro'; detalhe }` — sem entrada, o estado agora; com `esperar`, quando a instalação da partida terminar; `ja-instalado`: o projeto já estava instalado e o existente fica (a interface avisa uma vez); `detalhe` em português, sem texto de comentário (v1.5) | comum |
| `projeto.listar` | — | `{ idProjeto, titulo, ultimaAbertura }[]` | comum |
| `projeto.abrir` | `{ idProjeto }` | `RespostaAbrirProjeto` (v1.6): `{ somenteLeitura, motivo?, videoDisponivel, backups?: BackupInfo[] } \| { erro: 'banco-danificado' \| 'banco-ausente'; backups: BackupInfo[] } \| { erro: 'em-uso' \| 'sem-acesso' \| 'versao-nova' \| 'manifesto-invalido' }` (`manifesto-invalido`: v1.7, sem backups e sem restauração guiada); checagens na seção 1.8 | comum |
| `projeto.restaurarGuiado` (v1.6) | `{ idProjeto, idBackup }` | `RespostaAbrirProjeto \| { erro: 'recusado'; detalhe: string }` | comum; só aceito quando a última abertura daquele projeto nesta sessão deu `banco-danificado`, `banco-ausente` ou cadeia quebrada; fecha antes o projeto aberto em leitura |
| `projeto.mostrarPasta` | — | — | comum |
| `projeto.exportarPacote` | `{ comVideos: boolean }` (diálogo) | `{ ok } \| { erro }` | comum |
| `tabela.obter` | — | todas as linhas leves (4.335) com as colunas da Tabela mestre (`LinhaTabela[]`); filtro, contagens de valores e localizar na interface (B17) | comum |
| `tabela.linhas` | `{ alvos: Alvo[] }` | `LinhaTabela[]` | comum |
| `comentario.obter` | `Alvo` | ficha completa (`Ficha`) | comum |
| `transcricao.obter` | `{ video }` | `Segmento[]` | comum |
| `livro.obter` | — | códigos, definições, regras, contagens; na Etapa 1, `CodigoInfo[]` com `comentarios` (nº de comentários com o código ativo) | comum |
| `lote.aplicar` | `{ descricao, operacoes: Operacao[] }` | `{ lote, avisos, alvos: Alvo[], pilha: PilhaEstado }` | comum para posição, ironia, estado, origem, comentário rápido, anotações e atores; admin para `codigo.*` e `categoria.renomear` |
| `desfazer` / `refazer` | — | `{ lote, avisos, resumo, alvos: Alvo[], pilha: PilhaEstado } \| { recusado, motivo, pilha: PilhaEstado }` (`avisos` sempre `[]`; v1.4) | comum, também para lotes de código (desfazer restaura o estado anterior; v1.4) |
| `pilha.obter` | — | `PilhaEstado` | comum |
| `ponto.criar` / `ponto.listar` / `ponto.restaurar` | `{ nome }` (1 a 120 caracteres depois de `trim`) / — / `{ id }` | `{ id } \| Recusa` / `PontoInfo[]` / `ResultadoLote \| Recusa` (v1.6; seção 3.4) | comum / comum / admin |
| `historico.consultar` / `historico.exportar` | `{ alvo?: Alvo; pagina: number }` (50 por página, mais recentes primeiro) / — (diálogo) | `EventoResumo[]` / `{ ok }` | comum |
| `reconstruir.conferir` / `reconstruir.substituir` | — / `{ idConferencia }` | `{ igual, diferencas: string[] }` (no máximo 50 diferenças) / — | comum / admin |
| `app.antesDeFechar` (evento do principal) / `app.prontoParaFechar` | — / — | — | comum; descarga ao fechar: o principal manda `app.antesDeFechar`, espera `app.prontoParaFechar` por até 3 s e então fecha o projeto e a janela |
| `backup.criar` / `backup.listar` / `backup.restaurar` / `backup.exportar` / `backup.escolherPasta` | — / — / `{ id }` / `{ id }` (diálogo) / — (diálogo) | `{ ok: true; id } \| { erro: string }` (motivo `manual`, protegido) / `BackupInfo[] \| SemProjeto` / `RespostaAbrirProjeto \| Recusa \| SemProjeto` (a interface recarrega tudo) / `{ ok: true } \| { erro: string }` / `{ pasta: string } \| { erro: 'cancelado' }` (v1.6; seção 3.5). (v1.7) Sem projeto aberto, `backup.criar`, `backup.listar`, `backup.restaurar` e `backup.exportar` devolvem `SemProjeto` (`{ erro: 'sem-projeto' }`). Ids de backup validados pela regex da seção 3.5 e resolvidos contra `listarBackups`, nunca concatenados em caminho | comum / comum / admin (a restauração guiada é `projeto.restaurarGuiado`) / comum / comum |
| `backup.aviso` (evento do principal, v1.6) | — | `string`, uma vez por motivo e sessão, sem texto de comentário; (v1.7) leva também o aviso de vídeo desligado pela conferência do SHA-256 em segundo plano (seção 1.8, i), apesar do nome do canal | — |
| `verificar.grupos` / `verificar.membros` / `verificar.responder` | — / `{ grupo }` / `{ grupo, resposta: 'sim' \| 'nao' \| null }` | `GrupoResumo[]` / `Alvo[]` / `ResultadoLote \| Recusa` (v1.6) | comum (o principal lê as operações guardadas da resposta). `verificar.responder` grava um lote só, um passo de desfazer, com os inversos, o evento `verificar.responder` e as operações da resposta nova, inclusive os `estado.mudar` compostos pelo `sim` (seção 3.2); recusado para grupo não conferido (seção 1.3); (v1.7) conflito nos inversos recusa com a lista de todos os comentários em conflito (seção 3.2) |
| `revisao.revisadosHoje` (v1.6) | — | `number`: comentários distintos cujo último `estado.mudar` de hoje, no fuso local, levou a um estado revisado (`confiavel`, `nao_confiavel` ou `analisado`) | comum |
| `estatisticas.consultar` | `{ recorte }` | contagens | comum |
| `esquema.listar` / `esquema.salvar` / `esquema.simular` / `esquema.ativar` | — / esquema / esquema / `{ id \| null }` | — | comum / comum / comum / admin |
| `exportar.xlsx` / `exportar.csv` / `exportar.ods` / `exportar.qdpx` / `exportar.grafico` | `{ vista? }` ou `{ grafico, formato }` (diálogo) | `{ ok } \| { erro }` | comum |
| `importar.xlsx.analisar` / `importar.qdpx.analisar` | — (diálogo) | `{ idAnalise, diferencas, conflitos }` | admin |
| `importar.aplicar` | `{ idAnalise, escolhas }` | `{ lote }` | admin |
| `diagnostico.exportar` | — (diálogo) | `{ ok }` | comum |
| `link.abrirExterno` | `{ url }` (só `https:`) | — | comum, com confirmação |

### 4.1 Ganchos de teste

Valem só fora do instalador e com `SISTEMICA_TESTE=1`:
- `SISTEMICA_DADOS_APP` troca `userData` e a raiz dos projetos (seção 1.5);
- `SISTEMICA_PACOTE` substitui o diálogo de `projeto.abrirPacote`;
- (v1.4) no processo principal, para os testes de ponta a ponta lerem com `app.evaluate`: `__sistemicaChamadas` (chamadas por canal), `__sistemicaRemetenteValido` (a conferência de remetente, para provar que um subquadro é recusado), `__sistemicaCanceladas`, `__sistemicaFaixas` e `__sistemicaFluxos` (pedidos de mídia). Nenhum existe no instalador.
- (v1.5) `SISTEMICA_PROJETO_EMBUTIDO` faz uma pasta valer como a `resources/projeto` do instalador "com projeto"; no instalador, a pasta é sempre `process.resourcesPath/projeto`.
- (v1.6) `SISTEMICA_CONFERIDAS` substitui `RESPOSTAS_CONFERIDAS` (seção 1.3): `grupo=sha256,grupo=sha256`, ou `*` para todos os grupos do pacote. No instalador vale sempre `RESPOSTAS_CONFERIDAS`.
