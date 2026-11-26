import type { Estatisticas, RegistroMestre } from './tipos';

export function estatisticas(registros: RegistroMestre[]): Estatisticas {
  const e: Estatisticas = {
    comentarios: registros.length,
    porVideo: { L: 0, E: 0 },
    aplicacoes: 0,
    paresDistintos: 0,
    comR17: 0,
    comDuvida: 0,
    comMomento: 0,
    seisOuMais: 0,
  };
  const pares = new Set<string>();
  for (const r of registros) {
    e.porVideo[r.video]++;
    e.aplicacoes += r.codigos.length;
    for (const c of r.codigos) pares.add(`${r.video}\u0000${r.id}\u0000${c.codigo}`);
    if (r.codigos.some((c) => c.regra === 'R17')) e.comR17++;
    if (r.duvida !== '') e.comDuvida++;
    if (r.momento_video.length > 0) e.comMomento++;
    const distintos = new Set(r.codigos.map((c) => c.codigo));
    distintos.delete('SEM');
    if (distintos.size >= 6) e.seisOuMais++;
  }
  e.paresDistintos = pares.size;
  return e;
}
