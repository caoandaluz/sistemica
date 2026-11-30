// O estado da janela Agrupar: o rascunho do esquema que está sendo editado (um `Esquema` do contrato 2.5, válido a cada
// passo), a seleção de categorias da lista, o grupo em foco e a última mensagem para o leitor de tela. Nada aqui grava:
// o rascunho só vive na interface até ser salvo ou aplicado pelos canais `esquema.*` (Tarefa 9b, que lê `rascunhoAtual()`).
//
// De onde o rascunho vem e o que acontece com ele depois de um lote, desfazer, refazer, restauração ou `recarregarTudo`
// (decisão da Tarefa 9a, registrada em docs/decisoes/revisao-etapa3.md):
// - nasce, na primeira vez que a janela abre no projeto, do esquema ativo (lido pelo `esquemaVigente`, com o livro de
//   agora), ou vazio ("Novo esquema") se não há esquema ativo;
// - enquanto ninguém mexeu nele, acompanha o esquema ativo: se o ativo muda (aplicar, desfazer, restaurar), o rascunho
//   recomeça do novo ativo;
// - depois de editado, nunca é descartado sem o usuário pedir: o ativo pode mudar que o rascunho fica como estava (com
//   um aviso); "Recomeçar do esquema ativo" o descarta de propósito; se o novo ativo é igual ao rascunho (ele foi
//   aplicado), o rascunho volta a acompanhar o ativo, sem aviso;
// - fechar e abrir a janela não muda o rascunho;
// - se o livro muda (uma restauração reativa ou desativa códigos), o rascunho é conferido de novo (`conciliarComLivro`):
//   categorias que não estão mais ativas saem, grupo vazio sai, com aviso;
// - um projeto aberto (de novo ou outro) começa do zero.
//
// Tarefa 9b (decisões em docs/decisoes/revisao-etapa3.md): o rascunho pode partir também de um esquema salvo (o
// proposto entre eles) ou de um esquema novo, vazio; só o que partiu do esquema ativo (`fonte: 'ativo'`) o acompanha.
// Salvar liga o rascunho ao esquema salvo e zera "alterado" (ele é igual ao que foi gravado). Cada edição guarda o
// rascunho anterior num histórico imutável (os `Esquema` nunca são mudados no lugar), e "Desfazer no rascunho" volta
// um passo; abrir outro esquema, recomeçar ou acompanhar o ativo começam um histórico novo. Enquanto há simulação, ela
// segue o rascunho: cada edição troca o esquema simulado (a simulação nunca grava).
//
// Revisão final da Etapa 3: as comparações usam `chaveEsquema` (os códigos de cada grupo sem importar a ordem), porque
// um esquema salvo antes de os códigos ficarem na ordem do livro entra reordenado e continua o mesmo; e, depois de uma
// restauração, o vínculo com o esquema salvo é conferido com a lista relida (`conferirVinculo`): se o id sumiu ou guarda
// outro conteúdo, o rascunho fica sem esquema salvo, com mudanças, e um alerta.
import { chaveEsquema, type CodigoLivro, type Esquema, type GrupoEsquema } from '../../compartilhado/esquema';
import type { EsquemaSalvo } from '../../compartilhado/tipos';
import { lojaRecorte, simular } from '../analise/lojaRecorte';
import { aoAbrirProjeto, aoRecarregarTudo } from '../estado/app';
import { criarLoja } from '../estado/loja';
import { listarEsquemas } from '../estado/lotes';
import {
  apagarGrupo,
  conciliarComLivro,
  criarGrupo,
  esquemaVazio,
  juntarGrupos,
  moverParaGrupo,
  mudarModo,
  renomearGrupo,
  tirarDoGrupo,
  type ModoGrupo,
  type ResultadoEdicao,
} from './edicaoEsquema';

export type Mensagem = { texto: string; alerta: boolean; n: number };

/** De onde o rascunho partiu: o esquema ativo (e o acompanha enquanto não for mexido), um esquema novo ou um salvo. */
export type FonteRascunho = 'ativo' | 'novo' | 'salvo';

