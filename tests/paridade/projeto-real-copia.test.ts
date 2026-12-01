// Conferência local da compatibilidade do projeto real com a montagem pela origem (Tarefa 4, Steps 4 a 6; revisão da
// Tarefa 5). Só roda com o gancho SISTEMICA_PROJETO_REAL_COPIA: uma pasta com `projeto.sqlite`, `manifesto.json` e
// `origem/` copiados do projeto real por cópia de arquivo (nunca o caminho de dados do programa). Só lê a cópia; os bancos
// montados ficam numa pasta temporária. Nunca imprime valores: só sim/não, contagens e nomes de tabela e de coluna.
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { abrirBanco, copiaInstantanea } from '../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { ErroMontagem, montarEstado } from '../../src/main/db/estado-no-evento';
import { VERSAO_BANCO } from '../../src/main/db/migracoes';
import { compararBancos, conferirMontagem } from '../../src/main/db/reconstruir';
import { conferirBancoTrazido } from '../../src/main/projeto/bancoTrazido';
import { montarPacoteDoProjeto } from '../../src/main/projeto/exportarPacote';
import { instalarPacote } from '../../src/main/projeto/pacote';
import { configurarTrabalhos } from '../../src/main/trabalho/fila';
import { bootDoTrabalhador } from '../unit/main/boot-trabalhador';
import { limparTemporarias, temporaria } from '../temporarias';

const P = process.env.SISTEMICA_PROJETO_REAL_COPIA ?? '';

/**
 * O gancho nunca aponta para a pasta de dados do programa (revisão dos Steps 4 a 6, Opus M6): só uma cópia feita por cópia
 * de arquivo. Conferido antes de tocar no caminho (nem `existsSync`).
 */
function dentroDosDadosDoPrograma(caminho: string): boolean {
  const alvo = resolve(caminho).toLowerCase().replace(/[\\/]+$/, '');
  const proibidas = [
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Sistemica') : null,
    join(homedir(), 'AppData', 'Local', 'Sistemica'),
    join(homedir(), 'Library', 'Application Support', 'Sistemica'),
  ].filter((p): p is string => !!p).map((p) => resolve(p).toLowerCase());
  return proibidas.some((p) => alvo === p || alvo.startsWith(`${p}${sep}`) || alvo.startsWith(`${p}/`));
}
if (P && dentroDosDadosDoPrograma(P))
  throw new Error('SISTEMICA_PROJETO_REAL_COPIA aponta para a pasta de dados do programa. Use uma cópia feita por cópia de arquivo, fora dela.');

const pronto = !!P && ['projeto.sqlite', 'manifesto.json', 'origem'].every((n) => existsSync(join(P, n)));

