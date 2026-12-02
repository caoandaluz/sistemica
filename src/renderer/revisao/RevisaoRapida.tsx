import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type EstadoRevisao, type Ficha, type Posicao } from '../../compartilhado/tipos';
import { aoDescarregar } from '../casca/descargaAoFechar';
import { AVISO_MODO_ADMIN, EditorCodigos } from '../componentes/EditorCodigos';
import { Info } from '../componentes/Info';
import { lojaApp, mostrarAviso } from '../estado/app';
import { aplicarLoteDetalhado } from '../estado/lotes';
import { useLoja } from '../estado/loja';
import { apiReal } from '../ficha/acoes';
import { fatiasDestacadas } from '../ficha/destaques';
import { nomeDoCodigo } from '../tabela/colunas';
import { lojaTabela } from '../tabela/lojaTabela';
import { abrirFichaPelaRevisao, abrirRapida, fecharRapida, lojaRevisao, proximoDaVista } from './lojaRevisao';
import { codigosMarcados, comCodigosMarcados, comEstado, comPosicao, descricaoDoRascunho, operacoesDoRascunho, rascunhoInicial, rebasear, type Rascunho } from './rascunhoRevisao';

export const AVISO_FIM_DA_LISTA = 'Fim da lista';
export const AVISO_SO_LEITURA = 'Este projeto está aberto só para leitura.';
export const PERGUNTA_DESCARTAR = 'Descartar o que você mudou neste comentário?';

const POSICOES: Posicao[] = ['A', 'I', 'C']; // alinhado, indeterminado, contrário (a ordem do desenho)
const ESTADOS: EstadoRevisao[] = ['confiavel', 'nao_confiavel', 'analisar', 'analisado'];
const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

type Carga = { chave: string; ficha: Ficha } | { chave: string; erro: true };

