// Exportar um gráfico em PNG (contrato 4, `exportar.grafico`, v1.8): o SVG da tela é clonado, ganha os estilos
// calculados como atributos (num tema claro fixo, para o PNG sair igual com o tema escuro ligado), um fundo branco, o
// título e o rodapé com o recorte; vira `data:image/svg+xml` (a CSP aceita `data:` em `img-src`; nada de `blob:`), é
// desenhado num canvas e sai como PNG em base64 cru para o canal. Os rótulos são não confiáveis: só nós de texto, que o
// XMLSerializer escapa; o clone perde script, foreignObject, image, atributos `on*` e links que não são internos (um SVG
// carregado como imagem não executa nada, mas o clone também não leva nada disso).
import type { ResultadoExportar } from '../../compartilhado/tipos';
import { api } from '../api';
import { quebrarEmLinhas } from './texto';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Propriedades copiadas do estilo calculado para atributos de apresentação. `clip-path`, `mask`, `filter` e os
 * marcadores saem como `url("#id")`: os elementos referidos (dentro do mesmo SVG) vão no clone. Uma transformação feita
 * só por CSS (`transform` numa classe) não é copiada: nos gráficos, a posição vai no atributo `transform`.
 */
const PROPRIEDADES = [
  'clip-path',
  'clip-rule',
  'mask',
  'filter',
  'marker-start',
  'marker-mid',
  'marker-end',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'text-decoration',
  'display',
  'visibility',
  'paint-order',
] as const;

const PROIBIDOS = 'script, foreignObject, image, iframe, style, video, audio, canvas, object, embed';

/** Fundo e textos do quadro exportado (os do tema claro). */
const FUNDO = '#ffffff';
const COR_TITULO = '#1b2430';
const COR_RODAPE = '#4f5b69';
const MARGEM = 24;
const LARGURA_MINIMA = 640;
const FONTE_TITULO = 16;
const FONTE_RODAPE = 11;
const ENTRELINHA = 1.35;

/** Cada lado até 8.000 px e o base64 até 8.000.000 de caracteres (contrato 4). */
export const LADO_MAXIMO = 8000;
export const BASE64_MAXIMO = 8_000_000;

export type Moldura = { titulo: string; rodape: string };

function tamanhoDoSvg(svg: SVGSVGElement): { w: number; h: number } {
  const r = svg.getBoundingClientRect();
  if (r.width > 0 && r.height > 0) return { w: r.width, h: r.height };
  const vb = svg.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) return { w: vb.width, h: vb.height };
  const w = Number(svg.getAttribute('width'));
  const h = Number(svg.getAttribute('height'));
  return { w: Number.isFinite(w) ? w : 0, h: Number.isFinite(h) ? h : 0 };
}

/** Tira o que não deve ir para a imagem: elementos ativos ou externos, `on*`, links que não são `#...`. */
function limpar(raiz: Element): void {
  for (const el of [...raiz.querySelectorAll(PROIBIDOS)]) el.remove();
  for (const el of [raiz, ...raiz.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const nome = a.name.toLowerCase();
      if (nome.startsWith('on')) el.removeAttribute(a.name);
      else if ((nome === 'href' || nome === 'xlink:href') && !a.value.startsWith('#')) el.removeAttribute(a.name);
    }
  }
}

/** Estilos calculados (num tema claro fixo) como atributos; `class` e `style` saem. */
function estilosEmAtributos(original: SVGSVGElement, clone: SVGSVGElement): void {
  const base = getComputedStyle(original);
  const abrigo = document.createElement('div');
  abrigo.className = 'tema-claro-fixo';
  abrigo.setAttribute('aria-hidden', 'true');
  Object.assign(abrigo.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    pointerEvents: 'none',
    fontFamily: base.fontFamily,
    fontSize: base.fontSize,
    fontWeight: base.fontWeight,
    fontStyle: base.fontStyle,
  });
  abrigo.appendChild(clone);
  document.body.appendChild(abrigo);
  try {
    const elementos = [clone, ...clone.querySelectorAll('*')];
    // primeiro calcula tudo (tirar `class` de um muda o que os filhos herdam), depois grava
    const valores = elementos.map((el) => {
      const cs = getComputedStyle(el);
      return PROPRIEDADES.map((p) => [p, cs.getPropertyValue(p)] as const);
    });
    elementos.forEach((el, i) => {
      for (const [p, v] of valores[i]!) if (v !== '') el.setAttribute(p, v);
      el.removeAttribute('class');
      el.removeAttribute('style');
    });
  } finally {
    abrigo.remove();
  }
}

function texto(conteudo: string, x: number, y: number, tamanho: number, cor: string, fonte: string, negrito = false): SVGTextElement {
  const t = document.createElementNS(SVG_NS, 'text');
  t.setAttribute('x', String(x));
  t.setAttribute('y', String(y));
  t.setAttribute('font-size', String(tamanho));
  t.setAttribute('font-family', fonte);
  t.setAttribute('fill', cor);
  if (negrito) t.setAttribute('font-weight', '600');
  t.textContent = conteudo; // nó de texto: nada é interpretado
  return t;
}

