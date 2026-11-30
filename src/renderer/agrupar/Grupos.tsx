// Os grupos do rascunho, no centro da janela Agrupar (desenho 7-agrupar): cada grupo com o nome editável, o modo
// (Agrupar ou Fundir), as categorias (arrastáveis, com "tirar do grupo"), o número de comentários pela união (sem contar
// duas vezes), o peso no Laje e no Eduardo (cada um sobre os elegíveis do próprio vídeo; base 0, "sem dados"), quantos
// comentários têm mais de uma das categorias do grupo, e as ações (ver comentários, juntar a outro grupo, apagar). Por
// último, "Novo grupo": soltar ali (ou clicar com categorias escolhidas) cria um grupo. Laje e Eduardo vão por cor e por
// rótulo escrito. Nomes só como nó de texto.
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { truncarGrafemas, umaLinha } from '../graficos/texto';
import { ehArraste, escreverArraste, lerArraste, type Arraste } from './arrastar';
import { MenuGrupos } from './MenuGrupos';
import { larguraBarra, textoMaisDeUma, textoPorcentagem, type ResumoGrupo } from './modeloAgrupar';
import type { ModoGrupo } from './edicaoEsquema';

export const INFO_GRUPOS =
  'Os grupos do rascunho do esquema. Cada grupo mostra quantos comentários do recorte têm alguma das suas categorias, sem contar duas vezes quem tem mais de uma (por isso o número pode ser menor que a soma das categorias); o peso no Laje e no Eduardo, cada um sobre os comentários elegíveis do próprio vídeo ("sem dados" quando o recorte deixa o vídeo de fora); e quantos comentários têm mais de uma categoria do grupo. Modo Agrupar: o grupo vira uma supercategoria e as categorias continuam separadas dentro dele. Modo Fundir: as categorias do grupo viram uma categoria só, com o nome do grupo. O rascunho não grava nada: os códigos dos comentários continuam os originais.';

const MAXIMO_NOME_VISIVEL = 60;

type Acoes = {
  aoRenomear: (grupo: string, nome: string) => string | null;
  aoAbrirNome: (grupo: string | null) => void;
  aoMudarModo: (grupo: string, modo: ModoGrupo) => void;
  aoSoltar: (grupo: string | null, a: Arraste) => void;
  aoTirar: (grupo: string, codigo: string) => void;
  aoJuntar: (destino: string, origem: string) => void;
  aoApagar: (grupo: string) => void;
  aoVer: (grupo: string) => void;
  aoFocar: (grupo: string) => void;
  /** Depois de gravar o nome pelo Enter ou desistir pelo Esc: o foco volta ao cartão. */
  aoDevolverFoco: (grupo: string) => void;
  aoNovoGrupo: () => void;
};

type Props = Acoes & {
  resumos: readonly ResumoGrupo[];
  foco: string | null;
  renomeando: string | null;
  /** Registra o cartão de cada grupo (e `null` para "Novo grupo"), para a janela levar o foco a ele. */
  registrar: (grupo: string | null, el: HTMLElement | null) => void;
};

