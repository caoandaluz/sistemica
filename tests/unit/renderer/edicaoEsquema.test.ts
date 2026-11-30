import { describe, expect, test } from 'vitest';
import { EsquemaZ, type Esquema } from '../../../src/compartilhado/esquema';
import {
  ehEsquemaProposto,
  nomeLivreDeEsquema,
  apagarGrupo,
  conciliarComLivro,
  criarGrupo,
  esquemaVazio,
  grupoDoCodigo,
  idLivre,
  juntarGrupos,
  mudarModo,
  moverParaGrupo,
  nomeLivre,
  renomearGrupo,
  tirarDoGrupo,
  type ResultadoEdicao,
} from '../../../src/renderer/agrupar/edicaoEsquema';
import { cod, esquema, LIVRO } from './analise/apoio';

// LIVRO: A1 Apoio, A2 Ataque ("Apoio e ataque"), B1 Eleição, B2 Voto ("Eleição"), C1 Fé ("Religião"), X9 desativado, SEM.

function ok(r: ResultadoEdicao): Extract<ResultadoEdicao, { ok: true }> {
  if (!r.ok) throw new Error(`recusado: ${r.motivo}`);
  // todo resultado aceito é um esquema válido pela forma do contrato 2.5
  expect(EsquemaZ.safeParse(r.esquema).success).toBe(true);
  return r;
}

function recusa(r: ResultadoEdicao): string {
  if (r.ok) throw new Error('esperava recusa');
  return r.motivo;
}

const dois = (): Esquema =>
  esquema([
    { id: 'g1', nome: 'Primeiro', modo: 'agrupar', codigos: ['A1', 'A2'] },
    { id: 'g2', nome: 'Segundo', modo: 'fundir', codigos: ['B1'] },
  ]);

describe('esquemaVazio e consultas', () => {
  test('esquema vazio válido', () => {
    const e = esquemaVazio();
    expect(e).toEqual({ formato: 1, nome: 'Novo esquema', grupos: [] });
    expect(EsquemaZ.safeParse(e).success).toBe(true);
  });

  test('grupoDoCodigo acha o grupo de um código', () => {
    expect(grupoDoCodigo(dois(), 'A2')?.id).toBe('g1');
    expect(grupoDoCodigo(dois(), 'C1')).toBeNull();
  });

  test('nomeLivre: "Novo grupo", depois "Novo grupo 2", sem diferenciar maiúsculas nem acentos', () => {
    expect(nomeLivre(esquemaVazio(), LIVRO)).toBe('Novo grupo');
    const e = esquema([{ id: 'x', nome: 'novo GRUPO', modo: 'agrupar', codigos: ['A1'] }]);
    expect(nomeLivre(e, LIVRO)).toBe('Novo grupo 2');
  });

  test('nomeLivre evita o nome de uma supercategoria', () => {
    const livro = [...LIVRO, cod('Z1', 'Zeta', 'Novo grupo', 7)];
    expect(nomeLivre(esquemaVazio(), livro)).toBe('Novo grupo 2');
  });

  test('idLivre: só a-z, 0-9 e hífen, até 40, único', () => {
    expect(idLivre(esquemaVazio(), 'Nação & Pátria!')).toBe('nacao-patria');
    expect(idLivre(dois(), 'Primeiro')).toBe('primeiro');
    const e = esquema([{ id: 'primeiro', nome: 'X', modo: 'agrupar', codigos: ['A1'] }]);
    expect(idLivre(e, 'Primeiro')).toBe('primeiro-2');
    expect(idLivre(esquemaVazio(), '😀😀')).toBe('grupo');
    const longo = idLivre(esquemaVazio(), 'a'.repeat(100));
    expect(longo).toMatch(/^[a-z0-9-]{1,40}$/);
    const cheio = esquema([{ id: 'a'.repeat(40), nome: 'X', modo: 'agrupar', codigos: ['A1'] }]);
    const outro = idLivre(cheio, 'a'.repeat(100));
    expect(outro).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(outro).not.toBe('a'.repeat(40));
  });
});

