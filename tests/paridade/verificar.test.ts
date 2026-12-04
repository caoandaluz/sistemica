// Verificar com os dados reais, numa cópia da origem (nunca na pasta da pesquisa). Pulado sem SISTEMICA_DADOS_REAIS.
// Só confere e imprime números; nenhum texto de comentário.
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { abrirBanco, type Banco } from '../../src/main/db/abrir';
import { sha256Respostas } from '../../src/main/db/conferidas';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { conferirReconstrucao } from '../../src/main/db/reconstruir';
import { lerRespostas, responderGrupo as responderOuPedir, resumoGrupos } from '../../src/main/db/verificar';
import { cadeiaQuebrada, contexto } from '../unit/main/projeto-teste';

/** Responde e exige que o lote tenha sido gravado (sem pedido de confirmação, contrato 3.2, v1.9). */
function responderGrupo(...a: Parameters<typeof responderOuPedir>): { lote: number; avisos: string[]; alvos: { video: string; id: string }[]; mudou: string[] } {
  const r = responderOuPedir(...a);
  if ('confirmar' in r) throw new Error(`pedido de confirmação inesperado: ${r.total} comentários`);
  return r;
}

const R = process.env.SISTEMICA_DADOS_REAIS;
const PROJETO = R ? join(R, 'app', 'projeto-teste') : '';
const pronto = !!R && existsSync(join(PROJETO, 'origem', 'grupos-verificar.json'));

/** As seis tabelas de estado da reconstrução, linha a linha. */
const SEIS = ['aplicacao', 'comentario_estado', 'ator_comentario', 'anotacao', 'codigo', 'projeto_config'];
const ORDEM: Record<string, string> = {
  aplicacao: 'id', comentario_estado: 'video, id', ator_comentario: 'video, id, ordem', anotacao: 'id', codigo: 'id', projeto_config: 'chave',
};
const retrato = (b: Banco) => Object.fromEntries(SEIS.map((t) => [t, b.prepare(`SELECT * FROM ${t} ORDER BY ${ORDEM[t]}`).all()]));

