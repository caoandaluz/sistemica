// O projeto fictício do QDPX e o fixture `tests/fixtures/qdpx/ida-ficticio.qdpx` (Tarefa 8, Step 3), para a ida e volta
// pelo ATLAS.ti real (Step 5) e para a importação (Tarefa 9). Tudo inventado: a origem é a do projeto fictício
// (`tests/fixtures/projeto-ficticio`) com três textos trocados (Eduardo C0010: emoji, família com ZWJ, bandeira, CRLF,
// CR sozinho e LF; Eduardo C0013 e C0016: os caracteres estranhos da revisão, cada um seguido de uma codificação), um
// `idProjeto` e datas fixos, e um lote de teste com: duas aplicações de códigos diferentes na mesma citação (uma seleção
// com duas codificações), uma segunda aplicação do mesmo código no documento inteiro (uma codificação só, com o GUID da
// de menor id), a aplicação da origem cuja citação deixou de estar no texto (documento inteiro), uma codificação depois
// de cada caractere estranho e três citações com reticências (achada por partes, partes fora de ordem e reticências do
// próprio texto). O montador do programa (`montarQdpx`) gera o `.qdpx`; só depois este arquivo acrescenta à mão uma
// seleção sem codificação (o exportador nunca gera uma), para ver o que o ATLAS.ti faz com ela. Tudo é determinístico:
// a Tarefa 9 refaz o mesmo projeto (`criarProjetoQdpx`) e a marca do `.qdpx` confere com ele.
//
// Uso (regera o fixture): node --import tsx --import ./tests/unit/main/importar-raw.mjs tests/apoio/fazer-qdpx.ts tests/fixtures/qdpx/ida-ficticio.qdpx
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Operacao } from '../../src/compartilhado/operacoes';
import type { Alvo } from '../../src/compartilhado/tipos';
import { guidCalculado } from '../../src/exportar/guid';
import { lerMarca, type Marca } from '../../src/exportar/modelo';
import { montarQdpx, USUARIO_QDPX, zipQdpx, type ComoTrecho, type ResultadoQdpx } from '../../src/exportar/qdpx';
import { abrirBanco, type Banco } from '../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { aplicarLote } from '../../src/main/db/motor';
import { lerCsv } from '../../src/origem/csv';
import { calcularManifesto } from '../../src/origem/manifesto';
import { prepararProjeto } from '../../src/origem/preparar';
import { ID_YOUTUBE } from '../../src/origem/tipos';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from '../unit/origem/fixture';

/** O `idProjeto` fixo do projeto fictício do QDPX (a marca e todos os GUIDs dependem dele). */
export const ID_PROJETO_QDPX = 'ficticio-qdpx-0001';
/** A data de criação do projeto e o começo do relógio do lote de teste. */
export const CRIADO_EM_QDPX = '2026-11-30T12:00:00.000Z';
/** Quem grava o lote de teste. */
export const AUTOR_QDPX = 'Pessoa de teste';

/** Os caracteres invisíveis ou estranhos, pelo ponto de código (escritos assim para ficarem legíveis no código). */
const U = (...pontos: number[]) => String.fromCodePoint(...pontos);
export const CARACTERES_QDPX = {
  bom: U(0xfeff),
  tilCombinante: U(0x303),
  nbsp: U(0xa0),
  larguraZero: U(0x200b),
  separadorDeLinha: U(0x2028),
  seletorDeVariacao: U(0xfe0f),
  tomDePele: U(0x1f3fd),
} as const;
const C = CARACTERES_QDPX;

/** O comentário que recebe o texto difícil. */
export const ALVO_DIFICIL: Alvo = { video: 'E', id: 'C0010' };
/** O texto difícil (inventado): emoji, família com ZWJ, bandeira, CRLF, CR sozinho e LF. */
export const TEXTO_DIFICIL_QDPX =
  'O ônibus 😀 subiu de novo, diz a família 👨‍👩‍👧 do bairro.\r\nNa segunda linha, com bandeira 🇧🇷, alguém pergunta pelo reajuste.\rTerceira linha depois do CR: a tarifa nova pesa no mês.\nQuarta linha só com LF.';
/** A citação das duas aplicações de códigos diferentes no mesmo trecho (depois do emoji, do ZWJ, da bandeira e das quebras). */
export const CITACAO_DUPLA_QDPX = 'a tarifa nova pesa no mês';
/** Os dois códigos da seleção dupla. */
export const CODIGOS_DUPLOS_QDPX = ['DECRETO', 'ACOMPANHAR'] as const;
/** O código da origem em Eduardo C0010: a citação dele deixa de estar no texto, e uma segunda aplicação, vazia, cai no mesmo trecho. */
export const CODIGO_INTEIRO_QDPX = 'CUSTO-TRANSPORTE';

