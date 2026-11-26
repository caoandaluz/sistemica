import { readFileSync } from 'node:fs';
import { lerCsv } from './csv';
import { VIDEO_POR_ID_YOUTUBE, type Comentario } from './tipos';

const COLUNAS = ['video', 'id', 'tipo', 'autor', 'data', 'curtidas', 'exclusao', 'possivel_acao_coordenada', 'autores_mesmo_texto', 'amostra', 'texto'];

/** Lê corpus_comentarios.csv (UTF-8 com BOM). O vídeo vira L ou E. */
export function lerCorpus(caminhoCsv: string): Comentario[] {
  const linhas = lerCsv(readFileSync(caminhoCsv, 'utf8'));
  const cabecalho = linhas[0];
  if (!cabecalho) throw new Error(`CSV vazio: ${caminhoCsv}`);
  const indice = new Map(cabecalho.map((nome, i) => [nome, i]));
  for (const coluna of COLUNAS) {
    if (!indice.has(coluna)) throw new Error(`Coluna ausente no corpus: ${coluna}`);
  }
  const campo = (l: string[], nome: string): string => l[indice.get(nome)!] ?? '';

  return linhas.slice(1).map((l, n) => {
    const idYoutube = campo(l, 'video');
    const video = VIDEO_POR_ID_YOUTUBE[idYoutube];
    if (!video) throw new Error(`Linha ${n + 2} do corpus: vídeo desconhecido (${idYoutube})`);
    const tipo = campo(l, 'tipo');
    if (tipo !== 'comentario' && tipo !== 'resposta') {
      throw new Error(`Linha ${n + 2} do corpus: tipo inválido (${tipo})`);
    }
    const id = campo(l, 'id');
    return {
      video,
      id,
      tipo,
      pai: tipo === 'resposta' ? id.replace(/\.R\d+$/, '') : null,
      autor: campo(l, 'autor'),
      data: campo(l, 'data'),
      curtidas: Number(campo(l, 'curtidas')) || 0,
      texto: campo(l, 'texto'),
      exclusao: campo(l, 'exclusao'),
      coordenada: campo(l, 'possivel_acao_coordenada') === 'sim',
      autoresMesmoTexto: Number(campo(l, 'autores_mesmo_texto')) || 0,
      amostra: campo(l, 'amostra'),
    };
  });
}