// a volta do pacote monta o banco trazido na thread dos trabalhos (o padrão da instalação)
beforeAll(() => {
  if (!pronto) return;
  const trabalhador = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts');
  configurarTrabalhos({ script: bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-real-boot-')), trabalhador) });
});
afterAll(() => {
  configurarTrabalhos({ script: null });
  limparTemporarias();
});

/** Quantas diferenças por tabela (a primeira palavra de cada linha), sem o resto da linha. */
function porTabela(diferencas: readonly string[]): Record<string, number> {
  const r: Record<string, number> = {};
  for (const d of diferencas) {
    const chave = /^(user_version|tabela|índice|gatilho|visão)\b/.exec(d)?.[1] ?? d.split(/[\s:]/)[0] ?? '?';
    r[chave] = (r[chave] ?? 0) + 1;
  }
  return r;
}

/** A fase da montagem que recusou, sem o texto da mensagem (que pode ter alvos e causas). */
function fase(e: ErroMontagem): string {
  if (e.evento !== null) return 'um evento de dados não se aplica';
  const m = e.message;
  for (const [p, f] of [
    ['o evento 1', 'evento 1 (projeto.criar)'],
    ['os grupos', 'grupos de Verificar'],
    ['os membros', 'membros dos grupos'],
    ['os esquemas', 'esquemas salvos'],
    ['o esquema salvo', 'esquemas salvos'],
    ['o registro', 'registro de mudanças'],
    ['um lote', 'registro de mudanças'],
    ['um evento', 'registro de mudanças'],
    ['um ponto', 'registro de mudanças'],
    ['o banco montado tem referências', 'chave estrangeira'],
  ] as const)
    if (m.startsWith(p)) return f;
  return 'outra';
}

describe.skipIf(!pronto)('cópia do projeto real (SISTEMICA_PROJETO_REAL_COPIA)', { timeout: 600_000 }, () => {
  test('a cópia passa na conferência do banco trazido (sqlite_master exato, tamanhos, tipos de evento)', () => {
    const r = conferirBancoTrazido(join(P, 'projeto.sqlite'));
    console.log(`[real] conferirBancoTrazido: ${r.ok ? `passa (versão ${r.versao})` : 'recusa'}`);
    expect(r.ok).toBe(true);
  });

  test('ida e volta do pacote sem vídeos: exporta da cópia e reabre numa pasta temporária, montado igual', async () => {
    const tmp = temporaria(join(tmpdir(), 'sis-real-ida-volta-'));
    const copia = join(tmp, 'copia.sqlite');
    const vivo = abrirBanco(join(P, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      copiaInstantanea(vivo, copia);
    } finally {
      vivo.fechar();
    }
    const zip = join(tmp, 'pacote.zip');
    const t0 = performance.now();
    const ida = await montarPacoteDoProjeto(
      { pastaProjeto: P, copiaBanco: copia, destinoParcial: zip, comVideos: false, versao: '0.4.0', exportadoEm: new Date().toISOString() },
      { progresso: () => undefined, cancelado: () => false },
    );
    const tIda = Math.round(performance.now() - t0);
    console.log(`[real] exportar sem vídeos: ${'ok' in ida ? 'ok' : 'recusa'}; ${tIda} ms`);
    expect('ok' in ida).toBe(true);
    const raiz = join(tmp, 'projetos');
    const t1 = performance.now();
    const volta = await instalarPacote(zip, raiz);
    console.log(`[real] reabrir: ${'idProjeto' in volta ? 'instalou' : `erro ${'erro' in volta ? volta.erro : ''}`}; ${Math.round(performance.now() - t1)} ms`);
    expect('idProjeto' in volta).toBe(true);
    const a = abrirBanco(copia, { somenteLeitura: true });
    const b = abrirBanco(join(raiz, (volta as { idProjeto: string }).idProjeto, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      const c = compararBancos(a, b);
      console.log(`[real] trazido x instalado: diferenças por tabela: ${JSON.stringify(porTabela(c.diferencas))}`);
      expect(c.diferencas.length).toBe(0);
    } finally {
      a.fechar();
      b.fechar();
    }
  });

  test('o evento 1 da cópia é o projeto.criar que a origem cria hoje (coluna a coluna)', () => {
    const tmp = temporaria(join(tmpdir(), 'sis-real-n1-'));
    const destino = join(tmp, 'origem.sqlite');
    criarBancoDaOrigem(P, undefined, VERSAO_BANCO, destino);
    const real = abrirBanco(join(P, 'projeto.sqlite'), { somenteLeitura: true, desconfiado: true });
    const novo = abrirBanco(destino, { somenteLeitura: true });
    try {
      console.log(`[real] user_version da cópia: ${Number(real.pragma('user_version'))}; eventos: ${Number((real.prepare('SELECT count(*) n FROM evento').get() as { n: number }).n)}`);
      const sql = 'SELECT lote, classe, tipo, versao, alvo, antes, depois, motivo FROM evento WHERE n = 1';
      const a = real.prepare(sql).get() as Record<string, unknown>;
      const b = novo.prepare(sql).get() as Record<string, unknown>;
      const difere = Object.keys(b).filter((c) => a[c] !== b[c]);
      console.log(`[real] evento 1, colunas que diferem do que a origem cria hoje: ${difere.length === 0 ? 'nenhuma' : difere.join(', ')}`);
      expect(difere.length).toBe(0);
    } finally {
      real.fechar();
      novo.fechar();
    }
  });

  test('reconstruir (montarEstado com o registro, de confiança) e comparar: igual', () => {
    const tmp = temporaria(join(tmpdir(), 'sis-real-rec-'));
    const t0 = performance.now();
    const r = conferirMontagem({ pastaProjeto: P, copiaViva: join(P, 'projeto.sqlite'), destino: join(tmp, 'montado.sqlite') });
    const contagem = porTabela(r.diferencas);
    console.log(`[real] reconstrução: igual=${r.igual}; diferenças por tabela: ${JSON.stringify(contagem)}${r.truncado ? ' (cortadas em 50)' : ''}; ${Math.round(performance.now() - t0)} ms`);
    expect(r.igual).toBe(true);
  });

  test('como banco trazido num pacote (montarEstado sem confiança, com o registro) e comparar com o trazido: igual', () => {
    const tmp = temporaria(join(tmpdir(), 'sis-real-pacote-'));
    // o banco trazido é a cópia instantânea do banco do projeto (como a exportação do pacote faz)
    const trazido = join(tmp, 'trazido.sqlite');
    const vivo = abrirBanco(join(P, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      copiaInstantanea(vivo, trazido);
    } finally {
      vivo.fechar();
    }
    const destino = join(tmp, 'montado.sqlite');
    const t0 = performance.now();
    let recusou: string | null = null;
    try {
      montarEstado({ pastaProjeto: P, copiaViva: trazido, ate: null, destino, comRegistro: true, confiavel: false });
    } catch (e) {
      if (!(e instanceof ErroMontagem)) throw e;
      recusou = fase(e);
    }
    console.log(`[real] montagem sem confiança: ${recusou === null ? 'montou' : `recusou na fase: ${recusou}`}; ${Math.round(performance.now() - t0)} ms`);
    expect(recusou).toBeNull();
    const a = abrirBanco(trazido, { somenteLeitura: true });
    const b = abrirBanco(destino, { somenteLeitura: true });
    try {
      const c = compararBancos(a, b);
      console.log(`[real] trazido x montado: diferenças por tabela: ${JSON.stringify(porTabela(c.diferencas))}${c.truncado ? ' (cortadas em 50)' : ''}`);
      expect(c.diferencas.length).toBe(0);
    } finally {
      a.fechar();
      b.fechar();
    }
  });
});
