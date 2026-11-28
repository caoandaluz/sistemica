import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CodigoInfo, ColunaId, Condicao, FiltroTabela } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { lojaApp, mudarPreferencia } from '../estado/app';
import { useLoja } from '../estado/loja';
import { COLUNA_POR_ID, COLUNAS, rotuloDoValor } from './colunas';
import { FILTRO_VAZIO, lojaTabela, mudarColunas, mudarCongeladas, mudarFiltro, mudarOrdem } from './lojaTabela';
import type { Ordem } from './ordenar';

/** Botão que abre um painel logo abaixo; fecha com Esc ou ao clicar fora. O conteúdo pode pedir `fechar` (depois de aplicar). */
export function Menu({ rotulo, testid, desligado = false, dica, children }: {
  rotulo: string;
  testid: string;
  /** Botão desligado (o menu não abre), com `dica` dizendo por quê. */
  desligado?: boolean;
  dica?: string;
  children: ReactNode | ((fechar: () => void) => ReactNode);
}) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    const aoClicar = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('mousedown', aoClicar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('mousedown', aoClicar);
    };
  }, [aberto]);
  return (
    <div className="menu" ref={raiz}>
      <button type="button" className="botao" data-testid={testid} aria-haspopup="dialog" aria-expanded={aberto} disabled={desligado} title={dica} onClick={() => setAberto((a) => !a)}>
        {rotulo}
      </button>
      {aberto && !desligado && (
        <div className="popover menu-painel" role="dialog" aria-label={rotulo}>
          {typeof children === 'function' ? children(() => setAberto(false)) : children}
        </div>
      )}
    </div>
  );
}

function descreverCondicao(c: Condicao, codigos: Map<string, CodigoInfo>): string {
  const titulo = COLUNA_POR_ID[c.coluna].titulo;
  if (c.tipo === 'contem') return `${titulo} contém "${c.texto}"`;
  const nomes = c.valores.map((v) => rotuloDoValor(c.coluna, v, codigos));
  if (nomes.length === 0) return `${titulo}: nenhum valor`;
  return nomes.length <= 3 ? `${titulo} = ${nomes.join(', ')}` : `${titulo}: ${nomes.length} valores`;
}

function ClassificarMenu({ ordem }: { ordem: Ordem }) {
  const mudarNivel = (n: number, parte: Partial<Ordem[number]>) => mudarOrdem(ordem.map((o, i) => (i === n ? { ...o, ...parte } : o)));
  const livre = COLUNAS.find((c) => !ordem.some((o) => o.coluna === c.id));
  return (
    <>
      <div className="popover-cab">
        <strong>Classificar</strong>
        <Info texto="Até três níveis: a primeira coluna manda; as seguintes desempatam. Valores vazios ficam no fim." />
      </div>
      {ordem.length === 0 && <p className="suave">Sem classificação: ordem original.</p>}
      {ordem.map((o, n) => (
        <div className="linha" key={n}>
          <span>{n === 0 ? 'Classificar por' : 'Depois por'}</span>
          <select aria-label={`Coluna do nível ${n + 1}`} value={o.coluna} onChange={(e) => mudarNivel(n, { coluna: e.target.value as ColunaId })}>
            {COLUNAS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.titulo}
              </option>
            ))}
          </select>
          <select aria-label={`Sentido do nível ${n + 1}`} value={o.sentido} onChange={(e) => mudarNivel(n, { sentido: e.target.value as 'asc' | 'desc' })}>
            <option value="asc">A a Z (menor primeiro)</option>
            <option value="desc">Z a A (maior primeiro)</option>
          </select>
          <button type="button" className="botao botao-leve" aria-label={`Remover nível ${n + 1}`} onClick={() => mudarOrdem(ordem.filter((_, i) => i !== n))}>
            Remover
          </button>
        </div>
      ))}
      <div className="popover-rodape">
        {ordem.length < 3 && livre && (
          <button type="button" className="botao" onClick={() => mudarOrdem([...ordem, { coluna: livre.id, sentido: 'asc' }])}>
            Adicionar nível
          </button>
        )}
        {ordem.length > 0 && (
          <button type="button" className="botao" onClick={() => mudarOrdem([])}>
            Limpar classificação
          </button>
        )}
      </div>
    </>
  );
}

