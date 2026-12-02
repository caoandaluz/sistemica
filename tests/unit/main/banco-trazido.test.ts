// O banco trazido num pacote com o trabalho (contrato 1.5, v1.9, e 4.3; D4 = A, Fable I11). `conferirBancoTrazido`
// confere o arquivo antes de ler qualquer linha (tamanho, `user_version`, `sqlite_master` exato, integridade, chaves
// estrangeiras, tamanho de cada célula, número de eventos, pares tipo e classe, esquemas salvos); `montarBancoTrazido`
// confere também a marca (`trabalho/info.json` e o evento 1), a cadeia, monta pela origem sem confiança e compara o
// montado com o trazido. Nenhum motivo leva texto de comentário nem nome vindo do banco trazido.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, test } from 'vitest';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../../src/main/db/criar';
import { COLUNA_SIMPLES } from '../../../src/main/db/aplicar';
import { cargaConfere, TIPOS_COM_CARGA } from '../../../src/main/db/carga-evento';
import { aplicarLote } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { conferirCadeia } from '../../../src/main/projeto/checagens';
import { compararBancos } from '../../../src/main/db/reconstruir';
import { lerMarca } from '../../../src/exportar/modelo';
import {
  conferirBancoTrazido, conferirEstruturaDoBanco, montarBancoTrazido, PARES_TIPO_CLASSE, trabalhoBancoTrazido,
} from '../../../src/main/projeto/bancoTrazido';
import { MENSAGEM_TRAZIDO_INTERROMPIDO } from '../../../src/main/projeto/bancoTrazido-entrada';
import { montarTrazidoNaThread } from '../../../src/main/projeto/bancoTrazido-na-thread';
import type { InfoPacote } from '../../../src/main/projeto/pacote-formato';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { acoesAleatorias } from './acoes-aleatorias';
import { contexto, limparProjetos, novoProjeto, refazerCadeia } from './projeto-teste';

const temporarias: string[] = [];
const novaPasta = () => {
  const p = mkdtempSync(join(tmpdir(), 'sis-trazido-'));
  temporarias.push(p);
  return p;
};
afterAll(() => {
  limparProjetos();
  for (const p of temporarias) rmSync(p, { recursive: true, force: true });
});

const L = (id: string) => ({ video: 'L' as const, id });

/** Um projeto fictício com lotes depois da criação e o "banco trazido": a cópia instantânea dele, como a exportação faz. */
function caso(mexer?: (db: DatabaseSync) => void): { pasta: string; trazido: string; destino: string; info: InfoPacote; idProjeto: string; banco: Banco } {
  const { pasta, banco } = novoProjeto();
  aplicarLote(banco, { descricao: 'Mudar', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }, { tipo: 'posicao.mudar', alvo: L('C0002'), valor: 'C' }] }, contexto());
  aplicarLote(banco, { descricao: 'Anotar', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0003'), texto: 'nota fictícia' }] }, contexto());
  const base = novaPasta();
  const trazido = join(base, 'trazido.sqlite');
  copiaInstantanea(banco, trazido);
  if (mexer) {
    const db = new DatabaseSync(trazido);
    try {
      mexer(db);
    } finally {
      db.close();
    }
  }
  const m = lerMarca(banco);
  const info: InfoPacote = {
    formato: 1, versaoPrograma: '0.4.0', exportadoEm: '2026-11-30T12:00:00.000Z', comVideos: false, idProjeto: m.idProjeto, ultimoEvento: m.ultimoEvento,
    hashUltimoEvento: m.hashUltimoEvento,
  };
  return { pasta, trazido, destino: join(base, 'montado.sqlite'), info, idProjeto: m.idProjeto, banco };
}

/** Tira a permissão de criar arquivos em `pasta` (icacls no Windows; chmod nos outros); devolve quem a devolve. */
function negarEscrita(pasta: string): () => void {
  if (process.platform === 'win32') {
    execFileSync('icacls', [pasta, '/deny', '*S-1-1-0:(WD,AD)'], { stdio: 'ignore' });
    return () => execFileSync('icacls', [pasta, '/remove:d', '*S-1-1-0'], { stdio: 'ignore' });
  }
  chmodSync(pasta, 0o555);
  return () => chmodSync(pasta, 0o755);
}

const recusa = (c: ReturnType<typeof caso>) => montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: c.info, idProjeto: c.idProjeto });
const motivo = (r: ReturnType<typeof conferirBancoTrazido>) => (r.ok ? null : r.motivo);