describe('criarGrupo', () => {
  test('cria com nome livre, modo agrupar e os códigos na ordem do livro', () => {
    const r = ok(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['B1', 'A2'] }));
    expect(r.esquema.grupos).toEqual([{ id: 'novo-grupo', nome: 'Novo grupo', modo: 'agrupar', codigos: ['A2', 'B1'] }]);
    expect(r.grupo).toBe('novo-grupo');
    expect(r.removidos).toEqual([]);
  });

  test('modo fundir e nome dado (com trim)', () => {
    const r = ok(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['A1'], nome: '  Apoio geral  ', modo: 'fundir' }));
    expect(r.esquema.grupos[0]).toEqual({ id: 'apoio-geral', nome: 'Apoio geral', modo: 'fundir', codigos: ['A1'] });
  });

  test('um código que já estava em outro grupo sai de lá (cada código em no máximo um grupo)', () => {
    const r = ok(criarGrupo(dois(), LIVRO, { codigos: ['A1', 'C1'] }));
    expect(r.esquema.grupos.map((g) => [g.id, g.codigos])).toEqual([
      ['g1', ['A2']],
      ['g2', ['B1']],
      ['novo-grupo', ['A1', 'C1']],
    ]);
  });

  test('o grupo que fica vazio sai, e o resultado diz qual', () => {
    const r = ok(criarGrupo(dois(), LIVRO, { codigos: ['B1'] }));
    expect(r.esquema.grupos.map((g) => g.id)).toEqual(['g1', 'novo-grupo']);
    expect(r.removidos.map((g) => g.nome)).toEqual(['Segundo']);
  });

  test('códigos repetidos contam uma vez', () => {
    const r = ok(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['A1', 'A1'] }));
    expect(r.esquema.grupos[0]!.codigos).toEqual(['A1']);
  });

  test('recusas: sem códigos, SEM, desativado, fora do livro', () => {
    expect(recusa(criarGrupo(esquemaVazio(), LIVRO, { codigos: [] }))).toBe('Escolha pelo menos uma categoria.');
    expect(recusa(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['SEM'] }))).toBe('O SEM não entra em nenhum grupo.');
    expect(recusa(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['X9'] }))).toBe('A categoria X9 está desativada no livro.');
    expect(recusa(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['NAO'] }))).toBe('A categoria NAO não existe no livro.');
  });

  test('recusas de nome: vazio, longo, repetido, igual a uma supercategoria', () => {
    expect(recusa(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['A1'], nome: '   ' }))).toBe('O nome do grupo precisa ter de 1 a 80 caracteres.');
    expect(recusa(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['A1'], nome: 'x'.repeat(81) }))).toBe('O nome do grupo precisa ter de 1 a 80 caracteres.');
    // 80 grafemas (emoji com modificador conta um)
    ok(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['A1'], nome: '👍🏽'.repeat(80) }));
    expect(recusa(criarGrupo(dois(), LIVRO, { codigos: ['C1'], nome: 'priméiro' }))).toBe('Já existe um grupo chamado "Primeiro".');
    expect(recusa(criarGrupo(esquemaVazio(), LIVRO, { codigos: ['A1'], nome: 'RELIGIÃO' }))).toBe('"RELIGIÃO" é o nome de uma supercategoria do livro. Escolha outro nome para o grupo.');
  });

  test('uma supercategoria só com códigos desativados não conta (como na conferência do principal)', () => {
    const livro = [...LIVRO, cod('Y1', 'Ypsilon', 'Velharia', 8, false)];
    ok(criarGrupo(esquemaVazio(), livro, { codigos: ['A1'], nome: 'Velharia' }));
  });

  test('até 60 grupos', () => {
    const livro = Array.from({ length: 61 }, (_, i) => cod(`K${i}`, `Cat ${i}`, 'S', i));
    let e = esquemaVazio();
    for (let i = 0; i < 60; i++) e = ok(criarGrupo(e, livro, { codigos: [`K${i}`] })).esquema;
    expect(e.grupos).toHaveLength(60);
    expect(recusa(criarGrupo(e, livro, { codigos: ['K60'] }))).toBe('Um esquema tem no máximo 60 grupos.');
    // mover o único código de um grupo para um grupo novo: o vazio sai, então cabe
    ok(criarGrupo(e, livro, { codigos: ['K0'] }));
  });

  test('não muda o esquema recebido', () => {
    const e = dois();
    const copia = structuredClone(e);
    criarGrupo(e, LIVRO, { codigos: ['A1', 'B1'] });
    expect(e).toEqual(copia);
  });
});

