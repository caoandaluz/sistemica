// A análise da importação guardada no principal (contrato 2.9 e 4, v1.9): uma por projeto; uma nova substitui a anterior;
// apagada ao fechar o projeto, por `importar.descartar` e depois de aplicar. Uma análise que termina depois de outra
// começar, ou depois de o projeto fechar, não é guardada. A interface recebe a análise sem as operações, os GUIDs e os
// motivos, que só o principal usa.
import { describe, expect, test } from 'vitest';
import type { AnaliseGuardada } from '../../../src/main/importar/comparar';
import { paraInterface, SessaoImportacao } from '../../../src/main/importar/sessao';

const H = 'b'.repeat(64);
function analise(arquivo = 'planilha.xlsx'): AnaliseGuardada {
  return {
    formato: 'xlsx', arquivo, sha256: H, marca: { idProjeto: 'p1', ultimoEvento: 3, hashUltimoEvento: H }, eventoAtual: 5, hashAtual: H,
    itens: [
      {
        id: 'L:C0001:posicao', alvo: { video: 'L', id: 'C0001' }, codigo: null, tipo: 'posicao.mudar', situacao: 'muda', base: 'alinhado', arquivo: 'contrário',
        atual: 'alinhado', marcado: true, dependeDe: [], operacoes: [{ tipo: 'posicao.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'C' }],
        guids: [{ tipo: 'usuario', chave: 'Pessoa de teste', guid: '6f1c1e5a-2d7b-4b8e-9a51-0c3f6a2b9d10' }], motivo: 'ATLAS.ti: Pessoa de teste',
      },
    ],
    avisos: ['um aviso'], erros: ['um erro'],
  };
}

describe('SessaoImportacao', () => {
  test('guardar devolve a análise para a interface (sem operações, GUIDs nem motivo); obter só com o mesmo projeto e o mesmo id', () => {
    const s = new SessaoImportacao();
    const projeto = {};
    const a = analise();
    const publica = s.guardar(s.comecar(), projeto, a)!;
    expect(publica).toEqual({
      idAnalise: expect.stringMatching(/^[0-9a-f-]{36}$/), formato: 'xlsx', arquivo: 'planilha.xlsx', sha256: H, marca: a.marca, eventoAtual: 5, hashAtual: H,
      itens: [
        {
          id: 'L:C0001:posicao', alvo: { video: 'L', id: 'C0001' }, codigo: null, tipo: 'posicao.mudar', situacao: 'muda', base: 'alinhado', arquivo: 'contrário',
          atual: 'alinhado', marcado: true, dependeDe: [],
        },
      ],
      avisos: ['um aviso'], erros: ['um erro'],
    });
    expect(Object.keys(publica.itens[0]!)).not.toContain('operacoes');
    expect(s.obter(projeto, publica.idAnalise)).toBe(a);
    expect(s.obter(projeto, 'outro-id')).toBeNull();
    expect(s.obter({}, publica.idAnalise)).toBeNull();
    expect(paraInterface('x', a).idAnalise).toBe('x');
  });

  test('uma análise nova substitui a anterior (já ao começar)', () => {
    const s = new SessaoImportacao();
    const projeto = {};
    const primeira = s.guardar(s.comecar(), projeto, analise('a.xlsx'))!;
    const g = s.comecar();
    expect(s.obter(projeto, primeira.idAnalise)).toBeNull();
    const segunda = s.guardar(g, projeto, analise('b.xlsx'))!;
    expect(s.obter(projeto, segunda.idAnalise)?.arquivo).toBe('b.xlsx');
  });

  test('a análise que termina depois de outra começar, ou depois de o projeto fechar, não é guardada', () => {
    const s = new SessaoImportacao();
    const projeto = {};
    const velha = s.comecar();
    const nova = s.comecar();
    expect(s.guardar(velha, projeto, analise())).toBeNull();
    const g = s.comecar();
    s.fechar();
    expect(s.guardar(g, projeto, analise())).toBeNull();
    expect(s.guardar(nova, projeto, analise())).toBeNull();
  });

  test('fechar o projeto e descartar apagam a análise; id desconhecido não faz nada', () => {
    const s = new SessaoImportacao();
    const projeto = {};
    const a = s.guardar(s.comecar(), projeto, analise())!;
    s.descartar('desconhecido');
    expect(s.obter(projeto, a.idAnalise)).not.toBeNull();
    s.descartar(a.idAnalise);
    expect(s.obter(projeto, a.idAnalise)).toBeNull();
    const b = s.guardar(s.comecar(), projeto, analise())!;
    s.fechar();
    expect(s.obter(projeto, b.idAnalise)).toBeNull();
  });
});
