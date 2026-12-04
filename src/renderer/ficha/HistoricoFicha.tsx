import { useEffect, useMemo, useState } from 'react';
import { ROTULO_ESTADO, ROTULO_POSICAO } from '../../compartilhado/rotulos';
import type { Alvo, EventoDaFicha } from '../../compartilhado/tipos';
import { lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { apiReal } from './acoes';
import { linhasDaFicha } from './modeloHistoricoFicha';

const ROTULO_EVENTO: Record<string, string> = {
  'codigo.adicionar': 'Código adicionado',
  'codigo.remover': 'Código removido',
  'posicao.mudar': 'Posição',
  'ironia.mudar': 'Ironia',
  'estado.mudar': 'Estado',
  'origem.mudar': 'Origem',
  'comentario_rapido.mudar': 'Comentário rápido',
  'atores.mudar': 'Atores',
  'anotacao.criar': 'Anotação criada',
  'anotacao.editar': 'Anotação editada',
  'anotacao.remover': 'Anotação removida',
};

/** Valor gravado no evento (JSON) em forma legível e curta. */
function legivel(bruto: string, tipo: string): string {
  if (bruto === '' || bruto === 'null') return '—';
  let v: unknown = bruto;
  try {
    v = JSON.parse(bruto);
  } catch {
    // não era JSON: mostra como veio
  }
  let t: string;
  if (typeof v === 'string') t = (tipo === 'estado.mudar' ? (ROTULO_ESTADO as Record<string, string>)[v] : tipo === 'posicao.mudar' ? (ROTULO_POSICAO as Record<string, string>)[v] : undefined) ?? v;
  else if (Array.isArray(v)) t = v.map((x) => (typeof x === 'object' && x && 'ator' in x ? String((x as { ator: unknown }).ator) : String(x))).join('; ');
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    t = String(o.codigo ?? o.texto ?? bruto);
  } else t = String(v);
  return t === '' ? '—' : t.length > 80 ? `${t.slice(0, 80)}…` : t;
}

function dataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
}

const POR_PAGINA = 50;

/**
 * Eventos deste comentário, os mais recentes primeiro (50 por página). Um passo agrupado de anotação (e o desfazer ou
 * refazer dele) é uma linha só, pela regra da linha do tempo (`linhasDaFicha`).
 */
export function HistoricoFicha({ alvo, aoFechar }: { alvo: Alvo; aoFechar: () => void }) {
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const [eventos, setEventos] = useState<EventoDaFicha[]>([]);
  const linhas = useMemo(() => linhasDaFicha(eventos), [eventos]);
  const [paginas, setPaginas] = useState(1);
  const [haMais, setHaMais] = useState(false);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    const a = apiReal();
    if (!a?.historico) return;
    void (async () => {
      try {
        const todos: EventoDaFicha[] = [];
        let ultima: EventoDaFicha[] = [];
        for (let p = 0; p < paginas; p++) {
          const r = await a.historico.consultar({ alvo, pagina: p });
          if ('erro' in r) throw new Error('sem projeto');
          todos.push(...r);
          ultima = r;
        }
        if (!vivo) return;
        setEventos(todos);
        setHaMais(ultima.length === POR_PAGINA);
        setFalhou(false);
      } catch {
        if (vivo) setFalhou(true);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [alvo, paginas, pilha]);

  return (
    <section className="quadro historico-ficha" aria-label="Histórico da ficha" data-testid="historico-ficha">
      <header className="quadro-cab">
        <h2>Histórico da ficha</h2>
        <button type="button" className="botao botao-leve" onClick={aoFechar}>
          Fechar
        </button>
      </header>
      {falhou && <p className="suave">Não foi possível ler o histórico.</p>}
      {!falhou && eventos.length === 0 && <p className="suave">Nenhum evento ainda.</p>}
      <ol className="eventos">
        {linhas.map((e) => (
          <li key={e.chave} data-testid="evento-ficha" data-gravacoes={e.gravacoes > 1 ? e.gravacoes : undefined}>
            <span className="suave">
              {dataHora(e.criadoEm)} · {e.autor}
            </span>
            <span>
              <strong>{ROTULO_EVENTO[e.tipo] ?? e.tipo}</strong>
              {e.descricaoLote !== '' && <span className="suave"> ({e.descricaoLote})</span>}
              {(e.antes !== '' || e.depois !== '') && (
                <span>
                  {' '}
                  {legivel(e.antes, e.tipo)} → {legivel(e.depois, e.tipo)}
                </span>
              )}
              {e.gravacoes > 1 && <span className="suave"> · um passo só: {e.gravacoes} gravações seguidas, desfeitas juntas</span>}
            </span>
          </li>
        ))}
      </ol>
      {haMais && (
        <button type="button" className="botao" onClick={() => setPaginas((p) => p + 1)}>
          Mostrar mais
        </button>
      )}
    </section>
  );
}