/** Passos do "Desfazer no rascunho", no máximo. */
export const MAXIMO_HISTORICO = 100;

export type EstadoAgrupar = {
  /** Projeto do rascunho (`null`: nada ainda). */
  projeto: string | null;
  rascunho: Esquema | null;
  /** O esquema ativo de que o rascunho partiu (`chaveEsquema`; `''` = nenhum), para saber se o ativo mudou depois. */
  origem: string;
  /** O rascunho difere do esquema de que partiu (ou do último salvamento). */
  alterado: boolean;
  fonte: FonteRascunho;
  /** O esquema salvo ligado ao rascunho (aberto dele ou salvo nele), ou `null`. */
  salvo: { id: number; nome: string } | null;
  /** Chave (`chaveEsquema`, os códigos de cada grupo sem importar a ordem) do esquema de que o rascunho partiu ou do
   *  último salvamento (`alterado` compara com ela). */
  base: string;
  /** Rascunhos anteriores, do mais antigo ao mais recente (o "Desfazer no rascunho" tira o último). */
  historico: readonly Esquema[];
  /** Categorias selecionadas na lista (ids de código), na ordem em que foram escolhidas. */
  selecao: string[];
  /** Ponto de partida do Shift (clique ou teclado). */
  ancora: string | null;
  /** O grupo em foco (o último em que se clicou ou entrou pelo teclado; o painel de impacto da Tarefa 9b o mostra). */
  foco: string | null;
  /** O grupo cujo nome está aberto para edição (depois de criar um grupo, o nome já vem aberto). */
  renomeando: string | null;
  mensagem: Mensagem | null;
};

function inicial(): EstadoAgrupar {
  return {
    projeto: null,
    rascunho: null,
    origem: '',
    alterado: false,
    fonte: 'ativo',
    salvo: null,
    base: '',
    historico: [],
    selecao: [],
    ancora: null,
    foco: null,
    renomeando: null,
    mensagem: null,
  };
}

export const lojaAgrupar = criarLoja<EstadoAgrupar>(inicial());

export function reiniciarAgrupar(): void {
  lojaAgrupar.definir(inicial());
}

aoAbrirProjeto(reiniciarAgrupar);

// a simulação segue o rascunho: uma edição (ou desfazer, ou abrir outro esquema) troca o esquema simulado
lojaAgrupar.assinar(() => {
  const r = lojaAgrupar.obter().rascunho;
  const sim = lojaRecorte.obter().simulacao;
  if (sim !== null && r !== null && sim !== r) simular(r);
});

/** Liga a simulação do rascunho em todas as telas (nada é gravado). */
export function simularRascunho(): void {
  const r = lojaAgrupar.obter().rascunho;
  if (r) simular(r);
}

let nMensagem = 0;
function mensagem(texto: string, alerta = false): Mensagem {
  return { texto, alerta, n: ++nMensagem };
}

/** O rascunho que está na tela (a Tarefa 9b simula, salva e aplica este). */
export function rascunhoAtual(): Esquema | null {
  return lojaAgrupar.obter().rascunho;
}

