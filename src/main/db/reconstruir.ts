// Reconstrução (contrato 3.3 e seção 4, `reconstruir.conferir`): monta, numa pasta temporária, o banco a partir
// da origem do projeto, aplica de frente todos os eventos de dados do banco vivo, em ordem, e compara as
// tabelas de estado linha a linha. Só lê o banco vivo e a pasta do projeto. `grupo_verificar` é copiado do banco
// vivo com `resposta_atual = NULL` antes dos eventos, e a coluna é comparada depois (contrato 2.3, v1.6); os esquemas
// salvos (`esquema_agrupamento`, fora do registro) são copiados como estão. (v1.8) O banco reconstruído nasce v2; o vivo
// pode ser v1, aberto só para leitura sem migrar: a tabela `ator_info` ausente nele vale vazia na comparação, e a coluna
// ausente `esquema_agrupamento.atualizado_em` vale `''` na cópia (contrato 1.8 e 2.3).
import { copyFileSync, cpSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco, type Banco } from './abrir';
import { aplicarEvento, type EventoGravado } from './aplicar';
import { criarBancoDaOrigem } from './criar';
import { colunaExiste, tabelaExiste } from './migracoes';

const LIMITE = 50;
/** Prefixo da pasta temporária da reconstrução (tem uma cópia da origem, com os textos dos comentários). */
export const PREFIXO_TEMP_RECONSTRUIR = 'sistemica-reconstruir-';
const UMA_HORA = 60 * 60 * 1000;

type Linha = Record<string, unknown>;
type Tabela = { nome: string; chave: string[]; descrever: (l: Linha) => string };

const TABELAS: Tabela[] = [
  { nome: 'aplicacao', chave: ['id'], descrever: (l) => `aplicacao ${l.id} (${l.video}:${l.comentario})` },
  { nome: 'comentario_estado', chave: ['video', 'id'], descrever: (l) => `comentario_estado ${l.video}:${l.id}` },
  { nome: 'ator_comentario', chave: ['video', 'id', 'ordem'], descrever: (l) => `ator_comentario ${l.video}:${l.id} ordem ${l.ordem}` },
  { nome: 'anotacao', chave: ['id'], descrever: (l) => `anotacao ${l.id} (${l.video}:${l.comentario})` },
  { nome: 'codigo', chave: ['id'], descrever: (l) => `codigo ${l.id}` },
  { nome: 'projeto_config', chave: ['chave'], descrever: (l) => `projeto_config ${l.chave}` },
  // v1.8: vem dos eventos ator.classificar; ausente no banco v1 (só leitura, sem migrar), vale vazia
  { nome: 'ator_info', chave: ['ator'], descrever: (l) => `ator_info ${String(l.ator)}` },
];

function mostrar(v: unknown): string {
  const s = JSON.stringify(v) ?? String(v);
  return s.length > 80 ? `${s.slice(0, 77)}...` : s;
}

/** Copia `grupo_verificar` do banco vivo para o reconstruído, com `resposta_atual = NULL` (contrato 2.3, v1.6). */
function copiarGrupos(vivo: Banco, novo: Banco): void {
  const ins = novo.prepare(
    `INSERT INTO grupo_verificar (id, titulo, explicacao, respostas, resposta_atual) VALUES (?, ?, ?, ?, NULL)
     ON CONFLICT (id) DO UPDATE SET titulo = excluded.titulo, explicacao = excluded.explicacao, respostas = excluded.respostas, resposta_atual = NULL`,
  );
  for (const g of vivo.prepare('SELECT id, titulo, explicacao, respostas FROM grupo_verificar ORDER BY rowid').all() as Linha[])
    ins.run(g.id as string, g.titulo as string, g.explicacao as string, g.respostas as string | null);
}

/**
 * Copia os esquemas salvos (`esquema_agrupamento`, fora do registro; contrato 2.3) do banco vivo para o reconstruído,
 * com o mesmo `id`. Do banco v1, sem a coluna `atualizado_em`, ela vale `''` (contrato 1.8, v1.8).
 */
export function copiarEsquemas(vivo: Banco, novo: Banco): void {
  const atualizado = colunaExiste(vivo, 'esquema_agrupamento', 'atualizado_em') ? 'atualizado_em' : "'' AS atualizado_em";
  const ins = novo.prepare('INSERT INTO esquema_agrupamento (id, nome, modo, conteudo, situacao, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)');
  for (const e of vivo.prepare(`SELECT id, nome, modo, conteudo, situacao, ${atualizado} FROM esquema_agrupamento ORDER BY id`).all() as Linha[])
    ins.run(e.id as number, e.nome as string, e.modo as string, e.conteudo as string, e.situacao as string, e.atualizado_em as string);
}

