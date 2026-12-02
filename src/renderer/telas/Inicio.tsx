import { useEffect, useState, type FormEvent } from 'react';
import { ROTULO_MOTIVO_BACKUP } from '../../compartilhado/rotulos';
import type { BackupInfo, EstadoEmbutido } from '../../compartilhado/tipos';
import { api, type ProjetoInstalado } from '../api';
import { DialogoConfirmar } from '../componentes/DialogoConfirmar';
import { Info } from '../componentes/Info';
import { Credito } from '../componentes/Credito';
import { Progresso } from '../componentes/Progresso';
import { ROTULOS_TRABALHO } from '../../compartilhado/rotulos-trabalho';
import { comProgresso } from '../estado/historicoTarefa';
import { mensagemDoPacote } from './mensagemPacote';
import { abrirProjetoDetalhado, carregarPreferencias, lojaApp, mudarPreferencia, restaurarGuiado, type ResultadoAbertura } from '../estado/app';
import { dataHora, tamanho } from '../historico/formatos';
import { useLoja } from '../estado/loja';

const AVISO_JA_INSTALADO =
  'O projeto da pesquisa que veio com o instalador já estava instalado neste computador. O projeto que já existia foi mantido, com as mudanças feitas nele.';

type Oferta = { idProjeto: string; backups: BackupInfo[]; semBanco?: true; soLeitura?: () => Promise<void> };

/** O aviso do projeto embutido (erro ou já instalado) já apareceu nesta sessão, ou "Abrir pacote" deu certo depois. */
let avisoDoEmbutidoEncerrado = false;

