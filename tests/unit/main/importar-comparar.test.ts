// Comparação em três vias da importação (contrato 2.9 e 2.10, v1.9): base (o estado no evento da exportação), arquivo e
// atual, por campo, sobre valores normalizados. `base = arquivo` → nada; `atual = arquivo` → nada; `atual = base` → muda
// (marcado); senão → conflito (desmarcado). Erros do item e avisos agregados (contagem e os 20 primeiros rótulos), sem
// texto de comentário. Função pura, comum ao xlsx e ao QDPX.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { lerMarca, linhaDaAnotacao, MARCA_CORTE } from '../../../src/exportar/modelo';
import { copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import {
  AVISOS, compararTresVias, MAXIMO_ERROS, MAXIMO_MOSTRAR, RecusaComparacao, TETOS_COMPARACAO, type ComentarioArquivo, type EstadoArquivo, type LinhaCodigoArquivo,
} from '../../../src/main/importar/comparar';
import {
  lerBaseEAtual, lerEstadoComparavel, MENSAGENS_BASE, montarEstadoComparavel, type AnotacaoComparavel, type AplicacaoComparavel, type CodigoComparavel, type ComentarioComparavel,
} from '../../../src/main/importar/estado';
import { conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

const L = (id: string): Alvo => ({ video: 'L', id });
const E = (id: string): Alvo => ({ video: 'E', id });
const textoDe = (a: Alvo) => `texto fictício do ${a.video}${a.id}, com um trecho marcado`;

function comentario(alvo: Alvo, m: Partial<ComentarioComparavel> = {}): ComentarioComparavel {
  return { alvo, texto: textoDe(alvo), excluido: false, posicao: 'A', estado: 'nao_revisado', comentarioRapido: '', anotacoes: [], aplicacoes: [], ...m };
}
const apl = (id: number, alvo: Alvo, codigo: string, citacao = 'trecho', ativa = true): AplicacaoComparavel => ({ id, alvo, codigo, citacao, camada: 'literal', ativa });
const nota = (id: number, texto: string, criadaEm = '2026-11-20T15:00:00.000Z'): AnotacaoComparavel => ({ id, autor: 'Ana', criadaEm, texto });

const CODIGOS: CodigoComparavel[] = [
  { id: 'C1', nome: 'Código um', supercategoria: 'Super A', ativo: true },
  { id: 'C2', nome: 'Código dois', supercategoria: 'Super A', ativo: true },
  { id: 'SEM', nome: 'Sem tema', supercategoria: 'Sem tema', ativo: true },
  { id: 'VELHO', nome: 'Código desativado', supercategoria: 'Super B', ativo: false },
];
const estado = (cs: ComentarioComparavel[], codigos: CodigoComparavel[] = CODIGOS) => montarEstadoComparavel(cs, codigos);

function arquivo(m: Partial<EstadoArquivo> = {}): EstadoArquivo {
  return { comentarios: [], codigos: [], criar: [], renomear: [], vista: false, avisos: [], erros: [], ...m };
}
let linhaSeguinte = 2;
const linhaCom = (alvo: Alvo, m: Partial<ComentarioArquivo> = {}): ComentarioArquivo => ({ alvo, onde: `Comentários, linha ${linhaSeguinte++}`, texto: textoDe(alvo), ...m });
const linhaCod = (alvo: Alvo, m: Partial<LinhaCodigoArquivo> = {}): LinhaCodigoArquivo => ({
  alvo, onde: `Códigos, linha ${linhaSeguinte++}`, codigo: 'C1', citacao: 'trecho', aplicacaoId: null, retirar: false, ...m,
});
/** A linha de Comentários como a exportação a deixa (todos os campos iguais aos da base). */
function linhaComoBase(c: ComentarioComparavel, onde?: string): ComentarioArquivo {
  return {
    alvo: c.alvo, onde: onde ?? `Comentários, linha ${linhaSeguinte++}`, texto: c.texto, posicao: c.posicao, estado: c.estado,
    comentarioRapido: c.comentarioRapido, anotacoes: c.anotacoes.map((a) => linhaDaAnotacao(a)).join('\n'),
  };
}
const ids = (r: { itens: { id: string }[] }) => r.itens.map((i) => i.id);

describe('compararTresVias: as três vias', () => {
  test('arquivo igual à base → zero itens, zero avisos, zero erros', () => {
    const c = comentario(L('C0001'), {
      posicao: 'C', estado: 'analisar', comentarioRapido: 'rever', anotacoes: [nota(1, 'nota fictícia'), nota(2, 'outra\nem duas linhas')],
      aplicacoes: [apl(1, L('C0001'), 'C1'), apl(2, L('C0001'), 'C2', 'outro trecho')],
    });
    const base = estado([c, comentario(L('C0002'))]);
    const arq = arquivo({
      comentarios: [linhaComoBase(c), linhaComoBase(comentario(L('C0002')))],
      codigos: [linhaCod(L('C0001'), { aplicacaoId: 1 }), linhaCod(L('C0001'), { aplicacaoId: 2, codigo: 'C2', citacao: 'outro trecho' })],
    });
    expect(compararTresVias(base, arq, base)).toEqual({ itens: [], avisos: [], erros: [] });
  });

  test('mudança só no arquivo → muda, marcada, com a operação; valores para mostrar normalizados', () => {
    const c = comentario(L('C0001'), { posicao: 'C', comentarioRapido: 'antes' });
    const base = estado([c]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { posicao: 'I', estado: 'confiavel', comentarioRapido: 'depois' })] }), base);
    expect(r.erros).toEqual([]);
    expect(r.itens).toEqual([
      {
        id: 'L:C0001:posicao', alvo: L('C0001'), codigo: null, tipo: 'posicao.mudar', situacao: 'muda', base: 'contrário', arquivo: 'indeterminado',
        atual: 'contrário', marcado: true, dependeDe: [], operacoes: [{ tipo: 'posicao.mudar', alvo: L('C0001'), valor: 'I' }], guids: [],
      },
      {
        id: 'L:C0001:estado', alvo: L('C0001'), codigo: null, tipo: 'estado.mudar', situacao: 'muda', base: 'Não revisado', arquivo: 'Confiável',
        atual: 'Não revisado', marcado: true, dependeDe: [], operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }], guids: [],
      },
      {
        id: 'L:C0001:comentario_rapido', alvo: L('C0001'), codigo: null, tipo: 'comentario_rapido.mudar', situacao: 'muda', base: 'antes', arquivo: 'depois',
        atual: 'antes', marcado: true, dependeDe: [], operacoes: [{ tipo: 'comentario_rapido.mudar', alvo: L('C0001'), valor: 'depois' }], guids: [],
      },
    ]);
  });

  test('mudou nos dois lados para o mesmo valor → nada', () => {
    const base = estado([comentario(L('C0001'), { posicao: 'C' })]);
    const atual = estado([comentario(L('C0001'), { posicao: 'I', comentarioRapido: 'igual' })]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { posicao: 'I', comentarioRapido: 'igual' })] }), atual);
    expect(r).toEqual({ itens: [], avisos: [], erros: [] });
  });

  test('mudou nos dois lados para valores diferentes → conflito, desmarcado', () => {
    const base = estado([comentario(L('C0001'), { posicao: 'C', comentarioRapido: '' })]);
    const atual = estado([comentario(L('C0001'), { posicao: 'A', comentarioRapido: 'do projeto' })]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { posicao: 'I', comentarioRapido: 'do arquivo' })] }), atual);
    expect(r.itens.map((i) => [i.id, i.situacao, i.marcado, i.base, i.arquivo, i.atual])).toEqual([
      ['L:C0001:posicao', 'conflito', false, 'contrário', 'indeterminado', 'alinhado'],
      ['L:C0001:comentario_rapido', 'conflito', false, '', 'do arquivo', 'do projeto'],
    ]);
  });

  test('o projeto mudou e o arquivo não → nada (a base decide)', () => {
    const base = estado([comentario(L('C0001'), { posicao: 'C' })]);
    const atual = estado([comentario(L('C0001'), { posicao: 'A' })]);
    expect(compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { posicao: 'C' })] }), atual).itens).toEqual([]);
  });

  test('comentário rápido comparado normalizado: espaços nas pontas e CRLF não são mudança', () => {
    const base = estado([comentario(L('C0001'), { comentarioRapido: ' linha 1\r\nlinha 2 ' })]);
    expect(compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { comentarioRapido: 'linha 1\nlinha 2' })] }), base).itens).toEqual([]);
  });

  test('campo ausente do arquivo (coluna que faltou ou célula com erro) não é comparado', () => {
    const base = estado([comentario(L('C0001'), { posicao: 'C', comentarioRapido: 'x' })]);
    expect(compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'))] }), base)).toEqual({ itens: [], avisos: [], erros: [] });
  });
});

