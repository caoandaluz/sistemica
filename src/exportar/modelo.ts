import { dataLocal } from '../compartilhado/datas';
import { esquemaVigente, lerEsquema, type CodigoLivro, type Esquema } from '../compartilhado/esquema';
import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../compartilhado/rotulos';
import type { Alvo } from '../compartilhado/tipos';
import type { Banco } from '../main/db/abrir';

/**
 * Modelo neutro da planilha (contrato 2.8, v1.9), lido do banco (no app, a cópia instantânea, dentro do trabalho fora da
 * janela): as abas da v1.4, com as colunas novas no fim e a aba oculta `_sistemica`. Cada gravador (xlsx, ods, csv) só
 * traduz este modelo em bytes; nenhum lê o banco por conta própria.
 */
export type Celula = string | number | null | { formula: string; valor: number };

export type Aba = {
  nome: string;
  linhas: Celula[][];
  larguras: number[];
  estilo: 'leia' | 'tabela' | 'contagens';
  oculta?: boolean;
  /** Linhas congeladas no alto (a v1.4 congela só o cabeçalho; Contagens congela duas). */
  congelar: number;
  /** Intervalo do filtro automático (`A1:BH4336`). */
  filtro?: string;
  /** Linhas (1-based) de nota de rodapé: Arial 9 itálico. */
  notas?: number[];
  /** Colunas (1-based) com formato 0,0% e a faixa de linhas (1-based, inclusive). */
  percentual?: { colunas: number[]; de: number; ate: number };
};

export type Marca = { idProjeto: string; ultimoEvento: number; hashUltimoEvento: string };

const NOME_VIDEO: Record<string, string> = ROTULO_VIDEO;
const POSICAO: Record<string, string> = ROTULO_POSICAO;
/** Fonte da aplicação: sem acento no banco, com acento na v1.4. */
const FONTE: Record<string, string> = { comentario: 'comentário', video: 'vídeo', pai: 'pai', especialista: 'especialista', programa: 'programa' };
const ESTADO: Record<string, string> = ROTULO_ESTADO;

/** Opções do modelo: a vista filtrada (alvos na ordem da vista) e o esquema ativo (sem a opção, o do banco). */
export type OpcoesModelo = { vista?: Alvo[]; descricaoVista?: string; esquemaAtivo?: Esquema | null };

/** O limite de uma célula do Excel, em unidades UTF-16 (contrato 2.8, [C3]). */
export const LIMITE_CELULA = 32_767;
/** A marca de célula cortada (contrato 2.8): conta dentro do limite; célula com ela nunca é importada (2.9). */
export const MARCA_CORTE = '… (cortado: veja na ficha)';
/** A nota da aba Excluídos numa vista filtrada. */
export const NOTA_EXCLUIDOS_VISTA = 'Vista filtrada: os excluídos não entram';

const segmentador = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Célula longa (contrato 2.8): texto acima de `LIMITE_CELULA` unidades UTF-16 é cortado por grafema (nunca no meio de
 * um) e termina com `MARCA_CORTE`, contada dentro do limite. Texto que cabe fica igual.
 */
export function cortarCelula(s: string): string {
  if (s.length <= LIMITE_CELULA) return s;
  const cabe = LIMITE_CELULA - MARCA_CORTE.length;
  let fim = 0;
  for (const { segment, index } of segmentador.segment(s)) {
    if (index + segment.length > cabe) break;
    fim = index + segment.length;
  }
  return s.slice(0, fim) + MARCA_CORTE;
}

/** Controles U+0000 a U+001F (menos tabulação e LF) e U+007F: o XML 1.0 não os aceita e o ExcelJS os apaga. */
const CONTROLES = /[\u0000-\u0008\u000B-\u001F\u007F]/g;
/** Metade de surrogate sem par. */
const SURROGATE_SOZINHO = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * O texto como o xlsx e o ods o levam (contrato 2.9, Tarefa 3): CRLF e CR sozinho viram LF; os controles U+0000 a
 * U+001F (menos tabulação e LF) e U+007F saem; metade de surrogate sem par vira U+FFFD. Um CR cru num XML não sobrevive
 * à leitura, o ExcelJS apaga os controles (e o SheetJS os grava como `_x0001_` no ods), e uma metade de surrogate não
 * tem UTF-8. O normalizador da importação faz o mesmo nos dois lados, então nada disso vira mudança falsa.
 */
