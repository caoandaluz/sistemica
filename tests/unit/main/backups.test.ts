import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { BackupInfo, MotivoBackup } from '../../../src/compartilhado/tipos';
import {
  classificarFalhaDoBanco, comTentativas, conferirCopia, copiarBancoFechado, criarBackup, ErroBackup, exportarBackup, guardarComoBackup, limparSobras, listarBackups,
  recuperarRestauracaoInterrompida, restaurarBackup, rotacionar, usarTrabalhadorBackup,
} from '../../../src/main/backup/backups';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import { abrirProjeto, fecharProjeto } from '../../../src/main/projeto/projetos';
import { contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

// Backups (contrato 3.5, v1.6): cópia conferida antes de ganhar nome, `.json` ao lado, espelho, rotação, sobras de
// queda e restauração com o projeto fechado. A conferência roda no trabalhador de verdade (thread à parte), carregado
// pelo tsx.

const AQUI = dirname(fileURLToPath(import.meta.url));
const exigir = createRequire(import.meta.url);
const base = mkdtempSync(join(tmpdir(), 'sis-backups-'));
let nPasta = 0;
const novaPasta = (prefixo: string) => join(base, `${prefixo}-${nPasta++}`);

beforeAll(() => {
  const boot = join(base, 'trabalhador.cjs');
  writeFileSync(
    boot,
    `require(${JSON.stringify(exigir.resolve('tsx/cjs'))});\nrequire(${JSON.stringify(join(AQUI, '../../../src/main/backup/trabalhador-backup.ts'))});\n`,
  );
  usarTrabalhadorBackup(boot);
});
afterAll(() => {
  usarTrabalhadorBackup(null);
  limparProjetos();
  rmSync(base, { recursive: true, force: true });
});

const sha = (arq: string) => createHash('sha256').update(readFileSync(arq)).digest('hex');
const ultimo = (b: Banco) => um<{ n: number }>(b, 'SELECT max(n) n FROM evento').n;
const dois = (n: number) => String(n).padStart(2, '0');
const carimbo = (d: Date) =>
  `${d.getFullYear()}${dois(d.getMonth() + 1)}${dois(d.getDate())}-${dois(d.getHours())}${dois(d.getMinutes())}${dois(d.getSeconds())}`;
const pastaBackups = (pasta: string) => join(pasta, 'backups');
const nomes = (pasta: string) => (existsSync(pasta) ? readdirSync(pasta).sort() : []);
const L = (id: string) => ({ video: 'L' as const, id });

function mudarEstado(b: Banco, id: string, valor: 'confiavel' | 'analisar' | 'nao_confiavel') {
  aplicarLote(b, { descricao: `estado ${id}`, operacoes: [{ tipo: 'estado.mudar', alvo: L(id), valor }] }, contexto());
}

/** Lê o banco de um arquivo sem a camada do app (só leitura): integridade e último evento. */
function lerArquivo(arq: string): { integro: string; evento: number } {
  const db = new DatabaseSync(arq, { readOnly: true });
  try {
    const integro = (db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
    const evento = (db.prepare('SELECT max(n) AS n FROM evento').get() as { n: number }).n;
    return { integro, evento };
  } finally {
    db.close();
  }
}

/**
 * Diário quente de verdade: com cache pequeno, uma transação grande grava páginas no banco antes do COMMIT; a cópia
 * do par (banco e diário) no meio dela é o que fica no disco quando o processo morre ali.
 */
function plantarDiarioQuente(pasta: string): { diario: Buffer; banco: Buffer } {
  const arq = join(pasta, 'projeto.sqlite');
  const db = new DatabaseSync(arq);
  const foto = join(pasta, '..', 'foto.sqlite');
  try {
    db.exec('PRAGMA journal_mode=DELETE; PRAGMA cache_size=2');
    db.exec('BEGIN');
    db.exec("UPDATE comentario SET texto = texto || ' (mudado no meio)'");
    db.exec("UPDATE aplicacao SET citacao = citacao || ' (mudado no meio)'");
    copyFileSync(arq, foto);
    copyFileSync(`${arq}-journal`, `${foto}-journal`);
    db.exec('ROLLBACK');
  } finally {
    db.close();
  }
  copyFileSync(foto, arq);
  copyFileSync(`${foto}-journal`, `${arq}-journal`);
  return { diario: readFileSync(`${arq}-journal`), banco: readFileSync(arq) };
}

/** Backup falso (cópia de um arquivo existente) com `.json`, para a rotação sem fazer dezenas de VACUUM. */
function semear(pasta: string, modelo: string, id: string, criadoEm: Date, protegido = false): void {
  mkdirSync(pasta, { recursive: true });
  copyFileSync(modelo, join(pasta, `${id}.sqlite`));
  const motivo = /-e\d+-([a-z-]+?)(?:-\d+)?$/.exec(id)![1] as MotivoBackup;
  const registro = { formato: 1, id, criadoEm: criadoEm.toISOString(), evento: 1, motivo, bytes: statSync(modelo).size, sha256: sha(modelo), protegido };
  writeFileSync(join(pasta, `${id}.json`), JSON.stringify(registro));
}

describe('rotacionar (pura)', () => {
  const info = (d: Date, motivo: MotivoBackup = 'periodico', protegido = false): BackupInfo => ({
    id: `${carimbo(d)}-e1-${motivo}`, criadoEm: d.toISOString(), evento: 1, motivo, bytes: 1, protegido,
  });

  test('45 backups de hora em hora em 3 dias: ficam os 20 mais recentes e o mais recente de cada dia', () => {
    // 10/11 10:00 até 12/11 06:00 (hora local): 14 no dia 10, 24 no dia 11, 7 no dia 12
    const lista = Array.from({ length: 45 }, (_, i) => info(new Date(2026, 10, 10, 10 + i)));
    const embaralhada = [...lista].sort((a, b) => (a.id.split('').reverse().join('') < b.id.split('').reverse().join('') ? -1 : 1));
    const apagar = rotacionar(embaralhada, new Date(2026, 10, 12, 6, 30));
    const ficam = lista.filter((b) => !apagar.includes(b.id)).map((b) => b.id);
    // os 20 mais recentes (11/11 11:00 em diante) e o último do dia 10 (23:00); o último do dia 11 já está nos 20
    expect(ficam).toEqual([lista[13]!.id, ...lista.slice(25).map((b) => b.id)]);
    expect(apagar).toHaveLength(24);
    expect(new Set(apagar).size).toBe(24);
  });

  test('protegido (pelo .json ou pelo nome) nunca sai, nem de 60 dias atrás; nome fora da regex nunca é devolvido', () => {
    const agora = new Date(2026, 10, 28, 12, 0);
    const recentes = Array.from({ length: 30 }, (_, i) => info(new Date(2026, 10, 28, 11, 59 - i)));
    const velhoProtegido = info(new Date(2026, 8, 29, 9, 0), 'manual', true);
    const velhoAntes = info(new Date(2026, 8, 28, 9, 0), 'antes-restauracao', false); // protegido pelo nome
    const velhoDanificado = { ...info(new Date(2026, 8, 27, 9, 0), 'danificado', false), evento: 0 };
    const velhoComum = info(new Date(2026, 8, 26, 9, 0), 'periodico');
    const foraDaRegex = { ...info(new Date(2026, 8, 25, 9, 0)), id: 'qualquer-coisa' };
    const apagar = rotacionar([...recentes, velhoProtegido, velhoAntes, velhoDanificado, velhoComum, foraDaRegex], agora);
    expect(apagar).not.toContain(velhoProtegido.id);
    expect(apagar).not.toContain(velhoAntes.id);
    expect(apagar).not.toContain(velhoDanificado.id);
    expect(apagar).not.toContain('qualquer-coisa');
    expect(apagar).toContain(velhoComum.id);
    // o manual é protegido pelo nome, mesmo com um .json antigo que diz protegido: false
    const velhoManual = info(new Date(2026, 8, 24, 9, 0), 'manual', false);
    expect(rotacionar([...recentes, velhoManual], agora)).not.toContain(velhoManual.id);
    // dos 30 recentes (todos do mesmo dia), ficam os 20 mais novos
    expect(apagar.filter((id) => recentes.some((r) => r.id === id))).toEqual(recentes.slice(20).map((r) => r.id));
  });

  test('nunca devolve o id mais recente (listas sorteadas, inclusive todas velhas)', () => {
    let semente = 7;
    const sorteio = () => (semente = (semente * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let rodada = 0; rodada < 50; rodada++) {
      const n = 1 + Math.floor(sorteio() * 60);
      const lista = Array.from({ length: n }, () => info(new Date(2026, 6, 1 + Math.floor(sorteio() * 120), Math.floor(sorteio() * 24), Math.floor(sorteio() * 60))));
      const unicos = [...new Map(lista.map((b) => [b.id, b])).values()];
      const maisRecente = unicos.reduce((a, b) => (Date.parse(a.criadoEm) >= Date.parse(b.criadoEm) ? a : b));
      const apagar = rotacionar(unicos, new Date(2026, 11, 1));
      expect(apagar).not.toContain(maisRecente.id);
      expect(unicos.length - apagar.length).toBeGreaterThanOrEqual(Math.min(20, unicos.length));
    }
    expect(rotacionar([], new Date())).toEqual([]);
  });
});

describe('criarBackup e listarBackups', () => {
  test('arquivo e .json: evento = último n, sha256 do arquivo, integrity_check ok na cópia, sem .parcial', async () => {
    const { pasta, banco } = novoProjeto();
    mudarEstado(banco, 'C0001', 'confiavel');
    const agora = new Date(2026, 10, 28, 14, 5, 9, 123);
    const { info, avisoEspelho } = await criarBackup(banco, pasta, 'manual', { agora });
    expect(avisoEspelho).toBeUndefined();
    const id = `20261128-140509-e${ultimo(banco)}-manual`;
    expect(info).toEqual({ id, criadoEm: agora.toISOString(), evento: ultimo(banco), motivo: 'manual', bytes: expect.any(Number), protegido: true }); // manual é protegido
    const arq = join(pastaBackups(pasta), `${id}.sqlite`);
    expect(info.bytes).toBe(statSync(arq).size);
    const json = JSON.parse(readFileSync(join(pastaBackups(pasta), `${id}.json`), 'utf8')) as Record<string, unknown>;
    expect(json).toEqual({ formato: 1, ...info, sha256: sha(arq) });
    expect(lerArquivo(arq)).toEqual({ integro: 'ok', evento: ultimo(banco) });
    expect(nomes(pastaBackups(pasta))).toEqual([`${id}.json`, `${id}.sqlite`]);
    expect(listarBackups(pasta)).toEqual([info]);
  });

  test('lote gravado enquanto o backup está em andamento: o evento do nome e do .json é o último evento que está na cópia', async () => {
    const { pasta, banco } = novoProjeto();
    try {
      const antes = ultimo(banco);
      const backup = criarBackup(banco, pasta, 'manual');
      // um lote que chega pelo IPC na primeira espera do backup (o principal é uma thread só)
      mudarEstado(banco, 'C0001', 'confiavel');
      const { info } = await backup;
      expect(ultimo(banco)).toBe(antes + 1);
      const copia = lerArquivo(join(pastaBackups(pasta), `${info.id}.sqlite`));
      expect(info.evento).toBe(copia.evento);
      expect(info.id).toMatch(new RegExp(`-e${copia.evento}-manual(-\\d+)?$`));
      expect(info.evento).toBe(antes); // a cópia sai antes de qualquer espera
    } finally {
      banco.fechar();
    }
  });

  test('dois backups no mesmo segundo recebem ids distintos; a lista vem do mais recente para o mais antigo', async () => {
    const { pasta, banco } = novoProjeto();
    const agora = new Date(2026, 10, 28, 9, 0, 0);
    const a = await criarBackup(banco, pasta, 'manual', { agora });
    const b = await criarBackup(banco, pasta, 'manual', { agora });
    const c = await criarBackup(banco, pasta, 'periodico', { agora: new Date(2026, 10, 28, 8, 59, 59) });
    expect(a.info.id).toBe(`20261128-090000-e${ultimo(banco)}-manual`);
    expect(b.info.id).toBe(`${a.info.id}-2`);
    expect(listarBackups(pasta).map((x) => x.id)).toEqual([b.info.id, a.info.id, c.info.id]);
  });

  test('antes-importacao e antes-esquema não são protegidos; antes-restauracao é', async () => {
    const { pasta, banco } = novoProjeto();
    expect((await criarBackup(banco, pasta, 'antes-importacao')).info.protegido).toBe(false);
    expect((await criarBackup(banco, pasta, 'antes-restauracao')).info.protegido).toBe(true);
  });

  test('pasta de cópias gravável: o espelho tem o .sqlite e o .json iguais aos do projeto', async () => {
    const { pasta, banco } = novoProjeto();
    const copias = novaPasta('copias');
    mkdirSync(copias, { recursive: true });
    const { info, avisoEspelho } = await criarBackup(banco, pasta, 'abertura', { pastaCopias: copias, idProjeto: 'projeto-de-teste' });
    expect(avisoEspelho).toBeUndefined();
    const espelho = join(copias, 'projeto-de-teste');
    expect(nomes(espelho)).toEqual([`${info.id}.json`, `${info.id}.sqlite`]);
    expect(sha(join(espelho, `${info.id}.sqlite`))).toBe(sha(join(pastaBackups(pasta), `${info.id}.sqlite`)));
    expect(readFileSync(join(espelho, `${info.id}.json`), 'utf8')).toBe(readFileSync(join(pastaBackups(pasta), `${info.id}.json`), 'utf8'));
  });

  test('pasta de cópias inexistente: o backup vale, o aviso vem preenchido e a pasta não é criada', async () => {
    const { pasta, banco } = novoProjeto();
    const copias = novaPasta('copias-sumiu');
    const { info, avisoEspelho } = await criarBackup(banco, pasta, 'periodico', { pastaCopias: copias, idProjeto: 'projeto-de-teste' });
    expect(avisoEspelho).toEqual(expect.any(String));
    expect(avisoEspelho!.length).toBeGreaterThan(10);
    expect(existsSync(copias)).toBe(false);
    expect(listarBackups(pasta)).toEqual([info]);
  });

  test('espaço insuficiente (Review Focus 3): ErroBackup espaco, nenhum backup antigo some, nada novo nem .parcial', async () => {
    const { pasta, banco } = novoProjeto();
    await criarBackup(banco, pasta, 'abertura', { agora: new Date(2026, 10, 1, 9) });
    await criarBackup(banco, pasta, 'manual', { agora: new Date(2026, 10, 1, 10) });
    const antes = nomes(pastaBackups(pasta));
    const listaAntes = listarBackups(pasta);
    mudarEstado(banco, 'C0002', 'analisar');
    const pedido = (livre: number) => criarBackup(banco, pasta, 'periodico', { espacoLivre: () => livre });
    const e = await pedido(0).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroBackup);
    expect((e as ErroBackup).codigo).toBe('espaco');
    expect((e as ErroBackup).message).toMatch(/espaço/i);
    // um byte a menos que o dobro do banco ainda é pouco
    const tamanho = (banco.pragma('page_count') as number) * (banco.pragma('page_size') as number);
    await expect(pedido(2 * tamanho - 1)).rejects.toMatchObject({ codigo: 'espaco' });
    expect(nomes(pastaBackups(pasta))).toEqual(antes);
    expect(listarBackups(pasta)).toEqual(listaAntes);
    // com o dobro, passa
    await expect(pedido(2 * tamanho)).resolves.toMatchObject({ info: { motivo: 'periodico' } });
  });

  test('cópia que não passa na conferência: ErroBackup conferencia, sem arquivo novo nem .parcial, nada apagado', async () => {
    const { pasta, banco } = novoProjeto();
    await criarBackup(banco, pasta, 'abertura');
    const antes = nomes(pastaBackups(pasta));
    const falso = join(base, 'nao-integro.cjs');
    writeFileSync(
      falso,
      "const { parentPort } = require('node:worker_threads'); parentPort.postMessage({ tipo: 'comecou' }); parentPort.postMessage({ tipo: 'ok', resultado: { integro: false, sha256: '', bytes: 0, evento: null } });",
    );
    const verdadeiro = join(base, 'trabalhador.cjs');
    usarTrabalhadorBackup(falso);
    try {
      await expect(criarBackup(banco, pasta, 'manual')).rejects.toMatchObject({ name: 'ErroBackup', codigo: 'conferencia' });
    } finally {
      usarTrabalhadorBackup(verdadeiro);
    }
    expect(nomes(pastaBackups(pasta))).toEqual(antes);
  });

  test('rotação depois do backup conferido, no projeto e no espelho: só nomes da regex, protegidos ficam', async () => {
    const { pasta, banco } = novoProjeto();
    const copias = novaPasta('copias-rot');
    const espelho = join(copias, 'projeto-rot');
    const primeiro = await criarBackup(banco, pasta, 'abertura', { agora: new Date(2026, 10, 20, 8) });
    const modelo = join(pastaBackups(pasta), `${primeiro.info.id}.sqlite`);
    // 25 backups de hora em hora no dia 25, um protegido de 60 dias atrás, um antes-restauracao velho e um nome estranho
    const semeados: string[] = [];
    for (const destino of [pastaBackups(pasta), espelho]) {
      for (let i = 0; i < 25; i++) {
        const d = new Date(2026, 10, 25, i % 24, i >= 24 ? 30 : 0);
        semear(destino, modelo, `${carimbo(d)}-e1-periodico`, d);
        if (destino === espelho) continue;
        semeados.push(`${carimbo(d)}-e1-periodico`);
      }
      semear(destino, modelo, '20260929-100000-e1-manual', new Date(2026, 8, 29, 10), true);
      semear(destino, modelo, '20260901-100000-e1-antes-restauracao', new Date(2026, 8, 1, 10), false);
      copyFileSync(modelo, join(destino, 'meu-backup.sqlite'));
    }
    const agora = new Date(2026, 10, 26, 9);
    const { info } = await criarBackup(banco, pasta, 'periodico', { agora, pastaCopias: copias, idProjeto: 'projeto-rot' });
    for (const destino of [pastaBackups(pasta), espelho]) {
      const ids = nomes(destino).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5));
      // ficam: o novo, os 19 mais recentes do dia 25 (20 no total), o mais recente do dia 20 (o primeiro, só no projeto),
      // o protegido e o antes-restauracao
      expect(ids).toContain(info.id);
      expect(ids).toContain('20260929-100000-e1-manual');
      expect(ids).toContain('20260901-100000-e1-antes-restauracao');
      if (destino !== espelho) expect(ids).toContain(primeiro.info.id);
      expect(ids.filter((id) => id.startsWith('20261125-'))).toHaveLength(19);
      expect(existsSync(join(destino, 'meu-backup.sqlite'))).toBe(true);
      // nenhum .sqlite apagado sem o .json, nem o contrário (fora o nome estranho)
      const sqlites = nomes(destino).filter((n) => n.endsWith('.sqlite') && n !== 'meu-backup.sqlite').map((n) => n.slice(0, -7));
      expect(sqlites).toEqual(ids);
    }
    // saem os 6 mais antigos do dia 25: 00:00 a 04:00 e o das 00:30
    expect(semeados.filter((id) => !existsSync(join(pastaBackups(pasta), `${id}.json`)))).toEqual([...semeados.slice(0, 5), semeados[24]]);
  });

  test('listarBackups ignora .json fora do esquema, com id diferente do nome, sem o .sqlite e com motivo que não bate', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual', { agora: new Date(2026, 10, 2, 10) });
    const pb = pastaBackups(pasta);
    const json = readFileSync(join(pb, `${info.id}.json`), 'utf8');
    const registro = JSON.parse(json) as Record<string, unknown>;
    const copiar = (id: string, mudar: Record<string, unknown>, comSqlite = true) => {
      if (comSqlite) copyFileSync(join(pb, `${info.id}.sqlite`), join(pb, `${id}.sqlite`));
      writeFileSync(join(pb, `${id}.json`), JSON.stringify({ ...registro, id, ...mudar }));
    };
    copiar('20261102-100001-e1-manual', { id: '20261102-100009-e1-manual' }); // id diferente do nome
    copiar('20261102-100002-e1-manual', { extra: true }); // fora do esquema (strict)
    copiar('20261102-100003-e1-manual', { sha256: 'xyz' }); // sha fora do formato
    copiar('20261102-100004-e1-manual', {}, false); // sem o .sqlite
    copiar('20261102-100005-e1-manual', { motivo: 'abertura' }); // motivo diferente do nome
    writeFileSync(join(pb, '20261102-100006-e1-manual.json'), '{ quebrado');
    copyFileSync(join(pb, `${info.id}.sqlite`), join(pb, '20261102-100006-e1-manual.sqlite'));
    copiar('20261102-100007-e1-antes-restauracao', { motivo: 'antes-restauracao', protegido: false }); // protegido pelo nome
    const lista = listarBackups(pasta);
    expect(lista.map((b) => b.id)).toEqual(['20261102-100007-e1-antes-restauracao', info.id]);
    expect(lista[0]!.protegido).toBe(true);
    expect(listarBackups(novaPasta('sem-backups'))).toEqual([]);
  });

  test('conferência numa thread à parte: usa o resultado do trabalhador; sem trabalhador, confere no processo; queda no meio falha', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    const arq = join(pastaBackups(pasta), `${info.id}.sqlite`);
    const verdadeiro = join(base, 'trabalhador.cjs');
    try {
      await expect(conferirCopia(arq)).resolves.toEqual({ integro: true, sha256: sha(arq), bytes: info.bytes, evento: info.evento });
      const marcado = join(base, 'marcado.cjs');
      writeFileSync(
        marcado,
        "const { parentPort, workerData } = require('node:worker_threads'); parentPort.postMessage({ tipo: 'comecou' }); parentPort.postMessage({ tipo: 'ok', resultado: { integro: true, sha256: 'f'.repeat(64), bytes: workerData.caminho.length, evento: 42 } });",
      );
      usarTrabalhadorBackup(marcado);
      await expect(conferirCopia(arq)).resolves.toEqual({ integro: true, sha256: 'f'.repeat(64), bytes: arq.length, evento: 42 });
      usarTrabalhadorBackup(join(base, 'nao-existe.cjs'));
      await expect(conferirCopia(arq)).resolves.toEqual({ integro: true, sha256: sha(arq), bytes: info.bytes, evento: info.evento });
      usarTrabalhadorBackup(null);
      await expect(conferirCopia(arq)).resolves.toEqual({ integro: true, sha256: sha(arq), bytes: info.bytes, evento: info.evento });
      const cai = join(base, 'cai.cjs');
      writeFileSync(cai, "const { parentPort } = require('node:worker_threads'); parentPort.postMessage({ tipo: 'comecou' }); setTimeout(() => process.exit(3), 20);");
      usarTrabalhadorBackup(cai);
      await expect(conferirCopia(arq)).rejects.toMatchObject({ name: 'ErroBackup', codigo: 'conferencia' });
      // arquivo que não é banco: não íntegro, sem exceção
      const lixo = join(base, 'lixo.sqlite');
      writeFileSync(lixo, 'isto não é um banco do SQLite, só texto comprido o bastante para parecer um arquivo');
      usarTrabalhadorBackup(verdadeiro);
      await expect(conferirCopia(lixo)).resolves.toMatchObject({ integro: false });
    } finally {
      usarTrabalhadorBackup(verdadeiro);
    }
  });

  test('exportarBackup copia o arquivo conferido; id desconhecido é recusado', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    const destino = join(novaPasta('exportado'), 'copia.sqlite');
    mkdirSync(dirname(destino), { recursive: true });
    await exportarBackup(pasta, info.id, destino);
    expect(sha(destino)).toBe(sha(join(pastaBackups(pasta), `${info.id}.sqlite`)));
    expect(nomes(dirname(destino))).toEqual(['copia.sqlite']);
    await expect(exportarBackup(pasta, '20990101-000000-e1-manual', destino)).rejects.toThrow(ErroBackup);
    await expect(exportarBackup(pasta, '../projeto', destino)).rejects.toThrow(ErroBackup);
  });

  test('exportarBackup grava por .parcial: a cópia que falha no meio deixa intacto o arquivo anterior com o mesmo nome e não deixa .parcial', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    const destino = join(novaPasta('exportado-falha'), `${info.id}.sqlite`);
    mkdirSync(dirname(destino), { recursive: true });
    const anterior = Buffer.from('exportação anterior, que tem de ficar como está');
    writeFileSync(destino, anterior);
    let copiouPara = '';
    const copiar = async (de: string, para: string) => {
      copiouPara = para;
      // metade do arquivo gravada, e o pen drive sai
      writeFileSync(para, readFileSync(de).subarray(0, 4096));
      throw Object.assign(new Error('ENOSPC: simulado'), { code: 'ENOSPC' });
    };
    await expect(exportarBackup(pasta, info.id, destino, { copiar })).rejects.toMatchObject({ name: 'ErroBackup', message: 'Não foi possível exportar o backup.' });
    expect(copiouPara).toBe(`${destino}.parcial`); // a cópia nunca escreve no destino
    expect(readFileSync(destino).equals(anterior)).toBe(true);
    expect(nomes(dirname(destino))).toEqual([`${info.id}.sqlite`]);
  });

  test('exportarBackup substitui o arquivo anterior com o mesmo nome quando a cópia termina', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    const destino = join(novaPasta('exportado-substitui'), `${info.id}.sqlite`);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, 'velho');
    await exportarBackup(pasta, info.id, destino);
    expect(sha(destino)).toBe(sha(join(pastaBackups(pasta), `${info.id}.sqlite`)));
    expect(lerArquivo(destino).integro).toBe('ok');
    expect(nomes(dirname(destino))).toEqual([`${info.id}.sqlite`]);
  });

  test('exportarBackup recusa a cópia danificado (ela só vale com o diário ao lado)', async () => {
    const { pasta, banco } = novoProjeto();
    banco.fechar();
    const danificado = await copiarBancoFechado(pasta, 'danificado');
    expect(danificado).toMatchObject({ motivo: 'danificado', evento: 0, protegido: true });
    const destino = join(novaPasta('exportado-danificado'), 'copia.sqlite');
    mkdirSync(dirname(destino), { recursive: true });
    let e: unknown;
    try {
      await exportarBackup(pasta, danificado.id, destino);
    } catch (x) {
      e = x;
    }
    expect(e).toBeInstanceOf(ErroBackup);
    expect(e).toMatchObject({ codigo: 'invalido', message: 'Esta cópia guarda um banco danificado e não pode ser exportada.' });
    expect(nomes(dirname(destino))).toEqual([]);
  });

  test('a rotação nunca apaga o backup que acabou de ser criado, mesmo com o relógio voltado', async () => {
    const { pasta, banco } = novoProjeto();
    const primeiro = await criarBackup(banco, pasta, 'abertura', { agora: new Date(2026, 10, 25, 23, 0) });
    const modelo = join(pastaBackups(pasta), `${primeiro.info.id}.sqlite`);
    for (let i = 0; i < 25; i++) {
      const d = new Date(2026, 10, 25, 22, 59 - i);
      semear(pastaBackups(pasta), modelo, `${carimbo(d)}-e1-periodico`, d);
    }
    // o relógio voltou: o novo parece o mais antigo do dia, fora dos 20 mais recentes
    const agora = new Date(2026, 10, 25, 8, 0);
    const pelaData = rotacionar([...listarBackups(pasta), { id: `${carimbo(agora)}-e1-periodico`, criadoEm: agora.toISOString(), evento: 1, motivo: 'periodico', bytes: 1, protegido: false }], agora);
    expect(pelaData).toContain(`${carimbo(agora)}-e1-periodico`);
    const { info } = await criarBackup(banco, pasta, 'periodico', { agora });
    expect(info.id).toBe(`${carimbo(agora)}-e1-periodico`);
    expect(existsSync(join(pastaBackups(pasta), `${info.id}.sqlite`))).toBe(true);
    expect(listarBackups(pasta).map((b) => b.id)).toContain(info.id);
  });
});

