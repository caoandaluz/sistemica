import { useEffect, useState } from 'react';
import { ROTULO_ESTADO, ROTULO_POSICAO } from '../../compartilhado/rotulos';
import type { Esquema } from '../../compartilhado/esquema';
import type { Alvo, AplicacaoFicha, CodigoInfo, EstadoRevisao, Ficha, Ironia, Posicao } from '../../compartilhado/tipos';
import { EditorCodigos, AVISO_MODO_ADMIN } from '../componentes/EditorCodigos';
import { Info } from '../componentes/Info';
import { atualizar, desfazer, lojaApp, refazer } from '../estado/app';
import { ir } from '../estado/navegacao';
import { abrirDialogoPonto } from '../estado/salvamentos';
import { useLoja } from '../estado/loja';
import { aplicarLote, codigosEditaveis, operacaoDeAtores, operacoesDeCodigos } from './acoes';
import type { GrupoDoCodigo } from './gruposDoEsquema';

const ESTADOS_BOTAO: EstadoRevisao[] = ['confiavel', 'nao_confiavel', 'analisar', 'analisado'];
const ROTULO_FONTE: Record<AplicacaoFicha['fonte'], string> = {
  comentario: 'comentário',
  video: 'vídeo',
  pai: 'comentário-pai',
  especialista: 'especialista',
  programa: 'programa',
};

const INFO_ESQUEMA =
  'O grupo de cada código vem do esquema de agrupamento ativo, aplicado na janela Agrupar. A Ficha mostra sempre o esquema ativo: uma simulação no Painel ou no Agrupar não muda o que aparece aqui. Os códigos do comentário continuam os originais; o grupo é só uma camada de leitura e some quando o esquema é desfeito.';

const INFO_ESTADOS =
  'Não revisado: ninguém olhou ainda. Analisar: precisa de uma segunda olhada. Não confiável: a codificação tem problema. Confiável: conferido e certo. Analisado: já entrou na análise.';

type Props = {
  ficha: Ficha;
  alvo: Alvo;
  codigos: CodigoInfo[];
  /** O esquema de agrupamento ativo (nunca a simulação), ou `null`; com ele, cada código mostra o seu grupo. */
  esquemaAtivo: Esquema | null;
  grupos: Map<string, GrupoDoCodigo>;
  admin: boolean;
  somenteLeitura: boolean;
  historicoAberto: boolean;
  aoAlternarHistorico: () => void;
};

function BotaoDesligado({ rotulo, motivo }: { rotulo: string; motivo: string }) {
  return (
    <span className="botao-desligado">
      <button type="button" className="botao" disabled title={motivo}>
        {rotulo}
      </button>
      <Info texto={motivo} />
    </span>
  );
}

/** Campo de texto que grava ao sair (ou com Enter) e só se mudou. */
function CampoTexto({ rotulo, valor, desligado, aoGravar, dica }: { rotulo: string; valor: string; desligado: boolean; aoGravar: (v: string) => void; dica: string }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  const gravar = () => {
    if (texto !== valor) aoGravar(texto);
  };
  return (
    <label className="pill-campo">
      <span>{rotulo}:</span>
      <input
        type="text"
        value={texto}
        placeholder="—"
        title={dica}
        disabled={desligado}
        size={Math.max(8, Math.min(28, texto.length + 2))}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={gravar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') gravar();
          if (e.key === 'Escape') setTexto(valor);
        }}
      />
    </label>
  );
}