/** Os comentários que recebem os textos estranhos (comentários do projeto fictício, com o texto trocado). */
export const ALVO_ESTRANHO_1: Alvo = { video: 'E', id: 'C0013' };
export const ALVO_ESTRANHO_2: Alvo = { video: 'E', id: 'C0016' };
/** Começa com U+FEFF e termina com LF; acento decomposto (NFD), espaço duro, tabulação e espaço de largura zero. */
export const TEXTO_ESTRANHO_1 =
  `${C.bom}Abre com BOM e logo vem o primeiro alvo.\n` +
  `Acento decomposto em na${C.tilCombinante}o e depois o segundo alvo.\n` +
  `Espaço duro${C.nbsp}aqui e depois o terceiro alvo.\n` +
  `Tabulação\taqui e depois o quarto alvo.\n` +
  `Largura zero${C.larguraZero}aqui e depois o quinto alvo.\n`;
/** Começa e termina com espaços; separador de linha U+2028, seletor de variação, tom de pele, linhas em branco seguidas e reticências no próprio texto. */
export const TEXTO_ESTRANHO_2 =
  `   Começa com espaços e depois o sexto alvo.${C.separadorDeLinha}Separador de linha e depois o sétimo alvo.\n` +
  `Coração ❤${C.seletorDeVariacao} com seletor e polegar 👍${C.tomDePele} com tom de pele e depois o oitavo alvo.\n\n\n` +
  'Depois das linhas em branco vem o nono alvo... com reticências no próprio texto.   ';

/** Uma codificação logo depois de cada caractere estranho: o caso, o comentário, o código e a citação. */
export const CASOS_ESTRANHOS_QDPX: { caso: string; alvo: Alvo; codigo: string; citacao: string }[] = [
  { caso: 'texto que começa com U+FEFF', alvo: ALVO_ESTRANHO_1, codigo: 'CUSTO-OBRA', citacao: 'o primeiro alvo' },
  { caso: 'acento decomposto (NFD)', alvo: ALVO_ESTRANHO_1, codigo: 'APOIO-OBRA', citacao: 'o segundo alvo' },
  { caso: 'espaço duro (U+00A0)', alvo: ALVO_ESTRANHO_1, codigo: 'CRITICA-OBRA', citacao: 'o terceiro alvo' },
  { caso: 'tabulação', alvo: ALVO_ESTRANHO_1, codigo: 'DEMORA-OBRA', citacao: 'o quarto alvo' },
  { caso: 'espaço de largura zero (U+200B)', alvo: ALVO_ESTRANHO_1, codigo: 'DESEJO-OBRA', citacao: 'o quinto alvo' },
  { caso: 'espaços no começo', alvo: ALVO_ESTRANHO_2, codigo: 'CUSTO-OBRA', citacao: 'o sexto alvo' },
  { caso: 'separador de linha (U+2028)', alvo: ALVO_ESTRANHO_2, codigo: 'APOIO-OBRA', citacao: 'o sétimo alvo' },
  { caso: 'seletor de variação e tom de pele', alvo: ALVO_ESTRANHO_2, codigo: 'CRITICA-OBRA', citacao: 'o oitavo alvo' },
  { caso: 'linhas em branco seguidas', alvo: ALVO_ESTRANHO_2, codigo: 'DEMORA-OBRA', citacao: 'vem o nono alvo' },
];

/** As citações com reticências e como o trecho delas sai (contrato 2.10, regra das partes). */
export const CASOS_RETICENCIAS_QDPX: { caso: string; alvo: Alvo; codigo: string; citacao: string; como: ComoTrecho }[] = [
  { caso: 'achada pelas partes (atravessa o acento decomposto)', alvo: ALVO_ESTRANHO_1, codigo: 'MEMORIA-BARRIO', citacao: 'Acento decomposto ... o segundo alvo', como: 'partes' },
  { caso: 'partes fora de ordem: documento inteiro', alvo: ALVO_ESTRANHO_1, codigo: 'DUVIDA-DADOS', citacao: 'o quarto alvo … o terceiro alvo', como: 'ausente' },
  { caso: 'reticências do próprio texto: a exata', alvo: ALVO_ESTRANHO_2, codigo: 'MEMORIA-BARRIO', citacao: 'o nono alvo... com reticências', como: 'exata' },
  // "e depois" aparece pela primeira vez na linha do segundo alvo; a janela mais curta começa no da linha do quarto
  { caso: 'a janela mais curta, não a da primeira ocorrência da primeira parte', alvo: ALVO_ESTRANHO_1, codigo: 'ELOGIO-DEBATE', citacao: 'e depois ... o quarto alvo', como: 'partes' },
];
/** O trecho que a janela mais curta dá para o último caso de `CASOS_RETICENCIAS_QDPX`. */
export const JANELA_MAIS_CURTA_QDPX = 'e depois o quarto alvo';

