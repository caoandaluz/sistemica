// Aba Importar e exportar (desenho 7.7 e 7.8; contrato 2.8 a 2.10, 1.5 e 4, v1.9; Tarefa 11). Exportar: a tabela mestre
// (xlsx, csv, ods; inteira ou a vista da Tabela mestre), o QDPX para o ATLAS.ti e o pacote do projeto (com ou sem vídeos,
// com o tamanho estimado), cada um com "i" e com o progresso e "Cancelar" do trabalho. Importar (só com o modo
// administrador): a planilha exportada (xlsx) e o QDPX devolvido pelo ATLAS.ti; a análise abre a tela de diferenças.
import { useEffect, useRef, useState } from 'react';
import { Info } from '../componentes/Info';
import { Progresso } from '../componentes/Progresso';
import { Voltar } from '../componentes/Voltar';
import { api } from '../api';
import { lojaApp } from '../estado/app';
import { lojaTarefa } from '../estado/historicoTarefa';
import { useLoja } from '../estado/loja';
import { ir, lojaNavegacao } from '../estado/navegacao';
import { Diferencas } from './Diferencas';
import { entregarResultado, exportarPacote, exportarQdpx, focarSeOFocoSumiu, tamanhoAproximado, type ResultadoTela } from './exportar';
import { FormularioPlanilha } from './FormularioPlanilha';
import { analisar, fecharResultado, lojaImportacao } from './lojaImportacao';
import './importar.css';

const n = (x: number) => x.toLocaleString('pt-BR');

const TEXTO_TELA =
  'Leve o trabalho para fora do Sistemica e traga de volta. Exportar não muda nada no projeto. Importar compara o arquivo com o que foi exportado e com o projeto de agora e mostra cada mudança antes de gravar.';
const TEXTO_PLANILHA =
  'A tabela mestre com os códigos originais e o grupo do esquema ativo, nunca a simulação. O xlsx é o que volta pela importação: mexa nas colunas de revisão (posição, estado, comentário rápido, anotações, códigos) e importe. A vista leva só os comentários que passam nos filtros da Tabela mestre, na ordem dela.';
const TEXTO_QDPX =
  'O projeto no formato de troca do ATLAS.ti (QDPX): um documento por comentário elegível, os códigos e as codificações. Depois de trabalhar no ATLAS.ti, exporte de lá um QDPX e importe aqui.';
const TEXTO_PACOTE =
  'Um .zip com a origem, o trabalho e, se quiser, os vídeos, que abre noutro computador pelo "Abrir pacote" do Início. O tamanho é uma estimativa, sem compressão. Os vídeos tornam o pacote bem maior.';
const TEXTO_IMPORTAR =
  'Traz de volta a planilha exportada por este projeto (xlsx) ou o QDPX devolvido pelo ATLAS.ti. Antes de qualquer gravação, a tela de diferenças mostra cada mudança; ao aplicar, o programa faz um backup, e Ctrl+Z desfaz a importação inteira num passo.';
const TEXTO_SEM_ADMIN =
  'A importação pede o modo administrador, porque muda códigos e estados de muitos comentários de uma vez. Ligue-o em Configurações para importar.';

/** A mensagem de uma exportação (ou da análise que não abriu), com o papel certo para o leitor de tela. */
function Mensagem({ r, testid }: { r: ResultadoTela | null; testid: string }) {
  const p = useRef<HTMLParagraphElement>(null);
  // a exportação terminou com o foco perdido (a descarga tira o foco do botão): ele vem para a mensagem
  useEffect(() => {
    if (r) focarSeOFocoSumiu(p.current);
  }, [r]);
  if (!r) return null;
  return (
    <p ref={p} tabIndex={-1} role={r.ok ? 'status' : 'alert'} className={r.ok ? 'imp-mensagem' : 'imp-mensagem imp-mensagem-erro'} data-testid={testid}>
      {r.texto}
    </p>
  );
}