describe('backup manual protegido', () => {
  test('um manual velho, com .json de antes (protegido: false), sobrevive à rotação de uma pasta cheia', async () => {
    const { pasta, banco } = novoProjeto();
    const primeiro = await criarBackup(banco, pasta, 'abertura', { agora: new Date(2026, 9, 1, 9, 0) });
    const modelo = join(pastaBackups(pasta), `${primeiro.info.id}.sqlite`);
    const manualVelho = `${carimbo(new Date(2026, 8, 1, 9, 0))}-e1-manual`;
    semear(pastaBackups(pasta), modelo, manualVelho, new Date(2026, 8, 1, 9, 0), false);
    for (let i = 0; i < 25; i++) {
      const d = new Date(2026, 10, 25, 22, 59 - i);
      semear(pastaBackups(pasta), modelo, `${carimbo(d)}-e1-periodico`, d);
    }
    await criarBackup(banco, pasta, 'periodico', { agora: new Date(2026, 10, 25, 23, 30) });
    const ids = listarBackups(pasta).map((b) => b.id);
    expect(ids).toContain(manualVelho);
    expect(existsSync(join(pastaBackups(pasta), `${manualVelho}.sqlite`))).toBe(true);
    expect(listarBackups(pasta).find((b) => b.id === manualVelho)).toMatchObject({ protegido: true });
    expect(ids).not.toContain(primeiro.info.id); // o de abertura de 1/10, comum, saiu na mesma rotação
  });
});