export function textoParaXml(s: string): string {
  let t = s.includes('\r') ? s.replace(/\r\n?/g, '\n') : s;
  CONTROLES.lastIndex = 0;
  if (CONTROLES.test(t)) t = t.replace(CONTROLES, '');
  return t.replace(SURROGATE_SOZINHO, '\uFFFD');
}

/**
 * O texto de uma célula como ele vai no arquivo (contrato 2.8): no xlsx e no ods, `textoParaXml` e depois o corte de
 * `LIMITE_CELULA` (nessa ordem: o que cabe depois de CRLF virar LF não é cortado); no csv, só o corte, do texto cru.
 * É a "forma exportada" que a importação (Tarefa 7) compara. O escape `_xHHHH_` do xlsx (`escaparXlsx`) vem depois e
 * não entra aqui: o leitor do xlsx já o desfaz.
 */
export function formaNaPlanilha(s: string, formato: 'xlsx' | 'ods' | 'csv'): string {
  return cortarCelula(formato === 'csv' ? s : textoParaXml(s));
}

/**
 * Escape do xlsx: o Excel (e o ExcelJS e o SheetJS ao ler) decodificam `_xHHHH_` no texto de uma célula. Um `_xHHHH_`
 * literal leva o `_` que o abre escrito como `_x005F_`, como o próprio Excel grava; cada `_` que abre um padrão é
 * escapado, também quando dois padrões se sobrepõem (`_x005F_x0041_`), e a leitura da esquerda para a direita devolve o
 * texto como estava. O ods não precisa: o ODF não tem esse escape (a leitura do SheetJS o decodifica assim mesmo, o que
 * é defeito dela).
 */
export function escaparXlsx(s: string): string {
  return s.includes('_x') ? s.replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_') : s;
}

/** Uma anotação como a planilha a mostra: `<autor> (<AAAA-MM-DD no fuso local>): <texto>`. */
export function linhaDaAnotacao(a: { autor: string; criadaEm: string; texto: string }): string {
  return `${a.autor} (${dataLocal(a.criadaEm)}): ${a.texto}`;
}

/**
 * A célula `Anotações` (contrato 2.8): as anotações ativas, por id, uma depois da outra, separadas por LF, cada uma
 * com a data do dia no fuso local (a da Ficha), não a do UTC.
 */
export function textoDasAnotacoes(anotacoes: readonly { autor: string; criadaEm: string; texto: string }[]): string {
  return anotacoes.map(linhaDaAnotacao).join('\n');
}

/** Alvo da vista que não é linha da tabela mestre (não existe, ou é um excluído): a exportação é recusada. */
export class ErroVistaInexistente extends Error {
  override name = 'ErroVistaInexistente';
  readonly code = 'EVISTA';
  /** Os rótulos (`Laje C0001`), na ordem da vista; nunca texto de comentário. */
  constructor(readonly rotulos: string[]) {
    super(`A vista tem ${rotulos.length} comentário(s) fora da tabela mestre.`);
  }
}

