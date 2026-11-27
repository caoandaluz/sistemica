// Catálogo IPC da Etapa 1 (contrato 4). Cada canal confere o remetente (só o quadro principal da janela, servido pelo
// esquema próprio), valida a entrada com zod e não devolve texto de comentário em mensagem de erro nem o grava no
// registro do console. Os canais de dados exigem projeto aberto; os que gravam (lote, desfazer, refazer) exigem
// também o nome de quem usa e um projeto que não esteja só em leitura. O modo administrador é conferido no motor.
import { app, dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { AlvoZ, EntradaLoteZ } from '../compartilhado/operacoes';
import type { Preferencias, Recusa, ResultadoDesfazer, ResultadoLote, Segmento, SemProjeto } from '../compartilhado/tipos';
import { codigosComContagem, ficha, historicoDoAlvo, linhasTabela } from './db/consultas';
import { aplicarLote, ErroOperacao, ErroPermissao, type Contexto } from './db/motor';
import { conferirReconstrucao } from './db/reconstruir';
import { ErroPreferencia, gravarPreferencias, lerPreferencias, mudarPreferencia, PreferenciasZ } from './preferencias';
import type { PreparoEmbutido } from './projeto/embutido';
import { instalarPacote } from './projeto/pacote';
import { abrirProjeto, fecharProjeto, listarProjetos, type ProjetoAberto } from './projeto/projetos';
import { provaBanco } from './prova';

export type OpcoesIpc = {
  janela: () => BrowserWindow | null;
  /** Servidor do electron-vite (só na build de desenvolvimento). */
  origemDev?: string | undefined;
  /** Raiz dos projetos instalados (contrato 1.5). */
  raiz: string;
  /** `<userData>/preferencias.json` (contrato 2.4). */
  arquivoPreferencias: string;
  /** Gancho de teste `SISTEMICA_PACOTE` (contrato 4.1): substitui o diálogo de `projeto.abrirPacote`. */
  pacoteDeTeste?: string | undefined;
  /** Cria o banco ao instalar um pacote (padrão: no processo principal; o app passa a versão numa thread à parte). */
  criarBanco?: (pasta: string) => unknown;
  /** Projeto embutido no instalador "com projeto", instalado na partida (`projeto.embutido`). */
  embutido?: PreparoEmbutido;
  /** Conta as chamadas por canal em `chamadas` (só com `SISTEMICA_TESTE`, fora do instalador). */
  contarChamadas?: boolean;
};

export const MENSAGEM_GENERICA = 'Não foi possível concluir a ação.';
export const MENSAGEM_SEM_NOME = 'Informe seu nome em Configurações.';
const SEM_PROJETO: SemProjeto = { erro: 'sem-projeto' };
const PRAZO_DESCARGA_MS = 3000;

/** Chamadas por canal (gancho de teste `__sistemicaChamadas`). */
export const chamadas: Record<string, number> = {};

type Remetente = Pick<IpcMainInvokeEvent, 'sender' | 'senderFrame'>;

/** Só o quadro principal da janela principal, com a página servida pelo esquema próprio (ou o servidor de desenvolvimento). */
export function remetenteValido(e: Remetente, janela: BrowserWindow | null, origemDev?: string): boolean {
  const f = e.senderFrame;
  if (!f || !janela || janela.isDestroyed() || e.sender !== janela.webContents || f !== janela.webContents.mainFrame) return false;
  try {
    const u = new URL(f.url);
    if (u.protocol === 'sistemica:' && u.hostname === 'app') return true;
    return !!origemDev && u.origin === new URL(origemDev).origin;
  } catch {
    return false;
  }
}

/**
 * Registro no console de um erro inesperado: só o canal, a classe, o código e a mensagem. Erro de sintaxe (JSON) pode
 * citar o conteúdo lido: dele, só a classe.
 */
function registrar(canal: string, e: unknown): void {
  if (!(e instanceof Error)) {
    console.error(`[${canal}] falha sem classe`);
    return;
  }
  const { code } = e as { code?: unknown };
  const codigo = typeof code === 'string' ? ` (${code})` : '';
  console.error(`[${canal}] ${e.name}${codigo}${e instanceof SyntaxError ? '' : `: ${e.message}`}`);
}

const curto = (s: string) => (s.length > 200 ? `${s.slice(0, 199)}…` : s);

/** Erro simples do motor (aplicarEvento, gravarLote): mensagens só com números, tipos e alvos, sem texto. */
const erroDoMotor = (e: unknown): e is Error => e instanceof Error && e.constructor === Error && !('code' in e);

const Nada = z.undefined();
const EmbutidoZ = z.union([z.undefined(), z.object({ esperar: z.literal(true) }).strict()]);
const IdProjetoZ = z.object({ idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/) }).strict();
const PreferenciaZ = z.object({ chave: PreferenciasZ.keyof(), valor: z.unknown() }).strict();
const LinhasZ = z.object({ alvos: z.array(AlvoZ).max(5000) }).strict();
const TranscricaoZ = z.object({ video: z.enum(['L', 'E']) }).strict();
const HistoricoZ = z.object({ alvo: AlvoZ.optional(), pagina: z.number().int().min(0).max(1_000_000) }).strict();

