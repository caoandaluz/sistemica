// Tabela mestre exportada (contrato 2.8, v1.9): as abas e colunas da v1.4 mais as novas no fim, o grupo do esquema
// ativo (como ele vale com o livro atual), a vista filtrada (linhas na ordem da vista, Códigos só delas, Contagens com o
// total da vista, Excluídos só com a nota, a linha "Vista filtrada" na Leia primeiro), a `_sistemica` no formato 2, a
// célula longa cortada com a marca, os textos difíceis intactos no xlsx e no ods e com apóstrofo no csv, e o trabalho
// fora da janela (bytes, progresso por aba e a cada 500 linhas, recusa da vista com alvo inexistente).
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { dataLocal } from '../../../src/compartilhado/datas';
import type { Esquema } from '../../../src/compartilhado/esquema';
import { gerarCsv } from '../../../src/exportar/csv';
import {
  COLUNAS_NOVAS_CODIGOS, COLUNAS_NOVAS_COMENTARIOS, cortarCelula, ErroVistaInexistente, escaparXlsx, formaNaPlanilha, LIMITE_CELULA, lerMarca,
  lerModelo, MARCA_CORTE, NOTA_EXCLUIDOS_VISTA, textoDasAnotacoes, type Aba,
} from '../../../src/exportar/modelo';
import { gerarOds } from '../../../src/exportar/ods';
import { EntradaPlanilhaZ, exportarPlanilhaDoBanco, nomeSugeridoPlanilha } from '../../../src/exportar/planilha';
import { gerarXlsx } from '../../../src/exportar/xlsx';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { ativarEsquema, salvarEsquema } from '../../../src/main/db/esquemas';
import { aplicarLote } from '../../../src/main/db/motor';
import { comoNoXml, emLf, TEXTOS_DIFICEIS } from '../../apoio/textos-dificeis';
import { limparTemporarias, temporaria } from '../../temporarias';
import { contexto, gravarTextosDificeis, limparProjetos, novoProjeto } from '../main/projeto-teste';
import { lerPlanilha, type PlanilhaLida } from './ler';

afterAll(() => {
  limparProjetos();
  limparTemporarias();
});

const CABECALHO_BASE = [
  'Vídeo', 'ID', 'Tipo', 'Autor (anonimizado)', 'Data', 'Curtidas', 'Texto original', 'Comentário-pai (respostas)', 'Códigos (literais)',
  'Temas do vídeo (R17)', 'Supercategorias', 'Posição', 'Ironia', 'Atores', 'Origem declarada', 'Regras usadas', 'Momento do vídeo',
  'Tempo escrito no comentário', 'Dúvida do codificador', 'Nota', 'Possível ação coordenada', 'Amostra', 'Origem do registro', 'Nº de correções',
];
const CABECALHO_CODIGOS_V14 = ['Vídeo', 'ID', 'Código', 'Nome', 'Supercategoria', 'Citação literal', 'Fonte', 'Regra', 'Trecho do vídeo', 'Camada', 'ID da aplicação'];

// Esquema de teste: dois grupos, um que agrupa duas categorias e um que funde uma (códigos do livro fictício)
const ESQUEMA: Esquema = {
  formato: 1,
  nome: 'Esquema de teste',
  grupos: [
    { id: 'elogios', nome: 'Elogios em grupo', modo: 'agrupar', codigos: ['ELOGIO-VIDEO', 'ELOGIO-DEBATE'] },
    { id: 'local', nome: 'Lugar fundido', modo: 'fundir', codigos: ['PERTENENCIA-LOCAL', 'APOIO-OBRA'] },
  ],
};

/** Notas longas: 4 anotações de 9.500 caracteres passam de 32.767 na célula de Anotações. */
const NOTA_LONGA = (i: number) => `${i}`.repeat(9500);
/** Notas com CRLF: 4 × 9.000 unidades passam de 32.767 cruas, mas ficam abaixo depois de CRLF virar LF (6.750 cada). */
const NOTA_CRLF = 'ab\r\n'.repeat(2250);

let banco: Banco;
let total: number; // comentários elegíveis do projeto
const marca = () => lerMarca(banco);

