// Barra do esquema na janela Agrupar (desenho 7-agrupar, topo; Tarefa 9b): o seletor de esquema (um esquema novo, o
// esquema ativo e os salvos, entre eles o proposto), "Desfazer no rascunho", Simular, Salvar, Aplicar e Comparar. Nada
// aqui grava fora do caminho único (`estado/lotes.ts`): salvar e apagar passam por `salvarEsquema` e `apagarEsquema`
// (fora do registro), aplicar e tirar o esquema ativo por `ativarEsquema` (evento, modo administrador, backup antes).
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { chaveEsquema, contarGrafemas, MAXIMO_NOME, type CodigoLivro, type Esquema } from '../../compartilhado/esquema';
import type { EsquemaSalvo } from '../../compartilhado/tipos';
import { lojaRecorte, pararSimulacao } from '../analise/lojaRecorte';
import { DialogoConfirmar } from '../componentes/DialogoConfirmar';
import { Info } from '../componentes/Info';
import { useDialogo } from '../componentes/useDialogo';
import { lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { apagarEsquema, ativarEsquema, salvarEsquema } from '../estado/lotes';
import { truncarGrafemas, umaLinha } from '../graficos/texto';
import { ehEsquemaProposto, nomeLivreDeEsquema } from './edicaoEsquema';
import { abrirNoRascunho, avisar, conferirVinculoAgora, desfazerRascunho, desligarSalvo, lojaAgrupar, marcarSalvo, recomecar, simularRascunho } from './lojaAgrupar';
import { MenuGrupos } from './MenuGrupos';

export const MOTIVO_SEM_ADMIN = 'Aplicar pede o modo administrador (ligue em Configurações).';
export const MOTIVO_SO_LEITURA = 'O projeto está aberto só para leitura: nada é gravado.';
export const MOTIVO_NAO_SALVO = 'Salve o rascunho antes de aplicar: o programa aplica um esquema salvo.';
export const MOTIVO_JA_ATIVO = 'Este esquema já é o ativo.';
export const MOTIVO_SIMULAR_VAZIO = 'O rascunho não tem grupos: não há o que simular.';


const INFO_ESQUEMA =
  'O seletor abre no rascunho um esquema novo (vazio), o esquema ativo ou um esquema salvo (a "Proposta do especialista" é um deles). Desfazer no rascunho volta a última mudança do rascunho, um passo por vez; Ctrl+Z continua desfazendo o último passo gravado do programa. Simular faz o Painel, Tabelas e gráficos e as janelas contarem com o rascunho, sem gravar nada, até "Parar simulação". Salvar grava o rascunho como esquema salvo (até 50), sem mudar nenhum número. Aplicar (modo administrador) faz do esquema salvo o esquema ativo de todas as telas: antes, o programa faz uma cópia de segurança; os códigos originais dos comentários ficam como estão; Ctrl+Z desfaz. Comparar mostra dois esquemas lado a lado.';

type Confirmacao =
  | { tipo: 'abrir'; opcao: string; nome: string }
  | { tipo: 'aplicar' }
  | { tipo: 'tirar' }
  | { tipo: 'apagar-salvo' }
  | { tipo: 'recomecar' };

type Props = {
  livro: readonly CodigoLivro[];
  ativo: Esquema | null;
  /** Esquemas salvos (`null`: não deu para ler). */
  salvos: readonly EsquemaSalvo[] | null;
  aoMudarSalvos: () => void;
  comparando: boolean;
  aoComparar: () => void;
  /** Depois de recomeçar ou abrir outro esquema, o foco vai para a lista de categorias. */
  aoRecomecar: () => void;
};

const curto = (s: string) => truncarGrafemas(umaLinha(s), 40);

export function BarraEsquema({ livro, ativo, salvos, aoMudarSalvos, comparando, aoComparar, aoRecomecar }: Props) {
  const s = useLoja(lojaAgrupar, (x) => x);
  const simulacao = useLoja(lojaRecorte, (x) => x.simulacao);
  const admin = useLoja(lojaApp, (x) => x.preferencias?.modoAdministrador ?? false);
  const somenteLeitura = useLoja(lojaApp, (x) => x.projeto?.somenteLeitura ?? false);
  const [confirmar, setConfirmar] = useState<Confirmacao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [gravando, setGravando] = useState(false);
  const idMotivo = useId();
  const idMotivoSimular = useId();
  const rascunho = s.rascunho!;
  // a chave ignora a ordem dos códigos de cada grupo (um esquema salvo antes de ficarem na ordem do livro é o mesmo)
  const jsonAtivo = chaveEsquema(ativo);
  const ehOAtivo = ativo !== null && chaveEsquema(rascunho) === jsonAtivo;

  const motivoAplicar = somenteLeitura ? MOTIVO_SO_LEITURA : !admin ? MOTIVO_SEM_ADMIN : s.salvo === null || s.alterado ? MOTIVO_NAO_SALVO : ehOAtivo ? MOTIVO_JA_ATIVO : null;

  const opcoes = [
    { id: 'novo', nome: 'Novo esquema (vazio)' },
    ...(ativo ? [{ id: 'ativo', nome: `Esquema ativo: ${ativo.nome}` }] : []),
    ...(salvos ?? []).map((x) => ({ id: `salvo:${x.id}`, nome: `${x.nome}${ativo !== null && chaveEsquema(x.conteudo) === jsonAtivo ? ' (é o ativo)' : ''}` })),
  ];

  const devolverFocoAoMenu = () =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="menu-esquemas"] button')?.focus());
  // depois de aplicar, tirar ou apagar, o botão usado fica desligado ou some: o foco que caiu no corpo vai para o seletor.
  // Perdido é também o foco que ainda está no botão desligado ou num elemento que saiu da página: quando o Chromium o
  // passa ao corpo (depois de um ou de alguns quadros) não é garantido, e ninguém olharia de novo
  const focoSePerdido = () =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const a = document.activeElement;
        if (a === null || a === document.body || !a.isConnected || a.matches(':disabled'))
          document.querySelector<HTMLElement>('[data-testid="menu-esquemas"] button')?.focus();
      }),
    );

  const abrir = (opcao: string) => {
    if (opcao === 'novo') abrirNoRascunho(null, ativo, livro);
    else if (opcao === 'ativo') recomecar(ativo, livro);
    else {
      const id = Number(opcao.slice('salvo:'.length));
      const salvo = salvos?.find((x) => x.id === id);
      if (!salvo) {
        avisar('Esse esquema salvo não foi encontrado; a lista foi relida.', true);
        aoMudarSalvos();
        return;
      }
      abrirNoRascunho({ id: salvo.id, conteudo: salvo.conteudo }, ativo, livro);
    }
    aoRecomecar();
  };

  const escolher = (opcao: string) => {
    if (!s.alterado) return abrir(opcao);
    const nome = opcoes.find((o) => o.id === opcao)?.nome ?? '';
    setConfirmar({ tipo: 'abrir', opcao, nome });
  };

  const aplicar = async () => {
    if (s.salvo === null) return;
    const nome = rascunho.nome;
    const id = s.salvo.id;
    setGravando(true);
    // o id ainda guarda o que o rascunho mostra? (uma restauração pode ter trocado a tabela de esquemas salvos)
    const problema = await conferirVinculoAgora();
    if (problema !== null) {
      setGravando(false);
      focoSePerdido();
      return;
    }
    const r = await ativarEsquema(id);
    setGravando(false);
    if (r.resultado === 'gravou') {
      // a simulação era deste rascunho: agora ele vale de verdade
      pararSimulacao();
      avisar(`Esquema "${umaLinha(nome)}" aplicado: todas as telas o usam. Os códigos originais ficaram como estavam. Ctrl+Z desfaz.`);
    } else if (r.resultado === 'nada') avisar(r.avisos[0] ?? MOTIVO_JA_ATIVO);
    else avisar(r.motivo ?? 'Não foi possível aplicar o esquema.', true);
    focoSePerdido();
  };

  const tirar = async () => {
    setGravando(true);
    const r = await ativarEsquema(null);
    setGravando(false);
    if (r.resultado === 'gravou') avisar('O esquema ativo foi tirado: as telas voltaram aos códigos originais. Ctrl+Z desfaz.');
    else if (r.resultado === 'nada') avisar(r.avisos[0] ?? 'Não há esquema ativo para tirar.');
    else avisar(r.motivo ?? 'Não foi possível tirar o esquema ativo.', true);
    focoSePerdido();
  };

  const apagarSalvo = async () => {
    if (s.salvo === null) return;
    const { id, nome } = s.salvo;
    setGravando(true);
    const r = await apagarEsquema(id);
    setGravando(false);
    aoMudarSalvos();
    if (r.ok) desligarSalvo(nome);
    else avisar(r.motivo, true);
    focoSePerdido();
  };

  const executar = () => {
    const c = confirmar;
    setConfirmar(null);
    if (!c) return;
    if (c.tipo === 'abrir') abrir(c.opcao);
    else if (c.tipo === 'recomecar') {
      recomecar(ativo, livro);
      aoRecomecar();
    } else if (c.tipo === 'aplicar') void aplicar();
    else if (c.tipo === 'tirar') void tirar();
    else void apagarSalvo();
  };

  const status = s.alterado
    ? '(com mudanças ainda não salvas)'
    : s.fonte === 'salvo'
      ? ehOAtivo
        ? '(salvo; é o esquema ativo)'
        : '(salvo, sem mudanças)'
      : s.fonte === 'novo'
        ? '(novo, ainda não salvo)'
        : s.origem
          ? '(igual ao esquema ativo)'
          : '(começou vazio: não há esquema ativo)';

  const textoConfirmar = (c: Confirmacao): { titulo: string; botao: string; texto: string } => {
    switch (c.tipo) {
      case 'abrir':
        return { titulo: `Abrir "${curto(c.nome)}" no rascunho?`, botao: 'Abrir', texto: 'As mudanças do rascunho que não foram salvas se perdem (e o "Desfazer no rascunho" recomeça).' };
      case 'recomecar':
        return {
          titulo: 'Recomeçar do esquema ativo?',
          botao: 'Recomeçar',
          texto: ativo !== null ? 'As mudanças deste rascunho se perdem e ele volta a ser igual ao esquema ativo.' : 'As mudanças deste rascunho se perdem e ele volta a ficar vazio (não há esquema ativo).',
        };
      case 'aplicar':
        return {
          titulo: `Aplicar o esquema "${curto(rascunho.nome)}"?`,
          botao: 'Aplicar',
          texto:
            'Ele passa a ser o esquema ativo: o Painel, Tabelas e gráficos e as janelas contam com os grupos dele. Os códigos originais dos comentários ficam como estão; a Tabela mestre e a Ficha continuam neles. Antes, o programa faz uma cópia de segurança (se ela falhar, nada muda). Ctrl+Z desfaz a aplicação.',
        };
      case 'tirar':
        return {
          titulo: `Tirar o esquema ativo "${curto(ativo?.nome ?? '')}"?`,
          botao: 'Tirar esquema ativo',
          texto: 'As telas voltam a contar nos códigos originais, sem grupos. O esquema continua salvo (se estava). Antes, o programa faz uma cópia de segurança. Ctrl+Z desfaz.',
        };
      case 'apagar-salvo':
        return {
          titulo: `Apagar o esquema salvo "${curto(s.salvo?.nome ?? '')}"?`,
          botao: 'Apagar esquema salvo',
          texto: 'Ele sai da lista de esquemas salvos, sem desfazer. O rascunho continua na tela, e o esquema ativo não muda. Se for a "Proposta do especialista", ela não volta.',
        };
    }
  };

  return (
    <div className="agrupar-rascunho" role="group" aria-label="Esquema do rascunho" data-testid="barra-esquema">
      <MenuGrupos
        rotulo={`Esquema: ${curto(rascunho.nome)}`}
        rotuloAcessivel={`Esquema: ${curto(rascunho.nome)}, abrir outro esquema no rascunho`}
        titulo="Esquemas"
        opcoes={opcoes}
        aoEscolher={escolher}
        testid="menu-esquemas"
      />
      <span>
        Rascunho: <strong data-testid="nome-rascunho">{umaLinha(rascunho.nome)}</strong>{' '}
        <span className="suave" data-testid="origem-rascunho">
          {status}
        </span>
      </span>
      {salvos === null && (
        <span className="suave" role="note">
          (não foi possível ler os esquemas salvos)
        </span>
      )}
      <span className="agrupar-esquema-acoes">
        <button type="button" className="botao" onClick={() => {
            desfazerRascunho(livro);
            // o último passo desfeito desliga o botão: o foco não cai no corpo da página
            focoSePerdido();
          }}
          disabled={s.historico.length === 0} title={s.historico.length === 0 ? 'Nada para desfazer no rascunho.' : undefined}>
          Desfazer no rascunho
        </button>
        {simulacao ? (
          <button type="button" className="botao" onClick={pararSimulacao} data-testid="botao-simular" aria-label="Parar simulação do rascunho">
            Parar simulação
          </button>
        ) : (
          <button
            type="button"
            className="botao"
            data-testid="botao-simular"
            disabled={rascunho.grupos.length === 0}
            aria-describedby={rascunho.grupos.length === 0 ? idMotivoSimular : undefined}
            onClick={() => {
              simularRascunho();
              avisar('Simulação ligada: o Painel, Tabelas e gráficos e as janelas contam com o rascunho, sem gravar nada. Ela segue as mudanças do rascunho até "Parar simulação".');
            }}
          >
            Simular
          </button>
        )}
        <button type="button" className="botao" onClick={() => setSalvando(true)} disabled={somenteLeitura || gravando} title={somenteLeitura ? MOTIVO_SO_LEITURA : undefined}>
          Salvar
        </button>
        <button type="button" className="botao botao-principal" onClick={() => setConfirmar({ tipo: 'aplicar' })} disabled={motivoAplicar !== null || gravando} aria-describedby={motivoAplicar ? idMotivo : undefined}>
          Aplicar
        </button>
        <button type="button" className="botao" onClick={aoComparar} aria-pressed={comparando}>
          Comparar esquemas
        </button>
        {s.alterado && (
          <button type="button" className="botao botao-leve" onClick={() => setConfirmar({ tipo: 'recomecar' })}>
            Recomeçar do esquema ativo
          </button>
        )}
        {s.salvo !== null && !somenteLeitura && (
          <button type="button" className="botao botao-leve" onClick={() => setConfirmar({ tipo: 'apagar-salvo' })} disabled={gravando}>
            Apagar esquema salvo
          </button>
        )}
        {ativo !== null && admin && !somenteLeitura && (
          <button type="button" className="botao botao-leve" onClick={() => setConfirmar({ tipo: 'tirar' })} disabled={gravando}>
            Tirar esquema ativo
          </button>
        )}
        <Info texto={INFO_ESQUEMA} />
      </span>
      {rascunho.grupos.length === 0 && !simulacao && (
        <span className="suave agrupar-motivo" id={idMotivoSimular} data-testid="simular-motivo">
          {MOTIVO_SIMULAR_VAZIO}
        </span>
      )}
      {motivoAplicar && (
        <span className="suave agrupar-motivo" id={idMotivo} data-testid="aplicar-motivo">
          {motivoAplicar}
        </span>
      )}

      {salvando && (
        <DialogoSalvar
          rascunho={rascunho}
          salvo={s.salvo}
          nomesSalvos={(salvos ?? []).map((x) => x.nome)}
          aoFechar={() => setSalvando(false)}
          aoSalvar={(id, conteudo) => {
            marcarSalvo(id, conteudo);
            aoMudarSalvos();
          }}
        />
      )}
      {confirmar && (
        <DialogoConfirmar
          titulo={textoConfirmar(confirmar).titulo}
          confirmar={textoConfirmar(confirmar).botao}
          aoConfirmar={executar}
          aoCancelar={() => {
            const era = confirmar.tipo;
            setConfirmar(null);
            if (era === 'abrir') devolverFocoAoMenu();
          }}
        >
          <p>{textoConfirmar(confirmar).texto}</p>
        </DialogoConfirmar>
      )}
    </div>
  );
}

