// Identidades do QDPX (contrato 2.10, v1.9; D1): todo GUID é UUID v5 com `NAMESPACE_SISTEMICA` e o nome
// `<idProjeto>|<tipo>|<chave>`; um GUID gravado em `qdpx_guid` (só os vindos do ATLAS.ti, por evento `qdpx.guid`) vence
// o calculado só para os pares que a tabela marca como guardados (seleção, codificação, código do livro e usuário), e
// só quando tem a forma de GUID e nenhum outro objeto o usa. Ids de código reservados pelas chaves do QDPX (`super:`,
// `r17:`, `pai-r17`) são recusados no `codigo.criar`. Os vetores de referência vêm do `uuid.uuid5` do Python (o nome em
// UTF-8), o primeiro é o do RFC.
import { afterAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import {
  chaveGuardavel, ehGuid, ErroQdpx, guidCalculado, guidDe, idDeCodigoReservado, lerGuidsGravados, NAMESPACE_SISTEMICA, normalizarGuid, resolverGuids, uuidV5,
} from '../../../src/exportar/guid';
import { lerMarca } from '../../../src/exportar/modelo';
import { aplicarLote, ErroOperacao } from '../../../src/main/db/motor';
import { contexto, GUID_A, GUID_B, gravarGuid, limparProjetos, novoProjeto } from '../main/projeto-teste';

afterAll(() => limparProjetos());

const NAMESPACE_DNS = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const NAMESPACE_URL = '6ba7b811-9dad-11d1-80b4-00c04fd430c8';

describe('uuidV5', () => {
  test('vetor do RFC: python.org no namespace DNS', () => {
    expect(uuidV5('python.org', NAMESPACE_DNS)).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d');
  });

  test('outros vetores (uuid.uuid5 do Python): namespace URL, nomes com acento e emoji em UTF-8', () => {
    expect(uuidV5('http://python.org/', NAMESPACE_URL)).toBe('4c565f0d-3f5a-5890-b41b-20cf47701c5e');
    expect(uuidV5('projeto-teste|codigo|AÇÃO-é', NAMESPACE_SISTEMICA)).toBe('d29df08c-5a60-5250-9b62-750851ecf86b');
    expect(uuidV5('projeto-teste|selecao|trecho:L:C0001:0-12', NAMESPACE_SISTEMICA)).toBe('0716e1d4-e79e-5beb-8bb4-23696b27f05c');
    expect(uuidV5('proj|nota|sistemica 😀', NAMESPACE_SISTEMICA)).toBe('f195c523-c925-5ebc-a5fc-0a4a61efd6ac');
  });

  test('forma canônica: minúsculas, versão 5, variante RFC; o namespace em maiúsculas ou entre chaves vale igual', () => {
    const g = uuidV5('qualquer nome', NAMESPACE_SISTEMICA);
    expect(g).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidV5('python.org', NAMESPACE_DNS.toUpperCase())).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d');
    expect(uuidV5('python.org', `{${NAMESPACE_DNS}}`)).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d');
  });

  test('namespace fora da forma de UUID lança', () => {
    expect(() => uuidV5('x', 'nao-e-uuid')).toThrow();
    expect(() => uuidV5('x', '6ba7b810-9dad-11d1-80b4-00c04fd430c')).toThrow();
  });
});

describe('NAMESPACE_SISTEMICA e o nome', () => {
  test('o namespace é o do contrato', () => {
    expect(NAMESPACE_SISTEMICA).toBe('d78f3964-ae58-4812-9af0-dff0e1f73bd6');
  });

  test('guidCalculado = uuidV5("<idProjeto>|<tipo>|<chave>", NAMESPACE_SISTEMICA)', () => {
    expect(guidCalculado('projeto-teste', 'codigo', 'AÇÃO-é')).toBe('d29df08c-5a60-5250-9b62-750851ecf86b');
    expect(guidCalculado('projeto-teste', 'selecao', 'trecho:L:C0001:0-12')).toBe('0716e1d4-e79e-5beb-8bb4-23696b27f05c');
    // a chave pode ter dois-pontos e barra vertical: o nome é só a concatenação
    expect(guidCalculado('p', 'conjunto', 'video:L')).toBe(uuidV5('p|conjunto|video:L', NAMESPACE_SISTEMICA));
  });
});