beforeAll(async () => {
  ({ banco } = novoProjeto());
  gravarTextosDificeis(banco); // L C0001, L C0002, E C0001
  aplicarLote(
    banco,
    { descricao: 'Notas longas', operacoes: [1, 2, 3, 4].map((i) => ({ tipo: 'anotacao.criar' as const, alvo: { video: 'L' as const, id: 'C0003' }, texto: NOTA_LONGA(i) })) },
    contexto(),
  );
  aplicarLote(
    banco,
    { descricao: 'Notas com CRLF', operacoes: [1, 2, 3, 4].map(() => ({ tipo: 'anotacao.criar' as const, alvo: { video: 'L' as const, id: 'C0004' }, texto: NOTA_CRLF })) },
    contexto(),
  );
  const { id } = salvarEsquema(banco, { conteudo: ESQUEMA }, '2026-11-30T10:00:00.000Z');
  await ativarEsquema(banco, id, contexto(), async () => undefined);
  total = (banco.prepare('SELECT count(*) AS n FROM comentario_estado').get() as { n: number }).n;
});

const aba = (abas: Aba[], nome: string) => {
  const a = abas.find((x) => x.nome === nome);
  if (!a) throw new Error(`aba ausente: ${nome}`);
  return a;
};
/** Valor de uma coluna (pelo cabeçalho) na linha do comentário. */
const celula = (abas: Aba[], video: string, id: string, coluna: string) => {
  const l = aba(abas, 'Comentários').linhas;
  const j = l[0]!.indexOf(coluna);
  const linha = l.find((x) => x[0] === video && x[1] === id);
  if (!linha || j < 0) throw new Error(`célula ausente: ${video} ${id} ${coluna}`);
  return linha[j];
};

describe('abas e colunas (contrato 2.8)', () => {
  test('abas na ordem da v1.4, mais a _sistemica oculta', async () => {
    const p = lerPlanilha(await gerarXlsx(lerModelo(banco, marca())));
    expect(p.nomes).toEqual(['Leia primeiro', 'Comentários', 'Códigos', 'Contagens', 'Livro de códigos', 'Excluídos', '_sistemica']);
    expect(p.ocultas).toEqual(['_sistemica']);
  });

  test('Comentários: as 24 da v1.4, os códigos 0/1 e, no fim, Estado de revisão, Comentário rápido, Anotações e Grupos do esquema ativo', () => {
    const cab = aba(lerModelo(banco, marca()), 'Comentários').linhas[0]!;
    const codigos = (banco.prepare("SELECT id FROM codigo WHERE id <> 'SEM' AND ativo = 1 ORDER BY ordem, id").all() as { id: string }[]).map((r) => r.id);
    expect(COLUNAS_NOVAS_COMENTARIOS).toEqual(['Estado de revisão', 'Comentário rápido', 'Anotações', 'Grupos do esquema ativo']);
    expect(cab).toEqual([...CABECALHO_BASE, ...codigos, ...COLUNAS_NOVAS_COMENTARIOS]);
  });

  test('Códigos: as 11 da v1.4 e, depois de ID da aplicação, Grupo do esquema ativo e Retirar (sempre vazia)', () => {
    const l = aba(lerModelo(banco, marca()), 'Códigos').linhas;
    expect(COLUNAS_NOVAS_CODIGOS).toEqual(['Grupo do esquema ativo', 'Retirar']);
    expect(l[0]).toEqual([...CABECALHO_CODIGOS_V14, ...COLUNAS_NOVAS_CODIGOS]);
    expect(l.slice(1).every((r) => r.length === 13 && (r[12] === '' || r[12] === null))).toBe(true);
    const grupoDe = new Map(l.slice(1).map((r) => [r[2], r[11]]));
    expect(grupoDe.get('ELOGIO-VIDEO')).toBe('Elogios em grupo');
    expect(grupoDe.get('APOIO-OBRA')).toBe('Lugar fundido');
    const fora = l.slice(1).find((r) => !['ELOGIO-VIDEO', 'ELOGIO-DEBATE', 'PERTENENCIA-LOCAL', 'APOIO-OBRA'].includes(String(r[2])));
    expect(fora?.[11]).toBe('');
  });

  test('código inativo não sai: nem coluna 0/1, nem linha no Livro de códigos ou nas Contagens', () => {
    const { banco: b } = novoProjeto();
    b.prepare("UPDATE codigo SET ativo = 0 WHERE id = 'BEMMAL'").run();
    const abas = lerModelo(b, lerMarca(b));
    expect(aba(abas, 'Comentários').linhas[0]).not.toContain('BEMMAL');
    expect(aba(abas, 'Livro de códigos').linhas.some((r) => r[0] === 'BEMMAL')).toBe(false);
    expect(aba(abas, 'Contagens').linhas.some((r) => r[0] === 'BEMMAL')).toBe(false);
  });
});

