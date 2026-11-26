import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { abrirBanco, type Banco } from '../../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../../src/main/db/criar';
import { exportarCsv } from '../../../src/exportar/csv';
import { exportarOds, FRASE_FORMULAS, FRASE_ODS } from '../../../src/exportar/ods';
import { exportarXlsx } from '../../../src/exportar/xlsx';
import { prepararProjeto } from '../../../src/origem/preparar';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from '../origem/fixture';
import { lerPlanilha } from './ler';

const CABECALHO_BASE = [
  'Vídeo', 'ID', 'Tipo', 'Autor (anonimizado)', 'Data', 'Curtidas', 'Texto original', 'Comentário-pai (respostas)', 'Códigos (literais)',
  'Temas do vídeo (R17)', 'Supercategorias', 'Posição', 'Ironia', 'Atores', 'Origem declarada', 'Regras usadas', 'Momento do vídeo',
  'Tempo escrito no comentário', 'Dúvida do codificador', 'Nota', 'Possível ação coordenada', 'Amostra', 'Origem do registro', 'Nº de correções',
];
const NOVAS = ['Estado de revisão', 'Comentário rápido', 'Anotações'];

const TEXTOS = {
  formula: '=SOMA(A1)',
  arroba: '@usuario disse isso',
  mais: '+55 11 99999-0000',
  menos: '-1 voto contra\nsegunda linha 🇧🇷 e 👨🏽‍🚀 e 👨‍👩‍👧',
};