describe('moverParaGrupo e tirarDoGrupo', () => {
  test('mover junta ao grupo na ordem do livro e tira dos outros', () => {
    const r = ok(moverParaGrupo(dois(), LIVRO, ['C1', 'A1'], 'g2'));
    expect(r.esquema.grupos).toEqual([
      { id: 'g1', nome: 'Primeiro', modo: 'agrupar', codigos: ['A2'] },
      { id: 'g2', nome: 'Segundo', modo: 'fundir', codigos: ['A1', 'B1', 'C1'] },
    ]);
    expect(r.grupo).toBe('g2');
  });

  test('mover esvazia o grupo de origem: ele sai', () => {
    const r = ok(moverParaGrupo(dois(), LIVRO, ['B1'], 'g1'));
    expect(r.esquema.grupos.map((g) => g.id)).toEqual(['g1']);
    expect(r.removidos.map((g) => g.id)).toEqual(['g2']);
  });

  test('mover o que já está no grupo não muda nada', () => {
    const e = dois();
    const r = ok(moverParaGrupo(e, LIVRO, ['A1'], 'g1'));
    expect(r.esquema).toEqual(e);
  });

  test('mover recusa grupo desconhecido e código fora do livro', () => {
    expect(recusa(moverParaGrupo(dois(), LIVRO, ['A1'], 'nada'))).toBe('Grupo não encontrado.');
    expect(recusa(moverParaGrupo(dois(), LIVRO, ['SEM'], 'g1'))).toBe('O SEM não entra em nenhum grupo.');
    expect(recusa(moverParaGrupo(dois(), LIVRO, [], 'g1'))).toBe('Escolha pelo menos uma categoria.');
  });

  test('tirar devolve as categorias para fora de grupo; grupo vazio sai', () => {
    const r = ok(tirarDoGrupo(dois(), ['A1', 'B1', 'C1']));
    expect(r.esquema.grupos).toEqual([{ id: 'g1', nome: 'Primeiro', modo: 'agrupar', codigos: ['A2'] }]);
    expect(r.removidos.map((g) => g.id)).toEqual(['g2']);
  });
});

describe('renomearGrupo e mudarModo', () => {
  test('renomear com trim; o próprio nome (outra caixa) vale', () => {
    expect(ok(renomearGrupo(dois(), LIVRO, 'g1', '  Outro nome ')).esquema.grupos[0]!.nome).toBe('Outro nome');
    expect(ok(renomearGrupo(dois(), LIVRO, 'g1', 'PRIMEIRO')).esquema.grupos[0]!.nome).toBe('PRIMEIRO');
    // o id não muda
    expect(ok(renomearGrupo(dois(), LIVRO, 'g1', 'Outro')).esquema.grupos[0]!.id).toBe('g1');
  });

  test('renomear recusa repetido, supercategoria, vazio e grupo desconhecido', () => {
    expect(recusa(renomearGrupo(dois(), LIVRO, 'g1', 'segundo'))).toBe('Já existe um grupo chamado "Segundo".');
    expect(recusa(renomearGrupo(dois(), LIVRO, 'g1', 'Eleicao'))).toBe('"Eleicao" é o nome de uma supercategoria do livro. Escolha outro nome para o grupo.');
    expect(recusa(renomearGrupo(dois(), LIVRO, 'g1', ''))).toBe('O nome do grupo precisa ter de 1 a 80 caracteres.');
    expect(recusa(renomearGrupo(dois(), LIVRO, 'zz', 'A'))).toBe('Grupo não encontrado.');
  });

  test('mudar o modo de um grupo não mexe nos outros', () => {
    const r = ok(mudarModo(dois(), 'g1', 'fundir'));
    expect(r.esquema.grupos.map((g) => g.modo)).toEqual(['fundir', 'fundir']);
    expect(ok(mudarModo(dois(), 'g2', 'agrupar')).esquema.grupos.map((g) => g.modo)).toEqual(['agrupar', 'agrupar']);
    expect(recusa(mudarModo(dois(), 'zz', 'agrupar'))).toBe('Grupo não encontrado.');
  });
});

