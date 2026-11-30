// Esquemas por grupo (contrato 2.5, 2.7, 3.2 e 4, v1.8) sobre o projeto fictício: validação (forma, nomes por
// grafema, unicidade sem maiúsculas nem acentos, conferência com o livro), salvar/listar/apagar fora do registro (até
// 50), ativar por evento (admin, backup `antes-esquema` antes e falha recusa, um passo de desfazer com `mudou`, valor
// guardado com os bytes do evento), reconstrução igual e o esquema proposto, criado uma vez por projeto.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { chaveNome, conferirComLivro, esquemaVigente, lerEsquema, type Esquema } from '../../../src/compartilhado/esquema';
import type { Banco } from '../../../src/main/db/abrir';
import {
  apagarEsquema, ativarEsquema, criarEsquemaProposto, DESCRICAO_PROPOSTO, ErroBackupEsquema, esquemaAtivo, lerLivro, listarEsquemas, MAXIMO_ESQUEMAS,
  MENSAGEM_ADMIN_ESQUEMA, salvarEsquema,
} from '../../../src/main/db/esquemas';
import { aplicarLote, ErroOperacao, ErroPermissao } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { criarPonto, restaurarPonto } from '../../../src/main/db/pontos';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { ORDEM_CODIGOS } from '../../../src/origem/codigos';
import { ESQUEMA_PROPOSTO } from '../../../src/origem/esquema-proposta';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

// Pasta temporária própria deste arquivo (projetos e reconstruções), como em pontos.test.ts: o teste da Etapa 1 que
// confere que a reconstrução não deixa pasta em tmpdir() olha a pasta da rodada, dividida pelos arquivos em paralelo.
const VARIAVEIS = ['TMP', 'TEMP', 'TMPDIR'] as const;
const ambienteAntes = new Map<string, string | undefined>();
let propria = '';
beforeAll(() => {
  propria = mkdtempSync(join(tmpdir(), 'sis-esquemas-'));
  for (const v of VARIAVEIS) {
    ambienteAntes.set(v, process.env[v]);
    process.env[v] = propria;
  }
});
afterAll(() => {
  limparProjetos();
  for (const v of VARIAVEIS) {
    const antes = ambienteAntes.get(v);
    if (antes === undefined) delete process.env[v];
    else process.env[v] = antes;
  }
  if (propria) rmSync(propria, { recursive: true, force: true });
});

const AGORA = '2026-11-29T12:00:00.000Z';
const semBackup = async () => undefined;

function esquema(nome: string, grupos: Esquema['grupos'] = []): Esquema {
  return { formato: 1, nome, grupos };
}
const grupo = (id: string, nome: string, codigos: string[], modo: 'agrupar' | 'fundir' = 'agrupar') => ({ id, nome, modo, codigos });

const OBRA = esquema('Obras e custos', [grupo('obra', 'Obra', ['APOIO-OBRA', 'CRITICA-OBRA']), grupo('custo', 'Custos da obra', ['CUSTO-OBRA', 'CUSTO-ALUGUEL'], 'fundir')]);

const valido = (e: unknown) => {
  const r = lerEsquema(e);
  if (!r.ok) throw new Error(r.motivo);
  return r.esquema;
};
const motivoDe = (e: unknown) => {
  const r = lerEsquema(e);
  return r.ok ? null : r.motivo;
};
const eventos = (b: Banco) => conta(b, 'SELECT count(*) AS n FROM evento');