const lista = (nomes: readonly string[]) => (nomes.length <= 1 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`);
const aspas = (s: string) => `"${s}"`;
const categorias = (n: number) => (n === 1 ? '1 categoria' : `${n} categorias`);

function avisoDeRemovidos(removidos: readonly GrupoEsquema[]): string {
  if (removidos.length === 0) return '';
  const nomes = lista(removidos.map((g) => aspas(g.nome)));
  return removidos.length === 1 ? ` O grupo ${nomes} ficou vazio e saiu.` : ` Os grupos ${nomes} ficaram vazios e saíram.`;
}

/**
 * Põe o rascunho em dia com o projeto, o esquema ativo e o livro (regras no topo do arquivo). A janela chama a cada
 * desenho em que um dos três mudou; sem mudança, não toca no estado.
 */
export function sincronizar(projeto: string, ativo: Esquema | null, livro: readonly CodigoLivro[]): void {
  const s = lojaAgrupar.obter();
  const chaveAtivo = chaveEsquema(ativo);
  const novoProjeto = s.projeto !== projeto;
  if (novoProjeto || s.rascunho === null || (s.fonte === 'ativo' && !s.alterado && s.origem !== chaveAtivo)) {
    const rascunho = ativo ? conciliarComLivro(ativo, livro).esquema : esquemaVazio();
    const acompanhou = !novoProjeto && s.rascunho !== null;
    lojaAgrupar.definir({
      ...(novoProjeto ? inicial() : {}),
      projeto,
      rascunho,
      origem: chaveAtivo,
      alterado: false,
      fonte: 'ativo',
      salvo: null,
      base: chaveEsquema(rascunho),
      historico: [],
      selecao: novoProjeto ? [] : s.selecao,
      foco: novoProjeto ? null : rascunho.grupos.some((g) => g.id === s.foco) ? s.foco : null,
      renomeando: null,
      mensagem: acompanhou
        ? mensagem(ativo ? `O esquema ativo mudou; o rascunho agora parte de ${aspas(rascunho.nome)}.` : 'O esquema ativo foi tirado; o rascunho recomeçou vazio.')
        : novoProjeto
          ? null
          : s.mensagem,
    });
    if (!novoProjeto) conferirLivro(livro);
    return;
  }
  if (s.origem !== chaveAtivo) {
    if (chaveEsquema(s.rascunho) === chaveAtivo) {
      // o novo ativo é o próprio rascunho (ele foi aplicado): sem aviso; o que partiu do ativo volta a acompanhá-lo
      lojaAgrupar.definir(s.fonte === 'ativo' ? { origem: chaveAtivo, alterado: false, base: chaveAtivo } : { origem: chaveAtivo });
    } else if (s.fonte !== 'ativo' && !s.alterado) {
      // aberto de um esquema salvo, ou novo, e não mexido: não acompanha o ativo; só diz que ele mudou
      lojaAgrupar.definir({ origem: chaveAtivo, mensagem: mensagem('O esquema ativo mudou. O rascunho continua com o esquema que você abriu.') });
    } else {
      // editado: fica como está; avisa uma vez
      lojaAgrupar.definir({ origem: chaveAtivo, mensagem: mensagem('O esquema ativo mudou. O seu rascunho continua como estava; use "Recomeçar do esquema ativo" para partir do novo.') });
    }
  }
  conferirLivro(livro);
}

/** Tira do rascunho e da seleção o que não está mais ativo no livro. */
function conferirLivro(livro: readonly CodigoLivro[]): void {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return;
  const ativos = new Set(livro.filter((c) => c.ativo && c.id !== 'SEM').map((c) => c.id));
  const selecao = s.selecao.filter((c) => ativos.has(c));
  const r = conciliarComLivro(s.rascunho, livro);
  const parte: Partial<EstadoAgrupar> = {};
  if (selecao.length !== s.selecao.length) {
    parte.selecao = selecao;
    if (s.ancora !== null && !ativos.has(s.ancora)) parte.ancora = null;
  }
  if (r.esquema !== s.rascunho) {
    parte.rascunho = r.esquema;
    // aberto de um salvo (ou novo): o rascunho conferido com o livro difere do que está salvo (revisão da 9b); o que
    // partiu do ativo fica como na 9a
    if (s.fonte !== 'ativo') parte.alterado = chaveEsquema(r.esquema) !== s.base;
    if (s.foco !== null && !r.esquema.grupos.some((g) => g.id === s.foco)) parte.foco = null;
    if (s.renomeando !== null && !r.esquema.grupos.some((g) => g.id === s.renomeando)) parte.renomeando = null;
  }
  // só a ordem dos códigos mudou (a do livro): o rascunho fica em dia, sem aviso
  if (r.esquema !== s.rascunho && r.mudouConteudo) {
    const partes: string[] = [];
    if (r.codigosTirados.length > 0) partes.push(`${categorias(r.codigosTirados.length)} ${r.codigosTirados.length === 1 ? 'saiu do rascunho porque não está mais ativa' : 'saíram do rascunho porque não estão mais ativas'} no livro (${r.codigosTirados.join(', ')}).`);
    const removidos = avisoDeRemovidos(r.gruposTirados).trim();
    if (removidos) partes.push(removidos);
    if (partes.length === 0) partes.push('O rascunho foi conferido com o livro de códigos atual.');
    parte.mensagem = mensagem(partes.join(' '));
  }
  if (Object.keys(parte).length > 0) lojaAgrupar.definir(parte);
}

/** Descarta o rascunho e recomeça do esquema ativo (ou vazio). */
export function recomecar(ativo: Esquema | null, livro: readonly CodigoLivro[]): void {
  const rascunho = ativo ? conciliarComLivro(ativo, livro).esquema : esquemaVazio();
  lojaAgrupar.definir({
    rascunho,
    origem: chaveEsquema(ativo),
    alterado: false,
    fonte: 'ativo',
    salvo: null,
    base: chaveEsquema(rascunho),
    historico: [],
    foco: null,
    renomeando: null,
    mensagem: mensagem(ativo ? `O rascunho recomeçou do esquema ativo, ${aspas(rascunho.nome)}.` : 'O rascunho recomeçou vazio.'),
  });
}

// ---- seleção ----

export function selecionar(selecao: readonly string[], ancora: string | null): void {
  lojaAgrupar.definir({ selecao: [...selecao], ancora });
}

export function limparSelecao(): void {
  const s = lojaAgrupar.obter();
  if (s.selecao.length > 0 || s.ancora !== null) lojaAgrupar.definir({ selecao: [], ancora: null });
}

export function focarGrupo(id: string | null): void {
  if (lojaAgrupar.obter().foco !== id) lojaAgrupar.definir({ foco: id });
}

export function abrirNome(id: string | null): void {
  if (lojaAgrupar.obter().renomeando !== id) lojaAgrupar.definir({ renomeando: id });
}

/** Mensagem para o leitor de tela (e a faixa da janela), fora de uma edição. */
export function avisar(texto: string, alerta = false): void {
  lojaAgrupar.definir({ mensagem: mensagem(texto, alerta) });
}

// ---- edição ----

/** Aplica uma edição ao rascunho; recusada, mostra o motivo e devolve `null`. */
function editar(r: ResultadoEdicao, descrever: (r: Extract<ResultadoEdicao, { ok: true }>, antes: Esquema) => string, extra: Partial<EstadoAgrupar> = {}): Extract<ResultadoEdicao, { ok: true }> | null {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return null;
  if (!r.ok) {
    lojaAgrupar.definir({ mensagem: mensagem(r.motivo, true) });
    return null;
  }
  const mudou = r.esquema !== s.rascunho;
  const vivos = new Set(r.esquema.grupos.map((g) => g.id));
  lojaAgrupar.definir({
    rascunho: r.esquema,
    // "alterado" compara com o esquema de que o rascunho partiu (ou o último salvamento): desfazer até ele volta a "sem mudanças"
    alterado: mudou ? chaveEsquema(r.esquema) !== s.base : s.alterado,
    historico: mudou ? [...s.historico, s.rascunho].slice(-MAXIMO_HISTORICO) : s.historico,
    foco: r.grupo ?? (s.foco !== null && vivos.has(s.foco) ? s.foco : null),
    renomeando: s.renomeando !== null && vivos.has(s.renomeando) ? s.renomeando : null,
    mensagem: mensagem(descrever(r, s.rascunho) + avisoDeRemovidos(r.removidos)),
    ...extra,
  });
  return r;
}

const nomeDoGrupo = (e: Esquema, id: string | null) => e.grupos.find((g) => g.id === id)?.nome ?? '';

/** Grupo novo com as categorias (a seleção, se nada for dito); o nome dele já abre para edição. */
export function criarComCategorias(livro: readonly CodigoLivro[], modo: ModoGrupo, codigos?: readonly string[]): string | null {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return null;
  const cs = codigos ?? s.selecao;
  const r = editar(
    criarGrupo(s.rascunho, livro, { codigos: cs, modo }),
    (r) => `Grupo ${aspas(nomeDoGrupo(r.esquema, r.grupo))} criado ${modo === 'fundir' ? 'no modo Fundir ' : ''}com ${categorias(new Set(cs).size)}. Dê um nome a ele.`,
    codigos ? {} : { selecao: [], ancora: null },
  );
  if (!r) return null;
  lojaAgrupar.definir({ renomeando: r.grupo });
  return r.grupo;
}

/** As categorias (a seleção, se nada for dito) vão para o grupo. */
export function adicionarAoGrupo(livro: readonly CodigoLivro[], grupo: string, codigos?: readonly string[]): boolean {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return false;
  const cs = codigos ?? s.selecao;
  return (
    editar(
      moverParaGrupo(s.rascunho, livro, cs, grupo),
      (r, antes) =>
        r.esquema === antes
          ? `Já estavam no grupo ${aspas(nomeDoGrupo(antes, grupo))}.`
          : `${categorias(new Set(cs).size)} no grupo ${aspas(nomeDoGrupo(r.esquema, grupo))}.`,
      codigos ? {} : { selecao: [], ancora: null },
    ) !== null
  );
}

export function tirarCategorias(codigos: readonly string[], nomeDe: (codigo: string) => string): boolean {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return false;
  const emGrupo = codigos.filter((c) => s.rascunho!.grupos.some((g) => g.codigos.includes(c)));
  if (emGrupo.length === 0) return false;
  return (
    editar(tirarDoGrupo(s.rascunho, emGrupo), (_r, antes) =>
      emGrupo.length === 1
        ? `${aspas(nomeDe(emGrupo[0]!))} saiu do grupo ${aspas(antes.grupos.find((g) => g.codigos.includes(emGrupo[0]!))?.nome ?? '')}.`
        : `${categorias(emGrupo.length)} saíram dos grupos.`,
    ) !== null
  );
}

/** Renomeia; recusado, devolve o motivo (o campo continua aberto com ele). */
export function renomear(livro: readonly CodigoLivro[], grupo: string, nome: string): string | null {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return null;
  const atual = s.rascunho.grupos.find((g) => g.id === grupo);
  if (atual && atual.nome === nome.trim()) {
    lojaAgrupar.definir({ renomeando: null });
    return null;
  }
  const r = renomearGrupo(s.rascunho, livro, grupo, nome);
  if (!r.ok) return r.motivo;
  editar(r, (r) => `Grupo renomeado para ${aspas(nomeDoGrupo(r.esquema, grupo))}.`, { renomeando: null });
  return null;
}

export function trocarModo(grupo: string, modo: ModoGrupo): void {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return;
  editar(mudarModo(s.rascunho, grupo, modo), (r) => `${aspas(nomeDoGrupo(r.esquema, grupo))} agora no modo ${modo === 'fundir' ? 'Fundir' : 'Agrupar'}.`);
}

/** `origem` entra em `destino`. */
export function juntar(livro: readonly CodigoLivro[], destino: string, origem: string): void {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return;
  const nomeOrigem = nomeDoGrupo(s.rascunho, origem);
  // a mensagem já diz que a origem entrou no destino: sem o "ficou vazio" do aviso de removidos
  const r = juntarGrupos(s.rascunho, livro, destino, [origem]);
  editar(r.ok ? { ...r, removidos: [] } : r, (x) => `${aspas(nomeOrigem)} entrou em ${aspas(nomeDoGrupo(x.esquema, destino))}.`);
}

export function apagar(grupo: string): void {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return;
  const nome = nomeDoGrupo(s.rascunho, grupo);
  // a mensagem já diz que o grupo saiu: sem o "ficou vazio" do aviso de removidos
  const r = apagarGrupo(s.rascunho, grupo);
  editar(r.ok ? { ...r, removidos: [] } : r, () => `Grupo ${aspas(nome)} apagado; as categorias dele voltaram a ficar fora de grupo.`);
}

// ---- histórico, esquemas salvos ----

/**
 * Volta o rascunho um passo (o rascunho de antes da última edição). `false` se não há para onde voltar. Com o livro, o
 * rascunho de antes é conferido com ele (uma restauração pode ter desativado um código depois daquela edição).
 */
export function desfazerRascunho(livro?: readonly CodigoLivro[]): boolean {
  const s = lojaAgrupar.obter();
  const guardado = s.historico[s.historico.length - 1];
  if (!s.rascunho || !guardado) return false;
  const anterior = livro ? conciliarComLivro(guardado, livro).esquema : guardado;
  const vivos = new Set(anterior.grupos.map((g) => g.id));
  lojaAgrupar.definir({
    rascunho: anterior,
    historico: s.historico.slice(0, -1),
    alterado: chaveEsquema(anterior) !== s.base,
    foco: s.foco !== null && vivos.has(s.foco) ? s.foco : null,
    renomeando: null,
    mensagem: mensagem('Desfeito no rascunho: ele voltou a como estava antes da última mudança.'),
  });
  return true;
}

/**
 * Abre no rascunho um esquema salvo (com o id) ou um esquema novo, vazio (`null`); o que estava no rascunho sai (quem
 * chama confirma antes, se ele tinha mudanças) e o histórico recomeça. Um esquema salvo velho (o livro mudou) entra
 * conferido com o livro e, se a conferência tirou algo, fica "com mudanças ainda não salvas".
 */
export function abrirNoRascunho(salvo: { id: number; conteudo: Esquema } | null, ativo: Esquema | null, livro: readonly CodigoLivro[]): void {
  const origem = chaveEsquema(ativo);
  if (salvo === null) {
    const rascunho = esquemaVazio();
    lojaAgrupar.definir({
      rascunho,
      origem,
      alterado: false,
      fonte: 'novo',
      salvo: null,
      base: chaveEsquema(rascunho),
      historico: [],
      foco: null,
      renomeando: null,
      mensagem: mensagem('O rascunho agora é um esquema novo, vazio.'),
    });
    return;
  }
  const c = conciliarComLivro(salvo.conteudo, livro);
  // a chave ignora a ordem dos códigos: um esquema salvo com os códigos fora da ordem do livro (salvo antes da regra,
  // revisão final da Etapa 3) entra reordenado e "sem mudanças"; só tirar códigos ou grupos ou renomear um grupo conta
  const base = chaveEsquema(salvo.conteudo);
  const partes = [`O esquema salvo ${aspas(salvo.conteudo.nome)} foi aberto no rascunho.`];
  if (c.codigosTirados.length > 0) partes.push(`${categorias(c.codigosTirados.length)} ${c.codigosTirados.length === 1 ? 'saiu porque não está mais ativa' : 'saíram porque não estão mais ativas'} no livro (${c.codigosTirados.join(', ')}).`);
  const removidos = avisoDeRemovidos(c.gruposTirados).trim();
  if (removidos) partes.push(removidos);
  lojaAgrupar.definir({
    rascunho: c.esquema,
    origem,
    alterado: c.mudouConteudo,
    fonte: 'salvo',
    salvo: { id: salvo.id, nome: salvo.conteudo.nome },
    base,
    historico: [],
    foco: null,
    renomeando: null,
    mensagem: mensagem(partes.join(' ')),
  });
}

/**
 * O rascunho foi salvo (com o nome dado) no esquema `id`: fica ligado a ele e sem mudanças (decisão da Tarefa 9b). O
 * histórico fica: desfazer depois de salvar volta ao rascunho de antes, que passa a ter mudanças não salvas.
 */
export function marcarSalvo(id: number, conteudo: Esquema): void {
  const s = lojaAgrupar.obter();
  if (!s.rascunho) return;
  const renomeou = conteudo.nome !== s.rascunho.nome;
  const fica = renomeou ? conteudo : s.rascunho;
  const base = chaveEsquema(conteudo);
  lojaAgrupar.definir({
    rascunho: fica,
    historico: renomeou ? [...s.historico, s.rascunho].slice(-MAXIMO_HISTORICO) : s.historico,
    // o rascunho que fica pode diferir do que foi gravado (mudou enquanto o pedido ia ao principal)
    alterado: chaveEsquema(fica) !== base,
    fonte: 'salvo',
    salvo: { id, nome: conteudo.nome },
    base,
    mensagem: mensagem(`Esquema ${aspas(conteudo.nome)} salvo.`),
  });
}

/** O esquema salvo ligado ao rascunho foi apagado: o rascunho fica na tela, sem esquema salvo (com mudanças não salvas). */
export function desligarSalvo(nome: string): void {
  lojaAgrupar.definir({
    salvo: null,
    fonte: 'novo',
    base: '',
    alterado: true,
    mensagem: mensagem(`O esquema salvo ${aspas(nome)} foi apagado. O rascunho continua na tela, sem estar salvo.`),
  });
}

// ---- o vínculo com o esquema salvo depois de uma restauração (revisão final da Etapa 3) ----
//
// Restaurar um backup ou um ponto troca a tabela de esquemas salvos inteira: o id ligado ao rascunho pode ter sumido ou
// guardar outro conteúdo (os ids são reaproveitados). Aplicar ou substituir pelo id velho mexeria num esquema que não é o
// que o rascunho mostra. Depois de `recarregarTudo` o vínculo é conferido com a lista relida; e Aplicar e Substituir
// relêem a lista antes de gravar.

export const MOTIVO_SEM_CONFERIR = 'Não foi possível conferir o esquema salvo agora; nada foi gravado. Tente de novo.';

const motivoVinculo = (nome: string) =>
  `O esquema salvo ${aspas(nome)} mudou ou saiu (uma restauração o trocou) desde que foi ligado ao rascunho; nada foi aplicado nem substituído. O rascunho continua na tela, sem estar salvo: salve-o como um esquema novo.`;

/**
 * Confere o esquema salvo ligado ao rascunho contra a lista relida (`null`: não deu para ler, nada muda). Se o id sumiu
 * ou guarda outro conteúdo, desliga o rascunho dele (sem esquema salvo, "com mudanças", como um esquema novo), com
 * alerta. Devolve o motivo do desligamento, ou `null` se o vínculo vale (ou não há vínculo).
 */
export function conferirVinculo(salvos: readonly EsquemaSalvo[] | null): string | null {
  const s = lojaAgrupar.obter();
  if (s.salvo === null || salvos === null) return null;
  const id = s.salvo.id;
  const atual = salvos.find((x) => x.id === id);
  if (atual && chaveEsquema(atual.conteudo) === s.base) return null;
  const motivo = motivoVinculo(s.salvo.nome);
  lojaAgrupar.definir({ salvo: null, fonte: 'novo', base: '', alterado: true, mensagem: mensagem(motivo, true) });
  return motivo;
}

/**
 * Antes de aplicar ou de substituir o esquema salvo ligado: relê a lista e confere o vínculo. `null` se pode seguir;
 * senão, o motivo da recusa (o vínculo quebrado é desligado; a lista que não se lê recusa, pelo lado seguro).
 */
export async function conferirVinculoAgora(): Promise<string | null> {
  if (lojaAgrupar.obter().salvo === null) return null;
  const salvos = await listarEsquemas();
  if (salvos === null) {
    lojaAgrupar.definir({ mensagem: mensagem(MOTIVO_SEM_CONFERIR, true) });
    return MOTIVO_SEM_CONFERIR;
  }
  return conferirVinculo(salvos);
}

aoRecarregarTudo(async () => {
  if (lojaAgrupar.obter().salvo === null) return;
  conferirVinculo(await listarEsquemas());
});