describe('juntarGrupos e apagarGrupo', () => {
  test('juntar: o destino fica com os códigos de todos (ordem do livro), nome e modo dele; os outros saem', () => {
    const e = esquema([
      { id: 'g1', nome: 'Primeiro', modo: 'agrupar', codigos: ['B1'] },
      { id: 'g2', nome: 'Segundo', modo: 'fundir', codigos: ['A2', 'C1'] },
      { id: 'g3', nome: 'Terceiro', modo: 'agrupar', codigos: ['A1'] },
    ]);
    const r = ok(juntarGrupos(e, LIVRO, 'g2', ['g1', 'g3']));
    expect(r.esquema.grupos).toEqual([{ id: 'g2', nome: 'Segundo', modo: 'fundir', codigos: ['A1', 'A2', 'B1', 'C1'] }]);
    expect(r.grupo).toBe('g2');
    expect(r.removidos.map((g) => g.id)).toEqual(['g1', 'g3']);
  });

  test('juntar recusa: destino entre as origens, nenhum outro grupo, grupo desconhecido', () => {
    expect(recusa(juntarGrupos(dois(), LIVRO, 'g1', ['g1']))).toBe('Escolha outro grupo para juntar.');
    expect(recusa(juntarGrupos(dois(), LIVRO, 'g1', []))).toBe('Escolha outro grupo para juntar.');
    expect(recusa(juntarGrupos(dois(), LIVRO, 'g1', ['zz']))).toBe('Grupo não encontrado.');
    expect(recusa(juntarGrupos(dois(), LIVRO, 'zz', ['g1']))).toBe('Grupo não encontrado.');
  });

  test('apagar devolve as categorias para fora de grupo', () => {
    const r = ok(apagarGrupo(dois(), 'g1'));
    expect(r.esquema.grupos.map((g) => g.id)).toEqual(['g2']);
    expect(r.removidos.map((g) => g.id)).toEqual(['g1']);
    expect(grupoDoCodigo(r.esquema, 'A1')).toBeNull();
    expect(recusa(apagarGrupo(dois(), 'zz'))).toBe('Grupo não encontrado.');
  });
});

describe('conciliarComLivro (rascunho depois que o livro mudou)', () => {
  test('igual quando nada mudou (o mesmo objeto)', () => {
    const e = dois();
    const r = conciliarComLivro(e, LIVRO);
    expect(r.esquema).toBe(e);
    expect(r.codigosTirados).toEqual([]);
    expect(r.gruposTirados).toEqual([]);
  });

  test('código desativado sai; grupo vazio sai; nome igual a supercategoria ganha " (grupo)"', () => {
    const livro = LIVRO.map((c) => (c.id === 'B1' ? { ...c, ativo: false } : c.id === 'A1' ? { ...c, supercategoria: 'Primeiro' } : c));
    const r = conciliarComLivro(dois(), livro);
    expect(r.esquema.grupos).toEqual([{ id: 'g1', nome: 'Primeiro (grupo)', modo: 'agrupar', codigos: ['A1', 'A2'] }]);
    expect(r.codigosTirados).toEqual(['B1']);
    expect(r.gruposTirados.map((g) => g.nome)).toEqual(['Segundo']);
  });

  test('reordena pela ordem do livro', () => {
    const e = esquema([{ id: 'g', nome: 'G', modo: 'agrupar', codigos: ['C1', 'A1'] }]);
    expect(conciliarComLivro(e, LIVRO).esquema.grupos[0]!.codigos).toEqual(['A1', 'C1']);
  });
});

describe('edição que não muda nada devolve o mesmo esquema', () => {
  test('mudarModo para o modo que já tem, renomear para o mesmo nome, tirar o que não está em grupo', () => {
    const e = dois();
    expect(ok(mudarModo(e, 'g1', 'agrupar')).esquema).toBe(e);
    expect(ok(renomearGrupo(e, LIVRO, 'g1', ' Primeiro ')).esquema).toBe(e);
    expect(ok(tirarDoGrupo(e, ['C1', 'B2'])).esquema).toBe(e);
    expect(ok(moverParaGrupo(e, LIVRO, ['A1', 'A2'], 'g1')).esquema).toBe(e);
  });
});