export type Canais = {
  /** Fecha o banco do projeto aberto (ao fechar a janela ou sair). */
  fecharProjetoAtual(): void;
  /** Descarga ao fechar: manda `app.antesDeFechar` e espera `app.prontoParaFechar` por até 3 s. */
  descarregar(janela: BrowserWindow): Promise<void>;
};

export function registrarCanais(o: OpcoesIpc): Canais {
  let atual: ProjetoAberto | null = null;
  let aoFicarPronto: (() => void) | null = null;

  const fecharProjetoAtual = () => {
    const p = atual;
    atual = null;
    if (!p) return;
    try {
      fecharProjeto(p);
    } catch (e) {
      registrar('projeto.fechar', e);
    }
  };

  function canal<E>(nome: string, esquema: z.ZodType<E>, fn: (entrada: E) => unknown): void {
    ipcMain.handle(nome, async (e, entrada: unknown) => {
      if (o.contarChamadas) chamadas[nome] = (chamadas[nome] ?? 0) + 1;
      if (!remetenteValido(e, o.janela(), o.origemDev)) throw new Error('remetente recusado');
      const lida = esquema.safeParse(entrada);
      if (!lida.success) {
        console.error(`[${nome}] entrada inválida em ${lida.error.issues.map((i) => i.path.join('.') || '(raiz)').join(', ')}`);
        throw new Error('Pedido inválido.');
      }
      try {
        return await fn(lida.data);
      } catch (err) {
        if (err instanceof ErroOperacao) throw new Error(curto(err.message));
        registrar(nome, err);
        throw new Error(MENSAGEM_GENERICA);
      }
    });
  }

  /** Canal de leitura que exige projeto aberto. */
  function dados<E>(nome: string, esquema: z.ZodType<E>, fn: (p: ProjetoAberto, entrada: E) => unknown): void {
    canal(nome, esquema, (entrada) => (atual ? fn(atual, entrada) : SEM_PROJETO));
  }

  /** Canal que grava: projeto aberto, não só leitura, com nome; toda falha vira `Recusa`, com a pilha. */
  function gravacao(nome: string, fn: (p: ProjetoAberto, ctx: Contexto, entrada: unknown) => ResultadoLote | ResultadoDesfazer | Recusa): void {
    canal(nome, z.unknown(), (entrada): ResultadoLote | ResultadoDesfazer | Recusa | SemProjeto => {
      const p = atual;
      if (!p) return SEM_PROJETO;
      const recusa = (motivo: string): Recusa => ({ recusado: true, motivo, pilha: p.pilha.estado(p.banco) });
      if (p.somenteLeitura) return recusa(p.motivo ? `Este projeto está aberto só para leitura: ${p.motivo}` : 'Este projeto está aberto só para leitura.');
      let prefs: Preferencias;
      try {
        prefs = lerPreferencias(o.arquivoPreferencias);
      } catch (e) {
        registrar(nome, e); // arquivo de preferências preso: recusa sem trocar as preferências pelo padrão
        return recusa(MENSAGEM_GENERICA);
      }
      const autor = prefs.nome.trim();
      if (!autor) return recusa(MENSAGEM_SEM_NOME);
      const ctx: Contexto = { autor, agora: () => new Date().toISOString(), admin: prefs.modoAdministrador };
      try {
        return fn(p, ctx, entrada);
      } catch (e) {
        if (e instanceof ErroPermissao) return recusa(e.message);
        if (e instanceof ErroOperacao) return recusa(curto(`Não foi possível aplicar: ${e.message}`));
        registrar(nome, e);
        if (erroDoMotor(e)) return recusa('Não foi possível aplicar: os dados do projeto não conferem com a ação.');
        return recusa(MENSAGEM_GENERICA);
      }
    });
  }

  canal('app.versao', Nada, () => app.getVersion());
  canal('prova.banco', Nada, () => provaBanco());

  canal('preferencias.obter', Nada, () => lerPreferencias(o.arquivoPreferencias));
  canal('preferencias.mudar', PreferenciaZ, ({ chave, valor }) => {
    try {
      mudarPreferencia(o.arquivoPreferencias, chave, valor);
    } catch (e) {
      // valor fora do esquema: a mensagem só tem o nome da preferência; erro de disco vira a mensagem genérica
      if (e instanceof ErroPreferencia) throw new ErroOperacao(e.message);
      throw e;
    }
  });

  canal('projeto.abrirPacote', Nada, async () => {
    let zip = o.pacoteDeTeste;
    if (!zip) {
      const j = o.janela();
      const opcoes = { title: 'Abrir pacote do projeto', filters: [{ name: 'Pacote do Sistemica', extensions: ['zip'] }], properties: ['openFile' as const] };
      const r = j ? await dialog.showOpenDialog(j, opcoes) : await dialog.showOpenDialog(opcoes);
      if (r.canceled || !r.filePaths[0]) return { erro: 'cancelado' };
      zip = r.filePaths[0];
    }
    try {
      return await instalarPacote(zip, o.raiz, o.criarBanco ? { criarBanco: o.criarBanco } : {});
    } catch (e) {
      registrar('projeto.abrirPacote', e);
      return { erro: 'falha', detalhe: 'Não foi possível instalar o pacote. Confira o espaço livre no disco e tente de novo.' };
    }
  });
  // sem entrada: o estado agora; `{ esperar: true }`: o estado quando a instalação da partida terminar
  canal('projeto.embutido', EmbutidoZ, (entrada) =>
    !o.embutido ? { estado: 'nenhum' } : entrada?.esperar ? o.embutido.esperar() : o.embutido.estado(),
  );
  canal('projeto.listar', Nada, () => listarProjetos(o.raiz, lerPreferencias(o.arquivoPreferencias)));
  canal('projeto.abrir', IdProjetoZ, ({ idProjeto }) => {
    fecharProjetoAtual(); // um projeto aberto por vez: o banco anterior fecha antes
    let r: ReturnType<typeof abrirProjeto>;
    try {
      r = abrirProjeto(o.raiz, idProjeto);
    } catch (e) {
      registrar('projeto.abrir', e);
      return { erro: 'banco-danificado', backups: [] };
    }
    if ('erro' in r) {
      console.error(`[projeto.abrir] ${r.erro}: ${r.detalhe}`);
      return { erro: 'banco-danificado', backups: [] };
    }
    r.pilha.zerar();
    atual = r;
    try {
      const prefs = lerPreferencias(o.arquivoPreferencias);
      gravarPreferencias(o.arquivoPreferencias, { ...prefs, ultimoProjeto: idProjeto, abertoEm: { ...prefs.abertoEm, [idProjeto]: new Date().toISOString() } });
    } catch (e) {
      registrar('projeto.abrir', e); // a data de abertura não impede abrir
    }
    return { somenteLeitura: r.somenteLeitura, ...(r.motivo ? { motivo: r.motivo } : {}), videoDisponivel: { ...r.videoDisponivel } };
  });
  dados('projeto.mostrarPasta', Nada, async (p) => {
    const falha = await shell.openPath(p.pasta);
    if (falha) console.error('[projeto.mostrarPasta] o sistema não abriu a pasta');
  });

  dados('tabela.obter', Nada, (p) => linhasTabela(p.banco));
  dados('tabela.linhas', LinhasZ, (p, { alvos }) => linhasTabela(p.banco, alvos));
  dados('comentario.obter', AlvoZ, (p, alvo) => ficha(p.banco, alvo));
  dados('transcricao.obter', TranscricaoZ, (p, { video }) => JSON.parse(readFileSync(join(p.pasta, 'origem', `transcricao-${video}.json`), 'utf8')) as Segmento[]);
  dados('livro.obter', Nada, (p) => codigosComContagem(p.banco));
  dados('pilha.obter', Nada, (p) => p.pilha.estado(p.banco));
  dados('historico.consultar', HistoricoZ, (p, { alvo, pagina }) => historicoDoAlvo(p.banco, alvo, pagina));
  // as diferenças podem citar trechos de comentário: só voltam à interface, nunca vão para o registro
  dados('reconstruir.conferir', Nada, (p) => conferirReconstrucao(p.pasta, p.banco));

  gravacao('lote.aplicar', (p, ctx, entrada) => {
    const lida = EntradaLoteZ.safeParse(entrada);
    if (!lida.success) {
      console.error(`[lote.aplicar] entrada inválida em ${lida.error.issues.map((i) => i.path.join('.') || '(raiz)').join(', ')}`);
      return { recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: p.pilha.estado(p.banco) };
    }
    const r = aplicarLote(p.banco, lida.data, ctx);
    p.pilha.registrar(r.lote, lida.data.descricao);
    return { ...r, pilha: p.pilha.estado(p.banco) };
  });
  for (const nome of ['desfazer', 'refazer'] as const) {
    gravacao(nome, (p, ctx, entrada) => {
      if (entrada !== undefined) return { recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: p.pilha.estado(p.banco) };
      const r = nome === 'desfazer' ? p.pilha.desfazer(p.banco, ctx) : p.pilha.refazer(p.banco, ctx);
      const pilha = p.pilha.estado(p.banco);
      return 'recusado' in r ? { ...r, pilha } : { lote: r.lote, resumo: r.resumo, avisos: [], alvos: r.alvos, pilha };
    });
  }

  canal('app.prontoParaFechar', Nada, () => {
    aoFicarPronto?.();
  });

  return {
    fecharProjetoAtual,
    descarregar(janela) {
      return new Promise<void>((pronto) => {
        const fim = () => {
          clearTimeout(relogio);
          if (aoFicarPronto === fim) aoFicarPronto = null;
          pronto();
        };
        const relogio = setTimeout(fim, PRAZO_DESCARGA_MS);
        aoFicarPronto = fim;
        try {
          if (janela.isDestroyed() || janela.webContents.isCrashed()) fim();
          else janela.webContents.send('app.antesDeFechar');
        } catch {
          fim();
        }
      });
    },
  };
}
