// Projeto embutido no instalador "com projeto" (docs/decisoes/instaladores.md): o pacote .zip vem em
// `<resources>/projeto/` e, na primeira partida, é instalado pelo mesmo caminho de "Abrir pacote" (`instalarPacote`:
// lista fechada, tetos, SHA-256, `.instalando` e só então o nome final). Nenhum outro caminho de instalação existe.
// O resultado fica registrado em `<userData>/projeto-embutido.json`, para nunca tentar de novo o mesmo pacote.
// Sem import de Electron: quem chama passa as pastas (os testes rodam em Node).
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { EstadoEmbutido } from '../../compartilhado/tipos';
import { instalarPacote, type ResultadoInstalacao } from './pacote';

export type { EstadoEmbutido };

/** Nome do pacote dentro de `<resources>/projeto/` (scripts/instalador-projeto.cjs). Outro nome `.zip` também vale. */
export const NOME_EMBUTIDO = 'Sistemica-projeto.zip';

export const DETALHE_FALHA =
  'Não foi possível preparar o projeto da pesquisa que veio com o instalador. Confira o espaço livre no disco: o Sistemica tenta de novo na próxima vez que abrir. Se preferir, use "Abrir pacote".';

const detalheInvalido = (motivo: string) =>
  `O projeto da pesquisa que veio com o instalador não pôde ser instalado. ${motivo} Use "Abrir pacote" com o pacote .zip do projeto.`;

/** Resultados que encerram o assunto: o mesmo pacote nunca é tentado de novo. Falha de disco não entra (tenta na próxima partida). */
const RegistroZ = z
  .object({
    formato: z.literal(1),
    pacotes: z.record(
      z.string(),
      z.object({ resultado: z.enum(['instalado', 'ja-instalado', 'invalido']), idProjeto: z.string().optional(), em: z.string() }).strict(),
    ),
  })
  .strict();
type Registro = z.infer<typeof RegistroZ>;

export type PacoteEmbutido = { arquivo: string; chave: string };

/**
 * O pacote embutido em `pasta` (o primeiro `.zip` em ordem de nome), com a chave que o identifica no registro: nome,
 * tamanho e data. Pasta ausente ou sem `.zip`: `null`.
 */
export function acharPacoteEmbutido(pasta: string): PacoteEmbutido | null {
  let nomes: string[];
  try {
    nomes = readdirSync(pasta);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT' || (e as NodeJS.ErrnoException).code === 'ENOTDIR') return null;
    throw e;
  }
  for (const nome of nomes.filter((n) => /\.zip$/i.test(n)).sort()) {
    const arquivo = join(pasta, nome);
    const info = statSync(arquivo);
    if (!info.isFile()) continue;
    return { arquivo, chave: `${nome}|${info.size}|${Math.floor(info.mtimeMs)}` };
  }
  return null;
}

/** Registro ausente ou ilegível vira vazio: no pior caso, a próxima tentativa responde `ja-instalado` e nada muda. */
export function lerRegistro(arquivo: string): Registro {
  try {
    const r = RegistroZ.safeParse(JSON.parse(readFileSync(arquivo, 'utf8').replace(/^﻿/, '')));
    if (r.success) return r.data;
  } catch {
    /* ausente ou JSON quebrado */
  }
  return { formato: 1, pacotes: {} };
}