function FiltrosSalvosMenu({ filtro }: { filtro: FiltroTabela }) {
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const todos = useLoja(lojaApp, (s) => s.preferencias?.filtrosSalvos);
  const salvos = todos?.[idProjeto] ?? [];
  const [nome, setNome] = useState('');
  const gravar = (lista: typeof salvos) => mudarPreferencia('filtrosSalvos', { ...(todos ?? {}), [idProjeto]: lista });
  const limpo = nome.trim();
  return (
    <>
      <div className="popover-cab">
        <strong>Filtros salvos</strong>
        <Info texto="Guarda as condições de filtro de agora com um nome, para aplicar depois com um clique. Ficam salvos neste computador, por projeto." />
      </div>
      <div className="linha">
        <input type="text" aria-label="Nome do filtro" placeholder="Nome do filtro" value={nome} onChange={(e) => setNome(e.target.value)} />
        <button
          type="button"
          className="botao botao-principal"
          disabled={limpo === '' || filtro.condicoes.length === 0 || !idProjeto}
          onClick={() => {
            void gravar([...salvos.filter((s) => s.nome !== limpo), { nome: limpo, filtro }]);
            setNome('');
          }}
        >
          Salvar
        </button>
      </div>
      {salvos.length === 0 && <p className="suave">Nenhum filtro salvo.</p>}
      <ul className="lista-salvos">
        {salvos.map((s) => (
          <li key={s.nome} className="linha" data-testid="filtro-salvo">
            <span className="salvo-nome">{s.nome}</span>
            <button type="button" className="botao" aria-label={`Aplicar ${s.nome}`} onClick={() => mudarFiltro(s.filtro)}>
              Aplicar
            </button>
            <button type="button" className="botao botao-leve" aria-label={`Apagar ${s.nome}`} onClick={() => void gravar(salvos.filter((x) => x.nome !== s.nome))}>
              Apagar
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function ColunasMenu({ visiveis }: { visiveis: ColunaId[] }) {
  return (
    <>
      <div className="popover-cab">
        <strong>Colunas</strong>
        <Info texto="Mostre ou esconda colunas. A ordem das colunas é fixa. O ID sempre aparece." />
      </div>
      <div className="colunas-lista">
        {COLUNAS.map((c) => (
          <label key={c.id} className="funil-valor">
            <input
              type="checkbox"
              checked={c.id === 'id' || visiveis.includes(c.id)}
              disabled={c.id === 'id'}
              onChange={(e) => mudarColunas(e.target.checked ? [...visiveis, c.id] : visiveis.filter((v) => v !== c.id))}
            />
            <span>{c.titulo}</span>
          </label>
        ))}
      </div>
    </>
  );
}

function CondicaoMenu({ filtro }: { filtro: FiltroTabela }) {
  const [coluna, setColuna] = useState<ColunaId>('texto');
  const [texto, setTexto] = useState('');
  return (
    <>
      <div className="popover-cab">
        <strong>Adicionar condição</strong>
        <Info texto="Cria uma condição de texto (a coluna contém as letras digitadas, sem diferenciar acento nem maiúscula). Para escolher valores, use o funil no título da coluna. Com e, a linha precisa passar em todas as condições; com ou, em qualquer uma." />
      </div>
      <div className="linha">
        <select aria-label="Coluna da condição" value={coluna} onChange={(e) => setColuna(e.target.value as ColunaId)}>
          {COLUNAS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.titulo}
            </option>
          ))}
        </select>
        <span>contém</span>
        <input type="text" aria-label="Texto da condição" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <fieldset className="campo">
        <legend>Combinar as condições com</legend>
        <label>
          <input type="radio" name="modo-filtro" checked={filtro.modo === 'e'} onChange={() => mudarFiltro({ ...filtro, modo: 'e' })} /> e (todas)
        </label>
        <label>
          <input type="radio" name="modo-filtro" checked={filtro.modo === 'ou'} onChange={() => mudarFiltro({ ...filtro, modo: 'ou' })} /> ou (qualquer uma)
        </label>
      </fieldset>
      <div className="popover-rodape">
        <button
          type="button"
          className="botao botao-principal"
          disabled={texto.trim() === ''}
          onClick={() => {
            mudarFiltro({ ...filtro, condicoes: [...filtro.condicoes, { coluna, tipo: 'contem', texto: texto.trim() }] });
            setTexto('');
          }}
        >
          Adicionar
        </button>
      </div>
    </>
  );
}

type Props = {
  termo: string;
  aoMudarTermo: (t: string) => void;
  aoProximoAchado: (sentido: 1 | -1) => void;
  nAchados: number;
  posicaoAchado: number;
  primeiraVisivel: number;
  ultimaVisivel: number;
};

export function BarraFiltros(p: Props) {
  const filtro = useLoja(lojaTabela, (s) => s.filtro);
  const ordem = useLoja(lojaTabela, (s) => s.ordem);
  const visiveis = useLoja(lojaTabela, (s) => s.colunasVisiveis);
  const congeladas = useLoja(lojaTabela, (s) => s.congeladas);
  const codigos = useLoja(lojaTabela, (s) => s.codigos);
  const total = useLoja(lojaTabela, (s) => s.linhas.length);
  const n = useLoja(lojaTabela, (s) => s.vista.length);
  const f = (x: number) => x.toLocaleString('pt-BR');

  return (
    <div className="barra-filtros">
      <div className="barra-linha">
        <div className="localizar">
          <input
            type="search"
            className="localizar-campo"
            aria-label="Localizar em toda a tabela"
            placeholder="Localizar em toda a tabela"
            value={p.termo}
            onChange={(e) => p.aoMudarTermo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                p.aoProximoAchado(e.shiftKey ? -1 : 1);
              }
            }}
          />
          {p.termo.trim() !== '' && (
            <span className="suave localizar-n" data-testid="achados">
              {p.nAchados === 0 ? 'nada achado' : `${p.posicaoAchado + 1} de ${f(p.nAchados)}`}
            </span>
          )}
          <Info texto="Procura em todas as colunas, sem diferenciar acento nem maiúscula. Enter vai para a próxima ocorrência; Shift+Enter, para a anterior." />
        </div>
        <Menu rotulo="Classificar" testid="menu-classificar">
          <ClassificarMenu ordem={ordem} />
        </Menu>
        <Menu rotulo="Filtros salvos" testid="menu-filtros-salvos">
          <FiltrosSalvosMenu filtro={filtro} />
        </Menu>
        <Menu rotulo="Colunas" testid="menu-colunas">
          <ColunasMenu visiveis={visiveis} />
        </Menu>
        <label className="congelar">
          <span>Congelar colunas</span>
          <select aria-label="Congelar colunas" value={congeladas} onChange={(e) => mudarCongeladas(Number(e.target.value))}>
            {[0, 1, 2, 3].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <Info texto="Como usar filtros: clique no funil no título de uma coluna e marque os valores que quer ver. Cada filtro vira uma etiqueta acima da tabela; clique no X para tirar. Depois de editar um comentário, a linha não muda de lugar sozinha: use Atualizar para refazer filtro e ordem." />
        <span className="barra-espaco" />
        <span className="contador" data-testid="contador">
          {f(n)} de {f(total)}
          {n > 0 && ` · mostrando ${f(p.primeiraVisivel + 1)} a ${f(Math.min(p.ultimaVisivel + 1, n))}`}
        </span>
        <Info texto="Quantos comentários passam pelos filtros, do total da tabela, e quais linhas estão na tela agora." />
        <button type="button" className="botao" disabled aria-describedby="info-exportar">
          Exportar esta vista
        </button>
        <span id="info-exportar">
          <Info texto="Chega numa próxima versão." />
        </span>
      </div>
      <div className="barra-linha etiquetas">
        {filtro.condicoes.map((c, k) => (
          <span key={k} className="etiqueta-filtro-grupo">
            {k > 0 && <span className="conector">{filtro.modo === 'e' ? 'e' : 'ou'}</span>}
            <span className="etiqueta-filtro" data-testid="etiqueta-filtro">
              {descreverCondicao(c, codigos)}
              <button
                type="button"
                className="etiqueta-x"
                aria-label={`Remover condição: ${descreverCondicao(c, codigos)}`}
                onClick={() => mudarFiltro({ ...filtro, condicoes: filtro.condicoes.filter((_, i) => i !== k) })}
              >
                ×
              </button>
            </span>
          </span>
        ))}
        <Menu rotulo="+ Adicionar condição (e / ou)" testid="menu-condicao">
          <CondicaoMenu filtro={filtro} />
        </Menu>
        {filtro.condicoes.length > 0 && (
          <button type="button" className="botao botao-leve" onClick={() => mudarFiltro(FILTRO_VAZIO)}>
            Limpar filtros
          </button>
        )}
        <span className="suave dica-teclas">Setas movem a célula · Espaço marca a linha · Clique ou Enter edita · Enter confirma, Esc cancela · Ctrl+Z desfaz</span>
      </div>
    </div>
  );
}