export const CABECALHO_COMENTARIOS = [
  'Vídeo', 'ID', 'Tipo', 'Autor (anonimizado)', 'Data', 'Curtidas', 'Texto original', 'Comentário-pai (respostas)', 'Códigos (literais)',
  'Temas do vídeo (R17)', 'Supercategorias', 'Posição', 'Ironia', 'Atores', 'Origem declarada', 'Regras usadas', 'Momento do vídeo',
  'Tempo escrito no comentário', 'Dúvida do codificador', 'Nota', 'Possível ação coordenada', 'Amostra', 'Origem do registro', 'Nº de correções',
];
/** As colunas que a v1.9 acrescenta no fim de Comentários, depois das colunas 0/1 de código (contrato 2.8). */
export const COLUNAS_NOVAS_COMENTARIOS = ['Estado de revisão', 'Comentário rápido', 'Anotações', 'Grupos do esquema ativo'];
/** As colunas da v1.4 na aba Códigos. */
export const CABECALHO_CODIGOS = ['Vídeo', 'ID', 'Código', 'Nome', 'Supercategoria', 'Citação literal', 'Fonte', 'Regra', 'Trecho do vídeo', 'Camada', 'ID da aplicação'];
/** As colunas que a v1.9 acrescenta em Códigos, depois de `ID da aplicação` (contrato 2.8). */
export const COLUNAS_NOVAS_CODIGOS = ['Grupo do esquema ativo', 'Retirar'];
const LARGURAS_COMENTARIOS = [9, 11, 11, 13, 11, 9, 60, 40, 40, 24, 30, 13, 9, 30, 16, 16, 40, 14, 40, 40, 10, 14, 26, 9];

export function letraDaColuna(n: number): string {
  let s = '';
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

const dois = (n: number) => String(n).padStart(2, '0');
const hms = (s: number) => `${dois(Math.floor(s / 3600))}:${dois(Math.floor((s % 3600) / 60))}:${dois(Math.floor(s % 60))}`;
/** Momento no formato da origem: `[00:12:30–00:12:45]` (travessão). */
export const rotuloMomento = (inicio: number, fim: number): string => `[${hms(inicio)}–${hms(fim)}]`;

type Linha = Record<string, string | number | null>;

/** idProjeto (alvo do evento 1), número e hash do último evento. */
export function lerMarca(b: Banco): Marca {
  const primeiro = b.prepare('SELECT alvo FROM evento WHERE n = 1').get() as { alvo: string } | undefined;
  const ultimo = b.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string } | undefined;
  if (!primeiro || !ultimo) throw new Error('banco sem eventos');
  return { idProjeto: primeiro.alvo, ultimoEvento: Number(ultimo.n), hashUltimoEvento: ultimo.hash };
}

/** O esquema ativo guardado no banco (`projeto_config`, evento `esquema.ativar`), lido como está, ou `null`. */
function esquemaDoBanco(b: Banco): Esquema | null {
  const l = b.prepare("SELECT valor FROM projeto_config WHERE chave = 'esquema_ativo'").get() as { valor: string } | undefined;
  if (!l || l.valor === 'null') return null;
  try {
    const r = lerEsquema(JSON.parse(l.valor) as unknown);
    return r.ok ? r.esquema : null;
  } catch {
    return null;
  }
}

/**
 * As abas da planilha (contrato 2.8). Com `o.vista`, só os comentários da vista, na ordem dela (alvo que não é linha da
 * tabela mestre: `ErroVistaInexistente`). Sem `o.esquemaAtivo`, o esquema ativo do banco; ele vale como com o livro
 * atual (contrato 2.5). Códigos inativos não saem. O texto das células vai inteiro: o corte em `LIMITE_CELULA` é de
 * cada gravador, depois de pôr o texto na forma do formato (`formaNaPlanilha`).
 */