function usarSoltar(aoSoltar: (a: Arraste) => void) {
  const [sobre, setSobre] = useState(false);
  return {
    sobre,
    eventos: {
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (!ehArraste(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        if (!sobre) setSobre(true);
      },
      onDragLeave: (e: DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(false);
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        setSobre(false);
        const a = lerArraste(e.dataTransfer);
        if (!a) return;
        e.preventDefault();
        e.stopPropagation();
        aoSoltar(a);
      },
    },
  };
}

export function Grupos(p: Props) {
  const idTitulo = useId();
  const novo = usarSoltar((a) => p.aoSoltar(null, a));
  const opcoes = p.resumos.map((r) => ({ id: r.id, nome: r.nome }));
  return (
    <section className="agrupar-grupos" aria-labelledby={idTitulo} data-testid="agrupar-grupos">
      <div className="agrupar-cab">
        <h2 id={idTitulo}>Grupos</h2>
        <Info texto={INFO_GRUPOS} />
        <span className="suave">{p.resumos.length === 0 ? 'nenhum grupo ainda' : p.resumos.length === 1 ? '1 grupo' : `${p.resumos.length} grupos`}</span>
      </div>
      <div className="agrupar-grade">
        {p.resumos.map((r) => (
          <CartaoGrupo key={r.id} r={r} {...p} outros={opcoes.filter((o) => o.id !== r.id)} />
        ))}
        <button
          type="button"
          ref={(el) => p.registrar(null, el)}
          className="agrupar-novo"
          data-sobre={novo.sobre}
          data-testid="novo-grupo"
          onClick={p.aoNovoGrupo}
          {...novo.eventos}
        >
          <span aria-hidden="true">+ </span>Novo grupo<span className="suave"> · arraste categorias para cá</span>
        </button>
      </div>
    </section>
  );
}

function CartaoGrupo({ r, foco, renomeando, outros, registrar, ...a }: Props & { r: ResumoGrupo; outros: { id: string; nome: string }[] }) {
  const nome = umaLinha(r.nome);
  const idModo = useId();
  const soltar = usarSoltar((x) => a.aoSoltar(r.id, x));
  const u = r.uniao;
  return (
    <section
      ref={(el) => registrar(r.id, el)}
      className="agrupar-grupo"
      aria-label={`Grupo ${nome}`}
      tabIndex={-1}
      data-testid="grupo"
      data-grupo={r.id}
      data-foco={foco === r.id}
      data-sobre={soltar.sobre}
      onFocus={() => a.aoFocar(r.id)}
      onClick={() => a.aoFocar(r.id)}
      {...soltar.eventos}
    >
      <div className="agrupar-grupo-cab">
        {renomeando === r.id ? (
          <CampoNome grupo={r.id} nome={r.nome} aoRenomear={a.aoRenomear} aoFechar={() => a.aoAbrirNome(null)} aoConcluir={() => a.aoDevolverFoco(r.id)} />
        ) : (
          <>
            <h3 className="agrupar-grupo-nome" title={nome}>
              {truncarGrafemas(nome, MAXIMO_NOME_VISIVEL)}
            </h3>
            <button type="button" className="botao-icone agrupar-lapis" aria-label={`Renomear o grupo ${nome}`} title="Renomear" onClick={() => a.aoAbrirNome(r.id)}>
              <span aria-hidden="true">✎</span>
            </button>
          </>
        )}
        <span className="agrupar-grupo-n" data-testid="grupo-total">
          <strong>{u.comentarios.toLocaleString('pt-BR')}</strong> <span className="suave">{u.comentarios === 1 ? 'comentário' : 'comentários'}</span>
        </span>
      </div>

      <fieldset className="agrupar-modo">
        <legend className="agrupar-oculto">Modo do grupo {nome}</legend>
        {(['agrupar', 'fundir'] as const).map((m) => (
          <label key={m} className="agrupar-modo-opcao">
            <input type="radio" name={idModo} value={m} checked={r.modo === m} onChange={() => a.aoMudarModo(r.id, m)} />
            {m === 'agrupar' ? 'Agrupar' : 'Fundir'}
          </label>
        ))}
      </fieldset>

      <ul className="agrupar-chips" aria-label={`Categorias do grupo ${nome}`}>
        {r.categorias.map((c) => (
          <li
            key={c.codigo}
            className="agrupar-chip"
            draggable
            data-codigo={c.codigo}
            data-testid="chip"
            onDragStart={(e) => {
              e.stopPropagation();
              escreverArraste(e.dataTransfer, { codigos: [c.codigo], de: r.id });
            }}
          >
            <span className="agrupar-chip-nome" title={umaLinha(c.nome)}>
              {truncarGrafemas(umaLinha(c.nome), MAXIMO_NOME_VISIVEL)}
            </span>
            <span className="agrupar-chip-n">{c.total.toLocaleString('pt-BR')}</span>
            <button type="button" className="agrupar-chip-tirar" aria-label={`Tirar ${umaLinha(c.nome)} do grupo ${nome}`} title="Tirar do grupo" onClick={() => a.aoTirar(r.id, c.codigo)}>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="agrupar-videos">
        {(['L', 'E'] as const).map((v) => (
          <PesoVideo key={v} video={v} p={v === 'L' ? u.pctL : u.pctE} />
        ))}
      </div>
      <p className="agrupar-mais suave" data-testid="grupo-mais-de-uma">
        {r.categorias.length > 1 ? textoMaisDeUma(u.comMaisDeUma) : 'Uma categoria só: arraste mais para cá.'}
      </p>

      <div className="agrupar-grupo-acoes">
        <button type="button" className="botao botao-leve" onClick={() => a.aoVer(r.id)} aria-label={`Ver comentários do grupo ${nome}`} disabled={u.comentarios === 0}>
          Ver comentários
        </button>
        <MenuGrupos
          rotulo="Juntar a"
          rotuloAcessivel={`Juntar o grupo ${nome} a outro grupo`}
          titulo={`Juntar o grupo ${nome} a`}
          opcoes={outros}
          aoEscolher={(destino) => a.aoJuntar(destino, r.id)}
        />
        <button type="button" className="botao botao-leve" onClick={() => a.aoApagar(r.id)} aria-label={`Apagar o grupo ${nome}`}>
          Apagar grupo
        </button>
      </div>
    </section>
  );
}

/** Barra de Laje ou Eduardo (cor e rótulo escritos), com a porcentagem sobre os elegíveis do próprio vídeo. */
export function PesoVideo({ video, p, testid = 'grupo-pct' }: { video: VideoId; p: number | null; testid?: string }) {
  return (
    <div className="agrupar-video" data-testid={`${testid}-${video}`}>
      <span className="agrupar-video-rotulo">
        <span className="ponto-video" style={{ background: COR_VIDEO[video] }} aria-hidden="true" />
        {ROTULO_VIDEO[video]}
      </span>
      <span className="agrupar-trilho" aria-hidden="true">
        <span className="agrupar-barra" style={{ width: `${larguraBarra(p)}%`, background: COR_VIDEO[video] }} />
      </span>
      <span className="agrupar-video-pct">{textoPorcentagem(p)}</span>
    </div>
  );
}

/** O nome do grupo em edição: Enter grava, Esc desiste; sair do campo grava (recusado, o campo fica com o motivo). */
function CampoNome({
  grupo,
  nome,
  aoRenomear,
  aoFechar,
  aoConcluir,
}: {
  grupo: string;
  nome: string;
  aoRenomear: (g: string, n: string) => string | null;
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const [valor, setValor] = useState(nome);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const idErro = useId();
  const desistiu = useRef(false);

  useEffect(() => {
    campo.current?.focus();
    campo.current?.select();
  }, []);

  const gravar = () => {
    const motivo = aoRenomear(grupo, valor);
    setErro(motivo);
    return motivo === null;
  };

  const aoEnviar = (e: FormEvent) => {
    e.preventDefault();
    if (gravar()) aoConcluir();
  };

  const aoTeclar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      // o Esc é do campo: desiste do nome novo (a lista de comentários aberta não fecha junto)
      e.preventDefault();
      e.stopPropagation();
      desistiu.current = true;
      aoFechar();
      aoConcluir();
    }
  };

  return (
    <form className="agrupar-nome-form" onSubmit={aoEnviar}>
      <input
        ref={campo}
        className="agrupar-nome-campo"
        aria-label="Nome do grupo"
        aria-invalid={erro !== null}
        aria-describedby={erro ? idErro : undefined}
        value={valor}
        maxLength={400}
        onChange={(e) => {
          setValor(e.target.value);
          if (erro) setErro(null);
        }}
        onKeyDown={aoTeclar}
        onBlur={() => {
          if (!desistiu.current) gravar();
        }}
      />
      {erro && (
        <span id={idErro} role="alert" className="agrupar-nome-erro">
          {erro}
        </span>
      )}
    </form>
  );
}
