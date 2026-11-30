// Só para desenvolvimento e testes de unidade (usado por api-simulada.ts). Tudo fictício.
import type { AplicacaoFicha, CodigoInfo, EstadoRevisao, Ficha, GrupoResumo, Ironia, LinhaTabela, Posicao } from '../compartilhado/tipos';

const CODIGOS_BASE: [string, string, string][] = [
  ['APOIO-OBRA', 'Apoio à obra', 'Posição'],
  ['CRITICA-OBRA', 'Crítica à obra', 'Posição'],
  ['DEMORA-OBRA', 'Demora da obra', 'Posição'],
  ['APOIO-DADOS', 'Apoio com base em dados', 'Dados'],
  ['DUVIDA-DADOS', 'Dúvida sobre os dados', 'Dados'],
  ['ACOMPANHAR', 'Acompanhamento', 'Engajamento'],
  ['ELOGIO-VIDEO', 'Elogio ao vídeo', 'Vídeo'],
  ['CONTEXTO-VIDEO', 'Contexto do vídeo', 'Vídeo'],
  ['TELHADO', 'Telhado', 'Vídeo'],
];

export const CODIGOS_SIMULADOS: CodigoInfo[] = CODIGOS_BASE.map(([id, nome, supercategoria], i) => ({
  id,
  nome,
  supercategoria,
  ordem: i + 1,
  definicao: `Definição fictícia de ${nome}.`,
  inclui: 'Exemplos fictícios.',
  naoInclui: 'Casos vizinhos fictícios.',
  ativo: true,
  criadoPor: 'origem',
  comentarios: 0,
}));

const TEXTOS = [
  'Excelente análise, obrigado, assisti até o fim.',
  'Aqui do Brasil a reforma também demorou demais.',
  'Concordo com o ponto dos banheiros, isso faz diferença.',
  'O aluguel subiu demais e ninguém avisou os feirantes.',
  '<img src=x onerror=alert(1)> ¿esto se ve en el informe?',
  'Los datos son claros: vou acompanhar o portal todo mês.',
  'A obra é necessária, mas o telhado continua com goteiras depois de tanto tempo de espera.',
  'Imigração não é o tema deste vídeo, mas aparece nos comentários mesmo assim.',
  'Ojalá la obra salga pronto, el puente viejo ya no aguanta.',
  'Texto muito longo para caber em uma célula de trinta e dois pixels de altura, que precisa ser truncado com reticências na grade e mostrado por inteiro apenas no painel de detalhes aberto pelo olho.',
];
const ESTADOS: EstadoRevisao[] = ['nao_revisado', 'nao_revisado', 'analisar', 'confiavel', 'nao_confiavel', 'analisado'];
const POSICOES: Posicao[] = ['A', 'C', 'I'];
const IRONIAS: Ironia[] = ['', '', '', 'a favor', 'contra'];

/** Grupos de Verificar fictícios: dúvidas (0, 16, 32), ampliação R10-H4 (1, 13, 16, 25, 37) e R13-H3 (5). */
function gruposDaLinha(i: number): string[] {
  const g: string[] = [];
  if (i % 16 === 0) g.push('duvidas');
  if (i % 12 === 1 || i === 16) g.push('r10-h4');
  if (i === 5) g.push('r13-h3');
  return g;
}