describe('compararTresVias: só rótulos nas mensagens (revisão da Tarefa 7)', () => {
  test('um ID que não tem a forma de um ID de comentário não é repetido nas mensagens', () => {
    const base = estado([comentario(L('C0001'))]);
    const texto = { video: 'L', id: 'um texto livre qualquer' } as Alvo;
    const r = compararTresVias(
      base,
      arquivo({ comentarios: [linhaCom(texto, { onde: 'Comentários, linha 2' })], codigos: [linhaCod(texto, { onde: 'Códigos, linha 3' })] }),
      base,
    );
    expect(r.erros).toEqual([
      'Comentários, linha 2: Laje (ID que não é de um comentário) não existe no projeto.',
      'Códigos, linha 3: Laje (ID que não é de um comentário) não existe no projeto.',
    ]);
  });
});

describe('compararTresVias: a coluna nas mensagens do xlsx (Tarefa 7, [I6])', () => {
  // o leitor do xlsx passa as letras das colunas; cada erro e aviso de linha cita aba, linha e coluna. Sem `colunas` (QDPX,
  // em que "onde" é um rótulo), as mensagens de Códigos ficam sem coluna (os outros testes deste arquivo)
  const colunas = { idComentario: 'B', posicao: 'L', anotacoes: 'BH', id: 'B', codigo: 'C', citacao: 'F', aplicacaoId: 'K', retirar: 'M' } as const;

  test('erros de Comentários e de Códigos', () => {
    const base = estado([
      comentario(L('C0001'), { aplicacoes: [apl(1, L('C0001'), 'C1'), apl(2, L('C0001'), 'SEM', '')] }),
      comentario(L('C0002'), { excluido: true }),
    ]);
    const r = compararTresVias(
      base,
      arquivo({
        colunas,
        comentarios: [linhaCom(L('C0099'), { onde: 'Comentários, linha 2' }), linhaCom(L('C0003'), { onde: 'Comentários, linha 3' }), linhaCom(L('C0003'), { onde: 'Comentários, linha 4' })],
        codigos: [
          linhaCod(L('C0001'), { aplicacaoId: 1, onde: 'Códigos, linha 2' }),
          linhaCod(L('C0001'), { aplicacaoId: 1, onde: 'Códigos, linha 3' }),
          linhaCod(L('C0001'), { aplicacaoId: 99, onde: 'Códigos, linha 4' }),
          linhaCod(L('C0002'), { aplicacaoId: 1, onde: 'Códigos, linha 5' }),
          linhaCod(L('C0001'), { aplicacaoId: 1, codigo: 'C2', onde: 'Códigos, linha 6' }),
          linhaCod(L('C0001'), { aplicacaoId: 2, codigo: 'SEM', citacao: '', retirar: true, onde: 'Códigos, linha 7' }),
          linhaCod(L('C0001'), { retirar: true, onde: 'Códigos, linha 8' }),
          linhaCod(L('C0002'), { onde: 'Códigos, linha 9' }),
          linhaCod(L('C0099'), { onde: 'Códigos, linha 10' }),
          linhaCod(L('C0001'), { codigo: 'SEM', onde: 'Códigos, linha 11' }),
          linhaCod(L('C0001'), { codigo: 'qualquer coisa', onde: 'Códigos, linha 12' }),
          linhaCod(L('C0001'), { codigo: 'VELHO', onde: 'Códigos, linha 13' }),
          linhaCod(L('C0001'), { codigo: 'C2', citacao: 'a'.repeat(10_001), onde: 'Códigos, linha 14' }),
        ],
      }),
      base,
    );
    expect(r.erros).toEqual([
      'Comentários, linha 2, coluna B: Laje C0099 não existe no projeto.',
      'Comentários, linha 3, coluna B: Laje C0003 aparece em mais de uma linha; as linhas foram ignoradas.',
      'Comentários, linha 4, coluna B: Laje C0003 aparece em mais de uma linha; as linhas foram ignoradas.',
      'Códigos, linha 3, coluna K: o ID da aplicação 1 está repetido (linha copiada); a linha foi ignorada.',
      'Códigos, linha 4, coluna K: o ID da aplicação 99 não está na exportação.',
      'Códigos, linha 5, coluna K: o ID da aplicação 1 está repetido (linha copiada); a linha foi ignorada.',
      'Códigos, linha 6, coluna K: o ID da aplicação 1 está repetido (linha copiada); a linha foi ignorada.',
      'Códigos, linha 7, coluna M: Retirar não vale para o SEM, que o programa põe e tira.',
      'Códigos, linha 8, coluna M: Retirar só vale numa linha com ID da aplicação.',
      'Códigos, linha 9, coluna B: Laje C0002 é um comentário excluído.',
      'Códigos, linha 10, coluna B: Laje C0099 não existe no projeto.',
      'Códigos, linha 11, coluna C: o SEM é posto e tirado pelo programa.',
      'Códigos, linha 12, coluna C: código desconhecido.',
      'Códigos, linha 13, coluna C: o código VELHO está desativado.',
      'Códigos, linha 14, coluna F: a citação tem mais de 10.000 caracteres.',
    ]);
  });

  test('linha desalinhada em Códigos cita a coluna do que não confere', () => {
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(1, L('C0001'), 'C1')] }), comentario(L('C0002'), { aplicacoes: [apl(2, L('C0002'), 'C1')] })]);
    const r = compararTresVias(
      base,
      arquivo({ colunas, codigos: [linhaCod(L('C0002'), { aplicacaoId: 1, onde: 'Códigos, linha 2' }), linhaCod(L('C0002'), { aplicacaoId: 2, codigo: 'C2', onde: 'Códigos, linha 3' })] }),
      base,
    );
    expect(r.erros).toEqual([
      'Códigos, linha 2, coluna B: a aplicação 1 é de outro comentário (linha desalinhada); nada da linha foi importado.',
      'Códigos, linha 3, coluna C: o código não é o da aplicação 2 (linha desalinhada); nada da linha foi importado.',
    ]);
  });

  test('avisos de linha: citação mudada, já retirada, citação fora do texto, fora da vista, anotação', () => {
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(1, L('C0001'), 'C1'), apl(2, L('C0001'), 'C2')], anotacoes: [nota(1, 'nota')] }), comentario(L('C0002'))]);
    const atual = estado([comentario(L('C0001'), { aplicacoes: [apl(1, L('C0001'), 'C1'), apl(2, L('C0001'), 'C2', 'trecho', false)], anotacoes: [nota(1, 'nota')] }), comentario(L('C0002'))]);
    const r = compararTresVias(
      base,
      arquivo({
        colunas,
        vista: true,
        comentarios: [linhaCom(L('C0001'), { anotacoes: 'outra coisa', onde: 'Comentários, linha 2' })],
        codigos: [
          linhaCod(L('C0001'), { aplicacaoId: 1, citacao: 'mudada', onde: 'Códigos, linha 2' }),
          linhaCod(L('C0001'), { aplicacaoId: 2, codigo: 'C2', retirar: true, onde: 'Códigos, linha 3' }),
          linhaCod(L('C0002'), { codigo: 'C2', citacao: 'fora do texto', onde: 'Códigos, linha 4' }),
        ],
      }),
      atual,
    );
    expect(r.erros).toEqual([]);
    expect(r.avisos).toEqual([
      `${AVISOS.anotacaoMudada} (1): Comentários, linha 2, coluna BH.`,
      `${AVISOS.citacaoMudada} (1): Códigos, linha 2, coluna F.`,
      `${AVISOS.jaRetirada} (1): Códigos, linha 3, coluna M.`,
      `${AVISOS.foraDaVista} (1): Códigos, linha 4, coluna B.`,
      `${AVISOS.citacaoForaDoTexto} (1): Códigos, linha 4, coluna F.`,
    ]);
  });
});

