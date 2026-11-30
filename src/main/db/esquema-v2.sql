-- DDL da v2 (v1.8; user_version = 2). Cópia literal do fim do bloco SQL de docs/contratos.md, seção 2. Roda depois de
-- esquema.sql num banco novo e, num banco v1 aberto para escrita, na transação da migração (migracoes.ts).
CREATE TABLE ator_info (ator TEXT PRIMARY KEY, pais TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL DEFAULT '' CHECK (tipo IN ('','pessoa','partido','governo','instituicao','outro')), fonte TEXT NOT NULL CHECK (fonte IN ('sugestao','pesquisador')));  -- por evento (ator.classificar)
ALTER TABLE esquema_agrupamento ADD COLUMN atualizado_em TEXT NOT NULL DEFAULT '';
