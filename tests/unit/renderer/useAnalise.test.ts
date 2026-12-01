import { beforeEach, describe, expect, it } from 'vitest';
import type { Esquema } from '../../../src/compartilhado/esquema';
import type { AtorInfo, Mudou, PilhaEstado } from '../../../src/compartilhado/tipos';
import { definirApi, type ApiCasca } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import {
  carregarAnalise,
  carregarEsquemaAtivo,
  chaveDoRecorte,
  estadoDaAnalise,
  indiceDe,
  lojaAnalise,
  MAXIMO_INDICES,
  reiniciarAnalise,
  type EntradaTabela,
} from '../../../src/renderer/analise/useAnalise';
import {
  descreverRecorte,
  lojaRecorte,
  molduraDaExportacao,
  mudarR17,
  mudarVideo,
  recorteDe,
  reiniciarRecorte,
  simular,
} from '../../../src/renderer/analise/lojaRecorte';
import { abrirProjeto, desfazer, lojaApp, mostrarAviso, recarregarTudo } from '../../../src/renderer/estado/app';
import { aplicarLote } from '../../../src/renderer/estado/lotes';
import { notaDoFuso } from '../../../src/renderer/lateral/modelo';
import { esquema, LIVRO, linhasBase } from './analise/apoio';

const PILHA: PilhaEstado = { desfazer: 'x', refazer: null, ultimoLoteEm: null };
const PROPOSTA = esquema([{ id: 'g1', nome: 'Grupo 1', modo: 'agrupar', codigos: ['A1', 'A2'] }], 'Proposta');
const RASCUNHO = esquema([{ id: 'g2', nome: 'Fusão', modo: 'fundir', codigos: ['B1', 'B2'] }], 'Rascunho');
const ATOR: AtorInfo = { ator: 'Ator Fictício', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' };

type Contagem = { esquema: number; atores: number; tabela: number };

/** API simulada com esquema ativo e atores contados, e lote/desfazer que devolvem `mudou`. */
function apiCom(o: { ativo?: Esquema | null; mudouLote?: Mudou[]; mudouDesfazer?: Mudou[]; falhaEsquema?: boolean } = {}) {
  const n: Contagem = { esquema: 0, atores: 0, tabela: 0 };
  const estado = { ativo: o.ativo ?? null, atores: [ATOR], falha: false };
  const a = criarApiSimulada() as ApiCasca;
  a.esquema = {
    ...(a.esquema ?? ({} as NonNullable<ApiCasca['esquema']>)),
    ativo: async () => {
      n.esquema++;
      if (o.falhaEsquema || estado.falha) return { erro: 'sem-projeto' } as const;
      return estado.ativo;
    },
  };
  a.atores = {
    ...(a.atores ?? ({} as NonNullable<ApiCasca['atores']>)),
    listar: async () => {
      n.atores++;
      return estado.atores;
    },
  };
  a.historico = { ...a.historico!, consultar: async () => [{ n: 42, lote: 7, autor: 'x', criadoEm: '', tipo: 'estado.mudar', alvo: 'L:C0001' }] as never };
  a.lote = { aplicar: async () => ({ lote: 2, avisos: [], alvos: [], pilha: PILHA, mudou: o.mudouLote ?? [] }) };
  a.desfazer = async () => ({ lote: 2, resumo: 'x', avisos: [], alvos: [], pilha: PILHA, mudou: o.mudouDesfazer ?? [] });
  const tabelaObter = a.tabela?.obter;
  if (a.tabela && tabelaObter) a.tabela = { ...a.tabela, obter: async () => (n.tabela++, tabelaObter()) };
  definirApi(a);
  return { n, estado };
}

const op = { tipo: 'estado.mudar' as const, alvo: { video: 'L' as const, id: 'C0001' }, valor: 'analisar' as const };

beforeEach(() => {
  definirApi(null);
  mostrarAviso(null);
  reiniciarAnalise();
  reiniciarRecorte();
  lojaApp.definir({ projeto: null });
});

describe('esquema ativo e atores', () => {
  it('carrega os dois uma vez por projeto', async () => {
    const { n } = apiCom({ ativo: PROPOSTA });
    await carregarAnalise('p1');
    expect(lojaAnalise.obter()).toMatchObject({ projeto: 'p1', esquemaAtivo: PROPOSTA, atores: [ATOR], falhou: false, carregando: false });
    await carregarAnalise('p1');
    expect(n).toMatchObject({ esquema: 1, atores: 1 });
    await carregarAnalise('p2');
    expect(n).toMatchObject({ esquema: 2, atores: 2 });
  });

  it('falha ao ler o esquema ativo marca falhou; a nova tentativa relê', async () => {
    apiCom({ falhaEsquema: true });
    await carregarAnalise('p1');
    expect(lojaAnalise.obter().falhou).toBe(true);
    const { n } = apiCom({ ativo: null });
    await carregarAnalise('p1');
    expect(n.esquema).toBe(1);
    expect(lojaAnalise.obter()).toMatchObject({ falhou: false, esquemaAtivo: null });
  });

  it('um lote com mudou: [esquema] relê só o esquema ativo', async () => {
    const { n, estado } = apiCom({ ativo: null, mudouLote: ['esquema'] });
    await carregarAnalise('p1');
    estado.ativo = PROPOSTA;
    expect(await aplicarLote('Aplicar', [op])).toBe(true);
    expect(n).toMatchObject({ esquema: 2, atores: 1 });
    expect(lojaAnalise.obter().esquemaAtivo).toEqual(PROPOSTA);
  });

  it('um lote sem mudou não relê nada', async () => {
    const { n } = apiCom({ mudouLote: [] });
    await carregarAnalise('p1');
    await aplicarLote('x', [op]);
    expect(n).toMatchObject({ esquema: 1, atores: 1 });
  });

  it('desfazer com mudou: [atores] relê só os atores', async () => {
    const { n, estado } = apiCom({ mudouDesfazer: ['atores'] });
    await carregarAnalise('p1');
    estado.atores = [{ ...ATOR, pais: 'Portugal', fonte: 'pesquisador' }];
    await desfazer();
    // a releitura do desfazer não é esperada por quem chama: deixa as promessas andarem
    await new Promise((r) => setTimeout(r, 0));
    expect(n).toMatchObject({ esquema: 1, atores: 2 });
    expect(lojaAnalise.obter().atores[0]!.pais).toBe('Portugal');
  });

  it('recarregarTudo (restauração) relê sempre os dois', async () => {
    const { n, estado } = apiCom({ ativo: PROPOSTA });
    await carregarAnalise('p1');
    estado.ativo = null;
    await recarregarTudo();
    expect(n).toMatchObject({ esquema: 2, atores: 2 });
    expect(lojaAnalise.obter().esquemaAtivo).toBeNull();
  });

  it('o mesmo projeto aberto de novo no meio da carga: a carga velha não fecha o estado da nova', async () => {
    const { estado } = apiCom({ ativo: PROPOSTA });
    const a = (await import('../../../src/renderer/api')).api()!;
    const pendentes: (() => void)[] = [];
    const ativoReal = a.esquema!.ativo;
    a.esquema = { ...a.esquema!, ativo: () => new Promise((r) => pendentes.push(() => void ativoReal().then(r))) };
    const velha = carregarAnalise('p1');
    reiniciarAnalise(); // o projeto foi aberto de novo
    const nova = carregarAnalise('p1');
    expect(pendentes).toHaveLength(2);
    pendentes[0]!(); // a resposta da carga velha chega primeiro
    await velha;
    expect(lojaAnalise.obter()).toMatchObject({ projeto: 'p1', carregando: true, esquemaAtivo: null });
    estado.ativo = RASCUNHO;
    pendentes[1]!();
    await nova;
    expect(lojaAnalise.obter()).toMatchObject({ projeto: 'p1', carregando: false, falhou: false, esquemaAtivo: RASCUNHO });
  });

  it('sem projeto carregado, mudou não lê nada (nada na tela depende disso)', async () => {
    const { n } = apiCom({ mudouLote: ['esquema', 'atores'] });
    await aplicarLote('x', [op]);
    expect(n).toMatchObject({ esquema: 0, atores: 0 });
  });
});

describe('só o esquema ativo (a Ficha)', () => {
  it('lê o esquema uma vez por projeto, sem os atores, e o `mudou` o mantém em dia', async () => {
    const { n, estado } = apiCom({ ativo: PROPOSTA, mudouLote: ['esquema'] });
    await carregarEsquemaAtivo('p1');
    await carregarEsquemaAtivo('p1');
    expect(n).toMatchObject({ esquema: 1, atores: 0 });
    expect(lojaAnalise.obter()).toMatchObject({ esquemaProjeto: 'p1', esquemaFalhou: false, esquemaAtivo: PROPOSTA, projeto: null });
    estado.ativo = null;
    expect(await aplicarLote('Desaplicar', [op])).toBe(true);
    expect(n).toMatchObject({ esquema: 2, atores: 0 });
    expect(lojaAnalise.obter().esquemaAtivo).toBeNull();
  });

  it('uma releitura que falha marca esquemaFalhou (o esquema velho não vale); a nova tentativa lê de novo', async () => {
    const { n, estado } = apiCom({ ativo: PROPOSTA, mudouLote: ['esquema'] });
    await carregarEsquemaAtivo('p1');
    estado.falha = true;
    await aplicarLote('x', [op]);
    expect(lojaAnalise.obter()).toMatchObject({ esquemaFalhou: true, esquemaAtivo: PROPOSTA });
    // sem a análise carregada, a falha da Ficha não vira "falhou" da análise
    expect(lojaAnalise.obter().falhou).toBe(false);
    estado.falha = false;
    estado.ativo = null;
    await carregarEsquemaAtivo('p1');
    expect(n.esquema).toBe(3);
    expect(lojaAnalise.obter()).toMatchObject({ esquemaFalhou: false, esquemaAtivo: null });
  });

  it('a primeira leitura que falha também marca esquemaFalhou, e a análise carrega os atores depois', async () => {
    apiCom({ falhaEsquema: true });
    await carregarEsquemaAtivo('p1');
    expect(lojaAnalise.obter()).toMatchObject({ esquemaProjeto: 'p1', esquemaFalhou: true });
    const { n } = apiCom({ ativo: PROPOSTA });
    await carregarAnalise('p1');
    expect(n).toMatchObject({ esquema: 1, atores: 1 });
    expect(lojaAnalise.obter()).toMatchObject({ projeto: 'p1', esquemaFalhou: false, esquemaAtivo: PROPOSTA });
  });
});

describe('recorte', () => {
  it('o esquema do recorte é a simulação, se houver, senão o ativo', () => {
    expect(recorteDe(lojaRecorte.obter(), PROPOSTA)).toEqual({ video: 'ambos', comR17: true, esquema: PROPOSTA, simulacao: false });
    simular(RASCUNHO);
    mudarVideo('E');
    mudarR17(false);
    expect(recorteDe(lojaRecorte.obter(), PROPOSTA)).toEqual({ video: 'E', comR17: false, esquema: RASCUNHO, simulacao: true });
    simular(null);
    expect(recorteDe(lojaRecorte.obter(), null)).toEqual({ video: 'E', comR17: false, esquema: null, simulacao: false });
  });

  it('mudar para o valor que já está não cria estado novo', () => {
    const antes = lojaRecorte.obter();
    mudarVideo('ambos');
    mudarR17(true);
    simular(null);
    expect(lojaRecorte.obter()).toBe(antes);
    simular(RASCUNHO);
    const comSimulacao = lojaRecorte.obter();
    simular(RASCUNHO);
    expect(lojaRecorte.obter()).toBe(comSimulacao);
  });

  it('o mesmo estado e o mesmo ativo dão o mesmo objeto (o índice não é refeito à toa)', () => {
    const a = recorteDe(lojaRecorte.obter(), PROPOSTA);
    expect(recorteDe(lojaRecorte.obter(), PROPOSTA)).toBe(a);
    mudarR17(false);
    expect(recorteDe(lojaRecorte.obter(), PROPOSTA)).not.toBe(a);
  });

  it('descreve vídeo, R17, esquema ativo ou simulação, último evento e data', () => {
    const data = new Date(2026, 10, 29, 23, 50);
    expect(descreverRecorte({ video: 'ambos', comR17: true, esquema: null, simulacao: false }, 3, data)).toBe(
      'os dois vídeos, com R17, sem esquema, evento 3, 29/11/2026',
    );
    expect(descreverRecorte({ video: 'L', comR17: false, esquema: PROPOSTA, simulacao: false }, 12, data)).toBe(
      'Laje, sem R17, ativo: Proposta, evento 12, 29/11/2026',
    );
    expect(descreverRecorte({ video: 'E', comR17: true, esquema: RASCUNHO, simulacao: true }, null, new Date(2026, 0, 5))).toBe(
      'Eduardo, com R17, simulação: Rascunho, evento desconhecido, 05/01/2026',
    );
  });

  it('moldura da exportação: título e rodapé com o recorte e o último evento lido do histórico', async () => {
    apiCom();
    const m = await molduraDaExportacao('Supercategorias', { video: 'ambos', comR17: true, esquema: PROPOSTA, simulacao: false }, new Date(2026, 10, 29));
    expect(m).toEqual({
      titulo: 'Supercategorias — os dois vídeos, com R17, ativo: Proposta, evento 42, 29/11/2026',
      rodape: 'Recorte: os dois vídeos, com R17, ativo: Proposta, evento 42, 29/11/2026',
    });
  });

  it('moldura durante a simulação (a mesma do PNG e da tabela): "simulação: <nome>" no título e no rodapé', async () => {
    apiCom();
    simular(RASCUNHO);
    try {
      const m = await molduraDaExportacao('Supercategorias', recorteDe(lojaRecorte.obter(), PROPOSTA), new Date(2026, 10, 29));
      expect(m.titulo).toMatch(/^Supercategorias — .*, simulação: Rascunho, evento 42, 29\/11\/2026$/);
      expect(m.rodape).toMatch(/^Recorte: .*, simulação: Rascunho, evento 42, 29\/11\/2026$/);
    } finally {
      simular(null);
    }
  });

  it('moldura cabe nos 300 caracteres do canal sem partir grafema', async () => {
    apiCom();
    const m = await molduraDaExportacao('👍🏽'.repeat(200), { video: 'ambos', comR17: true, esquema: null, simulacao: false }, new Date(2026, 10, 29));
    const sufixo = ' — os dois vídeos, com R17, sem esquema, evento 42, 29/11/2026';
    expect(m.titulo.length).toBeLessThanOrEqual(300);
    // o recorte fica inteiro; o título do quadro é cortado por grafema
    expect(m.titulo.endsWith(`…${sufixo}`)).toBe(true);
    expect(m.titulo.slice(0, -sufixo.length - 1).replaceAll('👍🏽', '')).toBe('');
  });

  it('moldura da janela Datas: o fuso do computador no rodapé, depois do recorte (revisão final da Etapa 3)', async () => {
    apiCom();
    const r = { video: 'ambos' as const, comR17: true, esquema: null, simulacao: false };
    const m = await molduraDaExportacao('Comentários por dia', r, new Date(2026, 10, 29), notaDoFuso('America/Sao_Paulo'));
    expect(m.rodape).toBe('Recorte: os dois vídeos, com R17, sem esquema, evento 42, 29/11/2026. Dias e semanas no fuso horário deste computador: America/Sao_Paulo');
    // o título não muda; o fuso real do computador também entra
    expect(m.titulo).toBe('Comentários por dia — os dois vídeos, com R17, sem esquema, evento 42, 29/11/2026');
    expect(notaDoFuso()).toBe(`Dias e semanas no fuso horário deste computador: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
    // a nota é que se corta, nunca o recorte
    const longa = await molduraDaExportacao('Comentários por dia', r, new Date(2026, 10, 29), 'x'.repeat(400));
    expect(longa.rodape.length).toBeLessThanOrEqual(300);
    expect(longa.rodape.startsWith('Recorte: os dois vídeos, com R17, sem esquema, evento 42, 29/11/2026. x')).toBe(true);
  });

  it('abrir um projeto volta ao recorte padrão e esquece esquema e atores lidos', async () => {
    apiCom({ ativo: PROPOSTA });
    await carregarAnalise('teste');
    simular(RASCUNHO);
    mudarVideo('L');
    expect(await abrirProjeto('teste')).toBeNull();
    expect(lojaRecorte.obter()).toEqual({ video: 'ambos', comR17: true, simulacao: null });
    expect(lojaAnalise.obter()).toMatchObject({ projeto: null, esquemaAtivo: null, atores: [] });
  });
});

describe('estado da análise e índice', () => {
  const linhas = linhasBase();
  const codigos = new Map(LIVRO.map((c) => [c.id, c]));
  const tabela = (p: Partial<EntradaTabela> = {}): EntradaTabela => ({ linhas, codigos, carregado: true, falhou: false, cargaDe: 'p1:0', ...p });

  it('carregando enquanto a tabela ou o esquema deste projeto não chegaram', () => {
    lojaAnalise.definir({ projeto: 'p1', carregando: false, falhou: false });
    expect(estadoDaAnalise('p1', tabela({ cargaDe: null, carregado: false }), lojaAnalise.obter(), lojaRecorte.obter()).estado).toBe('carregando');
    expect(estadoDaAnalise('p1', tabela({ cargaDe: 'outro:0' }), lojaAnalise.obter(), lojaRecorte.obter()).estado).toBe('carregando');
    lojaAnalise.definir({ projeto: 'p0' });
    expect(estadoDaAnalise('p1', tabela(), lojaAnalise.obter(), lojaRecorte.obter()).estado).toBe('carregando');
  });

  it('falha da tabela ou do esquema vira "falhou"', () => {
    lojaAnalise.definir({ projeto: 'p1', carregando: false, falhou: false });
    expect(estadoDaAnalise('p1', tabela({ falhou: true }), lojaAnalise.obter(), lojaRecorte.obter()).estado).toBe('falhou');
    lojaAnalise.definir({ falhou: true });
    expect(estadoDaAnalise('p1', tabela(), lojaAnalise.obter(), lojaRecorte.obter()).estado).toBe('falhou');
  });

  it('pronto: índice do recorte com o esquema ativo; uma recarga ("Atualizar") mantém os números na tela', () => {
    lojaAnalise.definir({ projeto: 'p1', carregando: false, falhou: false, esquemaAtivo: PROPOSTA });
    const e = estadoDaAnalise('p1', tabela(), lojaAnalise.obter(), lojaRecorte.obter());
    if (e.estado !== 'pronto') throw new Error(e.estado);
    expect(e.recorte.esquema).toEqual(PROPOSTA);
    expect(e.indice.supercategorias.map((s) => s.id)).toContain('grupo:g1');
    expect(e.indice.linhas).toBe(linhas);
    // a mesma entrada dá o mesmo índice (compartilhado entre quadros)
    const e2 = estadoDaAnalise('p1', tabela({ cargaDe: 'p1:1' }), lojaAnalise.obter(), lojaRecorte.obter());
    if (e2.estado !== 'pronto') throw new Error(e2.estado);
    expect(e2.indice).toBe(e.indice);
  });

  it('guarda mais de um recorte: o do usuário e o dos dois vídeos não se apagam; o mesmo conteúdo é a mesma chave', () => {
    const ls = linhasBase();
    const so = { video: 'L' as const, comR17: true, esquema: null, simulacao: false };
    const ambos = { ...so, video: 'ambos' as const };
    const iL = indiceDe(ls, codigos, so);
    const iA = indiceDe(ls, codigos, ambos);
    expect(iA).not.toBe(iL);
    expect(indiceDe(ls, codigos, { ...so })).toBe(iL); // outro objeto, mesmo conteúdo
    expect(indiceDe(ls, codigos, ambos)).toBe(iA);
    expect(chaveDoRecorte({ ...so, esquema: PROPOSTA })).not.toBe(chaveDoRecorte({ ...so, esquema: RASCUNHO }));
    expect(chaveDoRecorte({ ...so, esquema: PROPOSTA })).not.toBe(chaveDoRecorte({ ...so, esquema: PROPOSTA, simulacao: true }));
  });

  it(`guarda no máximo ${MAXIMO_INDICES} recortes por linhas e livro; o menos usado sai`, () => {
    const ls = linhasBase();
    const r = (i: number) => ({ video: 'ambos' as const, comR17: true, esquema: esquema([], `E${i}`), simulacao: true });
    const primeiro = indiceDe(ls, codigos, r(0));
    const segundo = indiceDe(ls, codigos, r(1));
    for (let i = 2; i < MAXIMO_INDICES; i++) indiceDe(ls, codigos, r(i));
    expect(indiceDe(ls, codigos, r(0))).toBe(primeiro); // usado de novo: vai para o fim
    indiceDe(ls, codigos, r(MAXIMO_INDICES)); // passa do limite: sai o menos usado (o segundo)
    expect(indiceDe(ls, codigos, r(0))).toBe(primeiro);
    expect(indiceDe(ls, codigos, r(1))).not.toBe(segundo);
  });

  it('o índice é refeito quando o recorte, as linhas ou o livro mudam', () => {
    const r1 = recorteDe(lojaRecorte.obter(), null);
    const i1 = indiceDe(linhas, codigos, r1);
    expect(indiceDe(linhas, codigos, r1)).toBe(i1);
    mudarVideo('L');
    const r2 = recorteDe(lojaRecorte.obter(), null);
    const i2 = indiceDe(linhas, codigos, r2);
    expect(i2).not.toBe(i1);
    expect(i2.doRecorte.every((i) => linhas[i]!.video === 'L')).toBe(true);
    expect(indiceDe([...linhas], codigos, r2)).not.toBe(i2);
    expect(indiceDe(linhas, new Map(codigos), r2)).not.toBe(i2);
  });
});
