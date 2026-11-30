-- Esquema do banco v1 (user_version = 1). Cópia literal do bloco SQL de docs/contratos.md, seção 2, até antes do
-- "DDL da v2" (que está em esquema-v2.sql). Um teste confere que os dois arquivos, um depois do outro, continuam iguais
-- ao bloco. Os comandos nunca mudam: um banco novo roda este arquivo e depois as migrações (migracoes.ts).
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
  -- v1.8: os esquemas salvos (até 50), todos 'rascunho'; nome = conteudo.nome; conteudo = JSON do Esquema (seção 2.5)
CREATE TABLE projeto_config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);  -- só o esquema ativo (por evento): chave 'esquema_ativo', valor = JSON do Esquema
CREATE TABLE grupo_verificar (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, explicacao TEXT NOT NULL, respostas TEXT, resposta_atual TEXT);
CREATE TABLE grupo_membro (grupo TEXT NOT NULL REFERENCES grupo_verificar(id), video TEXT NOT NULL, id TEXT NOT NULL,
  PRIMARY KEY (grupo, video, id), FOREIGN KEY (video, id) REFERENCES comentario(video, id)) WITHOUT ROWID;
CREATE TABLE qdpx_guid (tipo TEXT NOT NULL CHECK (tipo IN ('documento','codigo','selecao','usuario')), chave TEXT NOT NULL, guid TEXT NOT NULL, PRIMARY KEY (tipo, chave)) WITHOUT ROWID;