describe('conferirBancoTrazido', () => {
  test('a cópia instantânea de um banco do programa passa (v2 e v1)', () => {
    const c = caso();
    expect(conferirBancoTrazido(c.trazido)).toEqual({ ok: true, versao: 2 });
    const v1 = join(novaPasta(), 'v1.sqlite');
    criarBancoDaOrigem(c.pasta, undefined, 1, v1);
    expect(conferirBancoTrazido(v1)).toEqual({ ok: true, versao: 1 });
  });

  test('user_version fora de 1 e 2: recusa', () => {
    for (const v of [0, 3]) expect(motivo(conferirBancoTrazido(caso((db) => db.exec(`PRAGMA user_version = ${v}`)).trazido))).toBe(`O banco de trabalho do pacote é de uma versão que este programa não conhece (${v}).`);
  });

  test('sqlite_master exatamente o do programa: uma tabela, um índice, um gatilho ou uma visão a mais, um índice a menos ou com outra definição recusam, sem o nome', () => {
    const casos: [string, string][] = [
      ['CREATE TABLE extra (a)', 'uma tabela a mais'],
      ['CREATE INDEX extra_indice ON comentario (texto)', 'um índice a mais'],
      ['CREATE TRIGGER extra_gatilho AFTER INSERT ON lote BEGIN SELECT 1; END', 'um gatilho a mais'],
      ['CREATE VIEW extra_visao AS SELECT 1 AS x', 'uma visão a mais'],
      ['DROP INDEX evento_alvo', 'um índice a menos'],
      ['DROP INDEX evento_alvo; CREATE INDEX evento_alvo ON evento (tipo)', 'a definição de um índice difere'],
    ];
    for (const [sql, esperado] of casos)
      expect([sql, motivo(conferirBancoTrazido(caso((db) => db.exec(sql)).trazido))]).toEqual([sql, `O banco de trabalho do pacote não tem a estrutura do programa (${esperado}).`]);
  });

  test('arquivo que não é banco, ou banco danificado: recusa', () => {
    const lixo = join(novaPasta(), 'lixo.sqlite');
    writeFileSync(lixo, Buffer.alloc(8192, 0x41));
    expect(motivo(conferirBancoTrazido(lixo))).toBe('O banco de trabalho do pacote não se lê (não é um banco do programa ou está danificado).');
    // páginas do meio estragadas: integrity_check (ou a leitura) não passa
    const c = caso();
    const b = readFileSync(c.trazido);
    const pagina = 4096;
    for (let i = 3 * pagina + 100; i < b.length - pagina; i += pagina) b.fill(0x5a, i, i + 200);
    writeFileSync(c.trazido, b);
    // integrity_check vem logo depois do sqlite_master, antes das varreduras das tabelas (revisão, Opus M1)
    expect(motivo(conferirBancoTrazido(c.trazido))).toBe('O banco de trabalho do pacote não passou na conferência de integridade.');
  });

  test('chave estrangeira que não confere: recusa', () => {
    const c = caso((db) => {
      db.exec('PRAGMA foreign_keys = OFF');
      db.exec("INSERT INTO grupo_membro (grupo, video, id) VALUES ('nao-existe', 'L', 'C0001')");
    });
    expect(motivo(conferirBancoTrazido(c.trazido))).toBe('O banco de trabalho do pacote tem referências entre tabelas que não conferem.');
  });

  test('célula acima de 1 MiB (em bytes), em qualquer tabela: recusa com a tabela e a coluna', () => {
    const c = caso((db) => db.prepare('UPDATE lote SET descricao = ? WHERE n = 2').run('é'.repeat(512 * 1024 + 1)));
    expect(motivo(conferirBancoTrazido(c.trazido))).toBe('O banco de trabalho do pacote tem um valor acima de 1 MiB (lote.descricao).');
    // no limite passa (o tamanho é em bytes do UTF-8: 'é' tem 2)
    expect(conferirBancoTrazido(caso((db) => db.prepare('UPDATE lote SET descricao = ? WHERE n = 2').run('é'.repeat(512 * 1024))).trazido).ok).toBe(true);
  });

  test('número de eventos acima do teto, par tipo e classe fora da tabela, esquemas demais ou fora do formato: recusa', () => {
    const c = caso();
    expect(motivo(conferirBancoTrazido(c.trazido, { eventos: 2 }))).toBe('O banco de trabalho do pacote tem mais de 2 eventos.');
    expect(motivo(conferirBancoTrazido(caso((db) => db.exec("UPDATE evento SET tipo = 'codigo.inventado' WHERE n = 2")).trazido))).toBe(
      'O banco de trabalho do pacote tem um evento de um tipo que o programa não conhece.',
    );
    expect(motivo(conferirBancoTrazido(caso((db) => db.exec("UPDATE evento SET classe = 'registro' WHERE n = 2")).trazido))).toBe(
      'O banco de trabalho do pacote tem um evento de um tipo que o programa não conhece.',
    );
    const esquema = (nome: string) => JSON.stringify({ formato: 1, nome, grupos: [] });
    const comEsquemas = caso((db) => {
      const ins = db.prepare("INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES (?, 'agrupar', ?, 'rascunho', '')");
      ins.run('Um', esquema('Um'));
      ins.run('Dois', esquema('Dois'));
    });
    expect(conferirBancoTrazido(comEsquemas.trazido).ok).toBe(true);
    expect(motivo(conferirBancoTrazido(comEsquemas.trazido, { esquemas: 1 }))).toBe('O banco de trabalho do pacote tem mais de 1 esquemas salvos.');
    const ruim = caso((db) => db.exec(`INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES ('X', 'agrupar', '{"formato":2}', 'rascunho', '')`));
    expect(motivo(conferirBancoTrazido(ruim.trazido))).toBe('O banco de trabalho do pacote tem um esquema salvo fora do formato.');
    const outroNome = caso((db) => db.prepare("INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES ('Outro', 'agrupar', ?, 'rascunho', '')").run(esquema('Um')));
    expect(motivo(conferirBancoTrazido(outroNome.trazido))).toBe('O banco de trabalho do pacote tem um esquema salvo fora do formato.');
  });

  test('acima do teto de 512 MiB (contado no arquivo): recusa antes de abrir', () => {
    const c = caso();
    expect(motivo(conferirBancoTrazido(c.trazido, { bytes: statSync(c.trazido).size - 1 }))).toBe('O banco de trabalho do pacote passa do teto de 512 MiB.');
  });

  test('a tabela de pares tipo e classe cobre os tipos de dados do motor e os de registro do contrato 3.2', () => {
    for (const t of Object.keys(COLUNA_SIMPLES)) expect([t, PARES_TIPO_CLASSE[t]]).toEqual([t, 'dados']);
    // todo tipo de dados da tabela de pares tem a forma da carga conferida na montagem sem confiança (Fable M4)
    expect([...TIPOS_COM_CARGA].sort()).toEqual(Object.keys(PARES_TIPO_CLASSE).filter((t) => PARES_TIPO_CLASSE[t] === 'dados').sort());
    for (const t of ['projeto.criar', 'projeto.migrar', 'esquema.propor', 'importacao.aplicar', 'ponto.criar', 'ponto.restaurar']) expect([t, PARES_TIPO_CLASSE[t]]).toEqual([t, 'registro']);
    for (const t of ['codigo.adicionar', 'codigo.remover', 'atores.mudar', 'anotacao.criar', 'anotacao.editar', 'anotacao.remover', 'codigo.criar', 'categoria.renomear', 'esquema.ativar', 'ator.classificar', 'verificar.responder', 'qdpx.guid'])
      expect([t, PARES_TIPO_CLASSE[t]]).toEqual([t, 'dados']);
  });

  test('carga de atores.mudar com mais de 200 atores (num lado ou no outro) não confere: pacote forjado ou replay recusa', () => {
    const lista = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ ator: `Ator ${i}`, regra: '' })));
    expect(cargaConfere({ tipo: 'atores.mudar', antes: lista(0), depois: lista(200) })).toBe(true);
    expect(cargaConfere({ tipo: 'atores.mudar', antes: lista(0), depois: lista(201) })).toBe(false);
    expect(cargaConfere({ tipo: 'atores.mudar', antes: lista(201), depois: lista(1) })).toBe(false);
  });

  test('conferirEstruturaDoBanco (a parte barata, que a exportação também roda) acha o índice a mais na conexão aberta', () => {
    const c = caso((db) => db.exec('CREATE INDEX extra_indice ON comentario (texto)'));
    const b = abrirBanco(c.trazido, { somenteLeitura: true, desconfiado: true });
    try {
      expect(conferirEstruturaDoBanco(b)).toEqual({ ok: false, motivo: 'O banco de trabalho do pacote não tem a estrutura do programa (um índice a mais).' });
    } finally {
      b.fechar();
    }
  });
});

