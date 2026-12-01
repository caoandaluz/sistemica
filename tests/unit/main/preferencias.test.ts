import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import type { Preferencias } from '../../../src/compartilhado/tipos';
import { ErroPreferencia, gravarPastaCopias, gravarPreferencias, lerPreferencias, mudarPreferencia } from '../../../src/main/preferencias';

const base = mkdtempSync(join(tmpdir(), 'sis-prefs-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));
let n = 0;
const novoArquivo = () => join(base, `u${n++}`, 'preferencias.json');

const PADRAO: Preferencias = {
  formato: 1, nome: '', modoAdministrador: false, tamanhoFonte: 'normal', tema: 'claro', ultimoProjeto: null, abertoEm: {}, filtrosSalvos: {}, pastaCopias: null, pastaExportacao: null, intervaloBackup: 30,
};

test('padrão quando o arquivo não existe', () => {
  const arq = novoArquivo();
  expect(lerPreferencias(arq)).toEqual(PADRAO);
  expect(existsSync(arq)).toBe(false);
});

test('o padrão devolvido é uma cópia nova', () => {
  const a = lerPreferencias(novoArquivo());
  a.abertoEm.x = 'y';
  expect(lerPreferencias(novoArquivo()).abertoEm).toEqual({});
});

test('gravação atômica: grava, lê de volta, sem arquivo provisório sobrando', () => {
  const arq = novoArquivo();
  const p: Preferencias = {
    ...PADRAO,
    nome: 'Rafael D’Ávila',
    modoAdministrador: true,
    abertoEm: { 'abcdefgh-1': '2026-11-26T12:00:00.000Z' },
    filtrosSalvos: { 'abcdefgh-1': [{ nome: 'Dúvidas', filtro: { modo: 'e', condicoes: [{ coluna: 'duvida', tipo: 'contem', texto: '?' }] } }] },
  };
  gravarPreferencias(arq, p);
  expect(lerPreferencias(arq)).toEqual(p);
  expect(readdirSync(join(arq, '..'))).toEqual(['preferencias.json']);
  // provisório velho (queda no meio) não atrapalha a próxima gravação
  writeFileSync(`${arq}.provisorio`, 'lixo');
  gravarPreferencias(arq, { ...p, tema: 'escuro' });
  expect(lerPreferencias(arq).tema).toBe('escuro');
  expect(readdirSync(join(arq, '..'))).toEqual(['preferencias.json']);
});

test('gravar recusa preferências fora do esquema e não toca o arquivo', () => {
  const arq = novoArquivo();
  gravarPreferencias(arq, PADRAO);
  const antes = readFileSync(arq, 'utf8');
  expect(() => gravarPreferencias(arq, { ...PADRAO, tema: 'roxo' } as unknown as Preferencias)).toThrow();
  expect(readFileSync(arq, 'utf8')).toBe(antes);
});

test('arquivo corrompido vira padrão e é guardado como .invalido', () => {
  const arq = novoArquivo();
  gravarPreferencias(arq, PADRAO);
  writeFileSync(arq, '{ "formato": 1, "nome": ');
  expect(lerPreferencias(arq)).toEqual(PADRAO);
  expect(readFileSync(`${arq}.invalido`, 'utf8')).toBe('{ "formato": 1, "nome": ');
  expect(existsSync(arq)).toBe(false);
});

test('JSON legível mas fora do esquema também vira padrão; um .invalido anterior nunca é substituído', () => {
  const arq = novoArquivo();
  gravarPreferencias(arq, PADRAO);
  writeFileSync(`${arq}.invalido`, 'antigo');
  writeFileSync(arq, JSON.stringify({ ...PADRAO, formato: 2 }));
  expect(lerPreferencias(arq)).toEqual(PADRAO);
  expect(readFileSync(`${arq}.invalido`, 'utf8')).toBe('antigo');
  const novos = readdirSync(join(arq, '..')).filter((f) => f.startsWith('preferencias.json.invalido-'));
  expect(novos).toHaveLength(1);
  expect(JSON.parse(readFileSync(join(arq, '..', novos[0]!), 'utf8')).formato).toBe(2);
  // um terceiro arquivo ruim no mesmo instante também ganha nome próprio
  writeFileSync(arq, '{');
  lerPreferencias(arq);
  expect(readdirSync(join(arq, '..')).filter((f) => f.startsWith('preferencias.json.invalido'))).toHaveLength(3);
});

test('erro de leitura que não é "não existe" sobe e não troca o arquivo pelo padrão', () => {
  const arq = novoArquivo();
  mkdirSync(arq, { recursive: true }); // ler uma pasta dá EISDIR: um erro de disco, não um arquivo ilegível
  expect(() => lerPreferencias(arq)).toThrow();
  expect(() => mudarPreferencia(arq, 'nome', 'Rafael')).toThrow();
  expect(statSync(arq).isDirectory()).toBe(true);
  expect(readdirSync(join(arq, '..'))).toEqual(['preferencias.json']);
});

test('mudarPreferencia: valor fora do esquema é ErroPreferencia; erro de disco não é', () => {
  const arq = novoArquivo();
  expect(() => mudarPreferencia(arq, 'tema', 'roxo')).toThrow(ErroPreferencia);
  const pasta = novoArquivo();
  mkdirSync(pasta, { recursive: true });
  let erro: unknown;
  try {
    mudarPreferencia(pasta, 'tema', 'escuro');
  } catch (e) {
    erro = e;
  }
  expect(erro).toBeInstanceOf(Error);
  expect(erro).not.toBeInstanceOf(ErroPreferencia);
});

test('mudarPreferencia grava e devolve o novo estado', () => {
  const arq = novoArquivo();
  expect(mudarPreferencia(arq, 'modoAdministrador', true)).toEqual({ ...PADRAO, modoAdministrador: true });
  expect(mudarPreferencia(arq, 'nome', 'Rafael')).toEqual({ ...PADRAO, modoAdministrador: true, nome: 'Rafael' });
  expect(lerPreferencias(arq)).toEqual({ ...PADRAO, modoAdministrador: true, nome: 'Rafael' });
});

test('mudarPreferencia valida o valor: modoAdministrador "sim" é recusado e nada muda', () => {
  const arq = novoArquivo();
  mudarPreferencia(arq, 'nome', 'Rafael');
  const antes = readFileSync(arq, 'utf8');
  expect(() => mudarPreferencia(arq, 'modoAdministrador', 'sim')).toThrow(/modoAdministrador/);
  expect(() => mudarPreferencia(arq, 'tema', 'roxo')).toThrow();
  expect(() => mudarPreferencia(arq, 'formato', 2)).toThrow();
  expect(() => mudarPreferencia(arq, 'inexistente' as keyof Preferencias, 1)).toThrow();
  expect(() =>
    mudarPreferencia(arq, 'filtrosSalvos', { p: [{ nome: 'x', filtro: { modo: 'e', condicoes: [{ coluna: 'senha', tipo: 'contem', texto: '' }] } }] }),
  ).toThrow();
  expect(readFileSync(arq, 'utf8')).toBe(antes);
});

test('pastaCopias (v1.6): padrão null; arquivo antigo sem o campo continua válido e vale null', () => {
  const arq = novoArquivo();
  expect(lerPreferencias(arq).pastaCopias).toBeNull();
  const { pastaCopias: _, ...antigo } = { ...PADRAO, nome: 'Rafael' };
  mkdirSync(join(arq, '..'), { recursive: true });
  writeFileSync(arq, JSON.stringify(antigo));
  expect(lerPreferencias(arq)).toEqual({ ...PADRAO, nome: 'Rafael' });
  expect(existsSync(`${arq}.invalido`)).toBe(false);
});

test('pastaCopias nunca é aceita por mudarPreferencia; só gravarPastaCopias (o diálogo do principal) grava', () => {
  const arq = novoArquivo();
  mudarPreferencia(arq, 'nome', 'Rafael');
  const antes = readFileSync(arq, 'utf8');
  expect(() => mudarPreferencia(arq, 'pastaCopias', 'C:\\Copias')).toThrow(ErroPreferencia);
  expect(() => mudarPreferencia(arq, 'pastaCopias', null)).toThrow(/pasta de cópias/);
  expect(readFileSync(arq, 'utf8')).toBe(antes);
  const pasta = 'D:\\Cópias de segurança';
  expect(gravarPastaCopias(arq, pasta)).toEqual({ ...PADRAO, nome: 'Rafael', pastaCopias: pasta });
  expect(lerPreferencias(arq).pastaCopias).toBe(pasta);
  // valida antes de gravar: caminho vazio é recusado e o arquivo fica como estava, sem provisório
  const gravado = readFileSync(arq, 'utf8');
  expect(() => gravarPastaCopias(arq, '')).toThrow();
  expect(readFileSync(arq, 'utf8')).toBe(gravado);
  expect(readdirSync(join(arq, '..'))).toEqual(['preferencias.json']);
});

test('intervaloBackup (v1.9): padrão 30; arquivo sem o campo vale 30; só 15, 30 ou 60', () => {
  const arq = novoArquivo();
  expect(lerPreferencias(arq).intervaloBackup).toBe(30);
  const { intervaloBackup: _, ...antigo } = { ...PADRAO, nome: 'Rafael' };
  mkdirSync(join(arq, '..'), { recursive: true });
  writeFileSync(arq, JSON.stringify(antigo));
  expect(lerPreferencias(arq)).toEqual({ ...PADRAO, nome: 'Rafael' });
  for (const v of [15, 60, 30] as const) expect(mudarPreferencia(arq, 'intervaloBackup', v).intervaloBackup).toBe(v);
  const antes = readFileSync(arq, 'utf8');
  for (const v of [45, 0, -15, 30.5, '15', null, 120]) expect(() => mudarPreferencia(arq, 'intervaloBackup', v), String(v)).toThrow(ErroPreferencia);
  expect(readFileSync(arq, 'utf8')).toBe(antes);
  // arquivo com 45 é ilegível: vira o padrão e o original fica guardado
  writeFileSync(arq, JSON.stringify({ ...PADRAO, intervaloBackup: 45 }));
  expect(lerPreferencias(arq)).toEqual(PADRAO);
  expect(existsSync(`${arq}.invalido`)).toBe(true);
});

test('pastaExportacao (v1.9) nunca é aceita por mudarPreferencia', () => {
  const arq = novoArquivo();
  mudarPreferencia(arq, 'nome', 'Rafael');
  const antes = readFileSync(arq, 'utf8');
  expect(() => mudarPreferencia(arq, 'pastaExportacao', 'C:\Exportacoes')).toThrow(ErroPreferencia);
  expect(() => mudarPreferencia(arq, 'pastaExportacao', null)).toThrow(/pasta das exportações/);
  expect(readFileSync(arq, 'utf8')).toBe(antes);
});