describe('guardarComoBackup (reconstrucao, contrato 3.5, v1.9)', () => {
  /** Um banco num arquivo à parte (como o banco montado pela reconstrução) e o SHA-256 dele. */
  function arquivoMontado(banco: Banco): { arquivo: string; sha256: string } {
    const p = novaPasta('montado');
    mkdirSync(p, { recursive: true });
    const arquivo = join(p, 'reconstruido.sqlite');
    copiaInstantanea(banco, arquivo);
    return { arquivo, sha256: sha(arquivo) };
  }

  test('cópia conferida com o .json, protegida, igual byte a byte ao arquivo; aparece na lista e restaura', async () => {
    const { pasta, banco } = novoProjeto();
    mudarEstado(banco, 'C0003', 'analisar');
    const evento = ultimo(banco);
    const m = arquivoMontado(banco);
    const info = await guardarComoBackup(pasta, m.arquivo, 'reconstrucao', evento, { sha256: m.sha256, agora: new Date(2026, 10, 30, 10) });
    expect(info).toMatchObject({ id: `${carimbo(new Date(2026, 10, 30, 10))}-e${evento}-reconstrucao`, motivo: 'reconstrucao', evento, protegido: true });
    expect(sha(join(pastaBackups(pasta), `${info.id}.sqlite`))).toBe(m.sha256);
    expect(JSON.parse(readFileSync(join(pastaBackups(pasta), `${info.id}.json`), 'utf8'))).toMatchObject({ sha256: m.sha256, protegido: true });
    expect(listarBackups(pasta).map((b) => b.id)).toEqual([info.id]);
    expect(nomes(pastaBackups(pasta)).filter((n) => n.endsWith('.parcial'))).toEqual([]);
    banco.fechar();
    await restaurarBackup(pasta, info.id, 'Pesquisador Teste');
    expect(sha(join(pasta, 'projeto.sqlite'))).toBe(m.sha256);
  });

  test('protegido pelo nome: a rotação nunca o apaga, mesmo com .json protegido: false', () => {
    const info = (d: Date, motivo: MotivoBackup, protegido = false): BackupInfo => ({
      id: `${carimbo(d)}-e1-${motivo}`, criadoEm: d.toISOString(), evento: 1, motivo, bytes: 1, protegido,
    });
    const velho = info(new Date(2026, 8, 1, 9, 0), 'reconstrucao', false);
    const comuns = Array.from({ length: 30 }, (_, i) => info(new Date(2026, 10, 25, 22, 59 - i), 'periodico'));
    expect(rotacionar([...comuns, velho], new Date(2026, 10, 30))).not.toContain(velho.id);
  });

  test('SHA-256 diferente do esperado, evento diferente ou arquivo que não é banco: ErroBackup conferencia, nada fica em backups/', async () => {
    const { pasta, banco } = novoProjeto();
    const m = arquivoMontado(banco);
    const evento = ultimo(banco);
    await expect(guardarComoBackup(pasta, m.arquivo, 'reconstrucao', evento, { sha256: 'f'.repeat(64) })).rejects.toMatchObject({ codigo: 'conferencia' });
    await expect(guardarComoBackup(pasta, m.arquivo, 'reconstrucao', evento + 1, { sha256: m.sha256 })).rejects.toMatchObject({ codigo: 'conferencia' });
    const lixo = join(novaPasta('lixo'), 'lixo.sqlite');
    mkdirSync(dirname(lixo), { recursive: true });
    writeFileSync(lixo, 'isto não é um banco');
    await expect(guardarComoBackup(pasta, lixo, 'reconstrucao', evento)).rejects.toMatchObject({ codigo: 'conferencia' });
    expect(nomes(pastaBackups(pasta))).toEqual([]);
  });

  test('espaço insuficiente: ErroBackup espaco, nada gravado', async () => {
    const { pasta, banco } = novoProjeto();
    const m = arquivoMontado(banco);
    await expect(guardarComoBackup(pasta, m.arquivo, 'reconstrucao', ultimo(banco), { espacoLivre: () => 10 })).rejects.toMatchObject({ codigo: 'espaco' });
    expect(nomes(pastaBackups(pasta))).toEqual([]);
  });
});