describe('conferências da volta: ordem, progresso, carga dos eventos (revisão dos Steps 4 a 6)', () => {
  test('evento de outra versão (versao 2): recusa antes de montar', () => {
    const c = caso((db) => db.exec('UPDATE evento SET versao = 2 WHERE n = 2'));
    expect(motivo(conferirBancoTrazido(c.trazido))).toBe('O banco de trabalho do pacote tem um evento de uma versão que o programa não conhece.');
  });

  test('carga dos eventos conferida à risca (Fable M4): objeto no lugar de texto, ordem que não é inteiro; o evento só pelo número e pelo tipo', () => {
    const comCodigo = (mexer: string) =>
      caso((db) => {
        db.exec(mexer);
        refazerCadeia(db);
      });
    const montarCom = (c: ReturnType<typeof caso>) => {
      const db = new DatabaseSync(c.trazido, { readOnly: true });
      const u = db.prepare('SELECT hash FROM evento ORDER BY n DESC LIMIT 1').get() as { hash: string };
      db.close();
      return montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: { ...c.info, hashUltimoEvento: u.hash }, idProjeto: c.idProjeto });
    };
    for (const [mexer, tipo] of [
      [`UPDATE evento SET depois = json_set(depois, '$.texto', json('{"a":1}')) WHERE tipo = 'anotacao.criar'`, 'anotacao.criar'],
      [`UPDATE evento SET depois = json_set(depois, '$.anotacaoId', '7') WHERE tipo = 'anotacao.criar'`, 'anotacao.criar'],
      [`UPDATE evento SET depois = json('{"a":1}') WHERE tipo = 'posicao.mudar'`, 'posicao.mudar'],
      [`UPDATE evento SET antes = json('[1]') WHERE tipo = 'estado.mudar'`, 'estado.mudar'],
    ] as const) {
      const r = montarCom(comCodigo(mexer)) as { recusa: string };
      expect([mexer, r.recusa]).toEqual([mexer, expect.stringMatching(new RegExp(`^O banco de trabalho do pacote não se monta a partir da origem: o evento \\d+ \\(${tipo.replace('.', '\\.')}\\) está fora do formato\\.$`))]);
    }
  });

  test('codigo.criar com o nome objeto ou a ordem em texto (Fable M4): recusa; o mesmo projeto sem a mexida monta', () => {
    const base = () => {
      const c = caso();
      aplicarLote(c.banco, { descricao: 'Criar', operacoes: [{ tipo: 'codigo.criar', id: 'NOVO1', nome: 'Código novo', supercategoria: 'Outros' }] }, contexto(true));
      return c;
    };
    const comMexida = (mexer: string | null) => {
      const c = base();
      const trazido = `${c.trazido}.2`;
      copiaInstantanea(c.banco, trazido);
      const db = new DatabaseSync(trazido);
      if (mexer) db.exec(mexer);
      const hash = refazerCadeia(db);
      const n = Number((db.prepare('SELECT max(n) AS n FROM evento').get() as { n: number }).n);
      db.close();
      return montarBancoTrazido({ pastaProjeto: c.pasta, trazido, destino: c.destino, info: { ...c.info, ultimoEvento: n, hashUltimoEvento: hash }, idProjeto: c.idProjeto });
    };
    expect(comMexida(null)).toEqual({ ok: true });
    for (const mexer of [
      `UPDATE evento SET depois = json_set(depois, '$.nome', json('{"nome":"x"}')) WHERE tipo = 'codigo.criar'`,
      `UPDATE evento SET depois = json_set(depois, '$.ordem', '3') WHERE tipo = 'codigo.criar'`,
    ])
      expect((comMexida(mexer) as { recusa: string }).recusa).toMatch(/o evento \d+ \(codigo\.criar\) está fora do formato\.$/);
  });

  test('um projeto com muitos tipos de evento (ações aleatórias, desfazer e refazer) monta sem confiança, igual (sem falso positivo)', () => {
    const { pasta, banco } = novoProjeto();
    acoesAleatorias(banco, new Pilha(), contexto(true), 150, 20261130);
    const base = novaPasta();
    const trazido = join(base, 'trazido.sqlite');
    copiaInstantanea(banco, trazido);
    const m = lerMarca(banco);
    const info: InfoPacote = { formato: 1, versaoPrograma: '0.4.0', exportadoEm: '2026-11-30T12:00:00.000Z', comVideos: false, idProjeto: m.idProjeto, ultimoEvento: m.ultimoEvento, hashUltimoEvento: m.hashUltimoEvento };
    expect(montarBancoTrazido({ pastaProjeto: pasta, trazido, destino: join(base, 'montado.sqlite'), info, idProjeto: m.idProjeto })).toEqual({ ok: true });
  });

  test('a origem que não cria o banco dá a mensagem da origem (Fable M2), não "não se lê"', () => {
    const c = caso();
    writeFileSync(join(c.pasta, 'origem', 'mestre.jsonl'), '{ estragado');
    expect(recusa(c)).toEqual({ recusa: 'A origem do pacote não cria o banco do projeto. Peça um pacote novo a quem o enviou.' });
  });

  test('progresso (Opus M2): (0, null) a cada tabela varrida; a cadeia e a comparação avisam a cada tantas linhas', () => {
    const c = caso();
    const passos: [number, number | null][] = [];
    expect(montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: c.info, idProjeto: c.idProjeto }, { progresso: (f, t) => void passos.push([f, t]) })).toEqual({ ok: true });
    const b = abrirBanco(c.trazido, { somenteLeitura: true });
    try {
      const tabelas = Number((b.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get() as { n: number }).n);
      expect(passos.filter(([f, t]) => f === 0 && t === null).length).toBeGreaterThanOrEqual(tabelas);
      const eventos = Number((b.prepare('SELECT count(*) AS n FROM evento').get() as { n: number }).n);
      let avisos = 0;
      expect(conferirCadeia(b, () => avisos++, 1)).toEqual({ ok: true });
      expect(avisos).toBe(eventos);
      let comparadas = 0;
      expect(compararBancos(b, b, 50, { aoAvancar: () => comparadas++, cada: 1 }).diferencas).toEqual([]);
      expect(comparadas).toBeGreaterThan(eventos);
    } finally {
      b.fechar();
    }
  });

  test('o trabalho: erro de disco sobe com código de sistema (ENOSPC/EIO); outro erro vira recusa; o trabalho avisa que começou', async () => {
    const c = caso();
    const passos: [number, number | null][] = [];
    const ctx = { progresso: (f: number, t: number | null) => void passos.push([f, t]), cancelado: () => false, pastaTemp: novaPasta() };
    const entrada = { pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: c.info, idProjeto: c.idProjeto };
    // o destino numa pasta sem permissão de criar arquivos: o SQLite não abre (CANTOPEN) → EIO
    const negada = novaPasta();
    const devolver = negarEscrita(negada);
    try {
      await expect(trabalhoBancoTrazido({ ...entrada, destino: join(negada, 'montado.sqlite') }, ctx)).rejects.toMatchObject({ code: 'EIO' });
    } finally {
      devolver();
    }
    expect(passos[0]).toEqual([0, null]);
    // o destino que já existe: erro comum da montagem → recusa, nunca o erro cru
    writeFileSync(c.destino, 'já existe');
    expect(await trabalhoBancoTrazido(entrada, ctx)).toEqual({ recusa: 'O banco de trabalho do pacote não se lê (não é um banco do programa ou está danificado).' });
  });
});