function fabricar(i: number): LinhaTabela {
  const video = i % 2 === 0 ? 'E' : 'L';
  const n = Math.floor(i / 2) + 1;
  const ehResposta = i % 7 === 3;
  const base = `C${String(n * 5).padStart(4, '0')}`;
  const id = ehResposta ? `${base}.R01` : base;
  const codigos: LinhaTabela['codigos'] = [];
  const quantos = i % 4; // 0 a 3 códigos
  for (let k = 0; k < quantos; k++) codigos.push({ aplicacaoId: i * 10 + k, codigo: CODIGOS_BASE[(i + k * 3) % CODIGOS_BASE.length]![0], camada: 'literal' });
  if (i % 9 === 0) codigos.push({ aplicacaoId: i * 10 + 9, codigo: 'CONTEXTO-VIDEO', camada: 'r17' });
  const elegivel = i % 5 === 0;
  return {
    video,
    id,
    tipo: ehResposta ? 'resposta' : 'comentario',
    pai: ehResposta ? base : null,
    autor: `ficticio_${(i % 11) + 1}`,
    data: `2026-03-${String((i % 28) + 1).padStart(2, '0')}T${String(8 + (i % 10)).padStart(2, '0')}:00:00Z`,
    curtidas: (i * 37) % 400,
    texto: TEXTOS[i % TEXTOS.length]!,
    codigos,
    posicao: POSICOES[i % 3]!,
    ironia: IRONIAS[i % IRONIAS.length]!,
    estado: ESTADOS[i % ESTADOS.length]!,
    comentarioRapido: i % 6 === 0 ? 'conferir depois' : '',
    atores: i % 8 === 0 ? ['Prefeitura'] : [],
    origem: i % 10 === 0 ? 'BR (bandeira)' : '',
    regras: i % 3 === 0 ? ['R9'] : [],
    duvida: i % 12 === 0 ? 'trecho ambíguo' : '',
    momentos: elegivel ? [`[00:0${i % 10}:1${i % 10}–00:0${i % 10}:2${i % 10}]`] : [],
    momentosSeg: elegivel ? [{ inicio: (i % 10) * 60 + 10 + (i % 10), fim: (i % 10) * 60 + 20 + (i % 10) }] : [],
    nAnotacoes: i % 13 === 0 ? 1 : 0,
    coordenada: false,
    grupos: gruposDaLinha(i),
  };
}

export const LINHAS_SIMULADAS: LinhaTabela[] = Array.from({ length: 48 }, (_, i) => fabricar(i));

for (const l of LINHAS_SIMULADAS) {
  for (const c of new Set(l.codigos.map((x) => x.codigo))) {
    const info = CODIGOS_SIMULADOS.find((k) => k.id === c);
    if (info) info.comentarios++;
  }
}

export function fichaSimulada(video: string, id: string): Ficha {
  const linha = LINHAS_SIMULADAS.find((l) => l.video === video && l.id === id) ?? LINHAS_SIMULADAS[0]!;
  const aplicacoes: AplicacaoFicha[] = linha.codigos.map((c) => ({
    aplicacaoId: c.aplicacaoId,
    codigo: c.codigo,
    citacao: Array.from(linha.texto).slice(0, 24).join(''),
    fonte: c.camada === 'r17' ? 'video' : 'comentario',
    regra: '',
    trechoVideo: '',
    camada: c.camada,
    faixas: [],
    citacaoLocalizada: true,
  }));
  return {
    linha,
    pai: null,
    aplicacoes,
    atores: linha.atores.map((ator) => ({ ator, regra: '' })),
    detalhe: { origemDeclarada: linha.origem, regraPosicao: '', trechoVideoPosicao: '', notaCodificador: '', tempoEscrito: '' },
    momentos: [],
    anotacoes: [],
  };
}

const TITULOS_GRUPOS: Record<string, [string, string]> = {
  duvidas: ['Dúvidas dos codificadores', 'Comentários que os codificadores marcaram como duvidosos.'],
  'r10-h4': ['Apelidos da regra R10 (H4)', 'Comentários com apelido pejorativo, candidatos a ampliação da regra R10-H4.'],
  'r13-h3': ['Fraude eleitoral (R13-H3)', 'Comentários sobre fraude eleitoral, candidatos a ampliação da regra R13-H3.'],
};

/** Grupos de Verificar fictícios (nada da pesquisa). Só o R13-H3 vem conferido, para mostrar os dois estados. */
export function gruposSimulados(): GrupoResumo[] {
  return Object.entries(TITULOS_GRUPOS).map(([id, [titulo, explicacao]]) => ({
    id,
    titulo,
    explicacao,
    membros: LINHAS_SIMULADAS.filter((l) => l.grupos.includes(id)).length,
    temResposta: id !== 'duvidas',
    conferido: id === 'r13-h3',
    respostaAtual: null,
    operacoesNao: id === 'r10-h4' ? 4 : id === 'r13-h3' ? 2 : 0,
  }));
}