describe('restaurarBackup (projeto fechado)', () => {
  const linhasDoRegistro = (pasta: string) => readFileSync(join(pasta, 'diario', 'restauracoes.log'), 'utf8').split('\n').filter(Boolean);

  test('volta ao evento do backup, guarda o antes-restauracao protegido com o lote novo e registra uma linha sem texto', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual', { agora: new Date(2026, 10, 28, 10) });
    const estadoAntes = um<{ estado: string }>(banco, "SELECT estado FROM comentario_estado WHERE video = 'L' AND id = 'C0003'").estado;
    mudarEstado(banco, 'C0003', 'nao_confiavel');
    const eventoDepois = ultimo(banco);
    expect(eventoDepois).toBeGreaterThan(info.evento);
    const textos = (banco.prepare('SELECT texto FROM comentario').all() as { texto: string }[]).map((r) => r.texto).filter((t) => t.length >= 12);
    banco.fechar();

    const { antes } = await restaurarBackup(pasta, info.id, 'Pesquisador\tTeste');
    expect(antes).toMatchObject({ motivo: 'antes-restauracao', evento: eventoDepois, protegido: true });
    expect(listarBackups(pasta).map((b) => b.id)).toContain(antes!.id);
    expect(lerArquivo(join(pastaBackups(pasta), `${antes!.id}.sqlite`))).toEqual({ integro: 'ok', evento: eventoDepois });

    const b = abrirBanco(join(pasta, 'projeto.sqlite'));
    try {
      expect(ultimo(b)).toBe(info.evento);
      expect(um<{ estado: string }>(b, "SELECT estado FROM comentario_estado WHERE video = 'L' AND id = 'C0003'").estado).toBe(estadoAntes);
      expect(b.pragma('quick_check')).toBe('ok');
    } finally {
      b.fechar();
    }
    const linhas = linhasDoRegistro(pasta);
    expect(linhas).toHaveLength(1);
    const [quando, autor, idBackup, idAntes, ...resto] = linhas[0]!.split('\t');
    expect(Date.parse(quando!)).not.toBeNaN();
    expect(quando).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect([autor, idBackup, idAntes, resto]).toEqual(['Pesquisador Teste', info.id, antes!.id, []]);
    for (const t of textos) expect(linhas[0]).not.toContain(t);
    expect(existsSync(join(pasta, 'projeto.sqlite.restaurando'))).toBe(false);
    expect(nomes(pastaBackups(pasta)).filter((n) => n.endsWith('.parcial'))).toEqual([]);
  });

  test('backup com SHA-256 adulterado é recusado sem tocar projeto.sqlite nem criar cópia', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    mudarEstado(banco, 'C0004', 'confiavel');
    banco.fechar();
    const jsonArq = join(pastaBackups(pasta), `${info.id}.json`);
    const registro = JSON.parse(readFileSync(jsonArq, 'utf8')) as { sha256: string };
    writeFileSync(jsonArq, JSON.stringify({ ...registro, sha256: registro.sha256.replace(/^./, (c) => (c === '0' ? '1' : '0')) }));
    const shaBanco = sha(join(pasta, 'projeto.sqlite'));
    const antes = nomes(pastaBackups(pasta));
    await expect(restaurarBackup(pasta, info.id, 'Pesquisador Teste')).rejects.toMatchObject({ name: 'ErroBackup', codigo: 'conferencia' });
    expect(sha(join(pasta, 'projeto.sqlite'))).toBe(shaBanco);
    expect(nomes(pastaBackups(pasta))).toEqual(antes);
    expect(nomes(pasta)).not.toContain('projeto.sqlite.restaurando');
    expect(existsSync(join(pasta, 'diario', 'restauracoes.log'))).toBe(false);
  });

  test('backup do arquivo mudado depois do .json também é recusado; id desconhecido ou danificado não é restaurado', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    const arq = join(pastaBackups(pasta), `${info.id}.sqlite`);
    const bytes = readFileSync(arq);
    bytes[bytes.length - 10] = bytes[bytes.length - 10]! ^ 0xff;
    writeFileSync(arq, bytes);
    await expect(restaurarBackup(pasta, info.id, 'x')).rejects.toMatchObject({ codigo: 'conferencia' });
    await expect(restaurarBackup(pasta, '20990101-000000-e1-manual', 'x')).rejects.toMatchObject({ codigo: 'invalido' });
    await expect(restaurarBackup(pasta, '../../projeto', 'x')).rejects.toMatchObject({ codigo: 'invalido' });
  });

  test('com um projeto.sqlite-journal quente plantado: cópia danificado com o diário junto, e o restaurado abre igual ao backup', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual', { agora: new Date(2026, 10, 28, 11) });
    mudarEstado(banco, 'C0005', 'analisar');
    const eventoDepois = ultimo(banco);
    banco.fechar();
    const plantado = plantarDiarioQuente(pasta);

    const { antes } = await restaurarBackup(pasta, info.id, 'Pesquisador Teste');
    // o banco com diário quente não abre só para leitura: cópia crua, protegida, com o diário ao lado
    expect(antes).toMatchObject({ motivo: 'danificado', evento: 0, protegido: true, bytes: plantado.banco.length });
    expect(antes!.id).toMatch(/^\d{8}-\d{6}-e0-danificado(-\d+)?$/);
    const pb = pastaBackups(pasta);
    const registro = JSON.parse(readFileSync(join(pb, `${antes!.id}.json`), 'utf8')) as { sha256: string; protegido: boolean; evento: number };
    expect(registro).toMatchObject({ sha256: createHash('sha256').update(plantado.banco).digest('hex'), protegido: true, evento: 0 });
    expect(readFileSync(join(pb, `${antes!.id}.sqlite-journal`)).equals(plantado.diario)).toBe(true);
    expect(listarBackups(pasta).find((b) => b.id === antes!.id)).toMatchObject({ motivo: 'danificado', protegido: true });
    // nunca fica diário ao lado do banco restaurado
    expect(existsSync(join(pasta, 'projeto.sqlite-journal'))).toBe(false);
    expect(nomes(pasta).filter((n) => n.includes('restaurando'))).toEqual([]);
    expect(lerArquivo(join(pasta, 'projeto.sqlite'))).toEqual({ integro: 'ok', evento: info.evento });
    const b = abrirBanco(join(pasta, 'projeto.sqlite'));
    try {
      expect(b.pragma('quick_check')).toBe('ok');
      expect(ultimo(b)).toBe(info.evento);
    } finally {
      b.fechar();
    }
    // o par guardado (cópia crua e diário) volta ao estado de antes da transação interrompida quando aberto para escrita
    const conferir = join(novaPasta('par-danificado'), 'x.sqlite');
    mkdirSync(dirname(conferir), { recursive: true });
    copyFileSync(join(pb, `${antes!.id}.sqlite`), conferir);
    copyFileSync(join(pb, `${antes!.id}.sqlite-journal`), `${conferir}-journal`);
    const par = new DatabaseSync(conferir);
    try {
      expect((par.prepare('PRAGMA quick_check').get() as { quick_check: string }).quick_check).toBe('ok');
      expect((par.prepare('SELECT max(n) AS n FROM evento').get() as { n: number }).n).toBe(eventoDepois);
      expect((par.prepare("SELECT count(*) AS n FROM comentario WHERE texto LIKE '%(mudado no meio)'").get() as { n: number }).n).toBe(0);
    } finally {
      par.close();
    }
    // a cópia danificado aparece na lista, mas não se restaura
    await expect(restaurarBackup(pasta, antes!.id, 'x')).rejects.toMatchObject({ codigo: 'invalido' });
    expect(linhasDoRegistro(pasta)[0]!.split('\t').slice(2)).toEqual([info.id, antes!.id]);
  });

  test('com um diário frio (cabeçalho zerado) plantado: antes-restauracao normal, e o diário vai junto com a cópia', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual', { agora: new Date(2026, 10, 28, 12) });
    mudarEstado(banco, 'C0006', 'confiavel');
    const eventoDepois = ultimo(banco);
    banco.fechar();
    const frio = Buffer.alloc(4096);
    writeFileSync(join(pasta, 'projeto.sqlite-journal'), frio);
    const { antes } = await restaurarBackup(pasta, info.id, 'Pesquisador Teste');
    expect(antes).toMatchObject({ motivo: 'antes-restauracao', evento: eventoDepois, protegido: true });
    expect(readFileSync(join(pastaBackups(pasta), `${antes!.id}.sqlite-journal`)).equals(frio)).toBe(true);
    expect(existsSync(join(pasta, 'projeto.sqlite-journal'))).toBe(false);
    expect(lerArquivo(join(pasta, 'projeto.sqlite'))).toEqual({ integro: 'ok', evento: info.evento });
  });

  test('banco ausente: o antes-restauracao é pulado, e a linha do registro fica com o último campo vazio', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    rmSync(join(pasta, 'projeto.sqlite'));
    const antesDosBackups = nomes(pastaBackups(pasta));
    const { antes } = await restaurarBackup(pasta, info.id, 'Pesquisador Teste');
    expect(antes).toBeNull();
    expect(nomes(pastaBackups(pasta))).toEqual(antesDosBackups);
    expect(lerArquivo(join(pasta, 'projeto.sqlite'))).toEqual({ integro: 'ok', evento: info.evento });
    expect(linhasDoRegistro(pasta)[0]!.split('\t').slice(1)).toEqual(['Pesquisador Teste', info.id, '']);
  });

  test('cópia crua só para banco danificado (CORRUPT, NOTADB, diário quente); sem acesso recusa a restauração sem cópia', () => {
    const sqlite = (errcode: number) => Object.assign(new Error('x'), { code: 'ERR_SQLITE_ERROR', errcode });
    const disco = (code: string) => Object.assign(new Error('x'), { code });
    expect([11, 267, 779, 26, 776].map((c) => classificarFalhaDoBanco(sqlite(c)))).toEqual(Array(5).fill('danificado'));
    expect([5, 6, 517].map((c) => classificarFalhaDoBanco(sqlite(c)))).toEqual(Array(3).fill('em-uso'));
    // CANTOPEN, IOERR (e um IOERR estendido), PERM, e os erros de disco do Windows
    expect([14, 10, 266, 3].map((c) => classificarFalhaDoBanco(sqlite(c)))).toEqual(Array(4).fill('sem-acesso'));
    expect(['EACCES', 'EPERM', 'EBUSY'].map((c) => classificarFalhaDoBanco(disco(c)))).toEqual(Array(3).fill('sem-acesso'));
    // outro SQLITE_READONLY que não é o do diário quente, disco cheio e erro sem código não viram cópia crua
    expect([8, 1032, 13].map((c) => classificarFalhaDoBanco(sqlite(c)))).toEqual(Array(3).fill('outro'));
    expect(classificarFalhaDoBanco(new Error('x'))).toBe('outro');
  });

  test('rename final e volta do diário falham: o .restaurando fica, e a recuperação devolve o diário ao banco de antes', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    mudarEstado(banco, 'C0012', 'confiavel');
    const eventoDeAntes = ultimo(banco);
    banco.fechar();
    const { diario } = plantarDiarioQuente(pasta);
    const arq = join(pasta, 'projeto.sqlite');
    const bancoAntes = sha(arq);
    // só o primeiro rename (o diário posto de lado) passa; o rename final e a volta do diário falham
    const renomear = vi.fn((de: string, para: string) => {
      if (para === arq || para === `${arq}-journal`) throw Object.assign(new Error('preso'), { code: 'EPERM' });
      renameSync(de, para);
    });
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(restaurarBackup(pasta, info.id, 'Pesquisador Teste', { renomear })).rejects.toMatchObject({ name: 'ErroBackup' });
    } finally {
      erro.mockRestore();
    }
    // o estado diz "rename não feito": o .restaurando e o diário posto de lado estão ali, e o banco é o de antes
    expect(existsSync(`${arq}.restaurando`)).toBe(true);
    expect(readFileSync(`${arq}-journal.restaurando`)).toEqual(diario);
    expect(existsSync(`${arq}-journal`)).toBe(false);
    expect(sha(arq)).toBe(bancoAntes);
    expect(recuperarRestauracaoInterrompida(pasta, 'escrita')).toBe(true);
    expect(readFileSync(`${arq}-journal`)).toEqual(diario);
    expect(existsSync(`${arq}.restaurando`)).toBe(false);
    const b = abrirBanco(arq);
    try {
      expect(b.pragma('quick_check')).toBe('ok');
      expect(ultimo(b)).toBe(eventoDeAntes);
      expect(um<{ n: number }>(b, "SELECT count(*) AS n FROM comentario WHERE texto LIKE '%(mudado no meio)'").n).toBe(0);
    } finally {
      b.fechar();
    }
  });

  test('só o rename final falha (o diário volta): o .restaurando sai e o diário está de volta ao lado do banco', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    const { diario } = plantarDiarioQuente(pasta);
    const arq = join(pasta, 'projeto.sqlite');
    const renomear = (de: string, para: string) => {
      if (para === arq) throw Object.assign(new Error('preso'), { code: 'EPERM' });
      renameSync(de, para);
    };
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(restaurarBackup(pasta, info.id, 'Pesquisador Teste', { renomear })).rejects.toMatchObject({ name: 'ErroBackup' });
    } finally {
      erro.mockRestore();
    }
    expect(existsSync(`${arq}.restaurando`)).toBe(false);
    expect(existsSync(`${arq}-journal.restaurando`)).toBe(false);
    expect(readFileSync(`${arq}-journal`)).toEqual(diario);
  });

  test('banco que não se consegue abrir (SQLITE_CANTOPEN): restauração recusada com sem-acesso, nenhuma cópia, nada mudado', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    // uma pasta no lugar do arquivo: o SQLite não abre (o mesmo caminho de um arquivo preso por permissão)
    rmSync(join(pasta, 'projeto.sqlite'));
    mkdirSync(join(pasta, 'projeto.sqlite'));
    const antesDosBackups = nomes(pastaBackups(pasta));
    const antesDoProjeto = nomes(pasta);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(restaurarBackup(pasta, info.id, 'Pesquisador Teste')).rejects.toMatchObject({
        name: 'ErroBackup', codigo: 'sem-acesso', message: 'Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo.',
      });
      await expect(copiarBancoFechado(pasta, 'antes-restauracao')).rejects.toMatchObject({ codigo: 'sem-acesso' });
    } finally {
      erro.mockRestore();
    }
    expect(nomes(pastaBackups(pasta))).toEqual(antesDosBackups);
    expect(nomes(pasta)).toEqual(antesDoProjeto);
    expect(statSync(join(pasta, 'projeto.sqlite')).isDirectory()).toBe(true);
  });
});

