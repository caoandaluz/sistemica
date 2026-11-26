import { numerarAplicacoes } from './numerar';
import type { Comentario, RegistroMestre, VideoId } from './tipos';

export type Alvo = { video: VideoId; id: string };

/** Subconjunto da união Operacao do contrato 4 que as respostas da Etapa 0 usam. */
export type Operacao =
  | { tipo: 'codigo.remover'; alvo: Alvo; aplicacaoId: number }
  | { tipo: 'atores.mudar'; alvo: Alvo; valor: { ator: string; regra: string }[] };

/** Contrato 1.3. */
export type GrupoVerificar = {
  id: string;
  titulo: string;
  explicacao: string;
  membros: Alvo[];
  respostas?: { sim: Operacao[]; nao: Operacao[] };
};

/** Códigos de concordância mais baixa no ICR (contrato 1.3, grupo `raros`). */
export const CODIGOS_RAROS: readonly string[] = ['ATAQUE-ID', 'BEMMAL', 'PRESO', 'PUNIR', 'SEG'];

const alvoDe = (r: { video: VideoId; id: string }): Alvo => ({ video: r.video, id: r.id });

/**
 * Gera os 11 grupos de Verificar da Etapa 0, pelas regras da tabela do contrato 1.3.
 * `pergunta-1` a `pergunta-9` não são criados (pendência A13). Membros de regra saem na ordem do
 * mestre; `divergencias` na ordem da lista; `coordenada` na ordem do corpus.
 * Respostas só para `r10-h4` e `r13-h3`.
 */
export function gerarGrupos(
  registros: RegistroMestre[],
  corpus: Comentario[],
  divergencias: { video: VideoId; id: string }[],
): GrupoVerificar[] {
  const numeros = numerarAplicacoes(registros);
  const doMestre = (pred: (r: RegistroMestre) => boolean): Alvo[] => registros.filter(pred).map(alvoDe);
  const regraDoAtor = (r: RegistroMestre, ator: string): string => r.atores_por_regra?.[ator] ?? '';
  const temAtorR10H4 = (r: RegistroMestre): boolean => r.atores.some((a) => regraDoAtor(r, a) === 'R10-H4');
  const temRegra = (r: RegistroMestre, regra: string): boolean => r.codigos.some((a) => a.regra === regra);

  const removerPorRegra = (regra: string): Operacao[] =>
    registros.flatMap((r, k) =>
      r.codigos.flatMap((a, i): Operacao[] =>
        a.regra === regra ? [{ tipo: 'codigo.remover', alvo: alvoDe(r), aplicacaoId: numeros[k]![i]! }] : [],
      ),
    );

  const tirarAtoresR10H4: Operacao[] = registros.filter(temAtorR10H4).map((r) => ({
    tipo: 'atores.mudar',
    alvo: alvoDe(r),
    valor: r.atores.filter((a) => regraDoAtor(r, a) !== 'R10-H4').map((a) => ({ ator: a, regra: regraDoAtor(r, a) })),
  }));

  return [
    {
      id: 'duvidas',
      titulo: 'Dúvidas do codificador',
      explicacao: 'Comentários em que o codificador registrou uma dúvida.',
      membros: doMestre((r) => r.duvida !== ''),
    },
    {
      id: 'r10-h4',
      titulo: 'Apelidos da regra R10 (H4)',
      explicacao: 'Comentários com código ou ator atribuído pela regra R10-H4. Se a resposta for "não", os códigos e os atores dessa regra saem.',
      membros: doMestre((r) => temRegra(r, 'R10-H4') || temAtorR10H4(r)),
      respostas: { sim: [], nao: [...removerPorRegra('R10-H4'), ...tirarAtoresR10H4] },
    },
    {
      id: 'r13-h3',
      titulo: 'Fraude eleitoral (R13-H3)',
      explicacao: 'Comentários com código atribuído pela regra R13-H3. Se a resposta for "não", os códigos dessa regra saem.',
      membros: doMestre((r) => temRegra(r, 'R13-H3')),
      respostas: { sim: [], nao: removerPorRegra('R13-H3') },
    },
    {
      id: 'divergencias',
      titulo: 'Divergências da concordância',
      explicacao: 'Comentários em que os dois codificadores divergiram na amostra de concordância.',
      membros: divergencias.map(alvoDe),
    },
    {
      id: 'r17',
      titulo: 'Temas trazidos do vídeo (R17)',
      explicacao: 'Comentários com ao menos um código aplicado pela regra R17 (tema do vídeo, camada separada).',
      membros: doMestre((r) => temRegra(r, 'R17')),
    },
    {
      id: 'video-r8-r9-r16',
      titulo: 'Posição ou código tirados do vídeo',
      explicacao: 'Comentários com código de fonte vídeo fora da R17 (R8, R16) ou posição tirada do vídeo (R9).',
      membros: doMestre((r) => r.codigos.some((a) => a.fonte === 'vídeo' && a.regra !== 'R17') || r.regra_posicao === 'R9'),
    },
    {
      id: 'ironia',
      titulo: 'Ironia',
      explicacao: 'Comentários marcados com ironia (a favor ou contra).',
      membros: doMestre((r) => r.ironia !== ''),
    },
    {
      id: 'contrario',
      titulo: 'Posição contrária',
      explicacao: 'Comentários com posição contrária ao produtor.',
      membros: doMestre((r) => r.posicao === 'C'),
    },
    {
      id: 'raros',
      titulo: 'Códigos raros',
      explicacao: `Comentários com algum dos códigos de menor concordância: ${CODIGOS_RAROS.join(', ')}.`,
      membros: doMestre((r) => r.codigos.some((a) => CODIGOS_RAROS.includes(a.codigo))),
    },
    {
      id: 'seis-ou-mais',
      titulo: 'Seis ou mais códigos',
      explicacao: 'Comentários com 6 ou mais códigos distintos, sem contar SEM.',
      membros: doMestre((r) => new Set(r.codigos.map((a) => a.codigo).filter((c) => c !== 'SEM')).size >= 6),
    },
    {
      id: 'coordenada',
      titulo: 'Possível ação coordenada',
      explicacao: 'Comentários marcados no corpus como possível ação coordenada.',
      membros: corpus.filter((c) => c.coordenada).map(alvoDe),
    },
  ];
}
