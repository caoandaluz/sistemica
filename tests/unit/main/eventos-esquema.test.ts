import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { abrirBanco } from '../../../src/main/db/abrir';
import { HASH_INICIAL, hashEvento, type CamposEvento } from '../../../src/main/db/eventos';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

const e1: CamposEvento = {
  n: 1, lote: 1, autor: 'programa', criado_em: '2026-11-26T12:00:00.000Z', desfaz_lote: null,
  classe: 'registro', tipo: 'projeto.criar', versao: 1, alvo: 'teste1234', antes: '{}', depois: '{"formato":1}', motivo: '',
};
const e2: CamposEvento = {
  n: 2, lote: 2, autor: 'Rafael Alberico', criado_em: '2026-11-26T12:01:00.000Z', desfaz_lote: null,
  classe: 'dados', tipo: 'posicao.mudar', versao: 1, alvo: 'L:C0001', antes: '"A"', depois: '"C"', motivo: 'irônico 🇧🇷',
};

test('hash com vetores calculados à parte (Python)', () => {
  const h1 = hashEvento(HASH_INICIAL, e1);
  expect(h1).toBe('7399e4ea932d0efbfb5fef014bab6b95f0d5c13969c0a5750da978f675bae8d6');
  expect(hashEvento(h1, e2)).toBe('f947e3da284acb2ccc9fa4de67dc5bcc85f1264854ddf625a027687a28e282a3');
});

test('nulo e texto vazio dão hashes diferentes', () => {
  expect(hashEvento(HASH_INICIAL, { ...e1, desfaz_lote: null })).not.toBe(hashEvento(HASH_INICIAL, { ...e1, desfaz_lote: 0 }));
});

test('prefixo de tamanho impede ambiguidade entre campos vizinhos', () => {
  expect(hashEvento(HASH_INICIAL, { ...e1, antes: '{}x', depois: '' })).not.toBe(hashEvento(HASH_INICIAL, { ...e1, antes: '{}', depois: 'x' }));
});

test('hash anterior inválido é recusado', () => expect(() => hashEvento('abc', e1)).toThrow());

test('esquema.sql (v1) e esquema-v2.sql (DDL da v2), um depois do outro, são cópia literal do bloco SQL do contrato', () => {
  const contrato = readFileSync(resolve('docs/contratos.md'), 'utf8');
  const secao = contrato.indexOf('## 2. Banco v2');
  expect(secao).toBeGreaterThan(0);
  const bloco = /```sql\n([\s\S]*?)```/.exec(contrato.slice(secao))![1]!;
  const semComentarios = (t: string) => t.split('\n').filter((l) => !l.startsWith('-- ')).join('\n').trim();
  const v1 = readFileSync(resolve('src/main/db/esquema.sql'), 'utf8');
  const v2 = readFileSync(resolve('src/main/db/esquema-v2.sql'), 'utf8');
  expect(`${semComentarios(v1)}\n\n${semComentarios(v2)}`).toBe(semComentarios(bloco));
});

test('esquema v1 cria as 15 tabelas e as chaves estrangeiras valem', () => {
  const b = abrirBanco(join(temporaria(join(tmpdir(), 'sistemica-esquema-')), 'p.sqlite'));
  b.exec(readFileSync(resolve('src/main/db/esquema.sql'), 'utf8'));
  const tabelas = b.prepare("SELECT count(*) n FROM sqlite_schema WHERE type='table'").get() as { n: number };
  expect(tabelas.n).toBe(15);
  expect(() => b.exec("INSERT INTO ator_comentario VALUES ('L','C9999',0,'X','')")).toThrow(/FOREIGN KEY/);
  expect(() => b.exec("INSERT INTO comentario (video,id,tipo,autor,data,curtidas,texto) VALUES ('X','C1','comentario','a','d',0,'t')")).toThrow(/CHECK/);
  b.fechar();
});