/**
 * Tira a permissão de criar arquivos na pasta enquanto `fn` roda (Windows: icacls com negação de criar arquivo; POSIX: modo
 * 555). Como root no POSIX a permissão não vale: devolve `false` sem rodar.
 */
async function semGravarNaPasta(pasta: string, fn: () => Promise<void>): Promise<boolean> {
  const windows = process.platform === 'win32';
  if (!windows && process.getuid?.() === 0) return false;
  // só criar arquivo e criar subpasta (WD, AD): o (W) genérico inclui SYNCHRONIZE e impediria até listar a pasta
  if (windows) execFileSync('icacls', [pasta, '/deny', `${userInfo().username}:(WD,AD)`], { stdio: 'ignore' });
  else chmodSync(pasta, 0o555);
  try {
    await fn();
  } finally {
    if (windows) execFileSync('icacls', [pasta, '/remove:d', userInfo().username], { stdio: 'ignore' });
    else chmodSync(pasta, 0o755);
  }
  return true;
}

describe('antes-restauracao que não se grava', () => {
  test('a cópia antes de restaurar não se cria (pasta de backups sem gravação): diz que a cópia não foi gravada, nada mudado', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    const arq = join(pasta, 'projeto.sqlite');
    const shaAntes = sha(arq);
    const antesDosBackups = nomes(pastaBackups(pasta));
    const mensagem = 'Não foi possível gravar a cópia de segurança antes de restaurar. Confira o espaço livre no disco.';
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const rodou = await semGravarNaPasta(pastaBackups(pasta), async () => {
        await expect(copiarBancoFechado(pasta, 'antes-restauracao')).rejects.toMatchObject({ name: 'ErroBackup', codigo: 'disco', message: mensagem });
        await expect(restaurarBackup(pasta, info.id, 'Pesquisador Teste')).rejects.toMatchObject({ name: 'ErroBackup', codigo: 'disco', message: mensagem });
      });
      if (!rodou) return;
    } finally {
      erro.mockRestore();
    }
    expect(nomes(pastaBackups(pasta))).toEqual(antesDosBackups);
    expect(sha(arq)).toBe(shaAntes);
    expect(existsSync(`${arq}.restaurando`)).toBe(false);
  });

  test('a cópia crua (danificado) que não se grava: diz que a cópia não foi gravada, sem "o trabalho continua"', async () => {
    const { pasta, banco } = novoProjeto();
    await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    const antesDosBackups = nomes(pastaBackups(pasta));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const rodou = await semGravarNaPasta(pastaBackups(pasta), async () => {
        await expect(copiarBancoFechado(pasta, 'danificado')).rejects.toMatchObject({
          name: 'ErroBackup', codigo: 'disco', message: 'Não foi possível gravar a cópia de segurança. Confira o espaço livre no disco.',
        });
      });
      if (!rodou) return;
    } finally {
      erro.mockRestore();
    }
    expect(nomes(pastaBackups(pasta))).toEqual(antesDosBackups);
  });
});