describe('guidDe: o gravado em qdpx_guid vence o calculado', () => {
  test('sem linha: o calculado; com linha do ATLAS.ti: a gravada, só para aquele (tipo, chave)', () => {
    const { banco } = novoProjeto();
    const { idProjeto } = lerMarca(banco);
    expect(guidDe(banco, idProjeto, 'codigo', 'ATLAS-1')).toBe(guidCalculado(idProjeto, 'codigo', 'ATLAS-1'));
    gravarGuid(banco, 'codigo', 'ATLAS-1', GUID_A);
    gravarGuid(banco, 'selecao', 'codificacao:1000001', GUID_B);
    expect(guidDe(banco, idProjeto, 'codigo', 'ATLAS-1')).toBe(GUID_A);
    expect(guidDe(banco, idProjeto, 'selecao', 'codificacao:1000001')).toBe(GUID_B);
    // outro par do mesmo tipo continua calculado
    expect(guidDe(banco, idProjeto, 'codigo', 'ATLAS-2')).toBe(guidCalculado(idProjeto, 'codigo', 'ATLAS-2'));
    expect(guidDe(banco, idProjeto, 'selecao', 'codificacao:1')).toBe(guidCalculado(idProjeto, 'selecao', 'codificacao:1'));
    // a chave é a mesma nos dois lados: `codigo` + `ATLAS-1` não vale para `selecao` + `ATLAS-1`
    expect(guidDe(banco, idProjeto, 'selecao', 'ATLAS-1')).toBe(guidCalculado(idProjeto, 'selecao', 'ATLAS-1'));
  });

  test('GUID apagado por evento (qdpx.guid com null) volta ao calculado', () => {
    const { banco } = novoProjeto();
    const { idProjeto } = lerMarca(banco);
    gravarGuid(banco, 'usuario', 'Pessoa de teste', GUID_A);
    expect(guidDe(banco, idProjeto, 'usuario', 'Pessoa de teste')).toBe(GUID_A);
    gravarGuid(banco, 'usuario', 'Pessoa de teste', null);
    expect(guidDe(banco, idProjeto, 'usuario', 'Pessoa de teste')).toBe(guidCalculado(idProjeto, 'usuario', 'Pessoa de teste'));
  });

  test('conjunto e nota nunca vêm da tabela (só nomeiam GUIDs da ida)', () => {
    const { banco } = novoProjeto();
    const { idProjeto } = lerMarca(banco);
    expect(guidDe(banco, idProjeto, 'conjunto', 'codigos:sistemica')).toBe(guidCalculado(idProjeto, 'conjunto', 'codigos:sistemica'));
    expect(guidDe(banco, idProjeto, 'nota', 'sistemica')).toBe(guidCalculado(idProjeto, 'nota', 'sistemica'));
  });

  test('lerGuidsGravados: o mapa "<tipo>|<chave>" → GUID de todas as linhas', () => {
    const { banco } = novoProjeto();
    expect(lerGuidsGravados(banco).size).toBe(0);
    gravarGuid(banco, 'codigo', 'ATLAS-1', GUID_A);
    gravarGuid(banco, 'selecao', 'trecho:L:C0001:0-5', GUID_B);
    expect(Object.fromEntries(lerGuidsGravados(banco))).toEqual({ 'codigo|ATLAS-1': GUID_A, 'selecao|trecho:L:C0001:0-5': GUID_B });
  });
});

describe('pares guardados (a coluna "Em qdpx_guid?" da tabela do contrato 2.10)', () => {
  test('chaveGuardavel: seleção (trecho e codificação), código do livro e usuário; o resto nunca', () => {
    expect(chaveGuardavel('selecao', 'trecho:L:C0001:0-5')).toBe(true);
    expect(chaveGuardavel('selecao', 'codificacao:1000001')).toBe(true);
    expect(chaveGuardavel('selecao', 'ATLAS-1')).toBe(false);
    expect(chaveGuardavel('codigo', 'ATLAS-1')).toBe(true);
    expect(chaveGuardavel('codigo', 'CUSTO-OBRA')).toBe(true);
    expect(chaveGuardavel('codigo', 'r17:CUSTO-OBRA')).toBe(false);
    expect(chaveGuardavel('codigo', 'super:Posição')).toBe(false);
    expect(chaveGuardavel('codigo', 'pai-r17')).toBe(false);
    expect(chaveGuardavel('usuario', 'Pessoa de teste')).toBe(true);
    expect(chaveGuardavel('documento', 'L:C0001')).toBe(false);
    expect(chaveGuardavel('conjunto', 'video:L')).toBe(false);
    expect(chaveGuardavel('nota', 'sistemica')).toBe(false);
  });

  test('guidDe ignora uma linha de qdpx_guid de par não guardado (documento, variante R17, pai de supercategoria)', () => {
    const { banco } = novoProjeto();
    const { idProjeto } = lerMarca(banco);
    gravarGuid(banco, 'documento', 'L:C0001', GUID_A);
    gravarGuid(banco, 'codigo', 'r17:CUSTO-OBRA', GUID_B);
    gravarGuid(banco, 'codigo', 'super:Posição', '0f0e0d0c-0b0a-4908-8706-050403020100');
    expect(guidDe(banco, idProjeto, 'documento', 'L:C0001')).toBe(guidCalculado(idProjeto, 'documento', 'L:C0001'));
    expect(guidDe(banco, idProjeto, 'codigo', 'r17:CUSTO-OBRA')).toBe(guidCalculado(idProjeto, 'codigo', 'r17:CUSTO-OBRA'));
    expect(guidDe(banco, idProjeto, 'codigo', 'super:Posição')).toBe(guidCalculado(idProjeto, 'codigo', 'super:Posição'));
  });
});