/** A seleção sem codificação, acrescentada à mão depois do montador: documento e trecho (pontos de código). */
export const SELECAO_LIVRE_QDPX = { alvo: { video: 'L', id: 'C0003' } as Alvo, ini: 0, fim: 6 };

/** A data das entradas do zip do fixture. */
const MTIME = new Date(CRIADO_EM_QDPX);

/** Um campo de CSV: entre aspas quando tem separador, aspas ou quebra. */
const campoCsv = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** O corpus do projeto fictício com os textos trocados (gravado em `pasta`); devolve o caminho. */
function corpusTrocado(pasta: string): string {
  const trocas = new Map<string, string>([
    [`${ALVO_DIFICIL.video}:${ALVO_DIFICIL.id}`, TEXTO_DIFICIL_QDPX],
    [`${ALVO_ESTRANHO_1.video}:${ALVO_ESTRANHO_1.id}`, TEXTO_ESTRANHO_1],
    [`${ALVO_ESTRANHO_2.video}:${ALVO_ESTRANHO_2.id}`, TEXTO_ESTRANHO_2],
  ]);
  const linhas = lerCsv(readFileSync(fixture('corpus_comentarios.csv'), 'utf8'));
  const cab = linhas[0]!;
  const [iVideo, iId, iTexto] = ['video', 'id', 'texto'].map((n) => cab.indexOf(n));
  let trocadas = 0;
  for (const l of linhas.slice(1)) {
    for (const [chave, texto] of trocas) {
      const [video, id] = chave.split(':') as ['L' | 'E', string];
      if (l[iVideo!] === ID_YOUTUBE[video] && l[iId!] === id) {
        l[iTexto!] = texto;
        trocadas++;
      }
    }
  }
  if (trocadas !== trocas.size) throw new Error('um comentário de texto trocado não está no corpus fictício');
  const arquivo = join(pasta, 'corpus_comentarios.csv');
  writeFileSync(arquivo, C.bom + linhas.map((l) => l.map(campoCsv).join(',')).join('\r\n') + '\r\n', 'utf8');
  return arquivo;
}

/** Relógio fixo: cada chamada avança um segundo a partir de `CRIADO_EM_QDPX`. */
function relogioFixo(): () => string {
  let t = Date.parse(CRIADO_EM_QDPX);
  return () => new Date((t += 1000)).toISOString();
}

/**
 * Cria em `pasta` (vazia ou inexistente) o projeto fictício do QDPX: a origem com os textos trocados, o manifesto com o
 * `idProjeto` fixo, o banco criado na data fixa e o lote de teste. Devolve o banco aberto para escrita.
 */
export function criarProjetoQdpx(pasta: string): Banco {
  const bruta = join(pasta, 'origem-bruta');
  const projeto = join(pasta, 'projeto');
  mkdirSync(bruta, { recursive: true });
  prepararProjeto(
    {
      pesquisa: RAIZ_FICTICIO,
      caminhos: {
        corpus: corpusTrocado(bruta),
        mestre: fixture('mestre.jsonl'),
        mapa: fixture('mapa-dos-videos.json'),
        mestreCsv: fixture('mestre.csv'),
        livro: fixture('livro-de-codigos.md'),
        divergencias: fixture('divergencias-concordancia.json'),
        transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') },
        video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
      },
    },
    projeto,
  );
  // o manifesto de novo, com o idProjeto e a data fixos (o da preparação é sorteado)
  writeFileSync(join(projeto, 'manifesto.json'), JSON.stringify(calcularManifesto(projeto, { idProjeto: ID_PROJETO_QDPX, criadoEm: CRIADO_EM_QDPX }), null, 2) + '\n', 'utf8');
  criarBancoDaOrigem(projeto, CRIADO_EM_QDPX);
  const banco = abrirBanco(join(projeto, 'projeto.sqlite'));
  const adicionar = (alvo: Alvo, codigo: string, citacao: string) => ({ tipo: 'codigo.adicionar', alvo, codigo, citacao, fonte: 'especialista', camada: 'literal' });
  const operacoes = [
    ...CODIGOS_DUPLOS_QDPX.map((c) => adicionar(ALVO_DIFICIL, c, CITACAO_DUPLA_QDPX)),
    adicionar(ALVO_DIFICIL, CODIGO_INTEIRO_QDPX, ''),
    { tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'confiavel' },
    { tipo: 'estado.mudar', alvo: { video: 'E', id: 'C0002' }, valor: 'analisar' },
    ...CASOS_ESTRANHOS_QDPX.map((c) => adicionar(c.alvo, c.codigo, c.citacao)),
    ...CASOS_RETICENCIAS_QDPX.map((c) => adicionar(c.alvo, c.codigo, c.citacao)),
  ];
  const r = aplicarLote(banco, { descricao: 'Codificações de teste do QDPX', operacoes: operacoes as Operacao[] }, { autor: AUTOR_QDPX, agora: relogioFixo(), admin: true });
  if (!('lote' in r) || r.lote <= 0 || r.avisos.length) throw new Error('o lote de teste do QDPX não foi gravado como esperado');
  return banco;
}