describe('grupo do esquema ativo', () => {
  test('Grupos do esquema ativo: os grupos com algum código literal do comentário, na ordem do esquema, separados por " | "', () => {
    const abas = lerModelo(banco, marca());
    // L C0001 tem ELOGIO-VIDEO; L C0002, PERTENENCIA-LOCAL; L C0003, APOIO-OBRA; L C0004, ELOGIO-DEBATE (fixture)
    expect(celula(abas, 'Laje', 'C0001', 'Grupos do esquema ativo')).toBe('Elogios em grupo');
    expect(celula(abas, 'Laje', 'C0002', 'Grupos do esquema ativo')).toBe('Lugar fundido');
    expect(celula(abas, 'Laje', 'C0004', 'Grupos do esquema ativo')).toBe('Elogios em grupo');
    const linhas = aba(abas, 'Comentários').linhas;
    const j = linhas[0]!.indexOf('Grupos do esquema ativo');
    expect(linhas.slice(1).some((r) => r[j] === '')).toBe(true);
  });

  test('um comentário com códigos dos dois grupos mostra os dois, na ordem do esquema', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(
      b,
      { descricao: 'Dois grupos', operacoes: [{ tipo: 'codigo.adicionar', alvo: { video: 'L', id: 'C0001' }, codigo: 'APOIO-OBRA', citacao: 'Muy clara', fonte: 'especialista', camada: 'literal' }] },
      contexto(),
    );
    const abas = lerModelo(b, lerMarca(b), { esquemaAtivo: ESQUEMA });
    expect(celula(abas, 'Laje', 'C0001', 'Grupos do esquema ativo')).toBe('Elogios em grupo | Lugar fundido');
  });

  test('sem esquema ativo: a coluna e o grupo de Códigos vazios, e a Leia primeiro diz "nenhum"', () => {
    const abas = lerModelo(banco, marca(), { esquemaAtivo: null });
    const linhas = aba(abas, 'Comentários').linhas;
    const j = linhas[0]!.indexOf('Grupos do esquema ativo');
    expect(linhas.slice(1).every((r) => r[j] === '')).toBe(true);
    expect(aba(abas, 'Códigos').linhas.slice(1).every((r) => r[11] === '')).toBe(true);
    expect(aba(abas, 'Leia primeiro').linhas.find((r) => r[0] === 'Esquema ativo')).toEqual(['Esquema ativo', 'nenhum']);
  });

  test('sem a opção, lê o esquema ativo do banco (o do evento esquema.ativar)', () => {
    const abas = lerModelo(banco, marca());
    expect(aba(abas, 'Leia primeiro').linhas.find((r) => r[0] === 'Esquema ativo')).toEqual(['Esquema ativo', 'Esquema de teste']);
  });

  test('o esquema vale como com o livro atual: código desativado sai do grupo, grupo vazio some', () => {
    const { banco: b } = novoProjeto();
    b.prepare("UPDATE codigo SET ativo = 0 WHERE id IN ('PERTENENCIA-LOCAL', 'APOIO-OBRA')").run();
    const abas = lerModelo(b, lerMarca(b), { esquemaAtivo: ESQUEMA });
    expect(celula(abas, 'Laje', 'C0002', 'Grupos do esquema ativo')).toBe('');
    expect(celula(abas, 'Laje', 'C0001', 'Grupos do esquema ativo')).toBe('Elogios em grupo');
  });
});