/** Escolha entre poucas opções, como botões em forma de pílula; as setas trocam e o Enter fica livre para "Salvar e próximo". */
function Opcoes<T extends string>({ nome, rotulo, valor, opcoes, desligado, aoEscolher }: {
  nome: string;
  rotulo: string;
  valor: T;
  opcoes: { valor: T; rotulo: string }[];
  desligado: boolean;
  aoEscolher: (v: T) => void;
}) {
  return (
    <div className="rapida-opcoes" role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o) => (
        <label key={o.valor} className="rapida-opcao">
          <input type="radio" name={nome} value={o.valor} checked={valor === o.valor} disabled={desligado} onChange={() => aoEscolher(o.valor)} />
          <span>{o.rotulo}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * Janela "Revisão rápida": o comentário com as citações marcadas, os códigos, posição, estado e um comentário da revisão.
 * "Salvar e próximo" manda tudo como um lote só (um Ctrl+Z desfaz tudo) e abre o seguinte na ordem da lista da Revisão.
 */
export function RevisaoRapida() {
  const alvo = useLoja(lojaRevisao, (s) => s.rapida);
  return alvo ? <Janela alvo={alvo} /> : null;
}

function Janela({ alvo }: { alvo: Alvo }) {
  const chave = chaveAlvo(alvo);
  const idTitulo = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const codigos = useLoja(lojaTabela, (s) => s.codigos);
  const vista = useLoja(lojaRevisao, (s) => s.vista);
  const grupos = useLoja(lojaRevisao, (s) => s.grupos);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [editorAberto, setEditorAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [descartar, setDescartar] = useState<'fechar' | 'pular' | null>(null);
  const rascunhoDe = useRef<string | null>(null);
  const fichaRef = useRef<Ficha | null>(null);
  const botaoContinuar = useRef<HTMLButtonElement>(null);
  const ocupadoRef = useRef(false);

  const podeEditarCodigos = admin && !somenteLeitura;

  // a ficha do comentário aberto; o rascunho recomeça a cada comentário novo e, quando a pilha muda, é refeito sobre a ficha nova
  useEffect(() => {
    let vivo = true;
    const a = apiReal();
    if (!a?.comentario) {
      setCarga({ chave, erro: true });
      return;
    }
    a.comentario.obter({ video: alvo.video, id: alvo.id }).then(
      (r) => {
        if (!vivo) return;
        if ('erro' in r) {
          setCarga({ chave, erro: true });
          return;
        }
        setCarga({ chave, ficha: r });
        const velha = fichaRef.current;
        if (rascunhoDe.current !== chave) {
          rascunhoDe.current = chave;
          setRascunho(rascunhoInicial(r));
          setEditorAberto(false);
          setDescartar(null);
        } else if (velha) {
          // a ficha mudou por baixo da janela (Ctrl+Z, outra tela): o que o usuário não tocou acompanha a ficha nova
          setRascunho((atual) => (atual ? rebasear(velha, r, atual) : atual));
        }
        fichaRef.current = r;
      },
      () => vivo && setCarga({ chave, erro: true }),
    );
    return () => {
      vivo = false;
    };
  }, [alvo.video, alvo.id, chave, pilha]);

  const pronta = carga !== null && carga.chave === chave && 'ficha' in carga && rascunho !== null && rascunhoDe.current === chave;
  const ficha = pronta ? (carga as { ficha: Ficha }).ficha : null;

  const fatias = useMemo(() => (ficha ? fatiasDestacadas(ficha.linha.texto, ficha.aplicacoes) : []), [ficha]);
  const nome = (id: string) => nomeDoCodigo(id, codigos);
  const marcados = useMemo(() => (ficha && rascunho ? new Set(codigosMarcados(ficha, rascunho)) : new Set<string>()), [ficha, rascunho]);
  const livro = useMemo(() => [...codigos.values()].filter((c) => c.id !== 'SEM'), [codigos]);
  const titulosDosGrupos = useMemo(() => {
    const titulos = new Map(grupos.map((g) => [g.id, g.titulo]));
    return (ficha?.linha.grupos ?? []).map((g) => titulos.get(g) ?? g).join(' · ');
  }, [ficha, grupos]);
  const posicaoNaLista = vista.findIndex((a) => chaveAlvo(a) === chave);

  const avancar = () => {
    // a janela pode ter sido fechada (Esc) enquanto o lote gravava: então não reabre no seguinte
    const aberta = lojaRevisao.obter().rapida;
    if (!aberta || chaveAlvo(aberta) !== chave) return;
    const proximo = proximoDaVista(alvo);
    if (proximo) {
      abrirRapida(proximo);
    } else {
      fecharRapida();
      mostrarAviso({ texto: AVISO_FIM_DA_LISTA });
    }
  };

  // o que o rascunho grava agora: só o que o usuário tocou, e sem código quando não há modo administrador
  const operacoesAgora = () => (ficha && rascunho ? operacoesDoRascunho(alvo, ficha, rascunho, { codigos: podeEditarCodigos }) : []);
  const sujo = operacoesAgora().length > 0;

  const salvar = async () => {
    if (ocupadoRef.current || !ficha || !rascunho) return;
    ocupadoRef.current = true;
    setOcupado(true);
    setDescartar(null);
    try {
      const ops = operacoesAgora();
      // sem mudança, só avança (sem o aviso de "nada para mudar"); com mudança, um lote só e, se falhar, a janela fica como está
      if (ops.length > 0 && (await aplicarLoteDetalhado(descricaoDoRascunho(alvo, ops), ops)) === 'falhou') return;
      avancar();
    } finally {
      ocupadoRef.current = false;
      setOcupado(false);
    }
  };

  // com mudanças não gravadas, fechar e pular perguntam antes (o padrão é continuar revisando)
  const pedirFechar = () => {
    if (ocupadoRef.current) return;
    if (sujo) setDescartar('fechar');
    else fecharRapida();
  };
  const pedirPular = () => {
    if (ocupadoRef.current) return;
    if (sujo) setDescartar('pular');
    else avancar();
  };
  const continuarRevisando = () => {
    setDescartar(null);
    caixa.current?.focus();
  };
  const descartarMudancas = () => {
    const o = descartar;
    setDescartar(null);
    if (o === 'fechar') fecharRapida();
    else if (o === 'pular') {
      avancar();
      // o botão Descartar sai da tela: o foco fica na janela, e não no corpo da página (revisão da Etapa 2)
      caixa.current?.focus();
    }
  };
  // "Abrir ficha completa" grava antes o que há no rascunho, como um lote só; se o principal recusar, fica aqui (o aviso traz o motivo)
  const abrirFicha = async () => {
    if (ocupadoRef.current) return;
    const ops = operacoesAgora();
    if (ops.length > 0) {
      ocupadoRef.current = true;
      setOcupado(true);
      try {
        if ((await aplicarLoteDetalhado(descricaoDoRascunho(alvo, ops), ops)) === 'falhou') return;
      } finally {
        ocupadoRef.current = false;
        setOcupado(false);
      }
    }
    const aberta = lojaRevisao.obter().rapida;
    if (!aberta || chaveAlvo(aberta) !== chave) return;
    fecharRapida();
    abrirFichaPelaRevisao(alvo);
  };
  // fechar o programa (ou a descarga antes de restaurar) com o rascunho sujo grava o rascunho como um lote só, pelo mesmo
  // caminho de "Abrir ficha completa", e fecha a janela (o rascunho gravado não grava de novo). Uma gravação já em
  // andamento é esperada antes pela descarga (os lotes em andamento).
  const descarregar = useRef<() => Promise<void>>(async () => undefined);
  descarregar.current = async () => {
    if (ocupadoRef.current) return;
    const ops = operacoesAgora();
    if (ops.length === 0) return;
    ocupadoRef.current = true;
    setOcupado(true);
    try {
      if ((await aplicarLoteDetalhado(descricaoDoRascunho(alvo, ops), ops)) === 'falhou') return;
    } finally {
      ocupadoRef.current = false;
      setOcupado(false);
    }
    const aberta = lojaRevisao.obter().rapida;
    if (aberta && chaveAlvo(aberta) === chave) fecharRapida();
  };
  useEffect(() => aoDescarregar(() => descarregar.current()), []);

  // teclado: Esc fecha sem gravar; Enter grava e avança (Ctrl+Enter também no campo de texto, onde Enter é quebra de linha);
  // Tab fica preso na janela. Quem está num botão, lista ou campo de procura mantém o Enter de sempre.
  const aoTeclar = useRef<(e: KeyboardEvent) => void>(() => undefined);
  aoTeclar.current = (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (e.key === 'Escape') {
      if (descartar !== null) {
        e.preventDefault();
        continuarRevisando();
        return;
      }
      if (document.querySelector('.rapida-caixa [role="tooltip"]')) return; // o "i" aberto fecha primeiro (ele mesmo trata o Esc)
      e.preventDefault();
      if (editorAberto) setEditorAberto(false);
      else pedirFechar();
      return;
    }
    if (e.key === 'Enter') {
      if (e.isComposing || e.shiftKey || e.altKey || descartar !== null) return;
      if (el?.closest('textarea')) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          void salvar();
        }
        return;
      }
      if (editorAberto || el?.closest('button, a, select, summary, input[type="text"], input[type="search"]')) return;
      e.preventDefault();
      void salvar();
      return;
    }
    if (e.key !== 'Tab' || !caixa.current) return;
    const itens = Array.from(caixa.current.querySelectorAll<HTMLElement>(FOCAVEIS)).filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
    const primeiro = itens[0];
    const ultimo = itens[itens.length - 1];
    if (!primeiro || !ultimo) return;
    const ativo = document.activeElement;
    if (!caixa.current.contains(ativo) || ativo === caixa.current) {
      if (ativo === caixa.current && !e.shiftKey) return; // da caixa, o Tab natural vai ao primeiro
      e.preventDefault();
      (e.shiftKey ? ultimo : primeiro).focus();
    } else if (e.shiftKey && ativo === primeiro) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && ativo === ultimo) {
      e.preventDefault();
      primeiro.focus();
    }
  };
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    caixa.current?.focus();
    const ouvir = (e: KeyboardEvent) => aoTeclar.current(e);
    document.addEventListener('keydown', ouvir);
    return () => {
      document.removeEventListener('keydown', ouvir);
      if (anterior?.isConnected) anterior.focus();
    };
  }, []);

  const mudar = (parte: Partial<Rascunho>) => setRascunho((r) => (r ? { ...r, ...parte } : r));
  useEffect(() => {
    if (descartar !== null) botaoContinuar.current?.focus();
  }, [descartar]);
  const temas = ficha?.aplicacoes.filter((a) => a.camada === 'r17') ?? [];
  const semCodigo = ficha?.aplicacoes.some((a) => a.camada === 'literal' && a.codigo === 'SEM') ?? false;
  const tirarCodigo = (codigo: string) => {
    if (!ficha || !rascunho) return;
    const restante = new Set(marcados);
    restante.delete(codigo);
    setRascunho(comCodigosMarcados(ficha, rascunho, restante));
  };

  return (
    <div className="rapida-fundo">
      <div className="rapida-caixa" role="dialog" aria-modal="true" aria-labelledby={idTitulo} ref={caixa} tabIndex={-1} data-testid="revisao-rapida" data-alvo={chave}>
        <header className="rapida-cab">
          <h2 id={idTitulo} data-testid="rapida-titulo">
            Revisão rápida · {ROTULO_VIDEO[alvo.video]} {alvo.id}
          </h2>
          {posicaoNaLista >= 0 && (
            <span className="suave rapida-contagem" data-testid="rapida-contagem">
              {(posicaoNaLista + 1).toLocaleString('pt-BR')} de {vista.length.toLocaleString('pt-BR')}
            </span>
          )}
          <span className="faixa-espaco" />
          <Info texto="Revise o comentário sem sair da lista. “Salvar e próximo” grava tudo o que você mudou aqui como uma ação só (Ctrl+Z desfaz tudo de uma vez) e abre o seguinte da lista. Enter salva e avança; Esc fecha sem gravar. No campo de comentário, Enter quebra a linha e Ctrl+Enter salva." />
          <button type="button" className="botao botao-icone" aria-label="Fechar sem salvar" title="Fechar sem salvar (Esc)" onClick={pedirFechar}>
            ×
          </button>
        </header>

        {carga && carga.chave === chave && 'erro' in carga && (
          <p role="alert" data-testid="rapida-erro">
            Não foi possível abrir este comentário. Feche e tente de novo.
          </p>
        )}
        {!pronta && !(carga && carga.chave === chave && 'erro' in carga) && <p className="suave">Abrindo o comentário…</p>}

        {ficha && rascunho && (
          <>
            <p className="rapida-texto" data-testid="rapida-texto">
              {fatias.map((f, i) =>
                f.codigos.length > 0 ? (
                  <mark key={i} className="destaque" title={f.codigos.map(nome).join(', ')} data-testid="rapida-destaque">
                    {f.texto}
                  </mark>
                ) : (
                  <span key={i}>{f.texto}</span>
                ),
              )}
            </p>

            {titulosDosGrupos !== '' && (
              <p className="rapida-grupos suave" data-testid="rapida-grupos">
                <Info texto="O grupo de Verificar que põe este comentário na lista. Trechos marcados no texto são as citações que sustentam os códigos." />
                {titulosDosGrupos}
              </p>
            )}

            <div className="rapida-codigos" data-testid="rapida-codigos">
              <ul className="rapida-tags" aria-label="Códigos do comentário">
                {[...marcados].map((c) => (
                  <li key={c} className="rapida-tag" data-testid="rapida-tag">
                    <span>{nome(c)}</span>
                    {podeEditarCodigos && (
                      <button type="button" className="rapida-tag-x" aria-label={`Remover código ${nome(c)}`} onClick={() => tirarCodigo(c)}>
                        ×
                      </button>
                    )}
                  </li>
                ))}
                {marcados.size === 0 && semCodigo && <li className="rapida-tag rapida-tag-suave">sem códigos</li>}
                {temas.map((a) => (
                  <li key={a.aplicacaoId} className="rapida-tag rapida-tag-tema" title="Tema do vídeo (R17): não se edita aqui">
                    <span>{nome(a.codigo)}</span>
                  </li>
                ))}
                {podeEditarCodigos && (
                  <li className="rapida-adicionar-celula">
                    <button type="button" className="rapida-adicionar" aria-expanded={editorAberto} onClick={() => setEditorAberto((v) => !v)}>
                      + código
                    </button>
                    {editorAberto && (
                      <div className="popover rapida-editor" role="dialog" aria-label="Adicionar código" data-testid="rapida-editor">
                        <EditorCodigos
                          codigos={livro}
                          marcados={marcados}
                          somenteLeitura={false}
                          aoAplicar={(m) => {
                            setRascunho(comCodigosMarcados(ficha, rascunho, m));
                            setEditorAberto(false);
                          }}
                        />
                      </div>
                    )}
                  </li>
                )}
              </ul>
              {!podeEditarCodigos && (
                <p className="rapida-aviso-admin" role="note" data-testid={somenteLeitura ? 'rapida-aviso-leitura' : 'rapida-aviso-admin'}>
                  {somenteLeitura ? AVISO_SO_LEITURA : AVISO_MODO_ADMIN}
                </p>
              )}
            </div>

            <div className="rapida-linha">
              <span className="rapida-rotulo">Posição:</span>
              <Opcoes
                nome="rapida-posicao"
                rotulo="Posição"
                valor={rascunho.posicao}
                opcoes={POSICOES.map((p) => ({ valor: p, rotulo: ROTULO_POSICAO[p] }))}
                desligado={somenteLeitura}
                aoEscolher={(posicao) => setRascunho((r) => (r ? comPosicao(r, posicao) : r))}
              />
              <span className="rapida-rotulo rapida-rotulo-estado">Estado:</span>
              <Opcoes
                nome="rapida-estado"
                rotulo="Estado"
                valor={rascunho.estado}
                opcoes={ESTADOS.map((e) => ({ valor: e, rotulo: ROTULO_ESTADO[e] }))}
                desligado={somenteLeitura}
                aoEscolher={(estado) => setRascunho((r) => (r ? comEstado(r, estado) : r))}
              />
              <Info texto="Não revisado: ninguém olhou ainda (nenhuma opção marcada). Confiável: conferido e certo. Não confiável: a codificação tem problema. Analisar: precisa de uma segunda olhada. Analisado: já entrou na análise." />
            </div>

            <label className="rapida-comentario">
              <span className="rapida-rotulo">
                Comentário da revisão (opcional)
                <Info texto="O que você escrever aqui vira uma anotação deste comentário (aparece na ficha completa). Fica vazio se você não escrever nada. Enter quebra a linha; Ctrl+Enter salva e avança." />
              </span>
              <textarea
                rows={2}
                value={rascunho.comentario}
                disabled={somenteLeitura}
                placeholder="Comentário da revisão (opcional)…"
                aria-label="Comentário da revisão (opcional)"
                onChange={(e) => mudar({ comentario: e.target.value })}
              />
            </label>
          </>
        )}

        {descartar !== null && (
          <div className="rapida-descartar" role="alertdialog" aria-label={PERGUNTA_DESCARTAR} data-testid="rapida-descartar">
            <strong>{PERGUNTA_DESCARTAR}</strong>
            <span className="faixa-espaco" />
            <button type="button" className="botao" onClick={descartarMudancas}>
              Descartar
            </button>
            <button type="button" className="botao botao-principal" ref={botaoContinuar} onClick={continuarRevisando}>
              Continuar revisando
            </button>
          </div>
        )}

        <footer className="rapida-rodape">
          <button type="button" className="botao" onClick={() => void abrirFicha()}>
            Abrir ficha completa
          </button>
          <span className="faixa-espaco" />
          <button type="button" className="botao" onClick={pedirPular}>
            Pular
          </button>
          <button type="button" className="botao botao-principal" aria-busy={ocupado} onClick={() => void salvar()}>
            Salvar e próximo
          </button>
        </footer>
      </div>
    </div>
  );
}