describe('validação do esquema (contrato 2.5)', () => {
  test('esquema válido passa, com os nomes sem espaços nas pontas; [] vale', () => {
    const e = valido({ formato: 1, nome: '  Obras  ', grupos: [{ id: 'obra', nome: ' Obra ', modo: 'agrupar', codigos: ['APOIO-OBRA'] }] });
    expect(e.nome).toBe('Obras');
    expect(e.grupos[0]!.nome).toBe('Obra');
    expect(valido(esquema('Vazio')).grupos).toEqual([]);
  });

  test('forma: formato, chaves a mais, modo, id do grupo e grupo sem códigos são recusados', () => {
    expect(motivoDe({ ...esquema('X'), formato: 2 })).not.toBeNull();
    expect(motivoDe({ ...esquema('X'), extra: 1 })).not.toBeNull();
    expect(motivoDe(esquema('X', [{ ...grupo('a', 'A', ['APOIO-OBRA']), extra: true } as never]))).not.toBeNull();
    expect(motivoDe(esquema('X', [grupo('a', 'A', ['APOIO-OBRA'], 'juntar' as never)]))).not.toBeNull();
    expect(motivoDe(esquema('X', [grupo('Maiúscula', 'A', ['APOIO-OBRA'])]))).not.toBeNull();
    expect(motivoDe(esquema('X', [grupo('a'.repeat(41), 'A', ['APOIO-OBRA'])]))).not.toBeNull();
    expect(motivoDe(esquema('X', [grupo('a'.repeat(40), 'A', ['APOIO-OBRA'])]))).toBeNull();
    expect(motivoDe(esquema('X', [grupo('a', 'A', [])]))).toMatch(/pelo menos um código/);
    expect(motivoDe('{"formato":1}')).not.toBeNull();
  });

  test('SEM nunca entra num grupo', () => {
    expect(motivoDe(esquema('X', [grupo('a', 'A', ['SEM'])]))).toMatch(/SEM/);
  });

  test('um código em dois grupos é recusado; ids de grupo repetidos também', () => {
    expect(motivoDe(esquema('X', [grupo('a', 'A', ['APOIO-OBRA']), grupo('b', 'B', ['CUSTO-OBRA', 'APOIO-OBRA'])]))).toMatch(/APOIO-OBRA/);
    expect(motivoDe(esquema('X', [grupo('a', 'A', ['APOIO-OBRA']), grupo('a', 'B', ['CUSTO-OBRA'])]))).not.toBeNull();
    expect(motivoDe(esquema('X', [grupo('a', 'A', ['APOIO-OBRA', 'APOIO-OBRA'])]))).toMatch(/APOIO-OBRA/);
  });

  test('nomes de grupo únicos no esquema, sem diferenciar maiúsculas nem acentos', () => {
    expect(motivoDe(esquema('X', [grupo('a', 'Conspiração', ['APOIO-OBRA']), grupo('b', 'CONSPIRACAO', ['CUSTO-OBRA'])]))).toMatch(/repetido/);
    expect(chaveNome('  Ação ')).toBe(chaveNome('acao'));
  });

  test('limites: nome de 1 a 80 grafemas depois do trim (não caracteres), até 60 grupos', () => {
    const polegar = '👍🏽'; // um grafema, quatro unidades de UTF-16
    expect(motivoDe(esquema(polegar.repeat(80)))).toBeNull();
    expect(motivoDe(esquema(polegar.repeat(81)))).toMatch(/80/);
    expect(motivoDe(esquema('   '))).not.toBeNull();
    expect(motivoDe(esquema('X', [grupo('a', 'é'.repeat(80), ['APOIO-OBRA'])]))).toBeNull();
    expect(motivoDe(esquema('X', [grupo('a', 'é'.repeat(81), ['APOIO-OBRA'])]))).toMatch(/80/);
    expect(motivoDe(esquema('X', [grupo('a', ' ', ['APOIO-OBRA'])]))).not.toBeNull();
    const muitos = (n: number) => Array.from({ length: n }, (_, i) => grupo(`g${i}`, `Grupo ${i}`, [`COD-${i}`]));
    expect(motivoDe(esquema('X', muitos(60)))).toBeNull();
    expect(motivoDe(esquema('X', muitos(61)))).toMatch(/60/);
  });

  test('conferência com o livro: código inexistente ou desativado e nome igual a uma supercategoria são recusados', () => {
    const { banco } = novoProjeto();
    const livro = lerLivro(banco);
    expect(conferirComLivro(OBRA, livro)).toBeNull();
    expect(conferirComLivro(esquema('X', [grupo('a', 'A', ['NAO-EXISTE'])]), livro)).toMatch(/NAO-EXISTE/);
    banco.exec("UPDATE codigo SET ativo = 0 WHERE id = 'CUSTO-ALUGUEL'");
    expect(conferirComLivro(OBRA, lerLivro(banco))).toMatch(/CUSTO-ALUGUEL/);
    // "Posição" é supercategoria do livro fictício: sem acento e em maiúsculas também colide
    expect(conferirComLivro(esquema('X', [grupo('a', 'POSICAO', ['APOIO-OBRA'])]), livro)).toMatch(/supercategoria/);
  });

  test('esquema velho (o livro mudou): códigos desativados saem, grupo vazio some, nome que colide ganha " (grupo)"', () => {
    const { banco } = novoProjeto();
    banco.exec("UPDATE codigo SET ativo = 0 WHERE id IN ('CUSTO-OBRA', 'CUSTO-ALUGUEL')");
    const velho = esquema('Velho', [grupo('obra', 'posição', ['APOIO-OBRA', 'NAO-EXISTE']), grupo('custo', 'Custos', ['CUSTO-OBRA', 'CUSTO-ALUGUEL'])]);
    const v = esquemaVigente(velho, lerLivro(banco));
    expect(v.esquema.grupos).toEqual([grupo('obra', 'posição (grupo)', ['APOIO-OBRA'])]);
    expect(v.tirados).toEqual({ codigos: ['NAO-EXISTE', 'CUSTO-OBRA', 'CUSTO-ALUGUEL'], grupos: ['custo'] });
  });
});

