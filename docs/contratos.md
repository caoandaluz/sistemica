# Contratos do Sistemica (v1)

26/11/2026. Definem o que as etapas 1 a 4 seguem. Mudança aqui exige nova versão deste documento e, quando tocar o banco, uma migração (`user_version`).

## 1. Pasta de projeto

O programa instala o projeto, a partir de um pacote `.zip` ("Abrir pacote"), numa pasta local que ele controla:
- Windows: `%APPDATA%\Sistemica\projetos\<idProjeto>\`
- macOS: `~/Library/Application Support/Sistemica/projetos/<idProjeto>/`

```
<idProjeto>/
  projeto.sqlite           banco de trabalho
  projeto.trava            trava de uso (pid, máquina, data); trava com mais de 2 min sem renovação é considerada velha
  manifesto.json           ver 1.1
  origem/                  somente leitura depois de instalada
    corpus_comentarios.csv
    mestre.jsonl
    mapa-dos-videos.json
    transcricao-L.json     segmentos (ver 1.2)
    transcricao-E.json
    momentos-nao-casados.json
    grupos-verificar.json  ver 1.3
    livro-de-codigos.md
  midia/
    video-L.mp4
    video-E.mp4
  backups/                 cópias do banco (ver 3.5)
  diario/                  restauracoes.log (texto, só acréscimo) e erros.log (rotativo, sem texto de comentário)
```

O pacote `.zip` tem a mesma estrutura sem `projeto.sqlite`, `projeto.trava`, `backups/` e `diario/`. Ao instalar, o programa confere o manifesto, cria o banco a partir da origem e grava o evento 1 (`projeto.criar`).

Se a pasta do projeto estiver sob OneDrive, Google Drive, iCloud Drive ou Dropbox (detecção pelo caminho e, no Windows, pelo atributo de arquivo de nuvem), o projeto abre só em leitura, com explicação.

### 1.1 manifesto.json

```ts
const Manifesto = z.object({
  formato: z.literal(1),
  idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/),
  criadoEm: z.string().datetime(),
  origem: z.record(z.string(), z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().nonnegative() })),
  midia: z.record(z.enum(['L', 'E']), z.object({ arquivo: z.string(), bytes: z.number().int().positive(), modificadoEm: z.string().datetime(), sha256: z.string().regex(/^[0-9a-f]{64}$/).optional() })),
  numeros: z.object({ comentarios: z.number().int(), aplicacoes: z.number().int(), paresDistintos: z.number().int() }),
}).strict();
```

Ao abrir: origem textual com SHA-256 diferente bloqueia a escrita; vídeo ausente ou com tamanho/data diferentes abre em modo degradado (sem vídeo), com aviso; o SHA-256 dos vídeos é conferido só sob demanda.

### 1.2 Transcrição

```ts
type Segmento = { id: number; inicio: number; fim: number; texto: string; marcas: string[] } // segundos; marcas: 'recuperado', 'so-legenda', 'lingua:<nome>'
```

### 1.3 grupos-verificar.json

```ts
type GrupoVerificar = {
  id: string;                    // 'pergunta-1' … 'pergunta-9', 'duvidas', 'r10-h4', 'r13-h3', 'divergencias', 'r17', 'video-r8-r9-r16', 'ironia', 'contrario', 'raros', 'seis-ou-mais', 'coordenada'
  titulo: string; explicacao: string;
  membros: { video: 'L' | 'E'; id: string }[];   // congelados na preparação
  operacoes?: { sim: OperacaoProposta[]; nao: OperacaoProposta[] }  // só perguntas e ampliações; conferidas pelo pesquisador
}
type OperacaoProposta = { video: 'L' | 'E'; id: string; tipo: TipoEvento; dados: unknown }
```

## 2. Banco v1 (`user_version = 1`)

Pragmas: `journal_mode=DELETE`, `synchronous=FULL`, `fullfsync=ON` (macOS), `foreign_keys=ON`, `trusted_schema=OFF`.

```sql
CREATE TABLE comentario (
  video TEXT NOT NULL CHECK (video IN ('L','E')), id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('comentario','resposta')), pai TEXT,
  autor TEXT NOT NULL, data TEXT NOT NULL, curtidas INTEGER NOT NULL, texto TEXT NOT NULL,
  exclusao TEXT NOT NULL DEFAULT '', coordenada INTEGER NOT NULL DEFAULT 0, amostra TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id)
) WITHOUT ROWID;