describe('vista filtrada', () => {
  const VISTA = [
    { video: 'E' as const, id: 'C0003' },
    { video: 'L' as const, id: 'C0002' },
    { video: 'L' as const, id: 'C0001' },
  ];
  const vista = () => lerModelo(banco, marca(), { vista: VISTA, descricaoVista: 'Posição: alinhado' });

  test('Comentários na ordem da vista; Códigos só deles, na mesma ordem', () => {
    const abas = vista();
    expect(aba(abas, 'Comentários').linhas.slice(1).map((r) => `${r[0]} ${r[1]}`)).toEqual(['Eduardo C0003', 'Laje C0002', 'Laje C0001']);
    const cod = aba(abas, 'Códigos').linhas.slice(1).map((r) => `${r[0]} ${r[1]}`);
    expect(cod.length).toBeGreaterThan(0);
    expect([...new Set(cod)]).toEqual(['Eduardo C0003', 'Laje C0002', 'Laje C0001']);
  });

  test('Contagens com as mesmas fórmulas sobre as linhas da vista e o total da vista', () => {
    const cnt = aba(vista(), 'Contagens').linhas;
    expect(cnt[1]![3]).toEqual({ formula: 'COUNTIF(Comentários!$A$2:$A$4,"Laje")', valor: 2 });
    expect(cnt[1]![4]).toEqual({ formula: 'COUNTIF(Comentários!$A$2:$A$4,"Eduardo")', valor: 1 });
    expect(cnt[1]![5]).toEqual({ formula: 'D2+E2', valor: 3 });
  });

  test('Excluídos só com o cabeçalho e a nota', () => {
    const exc = aba(vista(), 'Excluídos');
    expect(exc.linhas).toEqual([['Vídeo', 'ID', 'Motivo', 'Texto original'], [NOTA_EXCLUIDOS_VISTA]]);
    expect(NOTA_EXCLUIDOS_VISTA).toBe('Vista filtrada: os excluídos não entram');
  });

  test('Leia primeiro com "Vista filtrada: 3 de N comentários" e a descrição; _sistemica com vista = sim', () => {
    const abas = vista();
    const linha = aba(abas, 'Leia primeiro').linhas.find((r) => r[0] === 'Vista filtrada');
    expect(linha?.[1]).toBe(`3 de ${total} comentários. Filtro: Posição: alinhado`);
    expect(aba(abas, '_sistemica').linhas.find((r) => r[0] === 'vista')).toEqual(['vista', 'sim']);
  });

  test('sem vista: nenhuma linha "Vista filtrada" e vista = nao', () => {
    const abas = lerModelo(banco, marca());
    expect(aba(abas, 'Leia primeiro').linhas.some((r) => r[0] === 'Vista filtrada')).toBe(false);
    expect(aba(abas, '_sistemica').linhas.find((r) => r[0] === 'vista')).toEqual(['vista', 'nao']);
  });

  test('alvo inexistente (ou excluído, que não é linha da tabela) recusa com o rótulo, sem texto', () => {
    const tentar = (alvos: { video: 'L' | 'E'; id: string }[]) => {
      try {
        lerModelo(banco, marca(), { vista: alvos });
        return null;
      } catch (e) {
        return e;
      }
    };
    const e = tentar([...VISTA, { video: 'L', id: 'C9999' }]);
    expect(e).toBeInstanceOf(ErroVistaInexistente);
    expect((e as ErroVistaInexistente).rotulos).toEqual(['Laje C9999']);
    const exc = tentar([{ video: 'L', id: 'C0019' }]); // excluído "sem palavras" do fictício
    expect((exc as ErroVistaInexistente).rotulos).toEqual(['Laje C0019']);
  });
});

