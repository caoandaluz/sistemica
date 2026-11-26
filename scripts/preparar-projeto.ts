// Uso: npx tsx scripts/preparar-projeto.ts --pesquisa <pasta da pesquisa> --destino <pasta do projeto>
// Gera uma pasta de projeto (contrato 1) FORA do repositório e imprime o relatório (só números).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Manifesto } from '../src/origem/manifesto';
import { prepararProjeto } from '../src/origem/preparar';

function argumento(nome: string): string {
  const i = process.argv.indexOf(`--${nome}`);
  const valor = i >= 0 ? process.argv[i + 1] : undefined;
  if (!valor) {
    console.error(`Uso: npx tsx scripts/preparar-projeto.ts --pesquisa <pasta> --destino <pasta>\nFalta --${nome}.`);
    process.exit(2);
  }
  return valor;
}

const pesquisa = path.resolve(argumento('pesquisa'));
const destino = path.resolve(argumento('destino'));

// Dado real nunca entra no repositório: recusa um destino dentro dele.
const repositorio = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const relativo = path.relative(repositorio, destino);
if (relativo === '' || (!relativo.startsWith('..') && !path.isAbsolute(relativo))) {
  console.error(`Destino dentro do repositório (${repositorio}); use uma pasta fora dele.`);
  process.exit(2);
}

const r = prepararProjeto({ pesquisa }, destino);
Manifesto.parse(r.manifesto);

console.log('Projeto preparado em:', r.destino);
console.log('Comentários do mestre:', r.comentarios);
console.log('Corpus:', r.corpus.total, 'linhas,', r.corpus.excluidos, 'excluídas');
console.log('Aplicações:', r.aplicacoes, '| pares (comentário, código) distintos:', r.paresDistintos);
console.log('Segmentos: L', r.segmentos.L, '| E', r.segmentos.E);
console.log('Códigos:', r.codigos);
console.log('Grupos de Verificar:', r.grupos.map((g) => g.id + '=' + g.membros).join(', '));
console.log('Momentos:', r.momentos.total, '| não casados:', r.momentos.naoCasados.length);
for (const m of r.momentos.naoCasados) console.log('  não casado:', m.video, m.id, `#${m.ordem}`, m.tempo, `(${m.base})`);
console.log('SHA-256 calculados:', r.sha256, '(origem:', Object.keys(r.manifesto.origem).length, '+ vídeos:', Object.keys(r.manifesto.midia).length + ')');
console.log('Manifesto válido no esquema do contrato 1.1:', 'sim', '| idProjeto:', r.manifesto.idProjeto);