CREATE TABLE codigo (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, supercategoria TEXT NOT NULL, definicao TEXT NOT NULL DEFAULT '', ordem INTEGER NOT NULL, ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE aplicacao (
  id INTEGER PRIMARY KEY,                     -- identificador próprio (A4)
  video TEXT NOT NULL, comentario TEXT NOT NULL, codigo TEXT NOT NULL REFERENCES codigo(id),
  citacao TEXT NOT NULL DEFAULT '', fonte TEXT NOT NULL CHECK (fonte IN ('comentario','video','pai','especialista')),
  regra TEXT NOT NULL DEFAULT '', trecho_video TEXT NOT NULL DEFAULT '',
  camada TEXT NOT NULL CHECK (camada IN ('literal','r17')),
  proveniencia TEXT NOT NULL,                 -- 'origem:<origem_registro>' ou 'evento:<n>'
  ativa INTEGER NOT NULL DEFAULT 1,           -- 0 = removida por evento (nunca apagada)
  FOREIGN KEY (video, comentario) REFERENCES comentario(video, id)
);
CREATE INDEX aplicacao_comentario ON aplicacao (video, comentario) WHERE ativa = 1;
CREATE INDEX aplicacao_codigo ON aplicacao (codigo) WHERE ativa = 1;

CREATE TABLE comentario_estado (
  video TEXT NOT NULL, id TEXT NOT NULL,
  posicao TEXT NOT NULL CHECK (posicao IN ('A','C','I')), ironia TEXT NOT NULL DEFAULT '' CHECK (ironia IN ('','a favor','contra')),
  origem_declarada TEXT NOT NULL DEFAULT '', regra_posicao TEXT NOT NULL DEFAULT '', trecho_video_posicao TEXT NOT NULL DEFAULT '',
  duvida TEXT NOT NULL DEFAULT '', nota_codificador TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'nao_revisado' CHECK (estado IN ('nao_revisado','analisar','nao_confiavel','confiavel','analisado')),
  comentario_rapido TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id), FOREIGN KEY (video, id) REFERENCES comentario(video, id)
) WITHOUT ROWID;

CREATE TABLE ator_comentario (video TEXT NOT NULL, id TEXT NOT NULL, ator TEXT NOT NULL, regra TEXT NOT NULL DEFAULT '', PRIMARY KEY (video, id, ator)) WITHOUT ROWID;
CREATE TABLE momento (video TEXT NOT NULL, id TEXT NOT NULL, ordem INTEGER NOT NULL, inicio REAL NOT NULL, fim REAL NOT NULL, texto TEXT NOT NULL, base TEXT NOT NULL, segmentos TEXT NOT NULL, PRIMARY KEY (video, id, ordem)) WITHOUT ROWID;
CREATE TABLE anotacao (id INTEGER PRIMARY KEY, video TEXT NOT NULL, comentario TEXT NOT NULL, autor TEXT NOT NULL, criada_em TEXT NOT NULL, texto TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 1);