export function Inicio() {
  const prefs = useLoja(lojaApp, (s) => s.preferencias);
  const [projetos, setProjetos] = useState<ProjetoInstalado[] | null>(null);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  /** O pacote escolhido já está instalado: a mensagem oferece abrir este projeto. */
  const [jaInstalado, setJaInstalado] = useState<string | null>(null);
  /**
   * O projeto da pesquisa que veio com o instalador está sendo instalado (na partida do programa); `null` enquanto o
   * principal não respondeu: a lista vazia só aparece como vazia quando se sabe que nada está sendo preparado.
   */
  const [preparando, setPreparando] = useState<boolean | null>(null);
  /** Aviso que não é erro (o projeto embutido já estava instalado). */
  const [aviso, setAviso] = useState<string | null>(null);
  /** Restauração guiada (sem modo administrador): os backups que o Início oferece para o projeto que não abriu. */
  const [oferta, setOferta] = useState<Oferta | null>(null);
  const [restaurando, setRestaurando] = useState(false);
  /** "Restaurar este" pergunta antes (o padrão é Cancelar). */
  const [confirmando, setConfirmando] = useState<BackupInfo | null>(null);
  /** "Abrir pacote" em andamento (o diálogo, a instalação e a conferência do banco do pacote, que se pode cancelar). */
  const [instalando, setInstalando] = useState(false);
  const a = api();

  // o projeto que estava aberto deixou de estar (restauração que falhou): a mensagem aparece aqui, uma vez
  useEffect(() => {
    const m = lojaApp.obter().mensagemInicio;
    if (!m) return;
    setErro(m);
    lojaApp.definir({ mensagemInicio: null });
  }, []);

  useEffect(() => {
    if (!a) return;
    let vivo = true;
    const falha = () => vivo && setErro('Não foi possível carregar os dados. Feche e abra o Sistemica de novo.');
    carregarPreferencias().catch(falha);
    a.projeto.listar().then((l) => vivo && setProjetos(l), falha);
    const embutido = a.projeto.embutido;
    if (!embutido) {
      setPreparando(false);
      return () => void (vivo = false);
    }
    const tratar = (e: EstadoEmbutido) => {
      if (!vivo) return;
      setPreparando(e.estado === 'instalando');
      // o aviso do projeto embutido aparece uma vez: não volta ao voltar ao Início nem depois de "Abrir pacote" dar certo
      if (avisoDoEmbutidoEncerrado || (e.estado !== 'erro' && e.estado !== 'ja-instalado')) return;
      avisoDoEmbutidoEncerrado = true;
      if (e.estado === 'erro') setErro(e.detalhe);
      else setAviso(AVISO_JA_INSTALADO);
    };
    void embutido()
      .then(async (e) => {
        let fim = e;
        if (e.estado === 'instalando') {
          tratar(e);
          fim = await embutido({ esperar: true });
        }
        if (fim.estado === 'pronto' || e.estado === 'instalando') {
          const lista = await a.projeto.listar();
          if (vivo) setProjetos(lista); // lista e fim da preparação no mesmo desenho: a lista vazia não pisca
        }
        tratar(fim);
      })
      .catch(() => {
        if (!vivo) return;
        setPreparando(false);
        setErro('Não foi possível preparar o projeto da pesquisa. Use "Abrir pacote".');
      });
    return () => void (vivo = false);
  }, [a]);

  /** O Início só mostra o que não abriu: a mensagem e, quando há, os backups para restaurar. */
  const mostrar = (r: ResultadoAbertura) => {
    if (r.tipo === 'aberto') return;
    setErro(r.mensagem);
    setOferta(r.restauracao ? { ...r.restauracao, ...(r.soLeitura ? { soLeitura: r.soLeitura } : {}) } : null);
  };

  const abrir = async (id: string) => {
    setJaInstalado(null);
    setErro(null);
    setOferta(null);
    mostrar(await abrirProjetoDetalhado(id));
  };

  const restaurar = async (b: BackupInfo) => {
    setConfirmando(null);
    if (!oferta) return;
    setRestaurando(true);
    setErro(null);
    mostrar(await restaurarGuiado(oferta.idProjeto, b.id));
    setRestaurando(false);
  };

  const abrirPacote = async () => {
    if (!a) return;
    setErro(null);
    setAviso(null);
    setJaInstalado(null);
    setInstalando(true);
    try {
      // a conferência do banco de um pacote com o trabalho manda progresso e se pode cancelar (contrato 4.3)
      const abrirPacoteDoPrincipal = a.projeto.abrirPacote;
      const r = await comProgresso(ROTULOS_TRABALHO.bancoDoPacote, () => abrirPacoteDoPrincipal(), 'Instalando o pacote');
      if (!('erro' in r)) avisoDoEmbutidoEncerrado = true; // um aviso do embutido que chegue depois não aparece mais
      if ('erro' in r) {
        if (r.erro === 'ja-instalado') {
          setErro(`${r.detalhe} Use o projeto da lista ou abra-o por aqui.`);
          setJaInstalado(r.idProjeto);
          setProjetos(await a.projeto.listar());
          return;
        }
        // cancelado no diálogo: nada a dizer; cancelado na conferência: o detalhe, como aviso
        const m = mensagemDoPacote(r);
        if (m?.tipo === 'aviso') setAviso(m.texto);
        else if (m) setErro(m.texto);
        return;
      }
      setProjetos(await a.projeto.listar());
      await abrir(r.idProjeto);
    } catch {
      setErro('Não foi possível abrir o pacote. Tente de novo.');
    } finally {
      setInstalando(false);
    }
  };

  const gravarNome = (e: FormEvent) => {
    e.preventDefault();
    const limpo = nome.trim();
    if (limpo) void mudarPreferencia('nome', limpo);
  };

  let corpo;
  if (!a) {
    corpo = <p role="alert">Não foi possível ligar ao programa. Feche e abra o Sistemica de novo.</p>;
  } else if (!prefs) {
    corpo = erro ? <p role="alert">{erro}</p> : <p className="suave">Carregando…</p>;
  } else if (!prefs.nome.trim()) {
    corpo = (
      <form className="cartao" onSubmit={gravarNome}>
        <h2>Como você se chama?</h2>
        <p className="suave">O nome aparece no histórico de cada mudança que você fizer.</p>
        <div className="campo">
          <label htmlFor="inicio-nome">Seu nome</label>
          <input id="inicio-nome" type="text" value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus />
        </div>
        <button type="submit" className="botao botao-principal" disabled={!nome.trim()}>
          Continuar
        </button>
      </form>
    );
  } else {
    corpo = (
      <>
        <p>Olá, {prefs.nome}.</p>
        <h2>Projetos instalados</h2>
        {preparando && (
          <p role="status" data-testid="inicio-preparando">
            Preparando o projeto da pesquisa… Isso leva alguns segundos.
          </p>
        )}
        {aviso && (
          <p role="status" className="suave" data-testid="inicio-aviso">
            {aviso}
          </p>
        )}
        {preparando === false && projetos && projetos.length === 0 && <p className="suave">Nenhum projeto instalado ainda. Use "Abrir pacote".</p>}
        <ul className="lista-projetos">
          {(projetos ?? []).map((p) => (
            <li key={p.idProjeto}>
              <button type="button" className="botao botao-cartao" onClick={() => void abrir(p.idProjeto)}>
                <strong>{p.titulo}</strong>
                <span className="suave">{p.ultimaAbertura ? `Aberto em ${new Date(p.ultimaAbertura).toLocaleDateString('pt-BR')}` : 'Nunca aberto'}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="linha">
          <button type="button" className="botao botao-principal" disabled={instalando} onClick={() => void abrirPacote()}>
            Abrir pacote
          </button>
          <Info texto="O pacote é o arquivo .zip que você recebeu do pesquisador. Ele é instalado neste computador e fica na lista acima. Um pacote com o trabalho de outro computador é conferido antes de instalar; essa conferência pode levar um tempo e tem Cancelar." />
          {instalando && <Progresso testid="inicio-progresso" aceita={(r) => r === ROTULOS_TRABALHO.bancoDoPacote} />}
        </div>
        {erro && (
          <div role="alert" data-testid="inicio-erro">
            <p>{erro}</p>
            {jaInstalado && (
              <button type="button" className="botao" onClick={() => void abrir(jaInstalado)}>
                Abrir o projeto instalado
              </button>
            )}
          </div>
        )}
        {oferta && (
          <section className="cartao" aria-labelledby="inicio-restaurar-titulo" data-testid="inicio-restaurar">
            <div className="linha">
              <h2 id="inicio-restaurar-titulo">Restaurar uma cópia de segurança</h2>
              <Info texto="Troca o banco do projeto pela cópia escolhida; as mudanças feitas depois dela se perdem. Não precisa do modo administrador. Se o banco atual ainda existir, o programa guarda uma cópia dele antes, e nada é apagado. Escolha a cópia mais recente que esteja boa." />
            </div>
            <ul className="lista-backups">
              {oferta.backups.map((b) => (
                <li key={b.id} data-testid="inicio-backup" data-backup-id={b.id}>
                  <span>{dataHora(b.criadoEm)}</span>
                  <span className="suave">{ROTULO_MOTIVO_BACKUP[b.motivo]}</span>
                  <span className="suave">{tamanho(b.bytes)}</span>
                  <button type="button" className="botao" disabled={restaurando} onClick={() => setConfirmando(b)}>
                    Restaurar este
                  </button>
                </li>
              ))}
            </ul>
            {oferta.soLeitura && (
              <button type="button" className="botao" disabled={restaurando} onClick={() => void oferta.soLeitura?.()}>
                Abrir só para leitura
              </button>
            )}
          </section>
        )}
        {oferta && confirmando && (
          <DialogoConfirmar
            titulo={oferta.semBanco ? `Restaurar o banco deste projeto pela cópia de ${dataHora(confirmando.criadoEm)}?` : `Trocar o banco atual por esta cópia de ${dataHora(confirmando.criadoEm)}?`}
            confirmar="Restaurar"
            aoConfirmar={() => void restaurar(confirmando)}
            aoCancelar={() => setConfirmando(null)}
          >
            <p>{oferta.semBanco ? 'O banco deste projeto não foi encontrado: ele passa a ser esta cópia.' : 'O banco atual é guardado como cópia protegida antes.'}</p>
          </DialogoConfirmar>
        )}
      </>
    );
  }

  return (
    <main className="inicio">
      <h1>Sistemica</h1>
      {corpo}
      <Credito />
    </main>
  );
}