export function lerModelo(b: Banco, marca: Marca, o: OpcoesModelo = {}): Aba[] {
  const todos = (sql: string) => b.prepare(sql).all() as Linha[];

  const livro = (todos('SELECT id, nome, supercategoria, ordem, ativo FROM codigo ORDER BY ordem, id') as { id: string; nome: string; supercategoria: string; ordem: number; ativo: number }[]).map(
    (c): CodigoLivro => ({ id: c.id, nome: c.nome, supercategoria: c.supercategoria, ordem: Number(c.ordem), ativo: Number(c.ativo) === 1 }),
  );
  // os inativos (um codigo.criar desfeito) não saem: nem coluna 0/1, nem linha no Livro de códigos ou nas Contagens
  const codigos = livro.filter((c) => c.ativo);
  const nomeDe = new Map(livro.map((c) => [c.id, c.nome]));
  const supDe = new Map(livro.map((c) => [c.id, c.supercategoria]));
  const colunasCodigo = codigos.filter((c) => c.id !== 'SEM');

  // o esquema ativo como vale com o livro atual: o grupo de cada código e a ordem dos grupos
  const ativo = o.esquemaAtivo === undefined ? esquemaDoBanco(b) : o.esquemaAtivo;
  const esquema = ativo ? esquemaVigente(ativo, livro).esquema : null;
  const grupoDe = new Map<string, { nome: string; ordem: number }>();
  esquema?.grupos.forEach((g, ordem) => {
    for (const c of g.codigos) grupoDe.set(c, { nome: g.nome, ordem });
  });

  const todosComentarios = todos(
    `SELECT c.video, c.id, c.tipo, c.pai, c.autor, c.data, c.curtidas, c.texto, c.coordenada, c.amostra,
            e.posicao, e.ironia, e.origem_declarada, e.regra_posicao, e.duvida, e.nota_codificador, e.origem_registro,
            e.n_correcoes_origem, e.tempo_escrito, e.estado, e.comentario_rapido
       FROM comentario_estado e JOIN comentario c ON c.video = e.video AND c.id = e.id
      ORDER BY (c.video <> 'L'), c.id`,
  );
  let comentarios = todosComentarios;
  if (o.vista) {
    const porChave = new Map(todosComentarios.map((c) => [`${c.video}:${c.id}`, c]));
    const faltam = o.vista.filter((a) => !porChave.has(`${a.video}:${a.id}`)).map((a) => `${NOME_VIDEO[a.video] ?? a.video} ${a.id}`);
    if (faltam.length > 0) throw new ErroVistaInexistente(faltam);
    comentarios = o.vista.map((a) => porChave.get(`${a.video}:${a.id}`)!);
  }
  const textoDe = new Map((todos('SELECT video, id, texto FROM comentario') as { video: string; id: string; texto: string }[]).map((r) => [`${r.video}:${r.id}`, r.texto]));

  const agrupar = <T extends { video: string }>(linhas: T[], chave: (l: T) => string): Map<string, T[]> => {
    const m = new Map<string, T[]>();
    for (const l of linhas) {
      const k = chave(l);
      const a = m.get(k);
      if (a) a.push(l);
      else m.set(k, [l]);
    }
    return m;
  };
  type Aplic = { id: number; video: string; comentario: string; codigo: string; citacao: string; fonte: string; regra: string; trecho_video: string; camada: string };
  const aplicacoes = agrupar(
    todos('SELECT id, video, comentario, codigo, citacao, fonte, regra, trecho_video, camada FROM aplicacao WHERE ativa = 1 ORDER BY id') as unknown as Aplic[],
    (a) => `${a.video}:${a.comentario}`,
  );
  const atores = agrupar(todos('SELECT video, id, ator FROM ator_comentario ORDER BY video, id, ordem') as { video: string; id: string; ator: string }[], (a) => `${a.video}:${a.id}`);
  const momentos = agrupar(
    todos('SELECT video, id, inicio, fim, texto FROM momento ORDER BY video, id, ordem') as { video: string; id: string; inicio: number; fim: number; texto: string }[],
    (m) => `${m.video}:${m.id}`,
  );
  const anotacoes = agrupar(
    todos('SELECT video, comentario, autor, criada_em, texto FROM anotacao WHERE ativa = 1 ORDER BY id') as { video: string; comentario: string; autor: string; criada_em: string; texto: string }[],
    (a) => `${a.video}:${a.comentario}`,
  );

  // ---- Comentários
  const cabecalho: string[] = [...CABECALHO_COMENTARIOS, ...colunasCodigo.map((c) => c.id), ...COLUNAS_NOVAS_COMENTARIOS];
  const linhasCom: Celula[][] = [cabecalho];
  const linhasCod: Celula[][] = [[...CABECALHO_CODIGOS, ...COLUNAS_NOVAS_CODIGOS]];
  const nVideo = { L: 0, E: 0 };
  const porEstado = new Map<string, number>();
  const contagem = new Map<string, number>();
  for (const c of comentarios) {
    const video = String(c.video);
    const chave = `${video}:${c.id}`;
    const apls = aplicacoes.get(chave) ?? [];
    const ehR17 = (a: Aplic) => a.camada === 'r17';
    const lit = apls.filter((a) => !ehR17(a));
    const r17 = apls.filter(ehR17);
    const pai = c.tipo === 'resposta' && c.pai ? (textoDe.get(`${video}:${c.pai}`) ?? '') : '';
    const regras = [...new Set([...apls.map((a) => a.regra), String(c.regra_posicao ?? '')].filter((r) => r !== ''))].sort();
    const sups = [...new Set(lit.filter((a) => a.codigo !== 'SEM').map((a) => supDe.get(a.codigo)).filter((s): s is string => !!s))].sort();
    const mv = (momentos.get(chave) ?? []).map((m) => `${rotuloMomento(m.inicio, m.fim)} ${m.texto}`).join(' | ');
    const notas = textoDasAnotacoes((anotacoes.get(chave) ?? []).map((a) => ({ autor: a.autor, criadaEm: a.criada_em, texto: a.texto })));
    const literais = new Set(lit.map((a) => a.codigo));
    // os grupos do esquema ativo com algum código ativo da camada literal (a das colunas 0/1), na ordem do esquema
    const grupos = [...new Set([...literais].map((k) => grupoDe.get(k)).filter((g): g is { nome: string; ordem: number } => !!g))]
      .sort((x, y) => x.ordem - y.ordem)
      .map((g) => g.nome);
    const estado = String(c.estado);
    porEstado.set(estado, (porEstado.get(estado) ?? 0) + 1);
    if (video === 'L' || video === 'E') {
      nVideo[video]++;
      for (const k of literais) contagem.set(`${video}:${k}`, (contagem.get(`${video}:${k}`) ?? 0) + 1);
    }
    linhasCom.push([
      NOME_VIDEO[video] ?? video, String(c.id), String(c.tipo), String(c.autor), String(c.data).slice(0, 10), Number(c.curtidas), String(c.texto), pai,
      lit.map((a) => nomeDe.get(a.codigo) ?? a.codigo).join(' | '), r17.map((a) => nomeDe.get(a.codigo) ?? a.codigo).join(' | '), sups.join(' | '),
      POSICAO[String(c.posicao)] ?? String(c.posicao), String(c.ironia), (atores.get(chave) ?? []).map((a) => a.ator).join(' | '), String(c.origem_declarada),
      regras.join(' '), mv, String(c.tempo_escrito).replaceAll('|', ' '), String(c.duvida), String(c.nota_codificador), c.coordenada ? 'sim' : '', String(c.amostra),
      String(c.origem_registro), Number(c.n_correcoes_origem),
      ...colunasCodigo.map((k) => (literais.has(k.id) ? 1 : 0)),
      ESTADO[estado] ?? estado, String(c.comentario_rapido), notas, grupos.join(' | '),
    ]);
    for (const a of apls) {
      if (a.codigo === 'SEM') continue;
      linhasCod.push([
        NOME_VIDEO[video] ?? video, String(c.id), a.codigo, nomeDe.get(a.codigo) ?? a.codigo, supDe.get(a.codigo) ?? '', a.citacao, FONTE[a.fonte] ?? a.fonte, a.regra,
        a.trecho_video, ehR17(a) ? 'temas do vídeo (R17)' : 'literal', a.id, grupoDe.get(a.codigo)?.nome ?? '', '',
      ]);
    }
  }
  const nCom = comentarios.length + 1; // última linha de dados em Comentários
  const colCom = new Map(colunasCodigo.map((k, i) => [k.id, letraDaColuna(CABECALHO_COMENTARIOS.length + 1 + i)]));
  const larguras = [...LARGURAS_COMENTARIOS, ...colunasCodigo.map(() => 6), 16, 40, 60, 30];

  // ---- Contagens (fórmulas, com o resultado já calculado para quem não recalcula)
  const contar = (video: 'L' | 'E', cod: string) => contagem.get(`${video}:${cod}`) ?? 0;
  const lajeTotal = nVideo.L, eduTotal = nVideo.E;
  const linhasCnt: Celula[][] = [
    ['Código', 'Nome', 'Supercategoria', 'Laje (nº)', 'Eduardo (nº)', 'Total (nº)', 'Laje (% dos comentários)', 'Eduardo (% dos comentários)'],
    [
      '', 'Total de comentários', '', { formula: `COUNTIF(Comentários!$A$2:$A$${nCom},"Laje")`, valor: lajeTotal },
      { formula: `COUNTIF(Comentários!$A$2:$A$${nCom},"Eduardo")`, valor: eduTotal }, { formula: 'D2+E2', valor: lajeTotal + eduTotal }, '', '',
    ],
  ];
  colunasCodigo.forEach((k, i) => {
    const r = i + 3;
    const col = colCom.get(k.id)!;
    const l = contar('L', k.id), e = contar('E', k.id);
    linhasCnt.push([
      k.id, k.nome, k.supercategoria,
      { formula: `COUNTIFS(Comentários!$A$2:$A$${nCom},"Laje",Comentários!$${col}$2:$${col}$${nCom},1)`, valor: l },
      { formula: `COUNTIFS(Comentários!$A$2:$A$${nCom},"Eduardo",Comentários!$${col}$2:$${col}$${nCom},1)`, valor: e },
      { formula: `D${r}+E${r}`, valor: l + e },
      { formula: `IF($D$2=0,0,D${r}/$D$2)`, valor: lajeTotal === 0 ? 0 : l / lajeTotal },
      { formula: `IF($E$2=0,0,E${r}/$E$2)`, valor: eduTotal === 0 ? 0 : e / eduTotal },
    ]);
  });
  const ultimaCodigo = linhasCnt.length;
  while (linhasCnt.length < codigos.length + 3) linhasCnt.push([]);
  linhasCnt.push(['Nota: contam só a camada literal (sem os temas do vídeo da R17). Um comentário com vários códigos conta em cada um.']);

  // ---- Livro de códigos
  const linhasLivro: Celula[][] = [['Código', 'Nome', 'Supercategoria'], ...codigos.map((c) => [c.id, c.nome, c.supercategoria])];
  const fimLivro = linhasLivro.length;
  linhasLivro.push([], ['Definições, exclusões e regras completas: arquivo de contexto (markdown), apêndice A.']);

  // ---- Excluídos (na vista, só o cabeçalho e a nota)
  const linhasExc: Celula[][] = [['Vídeo', 'ID', 'Motivo', 'Texto original']];
  if (o.vista) linhasExc.push([NOTA_EXCLUIDOS_VISTA]);
  else
    for (const r of todos("SELECT video, id, exclusao, texto FROM comentario WHERE exclusao <> '' ORDER BY (video <> 'L'), id"))
      linhasExc.push([NOME_VIDEO[String(r.video)] ?? String(r.video), String(r.id), String(r.exclusao), String(r.texto)]);

  // ---- Leia primeiro
  const estados = Object.entries(ESTADO).map(([k, rotulo]) => `${rotulo}: ${porEstado.get(k) ?? 0}`).join('; ');
  const leia: Celula[][] = [
    [`Planilha da análise temática dos comentários (exportada do Sistemica, último evento ${marca.ultimoEvento})`],
    [''],
    ['Comentários', `Um comentário por linha: ${comentarios.length} comentários elegíveis (Laje ${lajeTotal}, Eduardo ${eduTotal}). Texto original, sem tradução. As colunas depois de "Nº de correções" (uma por código) têm 1 quando o comentário recebeu o código pelas palavras do próprio comentário (camada literal). Depois delas vêm "Estado de revisão", "Comentário rápido", "Anotações" e "Grupos do esquema ativo" (os grupos do esquema ativo que contêm algum desses códigos).`],
    ['Códigos', 'Uma linha por código aplicado, com a citação literal que o sustenta, a fonte (comentário, vídeo ou comentário-pai), a regra usada e o trecho do vídeo quando a fonte é o vídeo. Depois vêm o identificador da aplicação no Sistemica, o grupo do código no esquema ativo e a coluna "Retirar" (um x nela retira o código quando a planilha é importada de volta).'],
    ['Contagens', 'Número e percentual de comentários por código e por vídeo. São fórmulas sobre a aba Comentários: mudam se a aba for editada.'],
    ['Livro de códigos', 'Código, nome, supercategoria.'],
    ['Excluídos', 'Comentários que ficaram fora da análise e o motivo (sem palavras, cumprimento sem conteúdo, resposta do próprio produtor).'],
    [''],
    ['Camadas', "Temas do vídeo (regra R17) estão na coluna 'Temas do vídeo (R17)' e NÃO entram nas colunas 0/1 nem nas contagens: são uma camada interpretativa, contada à parte."],
    ['Etiquetas', 'R10-H4 = identificação por apelido da lista ampliada; R13-H3 = Integridade eleitoral pela regra ampliada.'],
    ['Posição', 'alinhado, contrário ou indeterminado em relação ao campo político do vídeo.'],
    ['Situação', `Estado de revisão dos comentários no momento da exportação. ${estados}.`],
    ['Explicação completa', "Arquivo 'Contexto da analise - para conversar com o Claude.md', nesta mesma pasta."],
    [''],
    ['Projeto', marca.idProjeto],
    ['Último evento', String(marca.ultimoEvento)],
    ['Hash do último evento', marca.hashUltimoEvento],
    ['Esquema ativo', esquema ? esquema.nome : 'nenhum'],
  ];
  if (o.vista) {
    const descricao = (o.descricaoVista ?? '').trim();
    leia.push(['Vista filtrada', `${comentarios.length} de ${todosComentarios.length} comentários${descricao ? `. Filtro: ${descricao}` : ''}`]);
  }

  const ref = (colunas: number, linhas: number) => `A1:${letraDaColuna(colunas)}${linhas}`;
  const abas: Aba[] = [
    { nome: 'Leia primeiro', linhas: leia, larguras: [22, 120], estilo: 'leia', congelar: 0 },
    { nome: 'Comentários', linhas: linhasCom, larguras, estilo: 'tabela', congelar: 1, filtro: ref(cabecalho.length, linhasCom.length) },
    {
      nome: 'Códigos', linhas: linhasCod, larguras: [9, 11, 13, 32, 24, 60, 12, 9, 60, 20, 14, 24, 9], estilo: 'tabela', congelar: 1,
      filtro: ref(linhasCod[0]!.length, linhasCod.length),
    },
    {
      nome: 'Contagens', linhas: linhasCnt, larguras: [12, 34, 26, 11, 13, 11, 22, 24], estilo: 'contagens', congelar: 2, notas: [linhasCnt.length],
      percentual: { colunas: [7, 8], de: 3, ate: ultimaCodigo },
    },
    { nome: 'Livro de códigos', linhas: linhasLivro, larguras: [14, 40, 28], estilo: 'tabela', congelar: 1, filtro: ref(3, fimLivro), notas: [linhasLivro.length] },
    {
      nome: 'Excluídos', linhas: linhasExc, larguras: [9, 11, 24, 80], estilo: 'tabela', congelar: 1,
      ...(o.vista ? { notas: [2] } : { filtro: ref(4, linhasExc.length) }),
    },
    {
      nome: '_sistemica', oculta: true, estilo: 'leia', congelar: 0, larguras: [20, 70],
      linhas: [
        ['formato', 2],
        ['idProjeto', marca.idProjeto],
        ['ultimoEvento', marca.ultimoEvento],
        ['hashUltimoEvento', marca.hashUltimoEvento],
        ['vista', o.vista ? 'sim' : 'nao'],
      ],
    },
  ];
  // o texto vai inteiro: cada gravador o põe na forma do formato e corta no limite (formaNaPlanilha)
  return abas;
}