CREATE TABLE lote (
  n INTEGER PRIMARY KEY,                       -- um passo de desfazer
  autor TEXT NOT NULL, criado_em TEXT NOT NULL, descricao TEXT NOT NULL,
  desfaz_lote INTEGER REFERENCES lote(n)       -- preenchido quando o lote é um desfazer
);
CREATE TABLE evento (
  n INTEGER PRIMARY KEY,                       -- número sequencial; a hora é só informação
  lote INTEGER NOT NULL REFERENCES lote(n),
  tipo TEXT NOT NULL, versao INTEGER NOT NULL DEFAULT 1,
  alvo TEXT NOT NULL, antes TEXT NOT NULL, depois TEXT NOT NULL,   -- JSON
  motivo TEXT NOT NULL DEFAULT '',
  hash_anterior TEXT NOT NULL, hash TEXT NOT NULL                   -- sha256(hash_anterior || conteúdo canônico)
);
CREATE TABLE ponto_salvamento (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, evento INTEGER NOT NULL REFERENCES evento(n), autor TEXT NOT NULL, criado_em TEXT NOT NULL);
CREATE TABLE esquema_agrupamento (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, modo TEXT NOT NULL CHECK (modo IN ('agrupar','fundir')), conteudo TEXT NOT NULL, situacao TEXT NOT NULL CHECK (situacao IN ('rascunho','aplicado')));
CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);  -- esquema ativo, nome de quem usa, modo administrador
CREATE TABLE grupo_verificar (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, explicacao TEXT NOT NULL, operacoes TEXT);
CREATE TABLE grupo_membro (grupo TEXT NOT NULL REFERENCES grupo_verificar(id), video TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (grupo, video, id)) WITHOUT ROWID;
CREATE TABLE qdpx_guid (tipo TEXT NOT NULL CHECK (tipo IN ('documento','codigo','selecao','usuario')), chave TEXT NOT NULL, guid TEXT NOT NULL, PRIMARY KEY (tipo, chave)) WITHOUT ROWID;
```

**Regra do "SEM"** (A4): `SEM` nunca é gravado como aplicação ativa ao lado de um tema. Quando um lote acrescenta o primeiro código diferente de `SEM`, a aplicação `SEM` ativa daquele comentário é desativada no mesmo lote; quando um lote remove o último código diferente de `SEM`, uma aplicação `SEM` é acrescentada no mesmo lote. Contagens contam códigos distintos ativos por comentário, sem `SEM`, separando as camadas `literal` e `r17`.

## 3. Eventos, lotes e desfazer

### 3.1 Princípios
- Toda mudança no estado acontece por um lote com um ou mais eventos, na **mesma transação** que muda as tabelas de estado. Se a transação falha, nada muda (nem estado nem registro).
- Eventos nunca são apagados nem editados. O registro só cresce.
- Cada evento é autossuficiente: `antes` e `depois` bastam para refazer ou desfazer sem consultar outra fonte.
- `hash` encadeia os eventos: `sha256(hash_anterior + JSON canônico de {n, lote, tipo, versao, alvo, antes, depois, motivo})`; o primeiro usa `hash_anterior = '0' × 64`. "Reconstruir" e a checagem ao abrir conferem a cadeia.

### 3.2 Tipos

| Tipo | alvo | antes / depois |
|---|---|---|
| `projeto.criar` | idProjeto | `{}` / `{ formato, numeros }` |
| `codigo.adicionar` | `L:C0001` | `null` / `{ aplicacaoId, codigo, citacao, fonte, regra, trecho_video, camada }` |
| `codigo.remover` | `L:C0001` | `{ aplicacaoId, ... }` / `null` |
| `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `origem.mudar`, `comentario_rapido.mudar` | `L:C0001` | valor anterior / valor novo |
| `atores.mudar` | `L:C0001` | lista anterior (com regra) / lista nova |
| `anotacao.criar`, `anotacao.editar`, `anotacao.remover` | `anotacao:<id>` | texto anterior / texto novo (`null` quando não existe) |
| `categoria.renomear` | `codigo:<id>` | nome anterior / nome novo |
| `esquema.ativar` | `config:esquema_ativo` | esquema anterior (conteúdo completo) / esquema novo (conteúdo completo) |
| `config.mudar` | `config:<chave>` | valor anterior / valor novo |
| `importacao.aplicar` | `arquivo:<sha256>` | `{}` / `{ arquivo, linhaDeBase, resumo }` (as mudanças em si são os demais eventos do mesmo lote) |
| `ponto.criar` | `ponto:<id>` | `null` / `{ nome, evento }` |
| `ponto.restaurar` | `ponto:<id>` | `{ eventoAtual }` / `{ eventoDoPonto }` (os eventos compensatórios são os demais do lote) |

Um lote de desfazer contém os eventos inversos (antes e depois trocados), na ordem inversa, e tem `desfaz_lote` preenchido. Refazer é desfazer o lote de desfazer.

### 3.3 Desfazer
- Pilha de até 40 lotes por sessão (sessão = desde a abertura do projeto). Desfazer de importação e de aplicação de esquema é um passo só.
- A pilha zera depois de restaurar ponto ou backup e depois de "reconstruir".
- Desfazer um lote cujo alvo foi mudado depois por outro lote ainda não desfeito: recusado, com mensagem explicando qual lote veio depois.

