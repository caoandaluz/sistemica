// A lista de comentários aberta por um clique numa janela lateral. A seleção guarda o que foi clicado pelo seu significado
// (a categoria, o vídeo, o país, o dia) e a lista é refeita a cada recorte; se o que foi clicado deixou o recorte (o
// resolvedor devolve `null`), a lista fecha. O resolvedor precisa ter identidade estável (função do módulo).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Alvo } from '../../compartilhado/tipos';
import { alvoEmConfirmacao } from '../estado/atalhos';
import type { Indice } from '../analise/indice';
import type { ListaAberta } from './modelo';

export const comoAlvos = (linhas: ListaAberta['linhas']): Alvo[] => linhas.map((l) => ({ video: l.video, id: l.id }));

/** Os elementos que, abertos, têm o seu próprio Esc: o balão do "i", os detalhes de um comentário e qualquer diálogo. */
const DONOS_DO_ESC = '[role="tooltip"], .detalhes, [role="dialog"], [role="alertdialog"]';

/**
 * O Esc fecha a lista aberta? Não quando outro já tratou a tecla, quando ela foi num campo onde se digita (a busca da
 * lista; botões de rádio e caixas não contam), numa confirmação, ou com o balão do "i", os detalhes de um comentário ou
 * um diálogo abertos (revisão final da Etapa 3: com o foco fora do diálogo, a origem da tecla não basta; o diálogo
 * fecha primeiro, e a lista embaixo fica).
 */
export function escFechaLista(
  e: Pick<KeyboardEvent, 'key' | 'defaultPrevented' | 'target'>,
  doc: Pick<Document, 'querySelector'> = document,
): boolean {
  if (e.key !== 'Escape' || e.defaultPrevented) return false;
  const alvo = typeof Element !== 'undefined' && e.target instanceof Element ? e.target : null;
  if (alvo?.closest('input:not([type=radio]):not([type=checkbox]), textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  if (alvoEmConfirmacao(alvo)) return false;
  return doc.querySelector(DONOS_DO_ESC) === null;
}

export type EstadoLista<S> = {
  sel: S | null;
  abrir: (s: S) => void;
  fechar: () => void;
  lista: ListaAberta | null;
  alvos: Alvo[] | null;
};

export function useListaAberta<S>(ix: Indice, resolver: (ix: Indice, sel: S) => ListaAberta | null): EstadoLista<S> {
  const [sel, setSel] = useState<S | null>(null);
  const lista = useMemo(() => (sel === null ? null : resolver(ix, sel)), [ix, sel, resolver]);
  const alvos = useMemo(() => (lista ? comoAlvos(lista.linhas) : null), [lista]);

  // o que foi clicado já não está no recorte (esquema, R17 ou vídeo mudou): a lista fecha
  useEffect(() => {
    if (sel !== null && lista === null) setSel(null);
  }, [sel, lista]);

  // Esc fecha a lista aberta; sem lista, a tecla não é de ninguém (regras em `escFechaLista`)
  useEffect(() => {
    if (lista === null) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (escFechaLista(e)) setSel(null);
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [lista]);

  const abrir = useCallback((s: S) => setSel(s), []);
  const fechar = useCallback(() => setSel(null), []);
  return { sel, abrir, fechar, lista, alvos };
}