function gravarRegistro(arquivo: string, r: Registro): void {
  mkdirSync(dirname(arquivo), { recursive: true });
  const provisorio = `${arquivo}.provisorio`;
  const fd = openSync(provisorio, 'w');
  try {
    writeSync(fd, `${JSON.stringify(RegistroZ.parse(r), null, 2)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(provisorio, arquivo);
}

/** Só a classe e o código do erro (nada de conteúdo do pacote). */
function registrarErro(onde: string, e: unknown): void {
  const { code } = (e ?? {}) as { code?: unknown };
  console.error(`[projeto.embutido] ${onde}: ${e instanceof Error ? e.name : 'falha sem classe'}${typeof code === 'string' ? ` (${code})` : ''}`);
}

export type OpcoesEmbutido = {
  /** `<resources>/projeto` no instalador, o gancho de teste fora dele, ou `undefined` (nada a fazer). */
  pasta: string | undefined;
  /** Raiz dos projetos (contrato 1.5), a mesma de "Abrir pacote". */
  raiz: string;
  /** `<userData>/projeto-embutido.json`. */
  arquivoRegistro: string;
  /**
   * Apaga o pacote embutido depois que o projeto ficou instalado (ou já estava): no instalador, ele não ocupa mais
   * ~280 MB na pasta do programa. Pacote recusado fica onde está.
   */
  apagarDepois?: boolean;
  /**
   * `instalarPacote` com as opções do processo principal (o banco criado numa thread à parte); os testes de unidade
   * também passam a sua. Padrão: `instalarPacote` sem opções.
   */
  instalar?: (zip: string, raiz: string) => Promise<ResultadoInstalacao>;
};

function apagarPacote(arquivo: string): void {
  try {
    rmSync(arquivo, { force: true, maxRetries: 3 });
  } catch (e) {
    registrarErro('apagar o pacote embutido', e); // fica para a próxima partida
  }
}

/**
 * O que há para fazer agora: o pacote embutido ainda não tratado, ou `null`. Leitura síncrona e rápida. Um pacote já
 * registrado como instalado (ou já instalado) que reaparece na pasta, com `apagarDepois`, é apagado aqui: reinstalar
 * o programa, ou uma versão nova feita com o mesmo pacote, devolve o mesmo arquivo com a mesma data (o NSIS guarda a
 * data original), e uma tentativa anterior de apagar pode ter falhado. Antes de apagar, confere que a pasta do
 * projeto ainda existe; se não existe (apagada à mão), o pacote volta a ser pendente e é instalado de novo.
 */
export function pendente(o: OpcoesEmbutido): PacoteEmbutido | null {
  if (!o.pasta) return null;
  let p: PacoteEmbutido | null;
  try {
    p = acharPacoteEmbutido(o.pasta);
  } catch (e) {
    registrarErro('pasta do pacote ilegível', e);
    return null;
  }
  if (!p) return null;
  const visto = lerRegistro(o.arquivoRegistro).pacotes[p.chave];
  if (!visto) return p;
  if (o.apagarDepois && visto.resultado !== 'invalido') {
    // o projeto foi apagado à mão e o mesmo instalador rodou de novo: instala de novo em vez de apagar a única cópia
    if (visto.idProjeto !== undefined && !existsSync(join(o.raiz, visto.idProjeto))) return p;
    apagarPacote(p.arquivo);
  }
  return null;
}

/** Instala o pacote pendente (se houver) e registra o resultado. Nunca rejeita. */
export async function instalarEmbutido(o: OpcoesEmbutido, p: PacoteEmbutido | null = pendente(o)): Promise<EstadoEmbutido> {
  if (!p) return { estado: 'nenhum' };
  let r: ResultadoInstalacao;
  try {
    r = await (o.instalar ?? instalarPacote)(p.arquivo, o.raiz);
  } catch (e) {
    registrarErro('instalação', e); // disco cheio, sem permissão: não registra, tenta de novo na próxima partida
    return { estado: 'erro', detalhe: DETALHE_FALHA };
  }
  const resultado = 'erro' in r ? r.erro : 'instalado';
  try {
    const reg = lerRegistro(o.arquivoRegistro);
    reg.pacotes[p.chave] = { resultado, ...('idProjeto' in r ? { idProjeto: r.idProjeto } : {}), em: new Date().toISOString() };
    gravarRegistro(o.arquivoRegistro, reg);
  } catch (e) {
    registrarErro('registro', e); // sem registro, a próxima partida tenta de novo e recebe ja-instalado
  }
  if (o.apagarDepois && resultado !== 'invalido') apagarPacote(p.arquivo);
  if (resultado === 'instalado') return { estado: 'pronto', idProjeto: (r as { idProjeto: string }).idProjeto };
  if (resultado === 'ja-instalado') return { estado: 'ja-instalado', idProjeto: (r as { idProjeto: string }).idProjeto };
  console.error('[projeto.embutido] pacote recusado');
  return { estado: 'erro', detalhe: detalheInvalido((r as { detalhe: string }).detalhe) };
}

export type PreparoEmbutido = {
  /** Estado agora (síncrono). */
  estado(): EstadoEmbutido;
  /** Estado quando a instalação desta partida terminar (na hora, se não há nada a instalar). */
  esperar(): Promise<EstadoEmbutido>;
};

/**
 * Na partida do processo principal: se há pacote embutido pendente, o estado vira `instalando` na hora (antes de
 * qualquer pedido da interface) e a instalação começa quando `comecar` se cumprir (a janela já à vista: extrair
 * ~280 MB e criar o banco ocupam o processo principal, e a janela demoraria a aparecer). O resultado fica guardado
 * para `projeto.embutido`.
 */
export function prepararEmbutido(o: OpcoesEmbutido, comecar: Promise<unknown> = Promise.resolve()): PreparoEmbutido {
  const p = pendente(o);
  let atual: EstadoEmbutido = p ? { estado: 'instalando' } : { estado: 'nenhum' };
  const fim = (p ? comecar.catch(() => undefined).then(() => instalarEmbutido(o, p)) : Promise.resolve(atual)).then((e) => (atual = e));
  return { estado: () => atual, esperar: () => fim };
}