/** `resposta_atual` de cada grupo do banco vivo, contra a que os eventos deram na reconstrução. */
function compararRespostas(vivo: Banco, novo: Banco, diferencas: string[]): void {
  const doNovo = new Map((novo.prepare('SELECT id, resposta_atual FROM grupo_verificar').all() as Linha[]).map((l) => [l.id, l.resposta_atual]));
  for (const l of vivo.prepare('SELECT id, resposta_atual FROM grupo_verificar ORDER BY rowid').all() as Linha[]) {
    if (diferencas.length >= LIMITE) return;
    const r = doNovo.get(l.id) ?? null;
    if (l.resposta_atual !== r)
      diferencas.push(`grupo_verificar ${String(l.id)}: coluna resposta_atual: no banco ${mostrar(l.resposta_atual)}, na reconstrução ${mostrar(r)}`);
  }
}

function comparar(vivo: Banco, novo: Banco, diferencas: string[]): void {
  for (const t of TABELAS) {
    const sql = `SELECT * FROM ${t.nome} ORDER BY ${t.chave.join(', ')}`;
    const chaveDe = (l: Linha) => JSON.stringify(t.chave.map((k) => l[k]));
    const doNovo = new Map((novo.prepare(sql).all() as Linha[]).map((l) => [chaveDe(l), l]));
    // tabela que o banco vivo não tem (banco v1 aberto só para leitura): vale vazia
    const doVivo = tabelaExiste(vivo, t.nome) ? (vivo.prepare(sql).all() as Linha[]) : [];
    for (const l of doVivo) {
      const k = chaveDe(l);
      const r = doNovo.get(k);
      if (!r) diferencas.push(`${t.descrever(l)}: só no banco, falta na reconstrução`);
      else {
        doNovo.delete(k);
        for (const col of Object.keys(l))
          if (l[col] !== r[col]) diferencas.push(`${t.descrever(l)}: coluna ${col}: no banco ${mostrar(l[col])}, na reconstrução ${mostrar(r[col])}`);
      }
      if (diferencas.length >= LIMITE) return;
    }
    for (const r of doNovo.values()) {
      diferencas.push(`${t.descrever(r)}: existe na reconstrução e falta no banco`);
      if (diferencas.length >= LIMITE) return;
    }
  }
}

export function conferirReconstrucao(pastaProjeto: string, banco: Banco): { igual: boolean; diferencas: string[] } {
  const tmp = mkdtempSync(join(tmpdir(), PREFIXO_TEMP_RECONSTRUIR));
  try {
    const pasta = join(tmp, 'projeto');
    cpSync(join(pastaProjeto, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(pastaProjeto, 'manifesto.json'), join(pasta, 'manifesto.json'));
    criarBancoDaOrigem(pasta);
    const novo = abrirBanco(join(pasta, 'projeto.sqlite'));
    try {
      const eventos = banco.prepare("SELECT n, tipo, classe, alvo, antes, depois FROM evento WHERE n > 1 AND classe = 'dados' ORDER BY n").all() as EventoGravado[];
      const falha = novo.transacao((): string | null => {
        copiarGrupos(banco, novo);
        copiarEsquemas(banco, novo);
        for (const ev of eventos) {
          try {
            aplicarEvento(novo, ev, 'frente');
          } catch (e) {
            return `o evento ${ev.n} (${ev.tipo} ${ev.alvo}) não se aplica na reconstrução: ${e instanceof Error ? e.message : String(e)}`;
          }
        }
        return null;
      });
      if (falha) return { igual: false, diferencas: [falha] };
      const diferencas: string[] = [];
      comparar(banco, novo, diferencas);
      compararRespostas(banco, novo, diferencas);
      return { igual: diferencas.length === 0, diferencas: diferencas.slice(0, LIMITE) };
    } finally {
      novo.fechar();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Apaga as pastas temporárias de reconstrução com mais de uma hora, deixadas por uma queda no meio da conferência
 * (uma cópia do corpus não pode ficar esquecida na pasta temporária). Devolve quantas apagou; nunca lança.
 */
export function limparSobrasDeReconstrucao(pasta: string = tmpdir(), agora: number = Date.now()): number {
  let nomes: string[];
  try {
    nomes = readdirSync(pasta);
  } catch {
    return 0;
  }
  let apagadas = 0;
  for (const nome of nomes) {
    if (!nome.startsWith(PREFIXO_TEMP_RECONSTRUIR)) continue;
    const caminho = join(pasta, nome);
    try {
      const info = statSync(caminho);
      if (!info.isDirectory() || agora - info.mtimeMs < UMA_HORA) continue;
      rmSync(caminho, { recursive: true, force: true });
      apagadas++;
    } catch {
      /* presa ou já apagada: a próxima abertura tenta de novo */
    }
  }
  return apagadas;
}