describe('salvar, listar e apagar (fora do registro)', () => {
  test('salvar cria e atualiza, com atualizado_em; listar devolve o conteúdo; nada entra no registro', () => {
    const { banco } = novoProjeto();
    const antes = eventos(banco);
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    expect(listarEsquemas(banco)).toEqual([{ id, nome: 'Obras e custos', atualizadoEm: AGORA, conteudo: OBRA }]);
    const linha = um<{ nome: string; modo: string; situacao: string; conteudo: string }>(banco, 'SELECT nome, modo, situacao, conteudo FROM esquema_agrupamento WHERE id = ?', id);
    expect(linha).toEqual({ nome: 'Obras e custos', modo: 'agrupar', situacao: 'rascunho', conteudo: JSON.stringify(OBRA) });
    const mudado = esquema('Obras', OBRA.grupos.slice(0, 1));
    expect(salvarEsquema(banco, { id, conteudo: mudado }, '2026-11-29T13:00:00.000Z')).toEqual({ id });
    expect(listarEsquemas(banco)).toEqual([{ id, nome: 'Obras', atualizadoEm: '2026-11-29T13:00:00.000Z', conteudo: mudado }]);
    expect(eventos(banco)).toBe(antes);
  });

  test('salvar recusa: id desconhecido, esquema inválido, código fora do livro, nome repetido (sem maiúsculas nem acentos)', () => {
    const { banco } = novoProjeto();
    expect(() => salvarEsquema(banco, { id: 999, conteudo: OBRA }, AGORA)).toThrow(ErroOperacao);
    expect(() => salvarEsquema(banco, { conteudo: { ...OBRA, formato: 2 } }, AGORA)).toThrow(ErroOperacao);
    expect(() => salvarEsquema(banco, { conteudo: esquema('X', [grupo('a', 'A', ['NAO-EXISTE'])]) }, AGORA)).toThrow(/NAO-EXISTE/);
    const { id } = salvarEsquema(banco, { conteudo: esquema('Conspiração') }, AGORA);
    expect(() => salvarEsquema(banco, { conteudo: esquema('conspiracao') }, AGORA)).toThrow(/Já existe um esquema salvo com esse nome/);
    // o próprio esquema pode ser salvo de novo com o mesmo nome
    expect(salvarEsquema(banco, { id, conteudo: esquema('CONSPIRAÇÃO') }, AGORA)).toEqual({ id });
    expect(listarEsquemas(banco)).toHaveLength(1);
  });

  test(`até ${MAXIMO_ESQUEMAS} esquemas salvos; o 51º é recusado, mas atualizar continua valendo`, () => {
    const { banco } = novoProjeto();
    for (let i = 1; i <= MAXIMO_ESQUEMAS; i++) salvarEsquema(banco, { conteudo: esquema(`Esquema ${i}`) }, AGORA);
    expect(() => salvarEsquema(banco, { conteudo: esquema('Mais um') }, AGORA)).toThrow(/50/);
    const primeiro = listarEsquemas(banco)[0]!;
    expect(salvarEsquema(banco, { id: primeiro.id, conteudo: esquema('Renomeado') }, AGORA)).toEqual({ id: primeiro.id });
    expect(listarEsquemas(banco)).toHaveLength(MAXIMO_ESQUEMAS);
  });

  test('apagar tira o esquema da lista; id desconhecido é recusado', () => {
    const { banco } = novoProjeto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    apagarEsquema(banco, id);
    expect(listarEsquemas(banco)).toEqual([]);
    expect(() => apagarEsquema(banco, id)).toThrow(ErroOperacao);
  });

  test('esquema salvo que ficou velho (o livro mudou) é lido como está', () => {
    const { banco } = novoProjeto();
    salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    banco.exec("UPDATE codigo SET ativo = 0 WHERE id = 'CUSTO-OBRA'");
    expect(listarEsquemas(banco)[0]!.conteudo).toEqual(OBRA);
  });

  test('salvar grava os códigos de cada grupo na ordem do livro (o livro fictício diz CUSTO-OBRA antes de CUSTO-ALUGUEL)', () => {
    const { banco } = novoProjeto();
    const fora = esquema('Fora de ordem', [grupo('custo', 'Custos', ['CUSTO-TRANSPORTE', 'CUSTO-ALUGUEL', 'CUSTO-OBRA']), grupo('obra', 'Obra', ['CRITICA-OBRA', 'APOIO-OBRA'])]);
    const { id } = salvarEsquema(banco, { conteudo: fora }, AGORA);
    const lido = listarEsquemas(banco).find((e) => e.id === id)!.conteudo;
    expect(lido.grupos.map((g) => g.codigos)).toEqual([['CUSTO-OBRA', 'CUSTO-ALUGUEL', 'CUSTO-TRANSPORTE'], ['APOIO-OBRA', 'CRITICA-OBRA']]);
    // substituir também grava na ordem do livro
    salvarEsquema(banco, { id, conteudo: esquema('Fora de ordem', [grupo('custo', 'Custos', ['CUSTO-ALUGUEL', 'CUSTO-OBRA'])]) }, AGORA);
    expect(listarEsquemas(banco).find((e) => e.id === id)!.conteudo.grupos[0]!.codigos).toEqual(['CUSTO-OBRA', 'CUSTO-ALUGUEL']);
  });

  test('um esquema salvo antes da regra da ordem (códigos fora da ordem do livro) é lido como está e ainda se aplica', async () => {
    const { banco } = novoProjeto();
    const velho = esquema('Velho', [grupo('custo', 'Custos', ['CUSTO-ALUGUEL', 'CUSTO-OBRA'])]);
    banco.prepare("INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES (?, 'agrupar', ?, 'rascunho', ?)").run('Velho', JSON.stringify(velho), AGORA);
    const [salvo] = listarEsquemas(banco);
    expect(salvo!.conteudo).toEqual(velho);
    const r = await ativarEsquema(banco, salvo!.id, contexto(), semBackup);
    expect(r.lote).toBeGreaterThan(0);
    expect(esquemaAtivo(banco)).toEqual(velho);
  });
});