describe('montarTrazidoNaThread (a thread que cai ou para de avançar recusa o pacote)', () => {
  test('thread que morre sem responder (sem memória, por exemplo) e thread que para de avançar: recusa, não falha', async () => {
    const c = caso();
    const pasta = novaPasta();
    // começa o trabalho (o primeiro aviso) e morre no meio, como sem memória
    const morre = join(pasta, 'morre.cjs');
    writeFileSync(morre, "require('node:worker_threads').parentPort.postMessage({ tipo: 'progresso', feito: 0, total: null });\nsetTimeout(() => process.exit(3), 50);\n");
    const trava = join(pasta, 'trava.cjs');
    writeFileSync(trava, 'setInterval(() => undefined, 1000);\n');
    const entrada = { pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: c.info, idProjeto: c.idProjeto };
    try {
      configurarTrabalhos({ script: morre });
      expect(await montarTrazidoNaThread(entrada)).toEqual({ recusa: MENSAGEM_TRAZIDO_INTERROMPIDO });
      configurarTrabalhos({ script: trava, prazoMs: 300 });
      expect(await montarTrazidoNaThread(entrada)).toEqual({ recusa: MENSAGEM_TRAZIDO_INTERROMPIDO });
    } finally {
      configurarTrabalhos({ script: null, prazoMs: 120_000 });
    }
  });

  test('a thread que nem começa o trabalho (sem trabalhador, ou que cai ao carregar) é falha, não pacote recusado', async () => {
    const c = caso();
    const entrada = { pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: c.info, idProjeto: c.idProjeto };
    const cai = join(novaPasta(), 'cai.cjs');
    writeFileSync(cai, 'process.exit(3);\n');
    try {
      configurarTrabalhos({ script: null });
      await expect(montarTrazidoNaThread(entrada)).rejects.toMatchObject({ code: 'ETRABALHADOR', iniciou: false });
      configurarTrabalhos({ script: cai });
      await expect(montarTrazidoNaThread(entrada)).rejects.toMatchObject({ code: 'ETRABALHADOR', iniciou: false });
    } finally {
      configurarTrabalhos({ script: null });
    }
  });

  test('o pacote embutido (Fable M1): thread que cai no meio ou prazo sobem como falha (tenta de novo na próxima partida)', async () => {
    const c = caso();
    const pasta = novaPasta();
    const morre = join(pasta, 'morre.cjs');
    writeFileSync(morre, "require('node:worker_threads').parentPort.postMessage({ tipo: 'progresso', feito: 0, total: null });\nsetTimeout(() => process.exit(3), 50);\n");
    const trava = join(pasta, 'trava.cjs');
    writeFileSync(trava, 'setInterval(() => undefined, 1000);\n');
    const entrada = { pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: c.info, idProjeto: c.idProjeto };
    try {
      configurarTrabalhos({ script: morre });
      await expect(montarTrazidoNaThread(entrada, { interrupcaoComoFalha: true })).rejects.toMatchObject({ code: 'ETRABALHADOR', iniciou: true });
      configurarTrabalhos({ script: trava, prazoMs: 300 });
      await expect(montarTrazidoNaThread(entrada, { interrupcaoComoFalha: true })).rejects.toMatchObject({ code: 'EPRAZO' });
    } finally {
      configurarTrabalhos({ script: null, prazoMs: 120_000 });
    }
  });
});