describe('compararTresVias: aba Códigos', () => {
  test('Retirar numa aplicação ativa → codigo.remover, muda', () => {
    const c = comentario(L('C0001'), { aplicacoes: [apl(7, L('C0001'), 'C1')] });
    const base = estado([c]);
    const r = compararTresVias(base, arquivo({ codigos: [linhaCod(L('C0001'), { aplicacaoId: 7, retirar: true })] }), base);
    expect(r.itens).toEqual([
      {
        id: 'aplicacao:7:remover', alvo: L('C0001'), codigo: 'C1', tipo: 'codigo.remover', situacao: 'muda', base: 'trecho', arquivo: '', atual: 'trecho',
        marcado: true, dependeDe: [], operacoes: [{ tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 7 }], guids: [],
      },
    ]);
  });

  test('Retirar de aplicação já inativa no projeto → nada, com aviso', () => {
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(7, L('C0001'), 'C1')] })]);
    const atual = estado([comentario(L('C0001'), { aplicacoes: [apl(7, L('C0001'), 'C1', 'trecho', false)] })]);
    const r = compararTresVias(base, arquivo({ codigos: [linhaCod(L('C0001'), { aplicacaoId: 7, retirar: true, onde: 'Códigos, linha 9' })] }), atual);
    expect(r.itens).toEqual([]);
    expect(r.avisos).toEqual([`${AVISOS.jaRetirada} (1): Códigos, linha 9.`]);
  });

  test('linha nova → codigo.adicionar (especialista, literal); igual a uma aplicação ativa no projeto → nada', () => {
    const base = estado([comentario(L('C0001'))]);
    const atual = estado([comentario(L('C0001'), { aplicacoes: [apl(1_000_000, L('C0001'), 'C1', 'trecho')] })]);
    const r = compararTresVias(
      base,
      arquivo({ codigos: [linhaCod(L('C0001'), { codigo: 'C1', citacao: 'trecho' }), linhaCod(L('C0001'), { codigo: 'C2', citacao: 'trecho' })] }),
      atual,
    );
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0]).toMatchObject({
      tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'C2', situacao: 'muda', marcado: true, base: '', arquivo: 'trecho', atual: '',
      operacoes: [{ tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'C2', citacao: 'trecho', fonte: 'especialista', camada: 'literal' }],
    });
    expect(r.erros).toEqual([]);
  });

  test('linha nova repetida no arquivo → um item só; igual (normalizada) a uma aplicação da base → nada', () => {
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(3, L('C0001'), 'C1', ' trecho ')] })]);
    const r = compararTresVias(
      base,
      arquivo({ codigos: [linhaCod(L('C0001'), { codigo: 'C1', citacao: 'trecho' }), linhaCod(L('C0001'), { codigo: 'C2' }), linhaCod(L('C0001'), { codigo: 'C2' })] }),
      base,
    );
    expect(r.itens.map((i) => i.codigo)).toEqual(['C2']);
  });

  test('código desconhecido, desativado ou SEM → erro do item, sem citar o código desconhecido', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(
      base,
      arquivo({
        codigos: [
          linhaCod(L('C0001'), { codigo: 'um texto qualquer digitado', onde: 'Códigos, linha 3' }),
          linhaCod(L('C0001'), { codigo: 'SEM', onde: 'Códigos, linha 4' }),
          linhaCod(L('C0001'), { codigo: 'VELHO', onde: 'Códigos, linha 5' }),
        ],
      }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual([
      'Códigos, linha 3: código desconhecido.',
      'Códigos, linha 4: o SEM é posto e tirado pelo programa.',
      'Códigos, linha 5: o código VELHO está desativado.',
    ]);
    expect(r.erros.join(' ')).not.toContain('texto qualquer');
  });

  test('linha nova de comentário excluído ou que não existe → erro; citação fora do texto → aceita com aviso', () => {
    const base = estado([comentario(L('C0001')), comentario(L('C0002'), { excluido: true })]);
    const r = compararTresVias(
      base,
      arquivo({
        comentarios: [linhaCom(L('C0001'))],
        codigos: [
          linhaCod(L('C0002'), { onde: 'Códigos, linha 3' }),
          linhaCod(L('C0099'), { onde: 'Códigos, linha 4' }),
          linhaCod(L('C0001'), { codigo: 'C2', citacao: 'isto não está no texto', onde: 'Códigos, linha 5' }),
        ],
      }),
      base,
    );
    expect(r.erros).toEqual(['Códigos, linha 3: Laje C0002 é um comentário excluído.', 'Códigos, linha 4: Laje C0099 não existe no projeto.']);
    expect(r.itens.map((i) => [i.tipo, i.codigo])).toEqual([['codigo.adicionar', 'C2']]);
    expect(r.avisos).toEqual([`${AVISOS.citacaoForaDoTexto} (1): Códigos, linha 5.`]);
  });

  test('comentário fora da aba Comentários: com a vista, "fora da vista exportada"; sem, "sem linha na aba Comentários"; QDPX, nada', () => {
    const base = estado([comentario(L('C0001')), comentario(L('C0002'))]);
    const arq = (vista: boolean | null) =>
      arquivo({ vista, comentarios: [linhaCom(L('C0001'))], codigos: [linhaCod(L('C0002'), { codigo: 'C2', onde: 'Códigos, linha 7' })] });
    expect(compararTresVias(base, arq(true), base).avisos).toEqual([`${AVISOS.foraDaVista} (1): Códigos, linha 7.`]);
    expect(compararTresVias(base, arq(false), base).avisos).toEqual([`${AVISOS.semLinha} (1): Códigos, linha 7.`]);
    expect(compararTresVias(base, arq(null), base).avisos).toEqual([]);
    expect(compararTresVias(base, arq(true), base).itens).toHaveLength(1);
  });

  test('linha com ID: inexistente, de outro comentário ou com outro código → erro (linha desalinhada), e o x é ignorado', () => {
    const base = estado([
      comentario(L('C0001'), { aplicacoes: [apl(1, L('C0001'), 'C1')] }),
      comentario(L('C0002'), { aplicacoes: [apl(2, L('C0002'), 'C1'), apl(3, L('C0002'), 'C1', 'x', false)] }),
    ]);
    const r = compararTresVias(
      base,
      arquivo({
        codigos: [
          linhaCod(L('C0001'), { aplicacaoId: 99, retirar: true, onde: 'Códigos, linha 2' }),
          linhaCod(L('C0001'), { aplicacaoId: 2, retirar: true, onde: 'Códigos, linha 3' }),
          linhaCod(L('C0001'), { aplicacaoId: 1, codigo: 'C2', retirar: true, onde: 'Códigos, linha 4' }),
          linhaCod(L('C0002'), { aplicacaoId: 3, codigo: 'C1', citacao: 'x', retirar: true, onde: 'Códigos, linha 5' }),
        ],
      }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual([
      'Códigos, linha 2: o ID da aplicação 99 não está na exportação.',
      'Códigos, linha 3: a aplicação 2 é de outro comentário (linha desalinhada); nada da linha foi importado.',
      'Códigos, linha 4: o código não é o da aplicação 1 (linha desalinhada); nada da linha foi importado.',
      'Códigos, linha 5: o ID da aplicação 3 não está na exportação.',
    ]);
  });

  test('ID da aplicação repetido (linha copiada) → erro na cópia; a primeira vale', () => {
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(1, L('C0001'), 'C1')] })]);
    const r = compararTresVias(
      base,
      arquivo({ codigos: [linhaCod(L('C0001'), { aplicacaoId: 1, retirar: true, onde: 'Códigos, linha 2' }), linhaCod(L('C0001'), { aplicacaoId: 1, onde: 'Códigos, linha 3' })] }),
      base,
    );
    expect(r.erros).toEqual(['Códigos, linha 3: o ID da aplicação 1 está repetido (linha copiada); a linha foi ignorada.']);
    expect(ids(r)).toEqual(['aplicacao:1:remover']);
  });

  test('Citação literal mudada numa linha com ID → aviso, nada; Retirar numa aplicação de SEM → erro; Retirar sem ID → erro', () => {
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(1, L('C0001'), 'C1'), apl(2, L('C0001'), 'SEM', '')] })]);
    const r = compararTresVias(
      base,
      arquivo({
        codigos: [
          linhaCod(L('C0001'), { aplicacaoId: 1, citacao: 'mudada', onde: 'Códigos, linha 2' }),
          linhaCod(L('C0001'), { aplicacaoId: 2, codigo: 'SEM', citacao: '', retirar: true, onde: 'Códigos, linha 3' }),
          linhaCod(L('C0001'), { codigo: 'C2', retirar: true, onde: 'Códigos, linha 4' }),
        ],
      }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.avisos).toEqual([`${AVISOS.citacaoMudada} (1): Códigos, linha 2.`]);
    expect(r.erros).toEqual(['Códigos, linha 3: Retirar não vale para o SEM, que o programa põe e tira.', 'Códigos, linha 4: Retirar só vale numa linha com ID da aplicação.']);
  });

  test('QDPX (vista null): retirada com a citação do trecho diferente da guardada não ganha o aviso de citação mudada do xlsx', () => {
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(7, L('C0001'), 'C1', 'trecho guardado')] })]);
    const r = compararTresVias(base, arquivo({ vista: null, codigos: [linhaCod(L('C0001'), { aplicacaoId: 7, citacao: 'trecho do ATLAS', retirar: true, onde: 'Laje C0001' })] }), base);
    expect(r.avisos).toEqual([]);
    expect(r.itens.map((i) => i.tipo)).toEqual(['codigo.remover']);
  });

  test('valores para mostrar cortados (uma citação da origem muito longa não faz a análise inválida ao aplicar)', () => {
    const longa = 'x'.repeat(100_001);
    const base = estado([comentario(L('C0001'), { aplicacoes: [apl(7, L('C0001'), 'C1', longa)] })]);
    const r = compararTresVias(base, arquivo({ codigos: [linhaCod(L('C0001'), { aplicacaoId: 7, citacao: longa, retirar: true })] }), base);
    const [it] = r.itens;
    expect(it!.base.length).toBeLessThanOrEqual(MAXIMO_MOSTRAR);
    expect(it!.atual.length).toBeLessThanOrEqual(MAXIMO_MOSTRAR);
    expect(it!.base.endsWith('…')).toBe(true);
    expect(it!.operacoes).toEqual([{ tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 7 }]);
  });

  test('citação com mais de 10.000 caracteres → erro [I4]', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(base, arquivo({ codigos: [linhaCod(L('C0001'), { codigo: 'C2', citacao: 'a'.repeat(10_001), onde: 'Códigos, linha 2' })] }), base);
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual(['Códigos, linha 2: a citação tem mais de 10.000 caracteres.']);
  });
});

