import { atualizar, desfazer, lojaApp, refazer } from '../estado/app';
import { useLoja } from '../estado/loja';
import { ir, lojaNavegacao, type Aba } from '../estado/navegacao';
import { Info } from '../componentes/Info';
import { abrirDialogoPonto } from '../estado/salvamentos';
import { IconeAtualizar, IconeDesfazer, IconeRefazer, IconeSalvar } from '../componentes/Icones';

export const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'painel', rotulo: 'Painel' },
  { id: 'tabela', rotulo: 'Tabela mestre' },
  { id: 'ficha', rotulo: 'Ficha' },
  { id: 'revisao', rotulo: 'Revisão' },
  { id: 'graficos', rotulo: 'Tabelas e gráficos' },
  { id: 'importar', rotulo: 'Importar e exportar' },
  { id: 'historico', rotulo: 'Histórico' },
  { id: 'livro', rotulo: 'Livro de códigos' },
];

function horaLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => Array.from(p)[0]?.toUpperCase() ?? '')
    .join('');
}

export function BarraTopo() {
  const nav = useLoja(lojaNavegacao, (s) => s.atual);
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const nome = useLoja(lojaApp, (s) => s.preferencias?.nome ?? '');
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const hora = horaLocal(pilha.ultimoLoteEm);

  return (
    <header className="barra-topo">
      <div className="abas" role="tablist" aria-label="Telas">
        {ABAS.map((a) => {
          const ativa = !nav.lateral && nav.aba === a.id;
          return (
            <button
              key={a.id}
              type="button"
              role="tab"
              className={ativa ? 'aba aba-ativa' : 'aba'}
              aria-selected={ativa}
              onClick={() => ir({ aba: a.id })}
            >
              {a.rotulo}
            </button>
          );
        })}
      </div>
      <div className="barra-direita">
        {somenteLeitura && <span className="selo">Somente leitura</span>}
        <span className="suave" data-testid="salvo">
          {hora ? `Salvo às ${hora}` : 'Sem alterações ainda'}
        </span>
        <button
          type="button"
          className="botao-icone"
          aria-label="Desfazer"
          title={pilha.desfazer ? `Desfazer: ${pilha.desfazer}` : 'Nada para desfazer'}
          disabled={!pilha.desfazer}
          onClick={() => void desfazer()}
        >
          <IconeDesfazer />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label="Refazer"
          title={pilha.refazer ? `Refazer: ${pilha.refazer}` : 'Nada para refazer'}
          disabled={!pilha.refazer}
          onClick={() => void refazer()}
        >
          <IconeRefazer />
        </button>
        <button type="button" className="botao-icone" aria-label="Atualizar" title="Atualizar a tabela e a ficha abertas" onClick={atualizar}>
          <IconeAtualizar />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label="Criar ponto de salvamento"
          title={somenteLeitura ? 'Aberto só para leitura: não dá para criar ponto de salvamento.' : 'Criar ponto de salvamento'}
          disabled={somenteLeitura}
          onClick={abrirDialogoPonto}
        >
          <IconeSalvar />
        </button>
        <Info texto="Criar ponto de salvamento: marca o estado atual do projeto com um nome. Os pontos aparecem na aba Histórico e podem ser restaurados no modo administrador." />
        {nome && (
          <span className="usuario" title={nome}>
            <span className="usuario-sigla" aria-hidden="true">
              {iniciais(nome)}
            </span>
            <span>{nome}</span>
          </span>
        )}
      </div>
    </header>
  );
}