function Cartao({
  a,
  codigos,
  grupo,
  podeEditar,
  aoRemover,
}: {
  a: AplicacaoFicha;
  codigos: Map<string, CodigoInfo>;
  grupo?: GrupoDoCodigo | undefined;
  podeEditar: boolean;
  aoRemover?: () => void;
}) {
  const info = codigos.get(a.codigo);
  const nome = info?.nome ?? a.codigo;
  const nota = a.camada === 'r17' ? null : a.citacao === '' ? 'sem citação' : !a.citacaoLocalizada ? 'citação não localizada' : null;
  return (
    <li className="cartao-codigo" data-testid={a.camada === 'r17' ? 'cartao-tema' : 'cartao-codigo'}>
      <div className="cartao-topo">
        <strong className="cartao-nome">{nome}</strong>
        {aoRemover && (
          <button
            type="button"
            className="cartao-x"
            aria-label={`Remover código ${nome}`}
            title={podeEditar ? `Remover ${nome}` : AVISO_MODO_ADMIN}
            disabled={!podeEditar}
            onClick={aoRemover}
          >
            ×
          </button>
        )}
      </div>
      <div className="suave cartao-meta">
        {info?.supercategoria ? `${info.supercategoria} · ` : ''}fonte: {ROTULO_FONTE[a.fonte]}
        {a.regra !== '' && ` · regra ${a.regra}`}
      </div>
      {grupo && (
        <div className="suave cartao-grupo" data-testid="cartao-grupo">
          Grupo: {grupo.nome} ({grupo.modo})
        </div>
      )}
      {nota && <div className="cartao-nota">{nota}</div>}
    </li>
  );
}