describe('sobras e morte no meio', () => {
  const FILHO = join(AQUI, 'backup-filho.ts');
  const tsx = pathToFileURL(exigir.resolve('tsx')).href;

  /**
   * Roda o filho (node + tsx) até ele avisar que parou no rename que interessa, e o mata ali (SIGKILL; no Windows,
   * TerminateProcess). Resolve depois que o processo saiu de verdade.
   */
  function rodarEMatar(args: string[]): Promise<void> {
    const marca = join(novaPasta('marca'), 'parado');
    mkdirSync(dirname(marca), { recursive: true });
    const filho = spawn(process.execPath, ['--import', tsx, FILHO, marca, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let erro = '';
    filho.stderr.on('data', (d: Buffer) => (erro += String(d)));
    return new Promise((resolver, rejeitar) => {
      const vigia = setInterval(() => {
        if (existsSync(marca)) {
          clearInterval(vigia);
          filho.kill('SIGKILL');
        }
      }, 10);
      filho.on('exit', () => {
        clearInterval(vigia);
        if (existsSync(marca)) resolver();
        else rejeitar(new Error(`o filho saiu sem parar no ponto marcado: ${erro.slice(0, 500)}`));
      });
    });
  }

  test('morte entre a cópia conferida e o rename do backup: ao abrir de novo, nenhum .parcial e nenhum backup antigo a menos', async () => {
    const { pasta, banco } = novoProjeto();
    await criarBackup(banco, pasta, 'abertura', { agora: new Date(2026, 10, 27, 9) });
    await criarBackup(banco, pasta, 'manual', { agora: new Date(2026, 10, 27, 10) });
    mudarEstado(banco, 'C0007', 'confiavel');
    const listaAntes = listarBackups(pasta);
    const shaBanco = sha(join(pasta, 'projeto.sqlite'));
    banco.fechar();

    await rodarEMatar(['backup', pasta]);
    // o filho morreu com a cópia pronta, ainda .parcial
    expect(nomes(pastaBackups(pasta)).filter((n) => n.endsWith('.sqlite.parcial'))).toHaveLength(1);
    limparSobras(pasta);
    expect(nomes(pastaBackups(pasta)).filter((n) => n.endsWith('.parcial'))).toEqual([]);
    expect(listarBackups(pasta)).toEqual(listaAntes);
    expect(sha(join(pasta, 'projeto.sqlite'))).toBe(shaBanco);
    expect(lerArquivo(join(pasta, 'projeto.sqlite')).integro).toBe('ok');
  });

  test('morte no meio da restauração (depois do .restaurando, antes do rename): o banco é o de antes, inteiro, e limparSobras apaga o .restaurando', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual', { agora: new Date(2026, 10, 27, 11) });
    mudarEstado(banco, 'C0008', 'analisar');
    const eventoDepois = ultimo(banco);
    banco.fechar();
    const shaAntes = sha(join(pasta, 'projeto.sqlite'));
    const shaBackup = sha(join(pastaBackups(pasta), `${info.id}.sqlite`));

    await rodarEMatar(['restaurar', pasta, info.id]);
    expect(existsSync(join(pasta, 'projeto.sqlite.restaurando'))).toBe(true);
    // nunca misturado: o arquivo é byte a byte o de antes ou o do backup
    const agora = sha(join(pasta, 'projeto.sqlite'));
    expect([shaAntes, shaBackup]).toContain(agora);
    expect(agora).toBe(shaAntes);
    limparSobras(pasta);
    expect(existsSync(join(pasta, 'projeto.sqlite.restaurando'))).toBe(false);
    const b = abrirBanco(join(pasta, 'projeto.sqlite'));
    try {
      expect(b.pragma('quick_check')).toBe('ok');
      expect(ultimo(b)).toBe(eventoDepois);
    } finally {
      b.fechar();
    }
  });

  test('diário posto de lado: resolvido só antes de abrir o banco; em leitura, recusa sem mexer; limparSobras não o toca', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    // a cena que a morte deixa: .restaurando pronto, diário do banco antigo posto de lado, rename final não feito
    const diario = Buffer.from('d9d505f920a163d7', 'hex');
    copyFileSync(join(pastaBackups(pasta), `${info.id}.sqlite`), join(pasta, 'projeto.sqlite.restaurando'));
    writeFileSync(join(pasta, 'projeto.sqlite-journal.restaurando'), diario);
    const cena = nomes(pasta);
    // limparSobras roda com o banco aberto: o diário nunca volta para o lado dele, e o .restaurando fica junto
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      limparSobras(pasta);
    } finally {
      erro.mockRestore();
    }
    expect(nomes(pasta)).toEqual(cena);
    // abertura só para leitura: sobra pendente, recusa (sem-acesso) sem gravar nada
    expect(recuperarRestauracaoInterrompida(pasta, 'leitura')).toBe(false);
    expect(nomes(pasta)).toEqual(cena);
    // para escrita, antes de abrir: o diário volta para o banco de antes e o .restaurando sai
    expect(recuperarRestauracaoInterrompida(pasta, 'escrita')).toBe(true);
    expect(nomes(pasta).filter((n) => n.includes('restaurando'))).toEqual([]);
    expect(readFileSync(join(pasta, 'projeto.sqlite-journal')).equals(diario)).toBe(true);
    // depois do rename final, o diário posto de lado é do banco antigo: só é apagado
    rmSync(join(pasta, 'projeto.sqlite-journal'));
    writeFileSync(join(pasta, 'projeto.sqlite-journal.restaurando'), diario);
    expect(recuperarRestauracaoInterrompida(pasta, 'escrita')).toBe(true);
    expect(nomes(pasta).filter((n) => n.includes('journal') || n.includes('restaurando'))).toEqual([]);
    // nada pendente: segue nos dois modos
    expect(recuperarRestauracaoInterrompida(pasta, 'leitura')).toBe(true);
  });

  test('.sqlite órfão sem .json ganha o .json; danificado órfão e cópia que não passa na conferência ficam como estão', async () => {
    const { pasta, banco } = novoProjeto();
    mudarEstado(banco, 'C0009', 'confiavel');
    const { info } = await criarBackup(banco, pasta, 'antes-esquema', { agora: new Date(2026, 10, 27, 12, 30, 5) });
    const pb = pastaBackups(pasta);
    const jsonOriginal = JSON.parse(readFileSync(join(pb, `${info.id}.json`), 'utf8')) as Record<string, unknown>;
    rmSync(join(pb, `${info.id}.json`));
    copyFileSync(join(pb, `${info.id}.sqlite`), join(pb, '20261127-130000-e0-danificado.sqlite'));
    writeFileSync(join(pb, '20261127-140000-e3-manual.sqlite'), 'não é um banco');
    writeFileSync(join(pb, '20261127-150000-e3-manual.sqlite.parcial'), 'sobra');
    writeFileSync(join(pb, '20261127-150000-e3-manual.json.parcial'), 'sobra');
    writeFileSync(join(pasta, 'projeto.sqlite.restaurando'), 'sobra');
    limparSobras(pasta);
    expect(JSON.parse(readFileSync(join(pb, `${info.id}.json`), 'utf8'))).toEqual({ ...jsonOriginal, criadoEm: new Date(2026, 10, 27, 12, 30, 5).toISOString() });
    expect(listarBackups(pasta).map((b) => b.id)).toEqual([info.id]);
    expect(nomes(pb)).toEqual([
      '20261127-123005-e' + info.evento + '-antes-esquema.json',
      '20261127-123005-e' + info.evento + '-antes-esquema.sqlite',
      '20261127-130000-e0-danificado.sqlite',
      '20261127-140000-e3-manual.sqlite',
    ]);
    expect(existsSync(join(pasta, 'projeto.sqlite.restaurando'))).toBe(false);
    // pasta sem backups/: nada a fazer
    expect(() => limparSobras(novaPasta('vazia'))).not.toThrow();
  });
});