// sobras que o XML não aceita (controles) ou que quebram o encodeURIComponent (surrogates soltos)
const CONTROLES = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
const SURROGATE_SOLTO = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/**
 * O SVG que vira PNG: fundo branco, título (até 2 linhas) em cima, o gráfico clonado com os estilos em atributos e o
 * rodapé (até 3 linhas) embaixo. `xml` já serializado e saneado; `largura` e `altura` em px CSS.
 */
export function montarSvgExportado(svg: SVGSVGElement, moldura: Moldura): { xml: string; largura: number; altura: number } {
  const { w, h } = tamanhoDoSvg(svg);
  if (!(w > 0 && h > 0)) throw new Error('gráfico sem tamanho');
  const clone = svg.cloneNode(true) as SVGSVGElement;
  limpar(clone);
  estilosEmAtributos(svg, clone);
  const fonte = clone.getAttribute('font-family') || 'system-ui, sans-serif';

  const largura = Math.ceil(Math.max(w, LARGURA_MINIMA) + 2 * MARGEM);
  const util = largura - 2 * MARGEM;
  const linhasTitulo = quebrarEmLinhas(moldura.titulo, util, FONTE_TITULO, 2);
  const linhasRodape = quebrarEmLinhas(moldura.rodape, util, FONTE_RODAPE, 3);
  const altoTitulo = linhasTitulo.length * FONTE_TITULO * ENTRELINHA;
  const altoRodape = linhasRodape.length * FONTE_RODAPE * ENTRELINHA;
  const topo = MARGEM + altoTitulo + (linhasTitulo.length ? 12 : 0);
  const altura = Math.ceil(topo + h + (linhasRodape.length ? 12 : 0) + altoRodape + MARGEM);

  const raiz = document.createElementNS(SVG_NS, 'svg');
  raiz.setAttribute('xmlns', SVG_NS);
  raiz.setAttribute('width', String(largura));
  raiz.setAttribute('height', String(altura));
  raiz.setAttribute('viewBox', `0 0 ${largura} ${altura}`);
  const fundo = document.createElementNS(SVG_NS, 'rect');
  fundo.setAttribute('width', String(largura));
  fundo.setAttribute('height', String(altura));
  fundo.setAttribute('fill', FUNDO);
  raiz.appendChild(fundo);
  linhasTitulo.forEach((l, i) => raiz.appendChild(texto(l, MARGEM, MARGEM + (i + 1) * FONTE_TITULO * ENTRELINHA - 4, FONTE_TITULO, COR_TITULO, fonte, true)));

  if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
  clone.setAttribute('x', String(MARGEM + (util - w) / 2));
  clone.setAttribute('y', String(topo));
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  raiz.appendChild(clone);

  const baseRodape = topo + h + 12;
  linhasRodape.forEach((l, i) => raiz.appendChild(texto(l, MARGEM, baseRodape + (i + 1) * FONTE_RODAPE * ENTRELINHA - 3, FONTE_RODAPE, COR_RODAPE, fonte)));

  const xml = new XMLSerializer().serializeToString(raiz).replace(CONTROLES, '').replace(SURROGATE_SOLTO, '�');
  return { xml, largura, altura };
}

async function desenhar(xml: string, largura: number, altura: number, escala: number): Promise<string> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(largura * escala));
  canvas.height = Math.max(1, Math.floor(altura * escala));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('sem canvas');
  g.fillStyle = FUNDO;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/png');
  const prefixo = 'data:image/png;base64,';
  if (!url.startsWith(prefixo)) throw new Error('canvas não deu PNG');
  return url.slice(prefixo.length);
}

/** PNG (base64 cru) do gráfico com a moldura; em dobro de resolução quando cabe nos limites do contrato. */
export async function svgParaPng(svg: SVGSVGElement, moldura: Moldura): Promise<string> {
  const { xml, largura, altura } = montarSvgExportado(svg, moldura);
  const escala = Math.min(2, LADO_MAXIMO / largura, LADO_MAXIMO / altura);
  let png = await desenhar(xml, largura, altura, escala);
  if (png.length > BASE64_MAXIMO && escala > 1) png = await desenhar(xml, largura, altura, Math.min(1, escala));
  if (png.length > BASE64_MAXIMO) throw new Error('PNG grande demais');
  return png;
}

export const ERRO_DESENHAR = 'Não foi possível desenhar a imagem do gráfico.';
export const ERRO_LIGACAO = 'Sem ligação com o programa.';

/** Desenha e manda ao principal (diálogo de salvar). `{ erro: 'cancelado' }` se o diálogo foi fechado. */
export async function exportarGrafico(svg: SVGSVGElement, p: Moldura & { nome: string }): Promise<ResultadoExportar> {
  const canal = api()?.exportar?.grafico;
  if (!canal) return { erro: ERRO_LIGACAO };
  let png: string;
  try {
    png = await svgParaPng(svg, p);
  } catch {
    return { erro: ERRO_DESENHAR };
  }
  try {
    return await canal({ nome: p.nome, png });
  } catch {
    return { erro: 'Não foi possível exportar o gráfico. Tente de novo.' };
  }
}