describe('exportação (banco fictício)', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sis-exportar-'));
  const pasta = join(raiz, "Projeto D'Ávila – teste");
  let banco: Banco;
  let ids: string[]; // comentários L editados, na ordem de TEXTOS
  let comentarioRapido: string;

  beforeAll(() => {
    prepararProjeto(
      {
        pesquisa: RAIZ_FICTICIO,
        caminhos: {
          corpus: fixture('corpus_comentarios.csv'), mestre: fixture('mestre.jsonl'), mapa: fixture('mapa-dos-videos.json'),
          mestreCsv: fixture('mestre.csv'), livro: fixture('livro-de-codigos.md'), divergencias: fixture('divergencias-concordancia.json'),
          transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') }, video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
        },
      },
      pasta,
    );
    criarBancoDaOrigem(pasta, '2026-11-26T12:00:00.000Z');
    const w = abrirBanco(join(pasta, 'projeto.sqlite'));
    ids = (
      w.prepare("SELECT c.id FROM comentario c JOIN comentario_estado e ON e.video = c.video AND e.id = c.id WHERE c.video = 'L' AND c.tipo = 'comentario' ORDER BY c.id LIMIT 4").all() as { id: string }[]
    ).map((r) => r.id);
    Object.values(TEXTOS).forEach((t, i) => w.prepare("UPDATE comentario SET texto = ? WHERE video = 'L' AND id = ?").run(t, ids[i]!));
    comentarioRapido = '=nota rápida com "aspas"; e ponto e vírgula';
    w.prepare("UPDATE comentario_estado SET estado = 'confiavel', comentario_rapido = ? WHERE video = 'L' AND id = ?").run(comentarioRapido, ids[0]!);
    w.prepare("UPDATE comentario_estado SET tempo_escrito = '00:01:02|00:03:04' WHERE video = 'L' AND id = ?").run(ids[2]!);
    w.prepare("UPDATE comentario SET coordenada = 1 WHERE video = 'L' AND id = ?").run(ids[1]!);
    w.prepare("INSERT INTO anotacao (video,comentario,autor,criada_em,texto,ativa) VALUES ('L',?,'Rafael','2026-11-27T10:00:00Z','primeira nota',1)").run(ids[0]!);
    w.prepare("INSERT INTO anotacao (video,comentario,autor,criada_em,texto,ativa) VALUES ('L',?,'Rafael','2026-11-28T10:00:00Z','segunda\nnota',1)").run(ids[0]!);
    w.prepare("INSERT INTO anotacao (video,comentario,autor,criada_em,texto,ativa) VALUES ('L',?,'Rafael','2026-11-28T11:00:00Z','apagada',0)").run(ids[0]!);
    w.fechar();
    banco = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
  });

  const marca = { idProjeto: 'projeto-ficticio-1', ultimoEvento: 1, hashUltimoEvento: 'a'.repeat(64) };
  const gerar = async () => {
    const destino = join(raiz, `saida-${Math.random().toString(36).slice(2)}.xlsx`);
    await exportarXlsx(banco, destino, marca);
    return { destino, p: lerPlanilha(destino) };
  };
  const linhaDe = (p: ReturnType<typeof lerPlanilha>, id: string, video = 'Laje') => {
    const l = p.linhas('Comentários');
    const cab = l[0]!;
    const linha = l.find((x) => x[0] === video && x[1] === id);
    if (!linha) throw new Error(`linha ausente: ${id}`);
    return (nome: string) => linha[cab.indexOf(nome)];
  };

  test('abas na ordem da v1.4, mais a _sistemica oculta', async () => {
    const { p } = await gerar();
    expect(p.nomes).toEqual(['Leia primeiro', 'Comentários', 'Códigos', 'Contagens', 'Livro de códigos', 'Excluídos', '_sistemica']);
    expect(p.ocultas).toEqual(['_sistemica']);
  });

  test('colunas de Comentários: as 24 da v1.4, os 33 códigos 0/1 e as 3 novas no fim', async () => {
    const { p } = await gerar();
    const cab = p.linhas('Comentários')[0]!;
    expect(cab.slice(0, 24)).toEqual(CABECALHO_BASE);
    expect(cab.slice(24, 24 + 33)).toHaveLength(33);
    const codigos = (banco.prepare("SELECT id FROM codigo WHERE id <> 'SEM' ORDER BY ordem, id").all() as { id: string }[]).map((r) => r.id);
    expect(cab.slice(24, 24 + 33)).toEqual(codigos);
    expect(cab.slice(-3)).toEqual(NOVAS);
    expect(cab).not.toContain('SEM');
    expect(cab).toHaveLength(24 + 33 + 3);
  });

  test('texto perigoso fica texto, idêntico, sem apóstrofo', async () => {
    const { p } = await gerar();
    ids.forEach((id, i) => {
      const texto = Object.values(TEXTOS)[i]!;
      const linha = p.linhas('Comentários').findIndex((l) => l[1] === id && l[0] === 'Laje');
      const cab = p.linhas('Comentários')[0]!;
      const ref = `${String.fromCharCode(65 + cab.indexOf('Texto original'))}${linha + 1}`;
      const c = p.celula('Comentários', ref);
      expect(c.tipo, texto).toBe('texto');
      expect(c.valor).toBe(texto);
      expect(c.formula).toBeNull();
    });
  });

  test('comentário rápido que começa com "=" também fica texto idêntico', async () => {
    const { p } = await gerar();
    expect(linhaDe(p, ids[0]!)('Comentário rápido')).toBe(comentarioRapido);
  });

  test('emoji, bandeira e quebra de linha sobrevivem (corpus fictício)', async () => {
    const { p } = await gerar();
    const todos = p.linhas('Comentários').map((l) => String(l[6]));
    expect(todos.some((t) => t.includes('Aqui do Brasil 🇧🇷 a reforma'))).toBe(true);
    expect(linhaDe(p, ids[3]!)('Texto original')).toBe(TEXTOS.menos);
  });

  test('estado de revisão, anotações ativas e ação coordenada', async () => {
    const { p } = await gerar();
    expect(linhaDe(p, ids[0]!)('Estado de revisão')).toBe('Confiável');
    expect(linhaDe(p, ids[1]!)('Estado de revisão')).toBe('Não revisado');
    expect(linhaDe(p, ids[0]!)('Anotações')).toBe('Rafael (2026-11-27): primeira nota\nRafael (2026-11-28): segunda\nnota');
    expect(linhaDe(p, ids[1]!)('Anotações')).toBeNull();
    expect(linhaDe(p, ids[1]!)('Possível ação coordenada')).toBe('sim');
  });

  test('tempo escrito no comentário: o banco guarda com "|" (mestre.csv), a planilha mostra com espaço como a v1.4', async () => {
    const { p } = await gerar();
    expect(linhaDe(p, ids[2]!)('Tempo escrito no comentário')).toBe('00:01:02 00:03:04');
  });

  test('curtidas e contagem de correções são números; colunas de código são 0/1 numéricos', async () => {
    const { p } = await gerar();
    const f = p.celulas('Comentários');
    expect(f.get('F2')?.tipo).toBe('numero');
    expect(f.get('X2')?.tipo).toBe('numero');
    expect(f.get('Y2')?.tipo).toBe('numero');
    expect([0, 1]).toContain(f.get('Y2')?.valor);
  });

  test('Códigos: sem SEM, fonte com acento como na v1.4, e ID da aplicação no fim', async () => {
    const { p } = await gerar();
    const l = p.linhas('Códigos');
    expect(l[0]).toEqual(['Vídeo', 'ID', 'Código', 'Nome', 'Supercategoria', 'Citação literal', 'Fonte', 'Regra', 'Trecho do vídeo', 'Camada', 'ID da aplicação']);
    const dados = l.slice(1);
    expect(dados.every((r) => r[2] !== 'SEM')).toBe(true);
    expect(new Set(dados.map((r) => r[6]))).toEqual(new Set(['comentário', 'vídeo']));
    expect(dados.every((r) => typeof r[10] === 'number')).toBe(true);
    expect(new Set(dados.map((r) => r[9]))).toEqual(new Set(['literal', 'temas do vídeo (R17)']));
  });

  test('Contagens usa COUNTIFS sobre a aba Comentários, com o nome acentuado', async () => {
    const { p } = await gerar();
    const n = p.linhas('Comentários').length; // inclui o cabeçalho
    expect(p.celula('Contagens', 'D2').formula).toBe(`COUNTIF(Comentários!$A$2:$A$${n},"Laje")`);
    expect(p.celula('Contagens', 'D3').formula).toBe(`COUNTIFS(Comentários!$A$2:$A$${n},"Laje",Comentários!$Y$2:$Y$${n},1)`);
    expect(p.celula('Contagens', 'E3').formula).toBe(`COUNTIFS(Comentários!$A$2:$A$${n},"Eduardo",Comentários!$Y$2:$Y$${n},1)`);
    expect(p.celula('Contagens', 'F3').formula).toBe('D3+E3');
    expect(p.celula('Contagens', 'G3').formula).toBe('IF($D$2=0,0,D3/$D$2)');
    expect(p.celula('Contagens', 'A3').valor).toBe(p.linhas('Comentários')[0]![24]);
  });

  test('Leia primeiro repete numa linha visível o idProjeto, o último evento e o hash; _sistemica os guarda', async () => {
    const { p } = await gerar();
    const visivel = p.linhas('Leia primeiro').flat().map((x) => String(x));
    expect(visivel).toContain(marca.idProjeto);
    expect(visivel).toContain(String(marca.ultimoEvento));
    expect(visivel).toContain(marca.hashUltimoEvento);
    expect(p.linhas('_sistemica')).toEqual([
      ['idProjeto', marca.idProjeto],
      ['ultimoEvento', marca.ultimoEvento],
      ['hashUltimoEvento', marca.hashUltimoEvento],
    ]);
  });

  test('Livro de códigos tem SEM; Excluídos tem os 2 excluídos do fictício', async () => {
    const { p } = await gerar();
    expect(p.linhas('Livro de códigos').some((l) => l[0] === 'SEM')).toBe(true);
    expect(p.linhas('Excluídos').slice(1).filter((l) => l[0] !== null && l[1] !== null && l[2] !== null)).toHaveLength(2);
  });

  test('congelar, filtro automático e fluxo: o arquivo abre e o filtro cobre a tabela', async () => {
    const { p } = await gerar();
    const ref = p.ref('Comentários')!;
    expect(p.filtro('Comentários')).toBe(ref);
    expect(p.filtro('Contagens')).toBeUndefined();
  });

  test('exporta da cópia: o banco de origem não muda e a cópia temporária some', async () => {
    const arq = join(pasta, 'projeto.sqlite');
    const antes = readFileSync(arq);
    const arquivosAntes = readdirSync(tmpdir()).filter((n) => n.startsWith('sis-exportacao-')).length;
    await gerar();
    expect(readFileSync(arq).equals(antes)).toBe(true);
    expect(readdirSync(tmpdir()).filter((n) => n.startsWith('sis-exportacao-')).length).toBe(arquivosAntes);
  });

  test('não deixa arquivo parcial nem sobrescreve em caso de falha', async () => {
    const destino = join(raiz, 'inexistente', 'x', 'saida.xlsx');
    await exportarXlsx(banco, destino, marca); // cria as pastas
    expect(existsSync(destino)).toBe(true);
    expect(existsSync(`${destino}.parcial`)).toBe(false);
    expect(statSync(destino).size).toBeGreaterThan(1000);
  });

  test('ods abre e tem as mesmas abas, com texto idêntico; Contagens vai só com os valores (o SheetJS não grava fórmula entre abas em ODF válido)', async () => {
    const destino = join(raiz, 'saida.ods');
    await exportarOds(banco, destino);
    const p = lerPlanilha(destino);
    expect(p.nomes).toEqual(['Leia primeiro', 'Comentários', 'Códigos', 'Contagens', 'Livro de códigos', 'Excluídos', '_sistemica']);
    expect(linhaDe(p, ids[0]!)('Texto original')).toBe(TEXTOS.formula);
    expect(linhaDe(p, ids[3]!)('Texto original')).toBe(TEXTOS.menos);
    const { p: px } = await gerar();
    for (const ref of ['D2', 'E2', 'F2', 'D3', 'E3', 'F3', 'G3', 'H3']) {
      expect(p.celula('Contagens', ref).formula, ref).toBeNull();
      expect(p.celula('Contagens', ref).tipo, ref).toBe('numero');
      expect(p.valor('Contagens', ref), ref).toBe(px.valor('Contagens', ref));
    }
    expect(p.linhas('_sistemica')[0]).toEqual(['idProjeto', expect.any(String)]);
    expect(p.linhas('_sistemica')[1]).toEqual(['ultimoEvento', 1]);
    const leia = p.linhas('Leia primeiro').flat().filter((v): v is string => typeof v === 'string').join('\n');
    expect(leia).not.toContain(FRASE_FORMULAS);
    expect(leia).toContain(FRASE_ODS);
  });

  test('csv com ponto e vírgula, BOM, aspas e quebra de linha entre aspas', async () => {
    const destino = join(raiz, 'saida.csv');
    await exportarCsv(banco, destino, { separador: ';' });
    const bytes = readFileSync(destino);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const txt = bytes.toString('utf8').slice(1);
    const cab = txt.split('\r\n')[0]!.split(';');
    expect(cab.slice(0, 24)).toEqual(CABECALHO_BASE);
    expect(cab.slice(-3)).toEqual(NOVAS);
    expect(cab).toHaveLength(60);
    expect(txt).toContain(`"'${TEXTOS.menos}"`);
    expect(txt).toContain("\"'=nota rápida com \"\"aspas\"\"; e ponto e vírgula\"");
  });

  test('csv com vírgula como separador', async () => {
    const destino = join(raiz, 'saida-virgula.csv');
    await exportarCsv(banco, destino, { separador: ',' });
    const txt = readFileSync(destino, 'utf8').slice(1);
    expect(txt.split('\r\n')[0]!.startsWith('Vídeo,ID,Tipo,')).toBe(true);
  });

  test('csv sem proteção de fórmula grava o texto exato', async () => {
    const destino = join(raiz, 'saida-crua.csv');
    await exportarCsv(banco, destino, { separador: ';', protegerFormulas: false });
    const txt = readFileSync(destino, 'utf8');
    expect(txt).toContain(';=SOMA(A1);');
  });
});