describe.skipIf(!pronto)('Verificar no banco real', () => {
  const raiz = pronto ? mkdtempSync(join(tmpdir(), 'sis-paridade-verificar-')) : '';
  const pasta = join(raiz, 'projeto');
  let b: Banco;
  // as reconstruções daqui vão para uma pasta temporária própria (o teste da Etapa 1 que confere que a reconstrução
  // não deixa pasta em tmpdir() olha a pasta da rodada, dividida pelos arquivos que rodam em paralelo)
  const ambienteAntes = new Map<string, string | undefined>();
  beforeAll(() => {
    if (!raiz) return;
    const propria = join(raiz, 'tmp');
    mkdirSync(propria);
    for (const v of ['TMP', 'TEMP', 'TMPDIR']) {
      ambienteAntes.set(v, process.env[v]);
      process.env[v] = propria;
    }
  });
  afterAll(() => {
    for (const [v, antes] of ambienteAntes) {
      if (antes === undefined) delete process.env[v];
      else process.env[v] = antes;
    }
    b?.fechar();
    if (raiz) rmSync(raiz, { recursive: true, force: true });
  });
  const n = (sql: string, ...p: (string | number)[]) => (b.prepare(sql).get(...p) as { n: number }).n;
  const respostasDe = (g: string) => (b.prepare('SELECT respostas AS r FROM grupo_verificar WHERE id = ?').get(g) as { r: string }).r;

  test('cria o banco numa cópia da origem', () => {
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    expect(criarBancoDaOrigem(pasta).aplicacoes).toBe(7937);
    b = abrirBanco(join(pasta, 'projeto.sqlite'));
  });

  test('resumoGrupos dá os membros do contrato 1.3', () => {
    const g = resumoGrupos(b);
    expect(g.map((x) => [x.id, x.membros])).toEqual([
      ['duvidas', 472], ['r10-h4', 24], ['r13-h3', 47], ['divergencias', 73], ['r17', 216], ['video-r8-r9-r16', 222], ['ironia', 128],
      ['contrario', 159], ['raros', 391], ['seis-ou-mais', 118], ['coordenada', 147],
    ]);
    expect(g.filter((x) => x.temResposta).map((x) => x.id)).toEqual(['r10-h4', 'r13-h3']);
    // RESPOSTAS_CONFERIDAS (A13): os hashes aprovados casam com as respostas do pacote real, e só esses grupos
    expect(g.filter((x) => x.conferido).map((x) => x.id)).toEqual(['r10-h4', 'r13-h3']);
    expect(g.every((x) => x.respostaAtual === null)).toBe(true);
    console.log(`operacoesNao: ${g.filter((x) => x.temResposta).map((x) => `${x.id} ${x.operacoesNao}`).join(', ')}`);
  });

  test('as operações guardadas cruzam com o banco: ids, regras e atores', () => {
    for (const [grupo, regra] of [['r10-h4', 'R10-H4'], ['r13-h3', 'R13-H3']] as const) {
      const ops = lerRespostas(grupo, respostasDe(grupo));
      expect(ops.sim).toEqual([]);
      const remover = ops.nao.filter((o) => o.tipo === 'codigo.remover');
      // cada id é uma aplicação ativa daquele comentário, com a regra do grupo, e nenhuma fica de fora
      for (const o of remover)
        expect(n('SELECT count(*) n FROM aplicacao WHERE id = ? AND video = ? AND comentario = ? AND regra = ? AND ativa = 1', o.aplicacaoId, o.alvo.video, o.alvo.id, regra)).toBe(1);
      expect(new Set(remover.map((o) => o.aplicacaoId)).size).toBe(n('SELECT count(*) n FROM aplicacao WHERE regra = ?', regra));
      const atores = ops.nao.filter((o) => o.tipo === 'atores.mudar');
      if (grupo === 'r13-h3') expect(atores).toEqual([]);
      else expect(atores.length).toBe(n("SELECT count(DISTINCT video || ':' || id) n FROM ator_comentario WHERE regra = 'R10-H4'"));
      expect(ops.nao.length).toBe(remover.length + atores.length);
      console.log(`${grupo}: ${remover.length} códigos a remover, ${atores.length} listas de atores, sha256 ${sha256Respostas(respostasDe(grupo))}`);
    }
  });

  test('r13-h3 conferido: "não" e depois null deixam o banco como antes e a reconstrução igual', () => {
    const conf = new Map([['r13-h3', sha256Respostas(respostasDe('r13-h3'))]]);
    const inicial = retrato(b);
    const ativasAntes = n('SELECT count(*) n FROM aplicacao WHERE ativa = 1');
    const t0 = performance.now();
    const nao = responderGrupo(b, 'r13-h3', 'nao', contexto(false), conf);
    const ms = performance.now() - t0;
    expect(nao.lote).toBeGreaterThan(1);
    expect(nao.avisos).toEqual([]);
    expect(n("SELECT count(*) n FROM aplicacao WHERE regra = 'R13-H3' AND ativa = 1")).toBe(0);
    const removidas = n("SELECT count(*) n FROM aplicacao WHERE regra = 'R13-H3'");
    const semNovos = n("SELECT count(*) n FROM evento WHERE lote = ? AND tipo = 'codigo.adicionar'", nao.lote);
    expect(n('SELECT count(*) n FROM aplicacao WHERE ativa = 1')).toBe(ativasAntes - removidas + semNovos);
    console.log(`r13-h3 "não": ${nao.alvos.length} comentários, ${removidas} códigos removidos, ${semNovos} SEM postos, ${ms.toFixed(1)} ms`);
    // um "não" que esvazia um comentário cria uma linha SEM nova (nunca apagada): o null a desativa
    expect(n('SELECT count(*) n FROM aplicacao WHERE id >= 1000000')).toBe(n("SELECT count(*) n FROM evento WHERE lote = ? AND tipo = 'codigo.adicionar' AND json_extract(depois, '$.aplicacaoId') >= 1000000", nao.lote));

    const limpar = responderGrupo(b, 'r13-h3', null, contexto(false), conf);
    expect(limpar.avisos).toEqual([]);
    const agora = retrato(b);
    const novas = (agora.aplicacao as { id: number; ativa: number }[]).filter((a) => a.id >= 1_000_000);
    expect(novas.every((a) => a.ativa === 0)).toBe(true);
    expect({ ...agora, aplicacao: (agora.aplicacao as { id: number }[]).filter((a) => a.id < 1_000_000) }).toEqual(inicial);
    expect((b.prepare("SELECT resposta_atual AS r FROM grupo_verificar WHERE id = 'r13-h3'").get() as { r: string | null }).r).toBeNull();
    expect(cadeiaQuebrada(b)).toBeNull();
    const t1 = performance.now();
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    console.log(`reconstrução depois de "não" e null: ${((performance.now() - t1) / 1000).toFixed(2)} s; linhas SEM novas desativadas: ${novas.length}`);
  });

  test('r10-h4: "não", "sim" e null; reconstrução igual', () => {
    const conf = new Map([['r10-h4', sha256Respostas(respostasDe('r10-h4'))]]);
    const inicial = retrato(b);
    const t0 = performance.now();
    const nao = responderGrupo(b, 'r10-h4', 'nao', contexto(false), conf);
    const msNao = performance.now() - t0;
    expect(n("SELECT count(*) n FROM aplicacao WHERE regra = 'R10-H4' AND ativa = 1")).toBe(0);
    expect(n("SELECT count(*) n FROM ator_comentario WHERE regra = 'R10-H4'")).toBe(0);
    const sim = responderGrupo(b, 'r10-h4', 'sim', contexto(false), conf);
    expect(n("SELECT count(*) n FROM aplicacao WHERE regra = 'R10-H4' AND ativa = 0")).toBe(0);
    const confiaveis = n(
      "SELECT count(*) n FROM grupo_membro m JOIN comentario_estado e ON e.video = m.video AND e.id = m.id WHERE m.grupo = 'r10-h4' AND e.estado = 'confiavel'",
    );
    console.log(`r10-h4: "não" ${nao.alvos.length} comentários, ${nao.avisos.length} avisos, ${msNao.toFixed(1)} ms; "sim" ${sim.avisos.length} avisos, ${confiaveis} membros confiáveis`);
    responderGrupo(b, 'r10-h4', null, contexto(false), conf);
    const agora = retrato(b);
    expect({ ...agora, aplicacao: (agora.aplicacao as { id: number }[]).filter((a) => a.id < 1_000_000) }).toEqual({
      ...inicial,
      aplicacao: (inicial.aplicacao as { id: number }[]).filter((a) => a.id < 1_000_000),
    });
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
  });
});