describe('ativar (evento esquema.ativar)', () => {
  test('exige o modo administrador, antes de qualquer backup', async () => {
    const { banco } = novoProjeto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    let backups = 0;
    await expect(ativarEsquema(banco, id, contexto(false), async () => void backups++)).rejects.toThrow(ErroPermissao);
    await expect(ativarEsquema(banco, id, contexto(false), semBackup)).rejects.toThrow(MENSAGEM_ADMIN_ESQUEMA);
    expect(backups).toBe(0);
    expect(esquemaAtivo(banco)).toBeNull();
  });

  test('o backup antes-esquema vem antes do lote; backup que falha recusa e nada é gravado', async () => {
    const { banco } = novoProjeto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    const antes = eventos(banco);
    let eventosNoBackup = -1;
    const r = await ativarEsquema(banco, id, contexto(), async () => {
      eventosNoBackup = eventos(banco);
    });
    expect(eventosNoBackup).toBe(antes);
    expect(r.lote).toBeGreaterThan(0);
    expect(eventos(banco)).toBe(antes + 1);

    const { banco: b2 } = novoProjeto();
    const { id: id2 } = salvarEsquema(b2, { conteudo: OBRA }, AGORA);
    const antes2 = eventos(b2);
    await expect(
      ativarEsquema(b2, id2, contexto(), async () => {
        throw new Error('disco cheio');
      }),
    ).rejects.toThrow(ErroBackupEsquema);
    expect(eventos(b2)).toBe(antes2);
    expect(esquemaAtivo(b2)).toBeNull();
    expect(conta(b2, 'SELECT count(*) AS n FROM projeto_config')).toBe(0);
  });

  test('confere com o livro: código desativado depois de salvar recusa, sem backup', async () => {
    const { banco } = novoProjeto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    banco.exec("UPDATE codigo SET ativo = 0 WHERE id = 'CRITICA-OBRA'");
    let backups = 0;
    await expect(ativarEsquema(banco, id, contexto(), async () => void backups++)).rejects.toThrow(/CRITICA-OBRA/);
    await expect(ativarEsquema(banco, 12345, contexto(), async () => void backups++)).rejects.toThrow(ErroOperacao);
    expect(backups).toBe(0);
  });

  test('ativar grava o Esquema completo; Ctrl+Z volta a null com mudou esquema; Ctrl+Y volta o esquema (Review Focus 3)', async () => {
    const { banco } = novoProjeto();
    const pilha = new Pilha();
    const ctx = contexto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    const r = await ativarEsquema(banco, id, ctx, semBackup);
    expect(r.mudou).toEqual(['esquema']);
    expect(r.alvos).toEqual([]);
    pilha.registrar(r.lote, r.descricao, banco);
    expect(esquemaAtivo(banco)).toEqual(OBRA);
    const ev = um<{ tipo: string; classe: string; alvo: string; antes: string; depois: string }>(banco, 'SELECT tipo, classe, alvo, antes, depois FROM evento WHERE lote = ?', r.lote);
    expect(ev).toEqual({ tipo: 'esquema.ativar', classe: 'dados', alvo: 'projeto:esquema_ativo', antes: 'null', depois: JSON.stringify(OBRA) });
    // o valor guarda os bytes do evento, sem nova serialização
    expect(um<{ valor: string }>(banco, "SELECT valor FROM projeto_config WHERE chave = 'esquema_ativo'").valor).toBe(ev.depois);
    expect(um<{ desfazivel: number; autor: string }>(banco, 'SELECT desfazivel, autor FROM lote WHERE n = ?', r.lote)).toEqual({ desfazivel: 1, autor: ctx.autor });

    const d = pilha.desfazer(banco, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(d.mudou).toEqual(['esquema']);
    expect(esquemaAtivo(banco)).toBeNull();
    expect(conta(banco, 'SELECT count(*) AS n FROM projeto_config')).toBe(0);
    const f = pilha.refazer(banco, ctx);
    if ('recusado' in f) throw new Error(f.motivo);
    expect(f.mudou).toEqual(['esquema']);
    expect(esquemaAtivo(banco)).toEqual(OBRA);
    expect(cadeiaQuebrada(banco)).toBeNull();
  });

  test('trocar de esquema e desativar (null); o mesmo estado é pulado com aviso e sem backup', async () => {
    const { banco } = novoProjeto();
    const ctx = contexto();
    const a = salvarEsquema(banco, { conteudo: OBRA }, AGORA).id;
    const b = salvarEsquema(banco, { conteudo: esquema('Outro', [grupo('x', 'X', ['TELHADO'])]) }, AGORA).id;
    let backups = 0;
    const contar = async () => void backups++;
    const nulo = await ativarEsquema(banco, null, ctx, contar);
    expect(nulo.lote).toBe(0);
    expect(nulo.avisos).toHaveLength(1);
    expect(nulo.mudou).toEqual([]);
    await ativarEsquema(banco, a, ctx, contar);
    const igual = await ativarEsquema(banco, a, ctx, contar);
    expect(igual.lote).toBe(0);
    expect(igual.avisos).toHaveLength(1);
    const troca = await ativarEsquema(banco, b, ctx, contar);
    expect(um<{ antes: string }>(banco, 'SELECT antes FROM evento WHERE lote = ?', troca.lote).antes).toBe(JSON.stringify(OBRA));
    expect(esquemaAtivo(banco)?.nome).toBe('Outro');
    const fim = await ativarEsquema(banco, null, ctx, contar);
    expect(um<{ depois: string }>(banco, 'SELECT depois FROM evento WHERE lote = ?', fim.lote).depois).toBe('null');
    expect(esquemaAtivo(banco)).toBeNull();
    expect(backups).toBe(3);
  });

  test('apagar o esquema salvo não mexe no ativo (o ativo é uma cópia completa)', async () => {
    const { banco } = novoProjeto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    await ativarEsquema(banco, id, contexto(), semBackup);
    apagarEsquema(banco, id);
    expect(esquemaAtivo(banco)).toEqual(OBRA);
  });

  test('o desfazer compara cadeias: o mesmo JSON com outros bytes é conflito', async () => {
    const { banco } = novoProjeto();
    const pilha = new Pilha();
    const ctx = contexto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    const r = await ativarEsquema(banco, id, ctx, semBackup);
    pilha.registrar(r.lote, r.descricao, banco);
    banco.prepare("UPDATE projeto_config SET valor = ? WHERE chave = 'esquema_ativo'").run(JSON.stringify(OBRA, null, 1));
    const d = pilha.desfazer(banco, ctx);
    expect('recusado' in d).toBe(true);
  });

  test('restaurar um ponto de antes da ativação volta a null, com mudou esquema; reconstrução igual', async () => {
    const { pasta, banco } = novoProjeto();
    const ctx = contexto();
    criarPonto(banco, 'Antes do esquema', ctx);
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    await ativarEsquema(banco, id, ctx, semBackup);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
    const r = restaurarPonto(banco, 1, ctx);
    expect(r.mudou).toEqual(['esquema']);
    expect(esquemaAtivo(banco)).toBeNull();
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('a reconstrução vê um esquema ativo que não veio de evento', async () => {
    const { pasta, banco } = novoProjeto();
    const { id } = salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    await ativarEsquema(banco, id, contexto(), semBackup);
    banco.prepare("UPDATE projeto_config SET valor = ? WHERE chave = 'esquema_ativo'").run(JSON.stringify(esquema('Mexido')));
    const r = conferirReconstrucao(pasta, banco);
    expect(r.igual).toBe(false);
    expect(r.diferencas.join('\n')).toMatch(/projeto_config esquema_ativo/);
  });

  test('lote de dados comum não muda esquema nem atores: mudou vazio', () => {
    const { banco } = novoProjeto();
    const r = aplicarLote(banco, { descricao: 'estado', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }] }, contexto());
    expect(r.mudou).toEqual([]);
  });
});

describe('esquema proposto (contrato 2.7)', () => {
  const PROPOSTO = esquema('Proposta de teste', [
    grupo('obra', 'Obra', ['APOIO-OBRA', 'NAO-EXISTE']),
    grupo('vazio', 'Só fora do livro', ['FALTA-1', 'FALTA-2']),
    grupo('posicao', 'Posição', ['CRITICA-OBRA']),
    grupo('custo', 'Custo baixo', ['CUSTO-OBRA', 'DESATIVADO']),
  ]);

  test('criado uma vez: rascunho, lote do programa com esquema.propor e os ids tirados na descrição', () => {
    const { banco } = novoProjeto();
    banco.exec("UPDATE codigo SET ativo = 0 WHERE id = 'CUSTO-OBRA'");
    const antes = eventos(banco);
    const r = criarEsquemaProposto(banco, 'id-projeto-teste', PROPOSTO, AGORA);
    expect(r).toMatchObject({ criado: true });
    const salvos = listarEsquemas(banco);
    expect(salvos).toEqual([
      {
        id: expect.any(Number), nome: 'Proposta de teste', atualizadoEm: AGORA,
        conteudo: esquema('Proposta de teste', [grupo('obra', 'Obra', ['APOIO-OBRA']), grupo('posicao', 'Posição (grupo)', ['CRITICA-OBRA'])]),
      },
    ]);
    expect(eventos(banco)).toBe(antes + 1);
    const ev = um<{ lote: number; tipo: string; classe: string; alvo: string; antes: string; depois: string }>(
      banco, "SELECT lote, tipo, classe, alvo, antes, depois FROM evento WHERE tipo = 'esquema.propor'",
    );
    expect(ev).toMatchObject({ classe: 'registro', alvo: 'id-projeto-teste', antes: '{}', depois: JSON.stringify({ nome: 'Proposta de teste' }) });
    const lote = um<{ autor: string; descricao: string; desfazivel: number }>(banco, 'SELECT autor, descricao, desfazivel FROM lote WHERE n = ?', ev.lote);
    expect(lote.autor).toBe('programa');
    expect(lote.desfazivel).toBe(0);
    expect(lote.descricao).toBe(`${DESCRICAO_PROPOSTO} (códigos tirados por não estarem ativos no livro: NAO-EXISTE, FALTA-1, FALTA-2, CUSTO-OBRA, DESATIVADO; grupos tirados por ficarem vazios: vazio, custo)`);
    expect(cadeiaQuebrada(banco)).toBeNull();

    // só a existência do evento decide: apagado, não volta
    apagarEsquema(banco, salvos[0]!.id);
    expect(criarEsquemaProposto(banco, 'id-projeto-teste', PROPOSTO, AGORA)).toBeNull();
    expect(listarEsquemas(banco)).toEqual([]);
    expect(eventos(banco)).toBe(antes + 1);
  });

  test('sem nada tirado, a descrição é só a do contrato; outros esquemas salvos não impedem a criação', () => {
    const { banco } = novoProjeto();
    salvarEsquema(banco, { conteudo: OBRA }, AGORA);
    criarEsquemaProposto(banco, 'id-projeto-teste', esquema('Proposta limpa', [grupo('obra', 'Obra', ['APOIO-OBRA'])]), AGORA);
    expect(um<{ descricao: string }>(banco, "SELECT l.descricao FROM lote l JOIN evento e ON e.lote = l.n WHERE e.tipo = 'esquema.propor'").descricao).toBe(DESCRICAO_PROPOSTO);
    expect(listarEsquemas(banco).map((e) => e.nome)).toEqual(['Obras e custos', 'Proposta limpa']);
  });

  test('nome já usado por um esquema salvo: o proposto ganha um número', () => {
    const { banco } = novoProjeto();
    salvarEsquema(banco, { conteudo: esquema('proposta de TESTE') }, AGORA);
    criarEsquemaProposto(banco, 'id-projeto-teste', PROPOSTO, AGORA);
    expect(listarEsquemas(banco).map((e) => e.nome)).toEqual(['proposta de TESTE', 'Proposta de teste (2)']);
  });

  test('com 50 esquemas salvos o esquema não é criado, mas o evento é gravado', () => {
    const { banco } = novoProjeto();
    for (let i = 1; i <= MAXIMO_ESQUEMAS; i++) salvarEsquema(banco, { conteudo: esquema(`Esquema ${i}`) }, AGORA);
    const r = criarEsquemaProposto(banco, 'id-projeto-teste', PROPOSTO, AGORA);
    expect(r).toMatchObject({ criado: false });
    expect(listarEsquemas(banco)).toHaveLength(MAXIMO_ESQUEMAS);
    expect(conta(banco, "SELECT count(*) AS n FROM evento WHERE tipo = 'esquema.propor'")).toBe(1);
    expect(criarEsquemaProposto(banco, 'id-projeto-teste', PROPOSTO, AGORA)).toBeNull();
  });

  test('o esquema embutido sobre o livro fictício: só sobra o que existe; resultado com zero grupos também vale', () => {
    const { banco } = novoProjeto();
    criarEsquemaProposto(banco, 'id-projeto-teste', ESQUEMA_PROPOSTO, AGORA);
    const [p] = listarEsquemas(banco);
    expect(p!.nome).toBe(ESQUEMA_PROPOSTO.nome);
    for (const g of p!.conteudo.grupos) for (const c of g.codigos) expect(lerLivro(banco).some((l) => l.id === c && l.ativo)).toBe(true);

    const { banco: b2 } = novoProjeto();
    criarEsquemaProposto(b2, 'id-projeto-teste', esquema('Nada no livro', [grupo('a', 'A', ['FALTA'])]), AGORA);
    expect(listarEsquemas(b2)[0]!.conteudo.grupos).toEqual([]);
  });

  test('o proposto é gravado com os códigos de cada grupo na ordem do livro', () => {
    const { banco } = novoProjeto();
    criarEsquemaProposto(banco, 'id-projeto-teste', esquema('Proposta fora de ordem', [grupo('custo', 'Custos', ['CUSTO-TRANSPORTE', 'CUSTO-OBRA', 'CUSTO-ALUGUEL'])]), AGORA);
    expect(listarEsquemas(banco)[0]!.conteudo.grupos[0]!.codigos).toEqual(['CUSTO-OBRA', 'CUSTO-ALUGUEL', 'CUSTO-TRANSPORTE']);
  });

  test('o esquema embutido já está na ordem do livro real (ORDEM_CODIGOS; só ids)', () => {
    for (const g of ESQUEMA_PROPOSTO.grupos) {
      const posicoes = g.codigos.map((c) => ORDEM_CODIGOS.indexOf(c));
      expect(posicoes.every((p) => p >= 0)).toBe(true);
      expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));
    }
  });
});