/** Faixa de largura inteira: posição, ironia, atores, origem, estado, códigos, temas do vídeo e os botões da ficha. */
export function FaixaCategorias({ ficha, alvo, codigos, esquemaAtivo, grupos, admin, somenteLeitura, historicoAberto, aoAlternarHistorico }: Props) {
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const [editorAberto, setEditorAberto] = useState(false);
  const { linha } = ficha;
  const mapa = new Map(codigos.map((c) => [c.id, c]));
  const editaveis = codigosEditaveis(ficha.aplicacoes);
  const podeEditarCodigos = admin && !somenteLeitura;
  const literais = ficha.aplicacoes.filter((a) => a.camada === 'literal');
  const temas = ficha.aplicacoes.filter((a) => a.camada === 'r17');
  const primeiroCodigo = literais[0]?.codigo;

  useEffect(() => {
    if (!editorAberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditorAberto(false);
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [editorAberto]);

  const lote = (descricao: string, operacoes: Parameters<typeof aplicarLote>[1]) => void aplicarLote(descricao, operacoes);
  const aplicarCodigos = (marcados: Set<string>) => {
    const ops = operacoesDeCodigos(alvo, ficha.aplicacoes, marcados);
    setEditorAberto(false);
    if (ops.length > 0) lote('Mudar códigos', ops);
  };
  const nomesAtores = ficha.atores.map((a) => a.ator).join('; ');

  return (
    <section className="quadro faixa-categorias" aria-labelledby="ficha-titulo-categorias" data-testid="faixa-categorias">
      <div className="faixa-linha">
        <h2 id="ficha-titulo-categorias">Categorias</h2>
        <Info texto="Posição, ironia, atores e origem, o estado de revisão e os códigos deste comentário. Cada mudança é uma ação que o Desfazer volta." />
        {esquemaAtivo && (
          <>
            <span className="pill" data-testid="esquema-ativo-ficha">
              Esquema ativo: {esquemaAtivo.nome}
            </span>
            <Info texto={INFO_ESQUEMA} />
          </>
        )}
        <label className="pill-campo">
          <span>Posição:</span>
          <select
            value={linha.posicao}
            disabled={somenteLeitura}
            onChange={(e) => lote('Mudar posição', [{ tipo: 'posicao.mudar', alvo, valor: e.target.value as Posicao }])}
          >
            {(['A', 'C', 'I'] as const).map((p) => (
              <option key={p} value={p}>
                {ROTULO_POSICAO[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="pill-campo">
          <span>Ironia:</span>
          <select
            value={linha.ironia}
            disabled={somenteLeitura}
            onChange={(e) => lote('Mudar ironia', [{ tipo: 'ironia.mudar', alvo, valor: e.target.value as Ironia }])}
          >
            <option value="">—</option>
            <option value="a favor">a favor</option>
            <option value="contra">contra</option>
          </select>
        </label>
        <CampoTexto
          rotulo="Atores"
          valor={nomesAtores}
          desligado={somenteLeitura}
          dica="Separe os nomes com ponto e vírgula"
          aoGravar={(t) => {
            const op = operacaoDeAtores(alvo, ficha.atores, t);
            if (op) lote('Mudar atores', [op]);
          }}
        />
        <CampoTexto rotulo="Origem" valor={linha.origem} desligado={somenteLeitura} dica="Origem declarada do autor" aoGravar={(t) => lote('Mudar origem', [{ tipo: 'origem.mudar', alvo, valor: t }])} />
        <span className="faixa-espaco" />
        <div className="estados" role="group" aria-label="Estado de revisão">
          {ESTADOS_BOTAO.map((e) => (
            <button
              key={e}
              type="button"
              className={linha.estado === e ? 'botao botao-estado botao-estado-atual' : 'botao botao-estado'}
              aria-pressed={linha.estado === e}
              disabled={somenteLeitura}
              onClick={() => {
                if (linha.estado !== e) lote('Mudar estado', [{ tipo: 'estado.mudar', alvo, valor: e }]);
              }}
            >
              {ROTULO_ESTADO[e]}
            </button>
          ))}
          <Info texto={INFO_ESTADOS} />
        </div>
      </div>

      <ul className="cartoes" aria-label="Códigos do comentário" data-testid="cartoes-codigos">
        {literais.map((a) => (
          <Cartao
            key={a.aplicacaoId}
            a={a}
            codigos={mapa}
            grupo={grupos.get(a.codigo)}
            podeEditar={podeEditarCodigos}
            {...(a.codigo === 'SEM' ? {} : { aoRemover: () => lote('Remover código', [{ tipo: 'codigo.remover', alvo, aplicacaoId: a.aplicacaoId }]) })}
          />
        ))}
        <li className="cartao-adicionar-celula">
          <button type="button" className="cartao-adicionar" aria-expanded={editorAberto} onClick={() => setEditorAberto((v) => !v)}>
            + Adicionar código
          </button>
          {editorAberto && (
            <div className="popover editor-flutuante" role="dialog" aria-label="Adicionar código" data-testid="editor-flutuante">
              <EditorCodigos
                codigos={codigos.filter((c) => c.id !== 'SEM')}
                marcados={new Set(editaveis.map((a) => a.codigo))}
                somenteLeitura={!podeEditarCodigos}
                aoAplicar={aplicarCodigos}
              />
            </div>
          )}
        </li>
      </ul>

      {temas.length > 0 && (
        <div className="temas" data-testid="temas-video">
          <div className="faixa-linha">
            <h3>Temas do vídeo (R17)</h3>
            <Info texto="Temas que o vídeo atribui a este comentário pela regra R17. Ficam separados dos códigos do comentário e não se editam aqui." />
          </div>
          <ul className="cartoes">
            {temas.map((a) => (
              <Cartao key={a.aplicacaoId} a={a} codigos={mapa} grupo={grupos.get(a.codigo)} podeEditar={false} />
            ))}
          </ul>
        </div>
      )}

      <div className="faixa-linha faixa-botoes">
        <button type="button" className="botao" disabled={!pilha.desfazer} title={pilha.desfazer ? `Desfazer: ${pilha.desfazer}` : 'Nada para desfazer'} onClick={() => void desfazer()}>
          Desfazer
        </button>
        <button type="button" className="botao" disabled={!pilha.refazer} title={pilha.refazer ? `Refazer: ${pilha.refazer}` : 'Nada para refazer'} onClick={() => void refazer()}>
          Refazer
        </button>
        <button type="button" className="botao" onClick={atualizar}>
          Atualizar
        </button>
        <button type="button" className="botao" aria-expanded={historicoAberto} onClick={aoAlternarHistorico}>
          Histórico da ficha
        </button>
        <button type="button" className="botao" onClick={() => ir({ aba: 'livro', ...(primeiroCodigo ? { foco: primeiroCodigo } : {}) })}>
          Ver no livro de códigos
        </button>
        <Info texto="Abre o livro de códigos, já no primeiro código deste comentário (ou no começo, se ele não tem código)." />
        <span className="faixa-espaco" />
        <button type="button" className="botao" disabled={somenteLeitura} title={somenteLeitura ? 'Aberto só para leitura.' : 'Marca o estado atual do projeto com um nome'} onClick={abrirDialogoPonto}>
          Criar ponto de salvamento
        </button>
        <Info texto="Marca o estado atual do projeto com um nome. O ponto pode ser restaurado depois, no modo administrador (aba Histórico)." />
      </div>
    </section>
  );
}