describe('novas tentativas em EPERM e EBUSY', () => {
  const erro = (code: string) => Object.assign(new Error(code), { code });

  test('tenta de novo até dar certo, no máximo 5 vezes, esperando 200 ms entre elas', () => {
    let n = 0;
    const t0 = Date.now();
    expect(comTentativas(() => (++n < 3 ? (() => { throw erro('EBUSY'); })() : 'ok'))).toBe('ok');
    expect(n).toBe(3);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(390);
    n = 0;
    expect(() => comTentativas(() => { n++; throw erro('EPERM'); })).toThrow('EPERM');
    expect(n).toBe(5);
  });

  test('outros erros sobem na hora', () => {
    let n = 0;
    expect(() => comTentativas(() => { n++; throw erro('ENOENT'); })).toThrow('ENOENT');
    expect(n).toBe(1);
  });
});

describe('restauração interrompida resolvida antes de abrir o banco (o mesmo abrirProjeto do IPC)', () => {
  /** O projeto em `<raiz>/<idProjeto>`, como o instalado, para abrir por abrirProjeto. */
  function instalado(pasta: string): { raiz: string; idProjeto: string; dir: string } {
    const { idProjeto } = JSON.parse(readFileSync(join(pasta, 'manifesto.json'), 'utf8')) as { idProjeto: string };
    const raiz = novaPasta('raiz');
    cpSync(pasta, join(raiz, idProjeto), { recursive: true });
    return { raiz, idProjeto, dir: join(raiz, idProjeto) };
  }

  function abrirOuFalhar(raiz: string, idProjeto: string) {
    const p = abrirProjeto(raiz, idProjeto);
    if ('erro' in p) throw new Error(`esperava abrir: ${p.erro}`);
    return p;
  }

  test('morta entre pôr o diário quente de lado e o rename final: abre o banco de antes, com a transação desfeita', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    mudarEstado(banco, 'C0010', 'confiavel');
    const eventoDeAntes = ultimo(banco);
    banco.fechar();
    const { raiz, idProjeto, dir } = instalado(pasta);
    // a cena da queda: o banco antigo com páginas da transação interrompida, o diário quente dele posto de lado e o
    // backup já copiado para o .restaurando
    plantarDiarioQuente(dir);
    copyFileSync(join(dir, 'backups', `${info.id}.sqlite`), join(dir, 'projeto.sqlite.restaurando'));
    renameSync(join(dir, 'projeto.sqlite-journal'), join(dir, 'projeto.sqlite-journal.restaurando'));

    const p = abrirOuFalhar(raiz, idProjeto);
    try {
      expect(p.banco.pragma('quick_check')).toBe('ok');
      expect(ultimo(p.banco)).toBe(eventoDeAntes);
      expect(um<{ estado: string }>(p.banco, "SELECT estado FROM comentario_estado WHERE video = 'L' AND id = 'C0010'").estado).toBe('confiavel');
      expect(um<{ n: number }>(p.banco, "SELECT count(*) AS n FROM comentario WHERE texto LIKE '%(mudado no meio)'").n).toBe(0);
      expect(um<{ n: number }>(p.banco, "SELECT count(*) AS n FROM aplicacao WHERE citacao LIKE '%(mudado no meio)'").n).toBe(0);
    } finally {
      fecharProjeto(p);
    }
    expect(nomes(dir).filter((n) => n.includes('restaurando') || n.endsWith('-journal'))).toEqual([]);
  });

  test('morta depois do rename final: o diário posto de lado é do banco antigo e sai sem ser aplicado; abre o restaurado', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    mudarEstado(banco, 'C0011', 'confiavel');
    banco.fechar();
    const { raiz, idProjeto, dir } = instalado(pasta);
    plantarDiarioQuente(dir);
    renameSync(join(dir, 'projeto.sqlite-journal'), join(dir, 'projeto.sqlite-journal.restaurando'));
    copyFileSync(join(dir, 'backups', `${info.id}.sqlite`), join(dir, 'projeto.sqlite'));

    const p = abrirOuFalhar(raiz, idProjeto);
    try {
      expect(p.banco.pragma('quick_check')).toBe('ok');
      expect(ultimo(p.banco)).toBe(info.evento);
    } finally {
      fecharProjeto(p);
    }
    expect(nomes(dir).filter((n) => n.includes('restaurando') || n.endsWith('-journal'))).toEqual([]);
  });

  test('diário no lugar e outro posto de lado ao mesmo tempo: não abre (sem-acesso), sem mexer em nada', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    const { raiz, idProjeto, dir } = instalado(pasta);
    plantarDiarioQuente(dir);
    copyFileSync(join(dir, 'projeto.sqlite-journal'), join(dir, 'projeto.sqlite-journal.restaurando'));
    copyFileSync(join(dir, 'backups', `${info.id}.sqlite`), join(dir, 'projeto.sqlite.restaurando'));
    const cena = nomes(dir);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(abrirProjeto(raiz, idProjeto)).toMatchObject({ erro: 'sem-acesso' });
    } finally {
      erro.mockRestore();
    }
    expect(nomes(dir)).toEqual(cena);
  });
});