describe('forma e unicidade dos GUIDs', () => {
  test('ehGuid aceita a forma 8-4-4-4-12 (com ou sem chaves, qualquer caixa); normalizarGuid tira as chaves e põe em maiúsculas', () => {
    expect(ehGuid(GUID_A)).toBe(true);
    expect(ehGuid(`{${GUID_A.toUpperCase()}}`)).toBe(true);
    expect(ehGuid('nao-e-guid')).toBe(false);
    expect(ehGuid(`${GUID_A}0`)).toBe(false);
    expect(ehGuid('')).toBe(false);
    expect(normalizarGuid(`{${GUID_A}}`)).toBe(GUID_A.toUpperCase());
  });

  const P = 'projeto-teste';
  const k = (tipo: 'codigo' | 'selecao' | 'documento' | 'usuario', chave: string) => ({ tipo, chave });

  test('resolverGuids: o guardado vale com a forma de GUID e sem outro dono; senão o calculado, contado', () => {
    const chaves = [k('usuario', 'Sistemica'), k('documento', 'L:C0001'), k('codigo', 'A'), k('codigo', 'B'), k('selecao', 'codificacao:1'), k('selecao', 'codificacao:2')];
    const calc = (t: 'codigo' | 'selecao' | 'documento', c: string) => guidCalculado(P, t, c).toUpperCase();
    const gravados = new Map([
      ['codigo|A', GUID_A], // vale
      ['codigo|B', GUID_A], // já usado pelo A: cai no calculado
      ['selecao|codificacao:1', 'nao-e-guid'], // fora da forma: cai no calculado
      ['selecao|codificacao:2', guidCalculado(P, 'documento', 'L:C0001')], // é o calculado de outro objeto: cai no calculado
      ['documento|L:C0001', GUID_B], // par não guardado: nem conta
    ]);
    const r = resolverGuids(P, chaves, gravados);
    expect(r.de('codigo', 'A')).toBe(GUID_A.toUpperCase());
    expect(r.de('codigo', 'B')).toBe(calc('codigo', 'B'));
    expect(r.de('selecao', 'codificacao:1')).toBe(calc('selecao', 'codificacao:1'));
    expect(r.de('selecao', 'codificacao:2')).toBe(calc('selecao', 'codificacao:2'));
    expect(r.de('documento', 'L:C0001')).toBe(calc('documento', 'L:C0001'));
    expect(r.ignorados).toBe(3);
    expect(new Set(chaves.map((x) => r.de(x.tipo, x.chave))).size).toBe(chaves.length);
    // chave que não foi resolvida
    expect(() => r.de('codigo', 'C')).toThrow();
  });

  test('resolverGuids: usados tem todo GUID da ida, os resolvidos e os calculados trocados por um guardado (a volta nunca os grava; Tarefa 9)', () => {
    const chaves = [k('usuario', 'Sistemica'), k('codigo', 'A'), k('selecao', 'codificacao:1')];
    const r = resolverGuids(P, chaves, new Map([['codigo|A', `{${GUID_A}}`]]));
    expect(r.usados).toEqual(
      new Set([guidCalculado(P, 'usuario', 'Sistemica'), guidCalculado(P, 'codigo', 'A'), GUID_A, guidCalculado(P, 'selecao', 'codificacao:1')].map((g) => g.toUpperCase())),
    );
  });

  test('resolverGuids: dois objetos com o mesmo GUID calculado → ErroQdpx (recusa, nenhum arquivo)', () => {
    const constante = () => GUID_A;
    expect(() => resolverGuids(P, [k('codigo', 'A'), k('codigo', 'B')], new Map(), constante)).toThrow(ErroQdpx);
    // a mesma chave duas vezes é o mesmo objeto
    expect(resolverGuids(P, [k('codigo', 'A'), k('codigo', 'A')], new Map(), constante).de('codigo', 'A')).toBe(GUID_A.toUpperCase());
  });
});

describe('ids de código reservados pelas chaves do QDPX', () => {
  test('idDeCodigoReservado: "super:…", "r17:…" e "pai-r17"', () => {
    for (const id of ['super:Posição', 'r17:CUSTO-OBRA', 'pai-r17', 'super:', 'r17:']) expect(idDeCodigoReservado(id), id).toBe(true);
    for (const id of ['CUSTO-OBRA', 'ATLAS-1', 'PAI-R17', 'pai-r17x', 'xr17:a', 'Super:x']) expect(idDeCodigoReservado(id), id).toBe(false);
  });

  test('codigo.criar com id reservado é recusado (ErroOperacao), sem gravar nada', () => {
    const { banco } = novoProjeto();
    const conta = () => (banco.prepare('SELECT count(*) AS n FROM evento').get() as { n: number }).n;
    const antes = conta();
    for (const id of ['pai-r17', 'r17:CUSTO-OBRA', 'super:Posição']) {
      const op: Operacao = { tipo: 'codigo.criar', id, nome: `Nome de ${id}`, supercategoria: 'Nova' };
      expect(() => aplicarLote(banco, { descricao: 'x', operacoes: [op] }, contexto()), id).toThrow(ErroOperacao);
    }
    expect(conta()).toBe(antes);
  });
});
