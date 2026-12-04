// Banco do projeto fictício para os testes do motor: preparado e criado uma vez por arquivo de teste,
// copiado para uma pasta nova a cada teste (com origem/ e manifesto.json, para a reconstrução).
import { copyFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { abrirBanco, type Banco } from '../../../src/main/db/abrir';
import { aplicarEvento, type EventoGravado } from '../../../src/main/db/aplicar';
import { criarBancoDaOrigem } from '../../../src/main/db/criar';
import { gravarLote, hashEvento, HASH_INICIAL } from '../../../src/main/db/eventos';
import { aplicarLote, type Contexto } from '../../../src/main/db/motor';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { operacoesDificeis } from '../../apoio/textos-dificeis';
import { prepararProjeto } from '../../../src/origem/preparar';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from '../origem/fixture';

let modelo: string | null = null;

function pastaModelo(): string {
  if (modelo) return modelo;
  const pasta = join(mkdtempSync(join(tmpdir(), 'sis-motor-modelo-')), 'projeto');
  prepararProjeto(
    {
      pesquisa: RAIZ_FICTICIO,
      caminhos: {
        corpus: fixture('corpus_comentarios.csv'),
        mestre: fixture('mestre.jsonl'),
        mapa: fixture('mapa-dos-videos.json'),
        mestreCsv: fixture('mestre.csv'),
        livro: fixture('livro-de-codigos.md'),
        divergencias: fixture('divergencias-concordancia.json'),
        transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') },
        video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
      },
    },
    pasta,
  );
  criarBancoDaOrigem(pasta, '2026-11-26T12:00:00.000Z');
  modelo = pasta;
  return pasta;
}

const abertos: { raiz: string; banco: Banco }[] = [];

/** Pasta nova com origem/, manifesto.json e o banco recém-criado, aberto para escrita. */
export function novoProjeto(): { pasta: string; banco: Banco } {
  const modelo = pastaModelo();
  const raiz = mkdtempSync(join(tmpdir(), 'sis-motor-'));
  const pasta = join(raiz, 'projeto');
  cpSync(join(modelo, 'origem'), join(pasta, 'origem'), { recursive: true });
  copyFileSync(join(modelo, 'manifesto.json'), join(pasta, 'manifesto.json'));
  copyFileSync(join(modelo, 'projeto.sqlite'), join(pasta, 'projeto.sqlite'));
  const banco = abrirBanco(join(pasta, 'projeto.sqlite'));
  abertos.push({ raiz, banco });
  return { pasta, banco };
}

/** Fecha os bancos e apaga as pastas temporárias (use em afterAll). Banco que o teste já fechou é pulado. */
export function limparProjetos(): void {
  for (const { raiz, banco } of abertos.splice(0)) {
    try {
      banco.fechar();
    } catch {
      /* o teste fechou o banco (restauração de backup, com o projeto fechado) */
    }
    rmSync(raiz, { recursive: true, force: true });
  }
  if (modelo) rmSync(dirname(modelo), { recursive: true, force: true });
  modelo = null;
}

/** Relógio de teste: cada chamada avança um segundo. */
export function relogio(inicio = Date.UTC(2026, 10, 26, 13, 0, 0)): () => string {
  let t = inicio;
  return () => {
    const s = new Date(t).toISOString();
    t += 1000;
    return s;
  };
}

export const contexto = (admin = true): Contexto => ({ autor: 'Pesquisador Teste', agora: relogio(), admin });

/**
 * Grava, num lote só, os textos fictícios difíceis (CR, CRLF, emoji com ZWJ, bandeira, URL, `=`, `@`; [C3]) nos campos
 * importáveis de três comentários: comentário rápido e anotações (`tests/apoio/textos-dificeis.ts`). Opcional: o banco
 * modelo continua como a origem o cria.
 */
export function gravarTextosDificeis(
  b: Banco,
  alvos: readonly [Alvo, Alvo, Alvo] = [{ video: 'L', id: 'C0001' }, { video: 'L', id: 'C0002' }, { video: 'E', id: 'C0001' }],
): void {
  const { descricao, operacoes } = operacoesDificeis(alvos);
  aplicarLote(b, { descricao, operacoes: operacoes as Operacao[] }, contexto());
}

export const um = <T>(b: Banco, sql: string, ...p: (string | number | null)[]) => b.prepare(sql).get(...p) as T;
export const conta = (b: Banco, sql: string, ...p: (string | number | null)[]) => um<{ n: number }>(b, sql, ...p).n;

/** Recalcula a cadeia inteira de hashes; devolve o primeiro `n` que não confere, ou null. */
export function cadeiaQuebrada(b: Banco): number | null {
  const linhas = b
    .prepare('SELECT e.*, l.autor, l.criado_em, l.desfaz_lote FROM evento e JOIN lote l ON l.n = e.lote ORDER BY e.n')
    .all() as Record<string, string | number | null>[];
  let anterior = HASH_INICIAL;
  let esperadoN = 1;
  for (const e of linhas) {
    const h = hashEvento(anterior, {
      n: Number(e.n), lote: Number(e.lote), autor: String(e.autor), criado_em: String(e.criado_em),
      desfaz_lote: e.desfaz_lote === null ? null : Number(e.desfaz_lote), classe: e.classe as 'dados' | 'registro', tipo: String(e.tipo),
      versao: Number(e.versao), alvo: String(e.alvo), antes: String(e.antes), depois: String(e.depois), motivo: String(e.motivo),
    });
    if (Number(e.n) !== esperadoN || e.hash_anterior !== anterior || e.hash !== h) return Number(e.n);
    anterior = h;
    esperadoN++;
  }
  return null;
}

export type TipoGuid = 'documento' | 'codigo' | 'selecao' | 'usuario';
export const GUID_A = '6f1c1e5a-2d7b-4b8e-9a51-0c3f6a2b9d10';
export const GUID_B = 'a9e3f0b2-5c61-4d0a-8f7e-1b2c3d4e5f60';

/** O GUID guardado em `qdpx_guid` para (tipo, chave), ou null sem linha. */
export const guidDe = (b: Banco, tipo: TipoGuid, chave: string): string | null =>
  (b.prepare('SELECT guid FROM qdpx_guid WHERE tipo = ? AND chave = ?').get(tipo, chave) as { guid: string } | undefined)?.guid ?? null;

/**
 * Grava um lote desfazível com um evento `qdpx.guid` (contrato 3.2, v1.9), aplicado na mesma transação, como o lote da
 * importação do QDPX (Tarefa 6) fará. Devolve o lote e o evento gravado.
 */
export function gravarGuid(b: Banco, tipo: TipoGuid, chave: string, guid: string | null): { lote: number; ev: EventoGravado } {
  const ctx = contexto();
  return b.transacao(() => {
    const novo = {
      classe: 'dados' as const, tipo: 'qdpx.guid', alvo: `qdpx:${tipo}:${chave}`, antes: JSON.stringify(guidDe(b, tipo, chave)), depois: JSON.stringify(guid),
    };
    const g = gravarLote(b, { autor: ctx.autor, criadoEm: ctx.agora(), descricao: 'GUID do ATLAS.ti', desfazivel: true, desfazLote: null }, [novo]);
    const ev: EventoGravado = { n: g.primeiroEvento, ...novo };
    aplicarEvento(b, ev, 'frente');
    return { lote: g.lote, ev };
  });
}

/**
 * Recalcula a cadeia inteira de hashes de um banco mexido por fora (o evento mexido passa na conferência da cadeia);
 * devolve o hash do último evento.
 */
export function refazerCadeia(db: { prepare(sql: string): { all(): unknown[]; run(...p: (string | number | null)[]): unknown } }): string {
  const linhas = db.prepare('SELECT e.*, l.autor, l.criado_em, l.desfaz_lote FROM evento e JOIN lote l ON l.n = e.lote ORDER BY e.n').all() as Record<string, string | number | null>[];
  let anterior = HASH_INICIAL;
  const upd = db.prepare('UPDATE evento SET hash_anterior = ?, hash = ? WHERE n = ?');
  for (const e of linhas) {
    const h = hashEvento(anterior, {
      n: Number(e.n), lote: Number(e.lote), autor: String(e.autor), criado_em: String(e.criado_em), desfaz_lote: e.desfaz_lote === null ? null : Number(e.desfaz_lote),
      classe: e.classe as 'dados' | 'registro', tipo: String(e.tipo), versao: Number(e.versao), alvo: String(e.alvo), antes: String(e.antes),
      depois: String(e.depois), motivo: String(e.motivo),
    });
    upd.run(anterior, h, Number(e.n));
    anterior = h;
  }
  return anterior;
}