describe('marca, Leia primeiro e célula longa', () => {
  test('_sistemica no formato 2: formato, idProjeto, ultimoEvento, hashUltimoEvento e vista', () => {
    const m = marca();
    expect(aba(lerModelo(banco, m), '_sistemica').linhas).toEqual([
      ['formato', 2],
      ['idProjeto', m.idProjeto],
      ['ultimoEvento', m.ultimoEvento],
      ['hashUltimoEvento', m.hashUltimoEvento],
      ['vista', 'nao'],
    ]);
  });

  test('Leia primeiro: Projeto, Último evento, Hash do último evento e Esquema ativo depois das linhas da v1.4', () => {
    const m = marca();
    const leia = aba(lerModelo(banco, m), 'Leia primeiro').linhas;
    expect(leia.slice(13)).toEqual([[''], ['Projeto', m.idProjeto], ['Último evento', String(m.ultimoEvento)], ['Hash do último evento', m.hashUltimoEvento], ['Esquema ativo', 'Esquema de teste']]);
  });

  test('Anotações acima de 32.767 unidades: o modelo leva o texto inteiro; xlsx, ods e csv cortam por grafema, com a marca dentro do limite', async () => {
    const abas = lerModelo(banco, marca());
    expect(String(celula(abas, 'Laje', 'C0003', 'Anotações')).length).toBeGreaterThan(LIMITE_CELULA);
    expect(MARCA_CORTE).toBe('… (cortado: veja na ficha)');
    const xlsx = lerPlanilha(await gerarXlsx(abas));
    const ods = lerPlanilha(gerarOds(abas));
    const csv = Buffer.from(gerarCsv(abas, { separador: ';' })).toString('utf8');
    for (const p of [xlsx, ods]) {
      const l = p.linhas('Comentários');
      const v = String(l.find((x) => x[0] === 'Laje' && x[1] === 'C0003')![l[0]!.indexOf('Anotações')]);
      expect(v.length).toBe(LIMITE_CELULA);
      expect(v.endsWith(MARCA_CORTE)).toBe(true);
      expect(v.startsWith('Pesquisador Teste (')).toBe(true);
    }
    expect(csv).toContain(MARCA_CORTE);
  });

  test('ordem: no xlsx e no ods as quebras viram LF antes do corte (o que cabe depois disso não é cortado); o csv corta o texto cru', async () => {
    const abas = lerModelo(banco, marca());
    const cru = String(celula(abas, 'Laje', 'C0004', 'Anotações'));
    expect(cru.length).toBeGreaterThan(LIMITE_CELULA);
    expect(comoNoXml(cru).length).toBeLessThanOrEqual(LIMITE_CELULA);
    for (const p of [lerPlanilha(await gerarXlsx(abas)), lerPlanilha(gerarOds(abas))]) {
      const l = p.linhas('Comentários');
      expect(l.find((x) => x[0] === 'Laje' && x[1] === 'C0004')![l[0]!.indexOf('Anotações')]).toBe(comoNoXml(cru));
    }
    expect(formaNaPlanilha(cru, 'csv').endsWith(MARCA_CORTE)).toBe(true);
    expect(formaNaPlanilha(cru, 'xlsx')).toBe(comoNoXml(cru));
  });

  test('a data de cada anotação é a do dia no fuso local, como na Ficha (não a do UTC)', () => {
    // perto da meia-noite UTC: em qualquer fuso fora do UTC, o dia local e o do UTC diferem num dos dois horários
    for (const iso of ['2026-11-28T01:30:00.000Z', '2026-11-28T22:30:00.000Z']) {
      const d = new Date(iso);
      const esperado = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      expect(dataLocal(iso)).toBe(esperado);
      expect(textoDasAnotacoes([{ autor: 'Ana', criadaEm: iso, texto: 'nota' }])).toBe(`Ana (${esperado}): nota`);
    }
    expect(textoDasAnotacoes([{ autor: 'A', criadaEm: '2026-11-27T12:00:00.000Z', texto: 'um\ndois' }, { autor: 'B', criadaEm: '2026-11-27T12:00:00.000Z', texto: 'três' }])).toBe(
      `A (${dataLocal('2026-11-27T12:00:00.000Z')}): um\ndois\nB (${dataLocal('2026-11-27T12:00:00.000Z')}): três`,
    );
    const { banco: b } = novoProjeto();
    b.prepare("INSERT INTO anotacao (video,comentario,autor,criada_em,texto,ativa) VALUES ('L','C0001','Ana','2026-11-28T01:30:00.000Z','tarde',1)").run();
    b.prepare("INSERT INTO anotacao (video,comentario,autor,criada_em,texto,ativa) VALUES ('L','C0001','Ana','2026-11-28T22:30:00.000Z','noite',1)").run();
    expect(celula(lerModelo(b, lerMarca(b)), 'Laje', 'C0001', 'Anotações')).toBe(
      `Ana (${dataLocal('2026-11-28T01:30:00.000Z')}): tarde\nAna (${dataLocal('2026-11-28T22:30:00.000Z')}): noite`,
    );
  });

  test('formaNaPlanilha: xlsx e ods com LF, sem controles (fica a tabulação) e U+FFFD no lugar de metade de surrogate; csv cru', () => {
    for (const t of Object.values(TEXTOS_DIFICEIS)) {
      expect(formaNaPlanilha(t, 'xlsx')).toBe(comoNoXml(t));
      expect(formaNaPlanilha(t, 'ods')).toBe(comoNoXml(t));
      expect(formaNaPlanilha(t, 'csv')).toBe(t);
    }
    expect(formaNaPlanilha('a\u0000b\u0008c\u000Bd\u000Ce\u001Ff\u007Fg\th\ni', 'xlsx')).toBe('abcdefg\th\ni');
    expect(formaNaPlanilha('x\uD83Dy\uDE00z\uD83D\uDE00', 'ods')).toBe('x\uFFFDy\uFFFDz\uD83D\uDE00');
  });

  test('escaparXlsx: _xHHHH_ literal ganha _x005F_ (o Excel mostra o texto como está); o resto fica', () => {
    expect(escaparXlsx('a _x0041_ b _x00e9_ c')).toBe('a _x005F_x0041_ b _x005F_x00e9_ c');
    // padrões que se sobrepõem: cada _ que abre um _xHHHH_ é escapado, e a leitura (da esquerda para a direita) devolve o texto
    expect(escaparXlsx('_x005F_x0041_')).toBe('_x005F_x005F_x005F_x0041_');
    expect(escaparXlsx('_x41_ _xZZZZ_ _x00410_')).toBe('_x41_ _xZZZZ_ _x00410_');
  });

  test('_xHHHH_ literal: o xlsx relido (ExcelJS e SheetJS) mostra o texto como está; o ods leva o texto cru, sem escape', async () => {
    const { banco: b } = novoProjeto();
    const literal = 'código _x0041_ e _x005F_x0041_ literais';
    aplicarLote(b, { descricao: 'Escape', operacoes: [{ tipo: 'comentario_rapido.mudar', alvo: { video: 'L', id: 'C0001' }, valor: literal }] }, contexto());
    const abas = lerModelo(b, lerMarca(b));
    const bytes = await gerarXlsx(abas);
    const l = lerPlanilha(bytes).linhas('Comentários');
    expect(l.find((x) => x[0] === 'Laje' && x[1] === 'C0001')![l[0]!.indexOf('Comentário rápido')]).toBe(literal);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as never);
    const ws = wb.getWorksheet('Comentários')!;
    const col = (ws.getRow(1).values as unknown[]).indexOf('Comentário rápido');
    let achado: unknown;
    ws.eachRow((r) => {
      if (r.getCell(1).value === 'Laje' && r.getCell(2).value === 'C0001') achado = r.getCell(col).value;
    });
    expect(achado).toBe(literal);
    // o ods (descompactado) leva o texto cru: o ODF não tem escape _xHHHH_
    const ods = Buffer.from(gerarOds(abas));
    expect(ods.includes(Buffer.from(literal, 'utf8'))).toBe(true);
  });

  test('cortarCelula não parte grafema (emoji com ZWJ na fronteira) e deixa o texto curto igual', () => {
    expect(cortarCelula('curto')).toBe('curto');
    const familia = '👨‍👩‍👧'; // 8 unidades
    const s = 'a'.repeat(LIMITE_CELULA - MARCA_CORTE.length - 3) + familia.repeat(10);
    const c = cortarCelula(s);
    expect(c.length).toBeLessThanOrEqual(LIMITE_CELULA);
    expect(c).toBe(`${'a'.repeat(LIMITE_CELULA - MARCA_CORTE.length - 3)}${MARCA_CORTE}`);
    const exato = 'b'.repeat(LIMITE_CELULA);
    expect(cortarCelula(exato)).toBe(exato);
  });
});

