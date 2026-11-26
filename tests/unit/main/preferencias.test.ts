import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import type { Preferencias } from '../../../src/compartilhado/tipos';
import { gravarPreferencias, lerPreferencias, mudarPreferencia } from '../../../src/main/preferencias';

const base = mkdtempSync(join(tmpdir(), 'sis-prefs-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));
let n = 0;
const novoArquivo = () => join(base, `u${n++}`, 'preferencias.json');

const PADRAO: Preferencias = {
  formato: 1, nome: '', modoAdministrador: false, tamanhoFonte: 'normal', tema: 'claro', ultimoProjeto: null, abertoEm: {}, filtrosSalvos: {},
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

test('JSON legível mas fora do esquema também vira padrão e .invalido (substitui o .invalido anterior)', () => {
  const arq = novoArquivo();
  gravarPreferencias(arq, PADRAO);
  writeFileSync(`${arq}.invalido`, 'antigo');
  writeFileSync(arq, JSON.stringify({ ...PADRAO, formato: 2 }));
  expect(lerPreferencias(arq)).toEqual(PADRAO);
  expect(JSON.parse(readFileSync(`${arq}.invalido`, 'utf8')).formato).toBe(2);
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