describe('compararTresVias: aba Comentários', () => {
  test('vídeo + ID repetido → as duas linhas ignoradas, com erro em cada', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(
      base,
      arquivo({ comentarios: [linhaCom(L('C0001'), { posicao: 'C', onde: 'Comentários, linha 2' }), linhaCom(L('C0001'), { posicao: 'I', onde: 'Comentários, linha 3' })] }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual([
      'Comentários, linha 2: Laje C0001 aparece em mais de uma linha; as linhas foram ignoradas.',
      'Comentários, linha 3: Laje C0001 aparece em mais de uma linha; as linhas foram ignoradas.',
    ]);
  });

  test('Texto original diferente da base → linha desalinhada: erro e nada da linha', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(
      base,
      arquivo({ comentarios: [linhaCom(L('C0001'), { texto: 'outro texto', posicao: 'C', onde: 'Comentários, linha 2' })] }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual(['Comentários, linha 2, coluna Texto original: o texto não confere com o do comentário (linha desalinhada); nada da linha foi importado.']);
    expect(r.erros[0]).not.toContain('outro texto');
  });

  test('Texto original com CRLF e espaços nas pontas confere (normalizado); coluna com a letra que o leitor passou', () => {
    const c = comentario(L('C0001'), { texto: 'primeira\r\nsegunda ' });
    const base = estado([c]);
    expect(compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { texto: 'primeira\nsegunda', posicao: 'C' })] }), base).itens).toHaveLength(1);
    const r = compararTresVias(base, arquivo({ colunas: { texto: 'G' }, comentarios: [linhaCom(L('C0001'), { texto: 'x', onde: 'Comentários, linha 4' })] }), base);
    expect(r.erros[0]).toMatch(/^Comentários, linha 4, coluna G: /);
  });

  test('Texto original que não se lê (fórmula, data, erro: null) → linha desalinhada, erro com a coluna e nada da linha', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(
      base,
      arquivo({ comentarios: [linhaCom(L('C0001'), { texto: null, posicao: 'C', comentarioRapido: 'x', onde: 'Comentários, linha 2' })] }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual(['Comentários, linha 2, coluna Texto original: a célula não tem um texto (linha desalinhada); nada da linha foi importado.']);
  });

  test('sem a coluna Texto original (declarado pelo leitor): cada linha dá o aviso agregado, e as mudanças vêm desmarcadas', () => {
    const base = estado([comentario(L('C0001')), comentario(L('C0002'))]);
    const r = compararTresVias(
      base,
      arquivo({
        semTextoOriginal: true,
        comentarios: [
          linhaCom(L('C0001'), { texto: null, posicao: 'C', anotacoes: 'nova', onde: 'Comentários, linha 2' }),
          linhaCom(L('C0002'), { texto: null, onde: 'Comentários, linha 3' }),
        ],
      }),
      base,
    );
    expect(r.erros).toEqual([]);
    expect(r.itens.map((i) => [i.id, i.situacao, i.marcado])).toEqual([
      ['L:C0001:posicao', 'muda', false],
      ['L:C0001:anotacao', 'muda', false],
    ]);
    expect(r.avisos).toEqual([`${AVISOS.semTextoOriginal} (2): Comentários, linha 2, Comentários, linha 3.`]);
  });

  test('comentário que não existe ou excluído → erro', () => {
    const base = estado([comentario(L('C0001'), { excluido: true })]);
    const r = compararTresVias(
      base,
      arquivo({ comentarios: [linhaCom(L('C0001'), { posicao: 'C', onde: 'Comentários, linha 2' }), linhaCom(E('C0005'), { posicao: 'C', onde: 'Comentários, linha 3' })] }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual(['Comentários, linha 2: Laje C0001 é um comentário excluído.', 'Comentários, linha 3: Eduardo C0005 não existe no projeto.']);
  });

  test('comentário rápido acima do limite do OperacaoZ → erro do item (regra geral), com a coluna', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { comentarioRapido: 'x'.repeat(10_001), onde: 'Comentários, linha 2' })] }), base);
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual(['Comentários, linha 2, coluna Comentário rápido: a mudança não está num formato válido (texto acima de 10.000 caracteres).']);
  });
});