describe('textos difíceis nos três formatos', () => {
  let xlsx: PlanilhaLida;
  let ods: PlanilhaLida;
  beforeAll(async () => {
    const abas = lerModelo(banco, marca());
    xlsx = lerPlanilha(await gerarXlsx(abas));
    ods = lerPlanilha(gerarOds(lerModelo(banco, marca())));
  });
  const valor = (p: PlanilhaLida, video: string, id: string, coluna: string) => {
    const l = p.linhas('Comentários');
    return l.find((x) => x[0] === video && x[1] === id)?.[l[0]!.indexOf(coluna)];
  };

  test('xlsx: =1+1, @x, emoji com ZWJ, bandeira, URL e quebras ficam texto idêntico (CR e CRLF lidos como LF)', () => {
    expect(valor(xlsx, 'Laje', 'C0001', 'Comentário rápido')).toBe(emLf(TEXTOS_DIFICEIS.formula));
    expect(valor(xlsx, 'Laje', 'C0002', 'Comentário rápido')).toBe(emLf(TEXTOS_DIFICEIS.arroba));
    expect(valor(xlsx, 'Eduardo', 'C0001', 'Comentário rápido')).toBe(TEXTOS_DIFICEIS.emoji);
    const notas = String(valor(xlsx, 'Laje', 'C0001', 'Anotações')).split('\n');
    expect(notas[0]).toMatch(/^Pesquisador Teste \(\d{4}-\d{2}-\d{2}\): 👨‍👩‍👧 família/);
    expect(String(valor(xlsx, 'Laje', 'C0001', 'Anotações'))).toContain(emLf(TEXTOS_DIFICEIS.sinais));
    expect(String(valor(xlsx, 'Eduardo', 'C0001', 'Anotações'))).toContain(comoNoXml(TEXTOS_DIFICEIS.controle));
    expect(String(valor(xlsx, 'Laje', 'C0002', 'Anotações'))).toContain(comoNoXml(TEXTOS_DIFICEIS.surrogate));
    const lidas = xlsx.celulas('Comentários');
    for (const c of lidas.values()) expect(c.formula).toBeNull();
  });

  test('ods: as abas do xlsx sem a _sistemica, com o texto igual ao do xlsx em todas as células de texto', () => {
    expect(ods.nomes).toEqual(['Leia primeiro', 'Comentários', 'Códigos', 'Contagens', 'Livro de códigos', 'Excluídos']);
    for (const nome of ['Comentários', 'Códigos', 'Livro de códigos', 'Excluídos']) {
      const a = xlsx.celulas(nome), b = ods.celulas(nome);
      for (const [ref, c] of a) if (c.tipo === 'texto') expect(b.get(ref)?.valor, `${nome}!${ref}`).toBe(c.valor);
      for (const [ref, c] of b) if (c.tipo === 'texto') expect(a.get(ref)?.valor, `${nome}!${ref}`).toBe(c.valor);
    }
    expect(valor(ods, 'Laje', 'C0001', 'Comentário rápido')).toBe(emLf(TEXTOS_DIFICEIS.formula));
    expect(String(valor(ods, 'Eduardo', 'C0001', 'Anotações'))).toContain(comoNoXml(TEXTOS_DIFICEIS.controle));
    expect(String(valor(ods, 'Laje', 'C0002', 'Anotações'))).toContain(comoNoXml(TEXTOS_DIFICEIS.surrogate));
  });

  test('csv com ";" e com ",": BOM, CRLF entre linhas, apóstrofo no =1+1 e no @x, quebras dentro de aspas', () => {
    for (const separador of [';', ','] as const) {
      const bytes = gerarCsv(lerModelo(banco, marca()), { separador });
      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      const txt = Buffer.from(bytes).toString('utf8').slice(1);
      const cab = txt.split('\r\n')[0]!.split(separador);
      expect(cab.slice(0, 24)).toEqual(CABECALHO_BASE);
      expect(cab.slice(-4)).toEqual(COLUNAS_NOVAS_COMENTARIOS);
      expect(txt).toContain(`"'${TEXTOS_DIFICEIS.formula}"`);
      expect(txt).toContain(`"'${TEXTOS_DIFICEIS.arroba}"`);
      expect(txt).toContain(`${separador}"${TEXTOS_DIFICEIS.emoji}"${separador}`);
    }
  });
});