describe('teto de 1000 códigos por grupo (forma do contrato 2.5)', () => {
  test('criar, mover e juntar recusam passar de 1000', () => {
    const livro = Array.from({ length: 1001 }, (_, i) => cod(`K${i}`, `Cat ${i}`, 'S', i));
    const mil = livro.slice(0, 1000).map((c) => c.id);
    expect(recusa(criarGrupo(esquemaVazio(), livro, { codigos: [...mil, 'K1000'] }))).toBe('Um grupo tem no máximo 1000 categorias.');
    const e = ok(criarGrupo(esquemaVazio(), livro, { codigos: mil })).esquema;
    expect(recusa(moverParaGrupo(e, livro, ['K1000'], e.grupos[0]!.id))).toBe('Um grupo tem no máximo 1000 categorias.');
    const e2 = ok(criarGrupo(e, livro, { codigos: ['K1000'] })).esquema;
    expect(recusa(juntarGrupos(e2, livro, e2.grupos[0]!.id, [e2.grupos[1]!.id]))).toBe('Um grupo tem no máximo 1000 categorias.');
  });
});

describe('o esquema proposto pelo nome (contrato 2.7; revisão da Tarefa 9b)', () => {
  test('o nome embutido, sem maiúsculas nem acentos, ou com " (n)"', () => {
    expect(ehEsquemaProposto('Proposta do especialista')).toBe(true);
    expect(ehEsquemaProposto('  PROPOSTA DO ESPECIALISTA ')).toBe(true);
    expect(ehEsquemaProposto('Proposta do especialista (2)')).toBe(true);
    expect(ehEsquemaProposto('Proposta do especialista 2')).toBe(false);
    expect(ehEsquemaProposto('Proposta do especialista (cópia)')).toBe(false);
    expect(ehEsquemaProposto('Outra proposta')).toBe(false);
  });
});

describe('revisão final: ordem do livro e nome livre para salvar como novo', () => {
  // um livro fictício cuja ordem difere da do esquema: B2 vem antes de B1
  const invertido = LIVRO.map((c) => (c.id === 'B1' ? { ...c, ordem: 4 } : c.id === 'B2' ? { ...c, ordem: 3 } : c));

  test('conciliar só reordenando não conta como mudança de conteúdo; tirar ou renomear conta', () => {
    const e = esquema([{ id: 'e', nome: 'Eleições', modo: 'agrupar', codigos: ['B1', 'B2'] }]);
    const r = conciliarComLivro(e, invertido);
    expect(r.esquema.grupos[0]!.codigos).toEqual(['B2', 'B1']);
    expect(r).toMatchObject({ codigosTirados: [], gruposTirados: [], renomeados: [], mudouConteudo: false });
    expect(conciliarComLivro(e, LIVRO)).toMatchObject({ esquema: e, mudouConteudo: false });
    const semB1 = invertido.map((c) => (c.id === 'B1' ? { ...c, ativo: false } : c));
    expect(conciliarComLivro(e, semB1)).toMatchObject({ codigosTirados: ['B1'], mudouConteudo: true });
    const comNomeDeSuper = esquema([{ id: 'r', nome: 'Religião', modo: 'agrupar', codigos: ['C1'] }]);
    expect(conciliarComLivro(comNomeDeSuper, LIVRO)).toMatchObject({ renomeados: ['r'], mudouConteudo: true });
  });

  test('nomeLivreDeEsquema: o próprio se livre; senão " (cópia)", " (cópia 2)"…, sem passar de 80 grafemas', () => {
    expect(nomeLivreDeEsquema('Meu esquema', ['Outro'])).toBe('Meu esquema');
    expect(nomeLivreDeEsquema('Proposta do especialista', ['Proposta do especialista'])).toBe('Proposta do especialista (cópia)');
    expect(nomeLivreDeEsquema('Proposta', ['PROPOSTA', 'proposta (cópia)'])).toBe('Proposta (cópia 2)');
    const longo = 'é'.repeat(80);
    const livre = nomeLivreDeEsquema(longo, [longo]);
    expect(livre.endsWith(' (cópia)')).toBe(true);
    expect([...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(livre)].length).toBe(80);
    expect(ehEsquemaProposto(nomeLivreDeEsquema('Proposta do especialista', ['Proposta do especialista']))).toBe(false);
  });
});