describe('montarBancoTrazido', () => {
  test('monta pela origem: o montado é igual ao trazido, com o mesmo registro, mas é outro arquivo', () => {
    const c = caso();
    expect(recusa(c)).toEqual({ ok: true });
    const a = abrirBanco(c.trazido, { somenteLeitura: true });
    const b = abrirBanco(c.destino, { somenteLeitura: true });
    try {
      expect(compararBancos(a, b).diferencas).toEqual([]);
      const lote1 = 'SELECT * FROM lote WHERE n = 1';
      expect(b.prepare(lote1).get()).toEqual(a.prepare(lote1).get());
      expect(lerMarca(b)).toEqual(lerMarca(a));
    } finally {
      a.fechar();
      b.fechar();
    }
    expect(readFileSync(c.destino).equals(readFileSync(c.trazido))).toBe(false);
  });

  test('trabalho/info.json que não descreve o banco (último evento, hash, outro projeto) e evento 1 de outro projeto: recusa', () => {
    const c = caso();
    expect(montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: { ...c.info, ultimoEvento: c.info.ultimoEvento - 1 }, idProjeto: c.idProjeto })).toEqual({
      recusa: 'O banco de trabalho do pacote não é o descrito em trabalho/info.json (último evento ou hash diferentes).',
    });
    expect(montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: { ...c.info, hashUltimoEvento: 'b'.repeat(64) }, idProjeto: c.idProjeto })).toEqual({
      recusa: 'O banco de trabalho do pacote não é o descrito em trabalho/info.json (último evento ou hash diferentes).',
    });
    expect(montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: { ...c.info, idProjeto: 'outro-projeto-0001' }, idProjeto: c.idProjeto })).toEqual({
      recusa: 'O trabalho/info.json do pacote é de outro projeto.',
    });
    const outro = caso((db) => {
      db.exec("UPDATE evento SET alvo = 'outro-projeto-0001' WHERE n = 1");
      refazerCadeia(db);
    });
    const ultimo = new DatabaseSync(outro.trazido, { readOnly: true });
    const hash = (ultimo.prepare('SELECT hash FROM evento ORDER BY n DESC LIMIT 1').get() as { hash: string }).hash;
    ultimo.close();
    expect(montarBancoTrazido({ pastaProjeto: outro.pasta, trazido: outro.trazido, destino: outro.destino, info: { ...outro.info, hashUltimoEvento: hash }, idProjeto: outro.idProjeto })).toEqual({
      recusa: 'O evento 1 do banco de trabalho do pacote não é a criação deste projeto.',
    });
  });

  test('cadeia quebrada: recusa com o evento', () => {
    const c = caso((db) => db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 2`));
    expect(recusa(c)).toEqual({ recusa: 'O registro de mudanças do banco de trabalho do pacote não confere (evento 2).' });
  });

  test('evento que não se aplica (com a cadeia refeita): recusa pela montagem, e o montado não fica', () => {
    let hash = '';
    const c = caso((db) => {
      db.exec(`UPDATE evento SET depois = '"estado-que-nao-existe"' WHERE tipo = 'estado.mudar'`);
      hash = refazerCadeia(db);
    });
    const r = montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: { ...c.info, hashUltimoEvento: hash }, idProjeto: c.idProjeto }) as { recusa: string };
    // só o número e o tipo (da tabela de pares): nem o alvo nem a causa, que vêm do banco trazido (revisão, Important 2)
    expect(r.recusa).toMatch(/^O banco de trabalho do pacote não se monta a partir da origem: o evento \d+ \(estado\.mudar\) não se aplica\.$/);
    expect(r.recusa).not.toContain('L:C0001');
    expect(() => statSync(c.destino)).toThrow();
  });

  test('antes falso (com a cadeia refeita) que daria o mesmo estado final: recusa pela montagem sem confiança (Fable, revisão da Tarefa 4)', () => {
    let hash = '';
    const c = caso((db) => {
      db.exec(`UPDATE evento SET antes = '"confiavel"' WHERE tipo = 'estado.mudar'`);
      hash = refazerCadeia(db);
    });
    const r = montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: { ...c.info, hashUltimoEvento: hash }, idProjeto: c.idProjeto }) as { recusa: string };
    expect(r.recusa).toMatch(/^O banco de trabalho do pacote não se monta a partir da origem: o evento \d+ \(estado\.mudar\) não se aplica\.$/);
    expect(() => statSync(c.destino)).toThrow();
  });

  test('alvo hostil (longo, com um nome de fora) num evento que não se aplica: a recusa não o cita e fica curta', () => {
    let hash = '';
    const segredo = `ator:${'nome-de-fora-'.repeat(40_000)}`;
    const c = caso((db) => {
      db.prepare("UPDATE evento SET alvo = ? WHERE tipo = 'estado.mudar'").run(segredo);
      hash = refazerCadeia(db);
    });
    const r = montarBancoTrazido({ pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: { ...c.info, hashUltimoEvento: hash }, idProjeto: c.idProjeto }) as { recusa: string };
    expect(r.recusa).not.toContain('nome-de-fora');
    expect(r.recusa.length).toBeLessThan(200);
    expect(r.recusa).toMatch(/^O banco de trabalho do pacote não se monta a partir da origem: o evento \d+ \(estado\.mudar\) não se aplica\.$/);
  });

  test('estado das tabelas mexido sem evento, ou grupos de Verificar diferentes dos da origem: recusa sem texto', () => {
    const estado = caso((db) => db.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0009'"));
    expect(recusa(estado)).toEqual({ recusa: 'O estado montado a partir da origem difere do banco de trabalho do pacote (1 diferença).' });
    const texto = caso((db) => db.exec("UPDATE comentario SET texto = 'texto secreto mexido' WHERE video = 'L' AND id = 'C0001'"));
    const r = recusa(texto) as { recusa: string };
    expect(r.recusa).toBe('O estado montado a partir da origem difere do banco de trabalho do pacote (1 diferença).');
    const grupos = caso((db) => db.exec("UPDATE grupo_verificar SET titulo = 'Título mexido' WHERE id = 'r13-h3'"));
    expect((recusa(grupos) as { recusa: string }).recusa).toBe('O banco de trabalho do pacote não se monta a partir da origem: os grupos de Verificar do banco de onde se monta não são os da origem.');
  });

  test('o trabalho banco-trazido: entrada estrita; monta e recusa como dado', async () => {
    const c = caso();
    const ctx = { progresso: () => undefined, cancelado: () => false, pastaTemp: novaPasta() };
    const entrada = { pastaProjeto: c.pasta, trazido: c.trazido, destino: c.destino, info: c.info, idProjeto: c.idProjeto };
    await expect(trabalhoBancoTrazido({ ...entrada, extra: 1 }, ctx)).rejects.toThrow();
    await expect(trabalhoBancoTrazido({ ...entrada, info: { ...c.info, formato: 2 } }, ctx)).rejects.toThrow();
    expect(await trabalhoBancoTrazido(entrada, ctx)).toEqual({ ok: true });
    const ruim = caso((db) => db.exec('PRAGMA user_version = 3'));
    expect(await trabalhoBancoTrazido({ ...entrada, trazido: ruim.trazido, destino: ruim.destino }, ctx)).toEqual({ recusa: 'O banco de trabalho do pacote é de uma versão que este programa não conhece (3).' });
  });
});