describe('compararTresVias: Anotações (só o acréscimo ao fim) [I6]', () => {
  const base1 = () => comentario(L('C0001'), { anotacoes: [nota(1, 'primeira nota')] });
  const celulaBase = (c: ComentarioComparavel) => c.anotacoes.map((a) => linhaDaAnotacao(a)).join('\n');

  test('texto acrescentado ao fim → uma anotacao.criar com o acréscimo (sem as quebras das pontas)', () => {
    const c = base1();
    const base = estado([c]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)}\n\nnova anotação\nem duas linhas\n` })] }), base);
    expect(r.itens).toEqual([
      {
        id: 'L:C0001:anotacao', alvo: L('C0001'), codigo: null, tipo: 'anotacao.criar', situacao: 'muda', base: '', arquivo: 'nova anotação\nem duas linhas', atual: '',
        marcado: true, dependeDe: [], operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nova anotação\nem duas linhas' }], guids: [],
      },
    ]);
  });

  test('o mesmo arquivo importado duas vezes: a segunda não traz a anotação de novo (texto ou forma exportada; várias linhas)', () => {
    const c = base1();
    const base = estado([c]);
    const linha = linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)}\nnova anotação\nem duas linhas` });
    // depois da primeira importação, o projeto tem a anotação criada
    const atual = estado([comentario(L('C0001'), { anotacoes: [nota(1, 'primeira nota'), nota(2, 'nova anotação\nem duas linhas', '2026-11-30T15:00:00.000Z')] })]);
    expect(compararTresVias(base, arquivo({ comentarios: [linha] }), atual)).toEqual({ itens: [], avisos: [`${AVISOS.anotacaoJaExiste} (1): ${linha.onde}.`], erros: [] });
    // o pesquisador reexportou e acrescentou de novo a mesma anotação na forma exportada
    const atual2 = estado([comentario(L('C0001'), { anotacoes: [nota(1, 'primeira nota'), nota(2, 'só uma linha', '2026-11-30T15:00:00.000Z')] })]);
    const forma = linhaDaAnotacao({ autor: 'Ana', criadaEm: '2026-11-30T15:00:00.000Z', texto: 'só uma linha' });
    const r2 = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)}\n${forma}`, onde: 'Comentários, linha 9' })] }), atual2);
    expect(r2.itens).toEqual([]);
    expect(r2.avisos).toEqual([`${AVISOS.anotacaoJaExiste} (1): Comentários, linha 9.`]);
  });

  test('linhas que já existem saem, com aviso da contagem; o resto vira uma anotação', () => {
    const c = base1();
    const base = estado([c]);
    const atual = estado([comentario(L('C0001'), { anotacoes: [nota(1, 'primeira nota'), nota(2, 'linha velha\noutra velha', '2026-11-30T15:00:00.000Z')] })]);
    const r = compararTresVias(
      base,
      arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)}\nlinha velha\nlinha nova\noutra velha`, onde: 'Comentários, linha 2' })] }),
      atual,
    );
    expect(r.itens.map((i) => i.operacoes)).toEqual([[{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'linha nova' }]]);
    expect(r.avisos).toEqual([`${AVISOS.linhasRepetidas} (1): Comentários, linha 2 (2 linhas).`]);
  });

  test('célula que não começa com a da exportação → aviso, nada; célula cortada → aviso, nada [C3]', () => {
    const c = base1();
    const base = estado([c]);
    const r = compararTresVias(
      base,
      arquivo({
        comentarios: [linhaCom(L('C0001'), { anotacoes: `editada ${celulaBase(c)}\nnova`, onde: 'Comentários, linha 2' })],
      }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.avisos).toEqual([`${AVISOS.anotacaoMudada} (1): Comentários, linha 2.`]);
    const cortada = comentario(L('C0002'), { anotacoes: [nota(5, 'x'.repeat(40_000))] });
    const base2 = estado([cortada]);
    const celula = `${linhaDaAnotacao(cortada.anotacoes[0]!).slice(0, 100)}${MARCA_CORTE}`;
    const r2 = compararTresVias(base2, arquivo({ comentarios: [linhaCom(L('C0002'), { anotacoes: `${celula}\nacrescentada`, onde: 'Comentários, linha 3' })] }), base2);
    expect(r2.itens).toEqual([]);
    expect(r2.avisos).toEqual([`${AVISOS.anotacaoCortada} (1): Comentários, linha 3.`]);
  });

  test('texto grudado na última anotação, sem quebra de linha, é edição dela: aviso, nada (não vira uma anotação "s")', () => {
    const c = base1();
    const base = estado([c]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)}s`, onde: 'Comentários, linha 2' })] }), base);
    expect(r.itens).toEqual([]);
    expect(r.avisos).toEqual([`${AVISOS.anotacaoMudada} (1): Comentários, linha 2.`]);
  });

  test('a última anotação exportada termina com espaço: o acréscimo numa linha nova entra (o espaço da ponta não é edição)', () => {
    const c = comentario(L('C0001'), { anotacoes: [nota(1, 'nota com espaço no fim ')] });
    const base = estado([c]);
    // a célula exportada termina com o espaço; o Excel o guarda e o leitor só apara as pontas da célula inteira
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)}\nnova` })] }), base);
    expect(r.avisos).toEqual([]);
    expect(r.itens.map((i) => i.operacoes[0])).toEqual([{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nova' }]);
  });

  test('espaço digitado antes do Alt+Enter: o acréscimo entra; texto grudado depois de um espaço, sem quebra, continua edição', () => {
    const c = base1();
    const base = estado([c]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)} \t \nnova` })] }), base);
    expect(r.itens.map((i) => i.operacoes[0])).toEqual([{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nova' }]);
    const r2 = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: `${celulaBase(c)} mais isto`, onde: 'Comentários, linha 2' })] }), base);
    expect(r2.itens).toEqual([]);
    expect(r2.avisos).toEqual([`${AVISOS.anotacaoMudada} (1): Comentários, linha 2.`]);
  });

  test('sem anotações antes: a célula inteira é o acréscimo', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(base, arquivo({ comentarios: [linhaCom(L('C0001'), { anotacoes: 'primeira' })] }), base);
    expect(r.itens.map((i) => i.operacoes[0])).toEqual([{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'primeira' }]);
  });
});

describe('compararTresVias: códigos criados e renomeados (QDPX) [I2]', () => {
  const criar = { onde: 'código novo do ATLAS.ti', id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti' };

  test('aplicação num código criado pelo arquivo depende do item do codigo.criar', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(
      base,
      arquivo({ vista: null, criar: [criar], codigos: [linhaCod(L('C0001'), { codigo: 'ATLAS-1', citacao: 'trecho', onde: 'Laje C0001', motivo: 'ATLAS.ti: Pessoa de teste' })] }),
      base,
    );
    expect(r.erros).toEqual([]);
    expect(r.itens).toEqual([
      {
        id: 'codigo:ATLAS-1:criar', alvo: null, codigo: 'ATLAS-1', tipo: 'codigo.criar', situacao: 'muda', base: '', arquivo: 'Novo do ATLAS', atual: '',
        marcado: true, dependeDe: [], operacoes: [{ tipo: 'codigo.criar', id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti' }], guids: [],
      },
      expect.objectContaining({
        tipo: 'codigo.adicionar', codigo: 'ATLAS-1', dependeDe: ['codigo:ATLAS-1:criar'], motivo: 'ATLAS.ti: Pessoa de teste',
      }),
    ]);
  });

  test('código já criado no projeto com o mesmo nome → nada, e a aplicação não depende de nada; com outro nome → erro, e a aplicação também', () => {
    const base = estado([comentario(L('C0001'))]);
    const mesmo = estado([comentario(L('C0001'))], [...CODIGOS, { id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti', ativo: true }]);
    const arq = arquivo({ vista: null, criar: [criar], codigos: [linhaCod(L('C0001'), { codigo: 'ATLAS-1', onde: 'Laje C0001' })] });
    const r = compararTresVias(base, arq, mesmo);
    expect(r.itens.map((i) => [i.tipo, i.dependeDe])).toEqual([['codigo.adicionar', []]]);
    expect(r.avisos).toEqual([`${AVISOS.codigoJaExiste} (1): código novo do ATLAS.ti.`]);
    const outro = estado([comentario(L('C0001'))], [...CODIGOS, { id: 'ATLAS-1', nome: 'Outro nome', supercategoria: 'S', ativo: true }]);
    const r2 = compararTresVias(base, arq, outro);
    expect(r2.itens).toEqual([]);
    expect(r2.erros).toEqual([
      'código novo do ATLAS.ti: o código ATLAS-1 já existe no projeto com outro nome.',
      'Laje C0001: a aplicação depende do código novo ATLAS-1, que não pôde ser criado.',
    ]);
  });

  test('o mesmo id de código novo duas vezes: as duas são erro, nenhum codigo.criar, e as aplicações dele também são erro', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(
      base,
      arquivo({
        vista: null,
        criar: [{ ...criar, onde: 'código A' }, { ...criar, nome: 'Outro nome', onde: 'código B' }],
        codigos: [linhaCod(L('C0001'), { codigo: 'ATLAS-1', onde: 'Laje C0001' })],
      }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual([
      'código A: o código novo ATLAS-1 aparece mais de uma vez.',
      'código B: o código novo ATLAS-1 aparece mais de uma vez.',
      'Laje C0001: a aplicação depende do código novo ATLAS-1, que não pôde ser criado.',
    ]);
  });

  test('nomes comparados normalizados nos três lados: espaços nas pontas não são renomeação nem outro nome', () => {
    const comEspaco = CODIGOS.map((c) => (c.id === 'C1' ? { ...c, nome: ' Código um ' } : c));
    const base = estado([comentario(L('C0001'))], comEspaco);
    expect(compararTresVias(base, arquivo({ vista: null, renomear: [{ onde: 'código C1', codigo: 'C1', nome: 'Código um' }] }), base)).toEqual({ itens: [], avisos: [], erros: [] });
    const atual = estado([comentario(L('C0001'))], [...CODIGOS, { id: 'ATLAS-1', nome: 'Novo do ATLAS ', supercategoria: 'Novos do ATLAS.ti', ativo: true }]);
    const r = compararTresVias(base, arquivo({ vista: null, criar: [{ ...criar, nome: ' Novo do ATLAS' }] }), atual);
    expect(r.erros).toEqual([]);
    expect(r.avisos).toEqual([`${AVISOS.codigoJaExiste} (1): código novo do ATLAS.ti.`]);
  });

  test('código inativo com o mesmo id e outro nome: erro, salvo se o leitor declarou o reaproveitamento (casou pelo GUID)', () => {
    const base = estado([comentario(L('C0001'))]);
    const atual = estado([comentario(L('C0001'))], [...CODIGOS, { id: 'ATLAS-1', nome: 'Nome antigo', supercategoria: 'Novos do ATLAS.ti', ativo: false }]);
    const arq = (reaproveita?: true) =>
      arquivo({ vista: null, criar: [{ ...criar, ...(reaproveita ? { reaproveita } : {}) }], codigos: [linhaCod(L('C0001'), { codigo: 'ATLAS-1', onde: 'Laje C0001' })] });
    const r = compararTresVias(base, arq(), atual);
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual([
      'código novo do ATLAS.ti: o código ATLAS-1 já existe, desativado, com outro nome.',
      'Laje C0001: a aplicação depende do código novo ATLAS-1, que não pôde ser criado.',
    ]);
    expect(compararTresVias(base, arq(true), atual).itens.map((i) => i.tipo)).toEqual(['codigo.criar', 'codigo.adicionar']);
  });

  test('código inativo com o mesmo id (um codigo.criar desfeito) vale como ausente: o codigo.criar o reaproveita', () => {
    const base = estado([comentario(L('C0001'))]);
    const atual = estado([comentario(L('C0001'))], [...CODIGOS, { id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti', ativo: false }]);
    const r = compararTresVias(base, arquivo({ vista: null, criar: [criar] }), atual);
    expect(r.itens.map((i) => [i.id, i.situacao])).toEqual([['codigo:ATLAS-1:criar', 'muda']]);
  });

  test('nome de código novo ou renomeado: vazio, acima de 80 grafemas, terminado em (R17) ou repetido sem maiúsculas nem acentos → erro', () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(
      base,
      arquivo({
        vista: null,
        criar: [
          { onde: 'código A', id: 'ATLAS-1', nome: '   ', supercategoria: 'S' },
          { onde: 'código B', id: 'ATLAS-2', nome: 'x'.repeat(81), supercategoria: 'S' },
          { onde: 'código C', id: 'ATLAS-3', nome: 'Tema (r17)', supercategoria: 'S' },
          { onde: 'código D', id: 'ATLAS-4', nome: 'CODIGO UM', supercategoria: 'S' },
          { onde: 'código E', id: 'ATLAS-5', nome: 'código desativado', supercategoria: 'S' },
        ],
        renomear: [{ onde: 'código F', codigo: 'C2', nome: 'Código Um' }],
      }),
      base,
    );
    expect(r.itens).toEqual([]);
    expect(r.erros).toEqual([
      'código A: o nome do código precisa ter de 1 a 80 caracteres.',
      'código B: o nome do código precisa ter de 1 a 80 caracteres.',
      'código C: o nome do código não pode terminar em " (R17)".',
      'código D: já existe um código com esse nome.',
      'código E: já existe um código com esse nome.',
      'código F: já existe um código com esse nome.',
    ]);
  });

  test('renomear em três vias: muda, nada (os dois iguais) e conflito', () => {
    const base = estado([comentario(L('C0001'))]);
    const ren = (nome: string) => arquivo({ vista: null, renomear: [{ onde: 'código C1', codigo: 'C1', nome }] });
    const r = compararTresVias(base, ren('Primeiro código'), base);
    expect(r.itens).toEqual([
      {
        id: 'codigo:C1:renomear', alvo: null, codigo: 'C1', tipo: 'categoria.renomear', situacao: 'muda', base: 'Código um', arquivo: 'Primeiro código',
        atual: 'Código um', marcado: true, dependeDe: [], operacoes: [{ tipo: 'categoria.renomear', codigo: 'C1', nome: 'Primeiro código' }], guids: [],
      },
    ]);
    const renomeado = estado([comentario(L('C0001'))], CODIGOS.map((c) => (c.id === 'C1' ? { ...c, nome: 'Nome do projeto' } : c)));
    expect(compararTresVias(base, ren('Nome do projeto'), renomeado).itens).toEqual([]);
    expect(compararTresVias(base, ren('Nome do arquivo'), renomeado).itens.map((i) => [i.situacao, i.marcado])).toEqual([['conflito', false]]);
  });

  test('GUIDs e motivo passam para o item', () => {
    const base = estado([comentario(L('C0001'))]);
    const guids = [
      { tipo: 'selecao' as const, codificacaoNova: true as const, guid: '6f1c1e5a-2d7b-4b8e-9a51-0c3f6a2b9d10' },
      { tipo: 'usuario' as const, chave: 'Pessoa de teste', guid: 'a9e3f0b2-5c61-4d0a-8f7e-1b2c3d4e5f60' },
    ];
    const r = compararTresVias(
      base,
      arquivo({ vista: null, criar: [{ ...criar, guids: [{ tipo: 'codigo', chave: 'ATLAS-1', guid: '11111111-2222-4333-8444-555555555555' }] }], codigos: [linhaCod(L('C0001'), { codigo: 'ATLAS-1', guids, motivo: 'ATLAS.ti: Pessoa de teste' })] }),
      base,
    );
    expect(r.itens[0]!.guids).toEqual([{ tipo: 'codigo', chave: 'ATLAS-1', guid: '11111111-2222-4333-8444-555555555555' }]);
    expect(r.itens[1]).toMatchObject({ guids, motivo: 'ATLAS.ti: Pessoa de teste' });
  });
});

describe('compararTresVias: avisos e erros', () => {
  test('avisos com mais de 20 rótulos: a contagem, os 20 primeiros e "e mais N"', () => {
    const cs = Array.from({ length: 25 }, (_, i) => comentario(L(`C${String(i + 1).padStart(4, '0')}`), { aplicacoes: [apl(i + 1, L(`C${String(i + 1).padStart(4, '0')}`), 'C1')] }));
    const base = estado(cs);
    const atual = estado(cs.map((c) => ({ ...c, aplicacoes: c.aplicacoes.map((a) => ({ ...a, ativa: false })) })));
    const r = compararTresVias(base, arquivo({ codigos: cs.map((c, i) => linhaCod(c.alvo, { aplicacaoId: i + 1, retirar: true, onde: `Códigos, linha ${i + 2}` })) }), atual);
    const lista = Array.from({ length: 20 }, (_, i) => `Códigos, linha ${i + 2}`).join(', ');
    expect(r.avisos).toEqual([`${AVISOS.jaRetirada} (25): ${lista} e mais 5.`]);
  });

  test('os avisos e erros do leitor entram junto, agregados com os da comparação', () => {
    const base = estado([comentario(L('C0001')), comentario(L('C0002'), { aplicacoes: [apl(1, L('C0002'), 'C1')] })]);
    const atual = estado([comentario(L('C0001')), comentario(L('C0002'), { aplicacoes: [apl(1, L('C0002'), 'C1', 'trecho', false)] })]);
    const r = compararTresVias(
      base,
      arquivo({
        avisos: [{ tipo: AVISOS.jaRetirada, rotulo: 'do leitor' }, { tipo: 'Outro aviso do leitor', rotulo: 'Leia primeiro' }],
        erros: ['Comentários, linha 9, coluna L: fórmula não é importada.'],
        codigos: [linhaCod(L('C0002'), { aplicacaoId: 1, retirar: true, onde: 'Códigos, linha 2' })],
      }),
      atual,
    );
    expect(r.avisos).toEqual([`${AVISOS.jaRetirada} (2): do leitor, Códigos, linha 2.`, 'Outro aviso do leitor (1): Leia primeiro.']);
    expect(r.erros).toEqual(['Comentários, linha 9, coluna L: fórmula não é importada.']);
  });

  test(`erros: no máximo ${MAXIMO_ERROS}, e o último diz "e mais N erros"`, () => {
    const base = estado([comentario(L('C0001'))]);
    const r = compararTresVias(base, arquivo({ codigos: Array.from({ length: 600 }, (_, i) => linhaCod(L('C0001'), { codigo: `X${i}`, onde: `Códigos, linha ${i + 2}` })) }), base);
    expect(r.erros).toHaveLength(MAXIMO_ERROS);
    expect(r.erros[MAXIMO_ERROS - 2]).toBe(`Códigos, linha ${MAXIMO_ERROS}: código desconhecido.`);
    expect(r.erros[MAXIMO_ERROS - 1]).toBe(`e mais ${600 - (MAXIMO_ERROS - 1)} erros.`);
  });

  test('ids dos itens são únicos e nenhum aviso, erro ou id leva texto de comentário', () => {
    const cs = [comentario(L('C0001'), { anotacoes: [nota(1, 'NOTA-SECRETA')], aplicacoes: [apl(1, L('C0001'), 'C1', 'CITACAO-SECRETA')] }), comentario(L('C0002'))];
    const base = estado(cs);
    const r = compararTresVias(
      base,
      arquivo({
        comentarios: [linhaCom(L('C0001'), { texto: 'TEXTO-SECRETO', posicao: 'C' }), linhaCom(L('C0002'), { anotacoes: 'ANOTACAO-SECRETA', comentarioRapido: 'RAPIDO-SECRETO' })],
        codigos: [
          linhaCod(L('C0001'), { aplicacaoId: 1, citacao: 'CITACAO-MUDADA-SECRETA' }),
          linhaCod(L('C0002'), { codigo: 'C1', citacao: 'NOVA-SECRETA' }),
          linhaCod(L('C0002'), { codigo: 'C2', citacao: 'NOVA-SECRETA' }),
        ],
      }),
      base,
    );
    expect(new Set(ids(r)).size).toBe(r.itens.length);
    expect(r.itens.length).toBe(4);
    const tudo = [...r.avisos, ...r.erros, ...ids(r)].join('\n');
    expect(tudo).not.toMatch(/SECRET/);
  });
});

describe('estado comparável e a base no evento da exportação (montarEstado com a marca, na mesma cópia)', () => {
  const temporarias: string[] = [];
  afterAll(() => {
    limparProjetos();
    for (const p of temporarias) rmSync(p, { recursive: true, force: true });
  });
  const novaPasta = () => {
    const p = mkdtempSync(join(tmpdir(), 'sis-importar-base-'));
    temporarias.push(p);
    return p;
  };
  /** A cópia instantânea do projeto (como a análise a recebe) e um destino para a base montada. */
  function copia(banco: Banco): { copiaViva: string; destinoBase: string } {
    const pasta = novaPasta();
    const copiaViva = join(pasta, 'copia.sqlite');
    copiaInstantanea(banco, copiaViva);
    return { copiaViva, destinoBase: join(pasta, 'base.sqlite') };
  }
  const C1 = L('C0001');

  test('lerEstadoComparavel: comentários (excluídos marcados), todas as aplicações, só as anotações ativas, o livro', () => {
    const { banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: C1, texto: 'fica' }, { tipo: 'anotacao.criar', alvo: C1, texto: 'sai' }] }, contexto());
    const sai = um<{ id: number }>(banco, "SELECT id FROM anotacao WHERE texto = 'sai'").id;
    aplicarLote(banco, { descricao: 'y', operacoes: [{ tipo: 'anotacao.remover', alvo: C1, anotacaoId: sai }] }, contexto());
    const e = lerEstadoComparavel(banco);
    expect(e.comentarios.size).toBe(conta(banco, 'SELECT count(*) AS n FROM comentario'));
    const excluidos = [...e.comentarios.values()].filter((c) => c.excluido).length;
    expect(excluidos).toBe(conta(banco, "SELECT count(*) AS n FROM comentario WHERE exclusao <> ''"));
    expect(e.aplicacoes.size).toBe(conta(banco, 'SELECT count(*) AS n FROM aplicacao'));
    expect(e.comentarios.get('L:C0001')!.anotacoes.map((a) => a.texto)).toEqual(['fica']);
    expect(e.codigos.size).toBe(conta(banco, 'SELECT count(*) AS n FROM codigo'));
    const c = e.comentarios.get('L:C0001')!;
    const linha = um<{ posicao: string; estado: string; texto: string }>(banco, "SELECT e.posicao, e.estado, c.texto FROM comentario_estado e JOIN comentario c USING (video, id) WHERE video = 'L' AND id = 'C0001'");
    expect([c.posicao, c.estado, c.texto]).toEqual([linha.posicao, linha.estado, linha.texto]);
  });

  test('marca = último evento da cópia: a base é o atual, sem montar nada', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'posicao.mudar', alvo: C1, valor: 'C' }] }, contexto());
    const marca = lerMarca(banco);
    const c = copia(banco);
    const r = lerBaseEAtual({ pastaProjeto: pasta, ...c, marca });
    if ('recusa' in r) throw new Error(r.recusa);
    expect(r.base).toBe(r.atual);
    expect([r.eventoAtual, r.hashAtual]).toEqual([marca.ultimoEvento, marca.hashUltimoEvento]);
    expect(existsSync(c.destinoBase)).toBe(false);
  });

  test('o projeto andou depois da exportação: a base é montada no evento da marca; o atual e o último evento são os da cópia', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'posicao.mudar', alvo: C1, valor: 'C' }] }, contexto());
    const marca = lerMarca(banco);
    aplicarLote(banco, { descricao: 'y', operacoes: [{ tipo: 'posicao.mudar', alvo: C1, valor: 'I' }, { tipo: 'comentario_rapido.mudar', alvo: C1, valor: 'depois' }] }, contexto());
    const depois = lerMarca(banco);
    const passos: number[] = [];
    const r = lerBaseEAtual({ pastaProjeto: pasta, ...copia(banco), marca }, { progresso: (f) => void passos.push(f) });
    if ('recusa' in r) throw new Error(r.recusa);
    expect(r.base.comentarios.get('L:C0001')).toMatchObject({ posicao: 'C', comentarioRapido: '' });
    expect(r.atual.comentarios.get('L:C0001')).toMatchObject({ posicao: 'I', comentarioRapido: 'depois' });
    expect([r.eventoAtual, r.hashAtual]).toEqual([depois.ultimoEvento, depois.hashUltimoEvento]);
    expect(passos.length).toBeGreaterThan(0);
  });

  test('marca de outro projeto, evento que não está na cópia ou com outro hash → recusa, sem montar', () => {
    const { pasta, banco } = novoProjeto();
    const marca = lerMarca(banco);
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'posicao.mudar', alvo: C1, valor: 'C' }] }, contexto());
    for (const [m, motivo] of [
      [{ ...marca, idProjeto: 'outro-projeto' }, MENSAGENS_BASE.outroProjeto],
      [{ ...marca, ultimoEvento: 99 }, MENSAGENS_BASE.marca],
      [{ ...marca, hashUltimoEvento: 'f'.repeat(64) }, MENSAGENS_BASE.marca],
    ] as const) {
      const c = copia(banco);
      expect(lerBaseEAtual({ pastaProjeto: pasta, ...c, marca: m })).toEqual({ recusa: motivo });
      expect(existsSync(c.destinoBase)).toBe(false);
    }
  });
});

describe('tetos da saída (revisão da Tarefa 9, Fable I2): os dois formatos', () => {
  test('mais de 50.000 itens → RecusaComparacao; 50.000 passam', () => {
    const cs = Array.from({ length: 50 }, (_, i) => comentario(L(`C${String(i + 1).padStart(4, '0')}`)));
    const b = estado(cs);
    const linhas = (n: number) => Array.from({ length: n }, (_, k) => linhaCod(cs[k % 50]!.alvo, { citacao: `trecho ${k}` }));
    expect(compararTresVias(b, arquivo({ codigos: linhas(TETOS_COMPARACAO.itens) }), b).itens).toHaveLength(TETOS_COMPARACAO.itens);
    expect(() => compararTresVias(b, arquivo({ codigos: linhas(TETOS_COMPARACAO.itens + 1) }), b)).toThrow(RecusaComparacao);
  });

  test('mais de 32 Mi caracteres somados nas operações → RecusaComparacao', () => {
    const cs = Array.from({ length: 10 }, (_, i) => comentario(L(`C${String(i + 1).padStart(4, '0')}`)));
    const b = estado(cs);
    // citações de 10.000 caracteres (o teto de cada uma), diferentes, em 3.400 linhas: 34 milhões
    const linhas = Array.from({ length: 3_400 }, (_, k) => linhaCod(cs[k % 10]!.alvo, { citacao: `${k} `.padEnd(10_000, 'x') }));
    expect(() => compararTresVias(b, arquivo({ codigos: linhas }), b)).toThrow(RecusaComparacao);
  });
});

describe('retirada e acréscimo no mesmo texto (revisão da Tarefa 9, Fable)', () => {
  test('a linha nova igual a uma aplicação que o próprio arquivo retira não é "igual a uma ativa": a retirada e o acréscimo vão juntos', () => {
    const c = comentario(L('C0001'), { aplicacoes: [apl(7, L('C0001'), 'C1', 'trecho')] });
    const b = estado([c]);
    const r = compararTresVias(b, arquivo({ vista: null, codigos: [linhaCod(L('C0001'), { aplicacaoId: 7, retirar: true }), linhaCod(L('C0001'), { citacao: 'trecho' })] }), b);
    expect(r.itens.map((i) => i.tipo)).toEqual(['codigo.remover', 'codigo.adicionar']);
    // sem a retirada, continua igual a uma ativa: nada
    expect(compararTresVias(b, arquivo({ vista: null, codigos: [linhaCod(L('C0001'), { citacao: 'trecho' })] }), b).itens).toEqual([]);
  });
});