describe('o trabalho exportar-planilha', () => {
  const ctx = () => {
    const progressos: [number, number | null][] = [];
    return { progressos, c: { progresso: (f: number, t: number | null) => progressos.push([f, t]), cancelado: () => false } };
  };

  test('entrada: zod estrito; separador só no csv; vista de 1 a 5.000 alvos sem repetição e descrição até 1.000', () => {
    const ok = (e: unknown) => EntradaPlanilhaZ.safeParse(e).success;
    expect(ok({ formato: 'xlsx' })).toBe(true);
    expect(ok({ formato: 'csv', separador: ',' })).toBe(true);
    expect(ok({ formato: 'xlsx', separador: ';' })).toBe(false);
    expect(ok({ formato: 'pdf' })).toBe(false);
    expect(ok({ formato: 'xlsx', caminho: 'C:\\x' })).toBe(false);
    const a = { video: 'L', id: 'C0001' };
    expect(ok({ formato: 'ods', vista: { alvos: [a], descricao: '' } })).toBe(true);
    expect(ok({ formato: 'ods', vista: { alvos: [], descricao: '' } })).toBe(false);
    expect(ok({ formato: 'ods', vista: { alvos: [a, a], descricao: '' } })).toBe(false);
    expect(ok({ formato: 'ods', vista: { alvos: [a], descricao: 'x'.repeat(1001) } })).toBe(false);
    const muitos = Array.from({ length: 5001 }, (_, i) => ({ video: 'L', id: `C${String(i).padStart(4, '0')}` }));
    expect(ok({ formato: 'ods', vista: { alvos: muitos.slice(0, 5000), descricao: '' } })).toBe(true);
    expect(ok({ formato: 'ods', vista: { alvos: muitos, descricao: '' } })).toBe(false);
  });

  test('xlsx: bytes que abrem, com progresso por aba e a cada 500 linhas, crescente até o total', async () => {
    const { progressos, c } = ctx();
    const r = await exportarPlanilhaDoBanco(banco, { formato: 'xlsx' }, c);
    expect(r).toBeInstanceOf(Uint8Array);
    expect(lerPlanilha(r as Uint8Array).nomes).toContain('_sistemica');
    const total = progressos.at(-1)![1]!;
    expect(progressos.at(-1)![0]).toBe(total);
    expect(progressos.length).toBeGreaterThanOrEqual(7); // uma por aba, pelo menos
    for (let i = 1; i < progressos.length; i++) expect(progressos[i]![0]).toBeGreaterThanOrEqual(progressos[i - 1]![0]);
  });

  test('a cada 500 linhas: o projeto com mais de 500 linhas manda progressos no meio da aba', async () => {
    const abas = lerModelo(banco, marca());
    const avancos: number[] = [];
    const muitas: Aba[] = abas.map((a) => (a.nome === 'Comentários' ? { ...a, linhas: [a.linhas[0]!, ...Array.from({ length: 1200 }, () => a.linhas[1]!)] } : a));
    await gerarXlsx(muitas, (n) => avancos.push(n));
    const comentarios = muitas.find((a) => a.nome === 'Comentários')!.linhas.length;
    expect(avancos).toContain(500);
    expect(avancos.reduce((s, n) => s + n, 0)).toBe(muitas.reduce((s, a) => s + a.linhas.length, 0));
    expect(comentarios).toBe(1201);
  });

  test('csv e ods pelo trabalho; o csv só com a aba Comentários', async () => {
    const csv = await exportarPlanilhaDoBanco(banco, { formato: 'csv', separador: ',' }, ctx().c);
    expect(Buffer.from(csv as Uint8Array).toString('utf8').slice(1).startsWith('Vídeo,ID,')).toBe(true);
    const ods = await exportarPlanilhaDoBanco(banco, { formato: 'ods' }, ctx().c);
    expect(lerPlanilha(ods as Uint8Array).nomes).not.toContain('_sistemica');
  });

  test('vista com alvo inexistente: { recusa } em português, com o rótulo, sem bytes', async () => {
    const r = await exportarPlanilhaDoBanco(banco, { formato: 'xlsx', vista: { alvos: [{ video: 'E', id: 'C9998' }, { video: 'L', id: 'C9999' }], descricao: '' } }, ctx().c);
    expect(r).toEqual({ recusa: 'A vista tem 2 comentários que não estão na tabela mestre deste projeto (Eduardo C9998, Laje C9999). Nada foi exportado.' });
  });

  test('cancelado no meio: lança ErroCancelado', async () => {
    let n = 0;
    await expect(exportarPlanilhaDoBanco(banco, { formato: 'xlsx' }, { progresso: () => undefined, cancelado: () => ++n > 2 })).rejects.toMatchObject({ code: 'ECANCELADO' });
  });

  test('da cópia instantânea de um banco aberto só para leitura', async () => {
    const pasta = temporaria('sis-planilha-');
    copiaInstantanea(banco, join(pasta, 'base.sqlite'));
    const leitura = abrirBanco(join(pasta, 'base.sqlite'), { somenteLeitura: true });
    try {
      copiaInstantanea(leitura, join(pasta, 'copia.sqlite'));
    } finally {
      leitura.fechar();
    }
    const copia = abrirBanco(join(pasta, 'copia.sqlite'), { somenteLeitura: true });
    try {
      const r = await exportarPlanilhaDoBanco(copia, { formato: 'xlsx' }, ctx().c);
      expect(lerPlanilha(r as Uint8Array).linhas('_sistemica')[1]).toEqual(['idProjeto', marca().idProjeto]);
    } finally {
      copia.fechar();
    }
  });

  test('nome sugerido: Sistemica - tabela mestre - AAAA-MM-DD - e<n>[ - vista filtrada]', () => {
    const d = new Date(2026, 10, 30, 23, 59);
    expect(nomeSugeridoPlanilha(d, 42, false)).toBe('Sistemica - tabela mestre - 2026-11-30 - e42');
    expect(nomeSugeridoPlanilha(d, 7, true)).toBe('Sistemica - tabela mestre - 2026-11-30 - e7 - vista filtrada');
  });
});