function Exportar() {
  const ocupado = useLoja(lojaTarefa, (s) => s.ativa !== null);
  const video = useLoja(lojaApp, (s) => s.projeto?.videoDisponivel);
  const pastaExportacao = useLoja(lojaApp, (s) => s.preferencias?.pastaExportacao ?? null);
  const comVideosPossivel = !!video?.L && !!video?.E;
  const [comVideos, setComVideos] = useState(false);
  const [tamanho, setTamanho] = useState<{ semVideos: number; comVideos: number } | null>(null);
  const [resultado, setResultado] = useState<ResultadoTela | null>(null);
  // o usuário pode ir para outra aba no meio de uma exportação longa: aí o resultado vira o aviso do programa
  const montada = useRef(false);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);
  const [entregar] = useState(() => entregarResultado(() => montada.current, setResultado));

  useEffect(() => {
    let vivo = true;
    const ler = api()?.projeto.tamanhoPacote;
    if (!ler) return;
    ler()
      .then((t) => {
        if (vivo && !('erro' in t)) setTamanho(t);
      })
      .catch(() => undefined);
    return () => void (vivo = false);
  }, []);

  const rodar = async (f: () => Promise<ResultadoTela>) => {
    setResultado(null);
    entregar(await f());
  };

  return (
    <section className="imp-secao" aria-labelledby="titulo-exportar">
      <div className="linha">
        <h2 id="titulo-exportar">Exportar</h2>
        <Info texto={`Cada exportação abre o diálogo de salvar, que começa na pasta das exportações (${pastaExportacao ? 'a escolhida em Configurações' : 'Documentos/Sistemica'}). Ela roda fora da janela, com o progresso aqui e "Cancelar"; cancelada, nada fica gravado.`} />
      </div>
      <div className="imp-cartoes">
        <section className="cartao imp-cartao" aria-labelledby="titulo-exp-planilha" data-testid="exportar-planilha">
          <div className="linha">
            <h3 id="titulo-exp-planilha">Tabela mestre</h3>
            <Info texto={TEXTO_PLANILHA} />
          </div>
          <FormularioPlanilha aoComecar={() => setResultado(null)} aoTerminar={entregar} />
        </section>

        <section className="cartao imp-cartao" aria-labelledby="titulo-exp-qdpx" data-testid="exportar-qdpx">
          <div className="linha">
            <h3 id="titulo-exp-qdpx">QDPX para o ATLAS.ti</h3>
            <Info texto={TEXTO_QDPX} />
          </div>
          <button type="button" className="botao botao-principal" disabled={ocupado} onClick={() => void rodar(exportarQdpx)}>
            Exportar o QDPX
          </button>
        </section>

        <section className="cartao imp-cartao" aria-labelledby="titulo-exp-pacote" data-testid="exportar-pacote">
          <div className="linha">
            <h3 id="titulo-exp-pacote">Pacote do projeto</h3>
            <Info texto={TEXTO_PACOTE} />
          </div>
          <label className="imp-opcao">
            <input type="checkbox" checked={comVideos && comVideosPossivel} disabled={!comVideosPossivel} onChange={(e) => setComVideos(e.target.checked)} />
            Com os vídeos
          </label>
          {!comVideosPossivel && <p className="suave imp-nota">Os dois vídeos precisam estar disponíveis neste computador para irem no pacote.</p>}
          <p className="suave imp-nota" data-testid="tamanho-pacote">
            {tamanho
              ? `Tamanho estimado: ${tamanhoAproximado(comVideos && comVideosPossivel ? tamanho.comVideos : tamanho.semVideos)}${comVideosPossivel ? ` (${comVideos ? 'sem os vídeos' : 'com os vídeos'}: ${tamanhoAproximado(comVideos ? tamanho.semVideos : tamanho.comVideos)})` : ''}.`
              : 'Calculando o tamanho…'}
          </p>
          <button type="button" className="botao botao-principal" disabled={ocupado} onClick={() => void rodar(() => exportarPacote(comVideos && comVideosPossivel))}>
            Exportar o pacote
          </button>
        </section>
      </div>
      <Progresso testid="progresso-exportar" aceita={(r) => r.startsWith('Exportando')} />
      <Mensagem r={resultado} testid="exportar-mensagem" />
    </section>
  );
}