### 3.4 Pontos de salvamento
- Criar ponto grava `ponto_salvamento` (com o número do último evento) e um evento `ponto.criar`.
- Restaurar ponto gera um lote com os eventos compensatórios de todos os lotes posteriores ao ponto (em ordem inversa), mais o evento `ponto.restaurar`.

### 3.5 Backups
- Feitos com `VACUUM INTO` (ou a API de backup do motor), em processo utilitário, seguidos de `PRAGMA integrity_check` na cópia e SHA-256; o nome leva data, número do último evento e motivo (`abertura`, `periodico`, `antes-importacao`, `antes-esquema`, `antes-restauracao`, `manual`).
- Rotação: mantém os 20 mais recentes e um por dia dos últimos 30 dias; nunca apaga backups `antes-restauracao` nem os ligados a pontos com nome. Só apaga depois que o novo backup passou na checagem. Confere espaço livre (2× o tamanho do banco) antes.
- Restaurar backup: faz um backup `antes-restauracao` do banco atual (protegido), substitui o banco, anota em `diario/restauracoes.log` e zera a pilha de desfazer.

## 4. Catálogo IPC

Regras: a interface nunca envia caminhos; todo diálogo de arquivo é aberto pelo processo principal; cada canal valida a entrada com zod no principal e confere `event.senderFrame` (só a janela principal, origem `sistemica://app`); não há canal genérico. "Admin" = recusado no principal se o modo administrador estiver desligado.

| Canal | Entrada | Saída | Permissão |
|---|---|---|---|
| `app.versao` | — | `string` | comum |
| `prova.banco` (só Etapa 0 e `--fumaca`) | — | `{ motor, pragmas, ok }` | comum |
| `projeto.abrirPacote` | — (abre diálogo) | `{ idProjeto } \| { erro }` | comum |
| `projeto.abrir` | `{ idProjeto }` | `{ somenteLeitura, motivo?, videoDisponivel: Record<'L'\|'E', boolean> }` | comum |
| `projeto.listar` | — | `{ idProjeto, titulo, ultimaAbertura }[]` | comum |
| `comentarios.consultar` | `{ filtros, ordenacao, pagina, tamanho }` | `{ linhas, total }` | comum |
| `comentario.obter` | `{ video, id }` | ficha completa | comum |
| `transcricao.obter` | `{ video }` | `Segmento[]` | comum |
| `lote.aplicar` | `{ descricao, operacoes: Operacao[] }` | `{ lote, avisos }` | comum para posição, ironia, estado, comentário rápido, anotação, atores e as operações de grupos de Verificar; admin para códigos, categorias, esquema |
| `desfazer` / `refazer` | — | `{ lote, resumo } \| { recusado, motivo }` | comum |
| `ponto.criar` / `ponto.listar` / `ponto.restaurar` | `{ nome }` / — / `{ id }` | — | comum / comum / admin |
| `historico.consultar` | `{ filtros, pagina }` | eventos | comum |
| `backup.listar` / `backup.restaurar` / `backup.exportar` | — / `{ id }` / `{ id }` (abre diálogo) | — | comum / admin / comum |
| `verificar.grupos` / `verificar.membros` | — / `{ grupo }` | — | comum |
| `estatisticas.consultar` | `{ recorte }` | contagens | comum |
| `esquema.listar` / `esquema.salvar` / `esquema.simular` | — / esquema / esquema | — | comum / comum / comum |
| `exportar.xlsx` / `exportar.csv` / `exportar.ods` / `exportar.qdpx` | `{ vista? }` (abre diálogo) | `{ ok } \| { erro }` | comum |
| `importar.xlsx.analisar` / `importar.qdpx.analisar` | — (abre diálogo) | `{ idAnalise, diferencas, conflitos }` | admin |
| `importar.aplicar` | `{ idAnalise, escolhas }` | `{ lote }` | admin |
| `config.obter` / `config.mudar` | — / `{ chave, valor }` | — | comum (o modo administrador se liga por aqui, sem senha) |
| `diagnostico.exportar` | — (abre diálogo) | `{ ok }` | comum |
| `link.abrirExterno` | `{ url }` (só `https:`) | — | comum, com confirmação |

`Operacao` é a união discriminada dos tipos de evento editáveis da seção 3.2, com os mesmos campos de `depois` e o alvo; o principal calcula `antes` a partir do estado atual.