/**
 * Acrescenta ao `.qdpx` montado a seleção sem codificação de `SELECAO_LIVRE_QDPX` (o exportador nunca gera uma), com o
 * GUID da tabela de identidades para aquele trecho. Lança se o trecho já é uma seleção.
 */
export function comSelecaoLivre(r: ResultadoQdpx, marca: Marca): ResultadoQdpx {
  const { alvo, ini, fim } = SELECAO_LIVRE_QDPX;
  const G = (tipo: Parameters<typeof guidCalculado>[1], chave: string) => guidCalculado(marca.idProjeto, tipo, chave).toUpperCase();
  const doc = G('documento', `${alvo.video}:${alvo.id}`);
  const sel = G('selecao', `trecho:${alvo.video}:${alvo.id}:${ini}-${fim}`);
  if (r.qde.includes(sel)) throw new Error('o trecho da seleção livre já é uma seleção');
  const linhas = r.qde.split('\n');
  const i = linhas.findIndex((l) => l.startsWith(`    <TextSource guid="${doc}"`));
  if (i < 0) throw new Error('documento da seleção livre não encontrado');
  const livre = `      <PlainTextSelection guid="${sel}" startPosition="${ini}" endPosition="${fim}" creatingUser="${G('usuario', USUARIO_QDPX)}"/>`;
  if (linhas[i]!.endsWith('/>')) linhas.splice(i, 1, `${linhas[i]!.slice(0, -2)}>`, livre, '    </TextSource>');
  else linhas.splice(i + 1, 0, livre);
  return { ...r, qde: linhas.join('\n') };
}

/** O `ida-ficticio.qdpx` do banco do projeto fictício do QDPX: o montador do programa mais a seleção livre. */
export function montarIdaFicticio(banco: Banco): { resultado: ResultadoQdpx; marca: Marca } {
  const marca = lerMarca(banco);
  return { resultado: comSelecaoLivre(montarQdpx(banco, marca), marca), marca };
}

/** Gera o fixture em `destino`, a partir do projeto criado numa pasta de trabalho `pasta`. */
export async function gerarIdaFicticio(destino: string, pasta: string): Promise<void> {
  const banco = criarProjetoQdpx(pasta);
  try {
    const { resultado } = montarIdaFicticio(banco);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, await zipQdpx(resultado, MTIME));
    const c = resultado.contagens;
    console.log(
      `ida-ficticio.qdpx: ${c.documentos} documentos, ${c.codigos} códigos, ${c.selecoes + 1} seleções (uma sem codificação; ${c.selecoesInteiro} do documento inteiro), ` +
        `${c.codificacoes} codificações; citações: ${c.citacoesPorPartes} por partes, ${c.citacoesAusentes} fora do texto, ${c.citacoesVazias} vazias`,
    );
  } finally {
    banco.fechar();
  }
}

// rodado direto (o uso no topo do arquivo): gera o fixture numa pasta temporária de trabalho
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const destino = process.argv[2];
  if (!destino) {
    console.error('Uso: node --import tsx --import ./tests/unit/main/importar-raw.mjs tests/apoio/fazer-qdpx.ts <destino.qdpx>');
    process.exit(2);
  }
  const pasta = mkdtempSync(join(tmpdir(), 'sis-fazer-qdpx-'));
  void gerarIdaFicticio(resolve(destino), pasta)
    .catch((e: unknown) => {
      console.error(e instanceof Error ? e.message : String(e));
      process.exitCode = 1;
    })
    .finally(() => rmSync(pasta, { recursive: true, force: true }));
}
