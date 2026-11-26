import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { CodigoInfo, LinhaTabela } from '../../compartilhado/tipos';
import { EditorCodigos } from '../componentes/EditorCodigos';
import { Info } from '../componentes/Info';
import { nomeDoCodigo } from './colunas';

type PropsPopover = {
  rotulo: string;
  ancora: HTMLElement;
  altura: number;
  /** `devolverFoco`: Esc e escolha devolvem o foco à grade; clicar fora não rouba o foco do que foi clicado. */
  aoFechar: (devolverFoco: boolean) => void;
  children: ReactNode;
};

/**
 * Painel flutuante preso à célula; fecha com Esc ou ao clicar fora. Acompanha a célula quando a grade rola e fecha se
 * ela sai da tela (ou da grade).
 */
function PopoverCelula({ rotulo, ancora, altura, aoFechar, children }: PropsPopover) {
  const raiz = useRef<HTMLDivElement>(null);
  const [, redesenhar] = useState(0);

  useEffect(() => {
    let quadro = 0;
    const aoRolar = () => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const r = ancora.getBoundingClientRect();
        const g = ancora.closest('.grade')?.getBoundingClientRect();
        const centroX = (r.left + r.right) / 2;
        const centroY = (r.top + r.bottom) / 2;
        const fora = !ancora.isConnected || (g ? centroX < g.left || centroX > g.right || centroY < g.top || centroY > g.bottom : false);
        if (fora) aoFechar(false);
        else redesenhar((n) => n + 1);
      });
    };
    window.addEventListener('scroll', aoRolar, true);
    window.addEventListener('resize', aoRolar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener('scroll', aoRolar, true);
      window.removeEventListener('resize', aoRolar);
    };
  }, [aoFechar, ancora]);

  useEffect(() => {
    const aoTeclar = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        aoFechar(true);
      }
    };
    const aoClicar = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (raiz.current && !raiz.current.contains(alvo) && !ancora.contains(alvo)) aoFechar(false);
    };
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('mousedown', aoClicar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('mousedown', aoClicar);
    };
  }, [aoFechar, ancora]);

  const r = ancora.getBoundingClientRect();
  const esquerda = Math.max(8, Math.min(r.left, window.innerWidth - 348));
  const topo = Math.max(8, Math.min(r.bottom + 2, window.innerHeight - altura));

  return (
    <div ref={raiz} className="popover editor-popover" role="dialog" aria-label={rotulo} style={{ position: 'fixed', left: esquerda, top: topo }}>
      {children}
    </div>
  );
}

type PropsEscolha<V extends string> = {
  titulo: string;
  opcoes: { valor: V; rotulo: string }[];
  atual: V;
  ancora: HTMLElement;
  info: string;
  aoEscolher: (valor: V) => void;
  aoFechar: (devolverFoco: boolean) => void;
};

/** Lista de valores de uma coluna (Posição, Estado): clicar (ou Enter) num valor aplica e fecha. */
export function EditorEscolha<V extends string>({ titulo, opcoes, atual, ancora, info, aoEscolher, aoFechar }: PropsEscolha<V>) {
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const itens = lista.current?.querySelectorAll<HTMLButtonElement>('button');
    (lista.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? itens?.[0])?.focus();
  }, []);

  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const itens = [...(lista.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = itens.indexOf(document.activeElement as HTMLButtonElement);
    itens[(i + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length]?.focus();
  };

  return (
    <PopoverCelula rotulo={`Editar ${titulo}`} ancora={ancora} altura={opcoes.length * 34 + 60} aoFechar={aoFechar}>
      <div className="popover-cab">
        <strong>{titulo}</strong>
        <Info texto={info} />
      </div>
      <div ref={lista} className="escolha-lista" role="group" aria-label={titulo} onKeyDown={aoTeclar}>
        {opcoes.map((o) => (
          <button key={o.valor} type="button" className="popover-item" aria-pressed={o.valor === atual} onClick={() => (o.valor === atual ? aoFechar(true) : aoEscolher(o.valor))}>
            {o.rotulo}
          </button>
        ))}
      </div>
    </PopoverCelula>
  );
}

type PropsCodigos = {
  linha: LinhaTabela;
  codigos: Map<string, CodigoInfo>;
  somenteLeitura: boolean;
  ancora: HTMLElement;
  aoAplicar: (marcados: Set<string>) => void;
  aoAbrirFicha: () => void;
  aoFechar: (devolverFoco: boolean) => void;
};

/**
 * Códigos de um comentário: `EditorCodigos` num painel preso à célula. Só as aplicações literais são editáveis (o SEM
 * é do programa); os códigos do vídeo (R17) aparecem à parte, só para leitura.
 */
export function EditorCodigosCelula({ linha, codigos, somenteLeitura, ancora, aoAplicar, aoAbrirFicha, aoFechar }: PropsCodigos) {
  const marcados = useMemo(() => new Set(linha.codigos.filter((c) => c.camada === 'literal' && c.codigo !== 'SEM').map((c) => c.codigo)), [linha]);
  const lista = useMemo(() => [...codigos.values()].filter((c) => c.id !== 'SEM'), [codigos]);
  const doVideo = useMemo(() => [...new Set(linha.codigos.filter((c) => c.camada === 'r17').map((c) => c.codigo))], [linha]);

  // Enter na procura aplica (o botão "Aplicar" só vale quando há mudança)
  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement) || e.target.type !== 'text') return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLButtonElement>('.botao-principal:not(:disabled)')?.click();
  };

  return (
    <PopoverCelula rotulo="Editar Códigos" ancora={ancora} altura={460} aoFechar={aoFechar}>
      <div className="popover-cab">
        <strong>Códigos de {linha.video} {linha.id}</strong>
        <Info texto="Marque os códigos que valem para este comentário e aperte Aplicar: tudo vira um passo só de desfazer. Os códigos marcados com “vídeo” vêm da leitura do vídeo (R17) e não se mudam aqui." />
      </div>
      <div onKeyDown={aoTeclar}>
        <EditorCodigos codigos={lista} marcados={marcados} somenteLeitura={somenteLeitura} aoAplicar={aoAplicar} aoAbrirFicha={aoAbrirFicha} />
      </div>
      {doVideo.length > 0 && (
        <p className="suave editor-video">
          Do vídeo (só leitura): {doVideo.map((id) => nomeDoCodigo(id, codigos)).join('; ')}
        </p>
      )}
    </PopoverCelula>
  );
}