/** "Salvar esquema": o nome (de 1 a 80 caracteres) e, se o rascunho veio de um esquema salvo, substituí-lo ou salvar outro. */
function DialogoSalvar({
  rascunho,
  salvo,
  nomesSalvos,
  aoFechar,
  aoSalvar,
}: {
  rascunho: Esquema;
  salvo: { id: number; nome: string } | null;
  /** Nomes dos esquemas salvos (para "como novo" já vir com um nome que não se repete). */
  nomesSalvos: readonly string[];
  aoFechar: () => void;
  aoSalvar: (id: number, conteudo: Esquema) => void;
}) {
  const idTitulo = useId();
  const idErro = useId();
  const idNome = useId();
  const campo = useRef<HTMLInputElement>(null);
  // substituir um esquema salvo pede confirmação (não há Ctrl+Z para o que fica fora do registro); Esc na confirmação
  // volta ao formulário, como o Cancelar dela, e só no formulário fecha o diálogo
  const [confirmando, setConfirmando] = useState(false);
  const caixa = useDialogo(() => (confirmando ? setConfirmando(false) : aoFechar()), campo);
  // substituir o proposto (criado uma vez por projeto, fora do registro) nunca é o padrão
  const [comoNovo, setComoNovo] = useState(salvo === null || ehEsquemaProposto(salvo.nome));
  // "como novo" já vem com um nome livre: o do rascunho, ou ele com " (cópia)" se já há um esquema salvo com esse nome
  const sugerido = useRef(nomeLivreDeEsquema(rascunho.nome, nomesSalvos));
  const [nome, setNome] = useState(comoNovo ? sugerido.current : rascunho.nome);
  const escolherOnde = (novo: boolean) => {
    setComoNovo(novo);
    // trocar de lado leva o nome que vale para ele, se o nome ainda é o que o diálogo pôs
    if (novo && nome === rascunho.nome) setNome(sugerido.current);
    else if (!novo && nome === sugerido.current) setNome(rascunho.nome);
  };
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const cancelarSubstituir = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmando) cancelarSubstituir.current?.focus();
    else if (campo.current && document.activeElement === document.body) campo.current.focus();
  }, [confirmando]);
  const tamanho = contarGrafemas(nome.trim());
  const valido = tamanho >= 1 && tamanho <= MAXIMO_NOME;

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!valido || gravando) return;
    if (salvo !== null && !comoNovo && !confirmando) {
      setConfirmando(true);
      return;
    }
    setConfirmando(false);
    setGravando(true);
    setErro(null);
    const substituir = !comoNovo && salvo !== null;
    if (substituir) {
      // o id ainda guarda o esquema que o rascunho abriu? (uma restauração pode ter trocado a tabela de esquemas salvos)
      const problema = await conferirVinculoAgora();
      if (problema !== null) {
        setGravando(false);
        setErro(problema);
        // desligado do esquema salvo: o que resta é salvar como um esquema novo (a lista que não se leu não desliga)
        if (lojaAgrupar.obter().salvo === null) {
          setComoNovo(true);
          if (nome === rascunho.nome) setNome(sugerido.current);
        }
        return;
      }
    }
    const conteudo: Esquema = { ...rascunho, nome: nome.trim() };
    const r = await salvarEsquema(substituir ? { id: salvo.id, conteudo } : { conteudo });
    setGravando(false);
    if (r.ok) {
      aoSalvar(r.id, conteudo);
      aoFechar();
    } else setErro(r.motivo);
  };

  return (
    <div className="sobre-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div
        className="sobre-caixa cartao"
        role={confirmando ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={idTitulo}
        ref={caixa}
        data-testid="dialogo-salvar-esquema"
        data-sem-desfazer
      >
        {confirmando && salvo !== null ? (
          <div data-testid="confirmar-substituir">
            <h2 id={idTitulo}>Substituir o esquema salvo "{curto(salvo.nome)}"?</h2>
            <p>
              O conteúdo salvo de "{curto(salvo.nome)}" é trocado pelo do rascunho{nome.trim() !== salvo.nome ? `, com o nome "${curto(nome.trim())}"` : ''}. Esquemas salvos ficam fora do registro: isto não se desfaz com Ctrl+Z.
              {ehEsquemaProposto(salvo.nome) ? ' É a "Proposta do especialista": o programa não a cria de novo.' : ''}
            </p>
            <div className="linha sobre-acoes">
              <button type="button" className="botao" ref={cancelarSubstituir} onClick={() => setConfirmando(false)}>
                Cancelar
              </button>
              <button type="button" className="botao botao-principal" onClick={() => void enviar()} disabled={gravando}>
                Substituir
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={(e) => void enviar(e)}>
          <div className="linha">
            <h2 id={idTitulo}>Salvar esquema</h2>
            <Info texto="Salvar grava o rascunho como um esquema salvo, com nome (até 50 esquemas salvos; o nome não pode repetir o de outro). Salvar não muda nenhum número nem aplica o esquema: para isso, use Aplicar. Salvar fica fora do Ctrl+Z; para tirar um esquema salvo, use Apagar esquema salvo." />
          </div>
          <div className="campo">
            <label htmlFor={idNome}>Nome do esquema</label>
            {/* a recusa é anunciada uma vez só, pelo alerta; o campo (onde o foco volta depois de Substituir) não a repete na
                descrição (revisão da Etapa 3) */}
            <input id={idNome} ref={campo} type="text" value={nome} onChange={(e) => setNome(e.target.value)} aria-invalid={erro !== null} autoComplete="off" />
            <span className={tamanho > MAXIMO_NOME ? 'contador contador-excedido' : 'contador suave'}>
              {tamanho}/{MAXIMO_NOME}
            </span>
          </div>
          {salvo !== null && (
            <fieldset className="campo">
              <legend>Onde salvar</legend>
              <label>
                <input type="radio" name="onde" checked={!comoNovo} onChange={() => escolherOnde(false)} />
                Substituir o esquema salvo "{curto(salvo.nome)}"
              </label>
              <label>
                <input type="radio" name="onde" checked={comoNovo} onChange={() => escolherOnde(true)} />
                Salvar como um esquema novo
              </label>
            </fieldset>
          )}
          {erro && (
            <p role="alert" id={idErro} data-testid="salvar-erro">
              {erro}
            </p>
          )}
          <div className="linha sobre-acoes">
            <button type="button" className="botao" onClick={aoFechar}>
              Cancelar
            </button>
            <button type="submit" className="botao botao-principal" disabled={!valido || gravando}>
              Salvar
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