function Importar() {
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const ocupado = useLoja(lojaTarefa, (s) => s.ativa !== null);
  const fase = useLoja(lojaImportacao, (s) => s.fase);
  const mensagem = useLoja(lojaImportacao, (s) => s.mensagem);
  const mensagemRef = useRef<HTMLParagraphElement>(null);
  // a análise que não abriu (recusa, cancelada) deixa o foco perdido: ele vem para o motivo
  useEffect(() => {
    if (mensagem) focarSeOFocoSumiu(mensagemRef.current);
  }, [mensagem]);

  const abrirConfiguracoes = () => ir({ ...lojaNavegacao.obter().atual, lateral: 'configuracoes' });

  return (
    <section className="imp-secao" aria-labelledby="titulo-importar" data-testid="importar">
      <div className="linha">
        <h2 id="titulo-importar">Importar</h2>
        <Info texto={TEXTO_IMPORTAR} />
      </div>
      {!admin ? (
        <div data-testid="importar-sem-admin">
          <p>{TEXTO_SEM_ADMIN}</p>
          <button type="button" className="botao" onClick={abrirConfiguracoes}>
            Abrir Configurações
          </button>
        </div>
      ) : somenteLeitura ? (
        <p data-testid="importar-so-leitura">O projeto está aberto só para leitura: não dá para importar. Exportar continua valendo.</p>
      ) : (
        <div className="imp-cartoes">
          <section className="cartao imp-cartao" aria-labelledby="titulo-imp-planilha">
            <div className="linha">
              <h3 id="titulo-imp-planilha">Planilha exportada (xlsx)</h3>
              <Info texto="Só a planilha xlsx exportada por este projeto: a marca dentro dela diz de que evento ela é. Antes de analisar, o que você estiver editando é gravado. Linhas apagadas nunca retiram nada." />
            </div>
            <button type="button" className="botao botao-principal" disabled={ocupado || fase === 'analisando'} onClick={() => void analisar('xlsx')}>
              Analisar uma planilha
            </button>
          </section>
          <section className="cartao imp-cartao" aria-labelledby="titulo-imp-qdpx">
            <div className="linha">
              <h3 id="titulo-imp-qdpx">QDPX do ATLAS.ti</h3>
              <Info texto="O QDPX que o ATLAS.ti exporta depois de você trabalhar no arquivo que saiu daqui. Códigos novos do ATLAS.ti entram como códigos novos; as mudanças aparecem na tela de diferenças antes de gravar." />
            </div>
            <button type="button" className="botao botao-principal" disabled={ocupado || fase === 'analisando'} onClick={() => void analisar('qdpx')}>
              Analisar um QDPX
            </button>
          </section>
        </div>
      )}
      <Progresso testid="progresso-analisar" aceita={(r) => r.startsWith('Analisando')} />
      {mensagem && (
        <p ref={mensagemRef} tabIndex={-1} role="alert" className="imp-mensagem imp-mensagem-erro" data-testid="importar-mensagem">
          {mensagem}
        </p>
      )}
    </section>
  );
}

/** Depois de aplicar: o que foi gravado, os avisos e como desfazer. */
function Resultado() {
  const resultado = useLoja(lojaImportacao, (s) => s.resultado);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  if (!resultado) return null;
  return (
    <section className="imp-secao cartao" aria-labelledby="titulo-resultado" data-testid="resultado-importacao">
      <div className="linha">
        <h2 id="titulo-resultado" tabIndex={-1} ref={titulo}>
          {resultado.lote > 0 ? 'Importação aplicada' : 'Nada mudou'}
        </h2>
        <Info texto="A importação inteira é um passo do histórico: Ctrl+Z (ou Desfazer) volta tudo o que ela gravou, e Ctrl+Y (ou Refazer) a aplica de novo. O backup feito antes de gravar fica em Histórico, Salvamentos, para restaurar se for preciso." />
      </div>

      {resultado.lote > 0 ? (
        <p>
          As mudanças escolhidas de <span className="dif-arquivo">{resultado.arquivo}</span> foram gravadas num passo só. <strong>Ctrl+Z</strong> (ou Desfazer, no alto) desfaz a importação inteira. O backup de antes está em Histórico, Salvamentos.
        </p>
      ) : (
        <p>Tudo o que você escolheu já estava como o arquivo pede. O backup foi feito mesmo assim.</p>
      )}
      {resultado.avisos.length > 0 && (
        <>
          <h3>Avisos ({n(resultado.avisos.length)})</h3>
          <ul className="imp-avisos" data-testid="resultado-avisos">
            {resultado.avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </>
      )}
      <button type="button" className="botao" onClick={fecharResultado}>
        Voltar a Importar e exportar
      </button>
    </section>
  );
}

export function ImportarExportar() {
  const temAnalise = useLoja(lojaImportacao, (s) => s.analise !== null);
  const temResultado = useLoja(lojaImportacao, (s) => s.resultado !== null);
  const fase = useLoja(lojaImportacao, (s) => s.fase);
  const tituloImportar = useRef<HTMLHeadingElement>(null);
  const antes = useRef(fase);

  // a tela de diferenças fechou por "Descartar" ou o resultado por "Voltar": o foco volta ao título da tela
  useEffect(() => {
    const eraLista = antes.current === 'pronta' || antes.current === 'aplicada';
    antes.current = fase;
    if (eraLista && fase === 'nenhuma') tituloImportar.current?.focus();
  }, [fase]);

  return (
    <section className="tela imp-tela" aria-labelledby="titulo-importar-exportar" data-testid="importar-exportar">
      <div className="tela-topo">
        <Voltar />
      </div>
      <div className="linha">
        <h1 id="titulo-importar-exportar" tabIndex={-1} ref={tituloImportar}>
          Importar e exportar
        </h1>
        <Info texto={TEXTO_TELA} />
      </div>
      {temAnalise ? (
        <Diferencas />
      ) : temResultado ? (
        <Resultado />
      ) : (
        <>
          <Exportar />
          <Importar />
        </>
      )}
    </section>
  );
}

