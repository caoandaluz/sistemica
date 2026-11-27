import { useEffect, useState, type FormEvent } from 'react';
import type { EstadoEmbutido } from '../../compartilhado/tipos';
import { api, type ProjetoInstalado } from '../api';
import { Info } from '../componentes/Info';
import { Credito } from '../componentes/Credito';
import { abrirProjeto, carregarPreferencias, lojaApp, mudarPreferencia } from '../estado/app';
import { useLoja } from '../estado/loja';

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
  const a = api();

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
      if (e.estado === 'erro') setErro(e.detalhe);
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

  const abrir = async (id: string) => {
    setJaInstalado(null);
    setErro(await abrirProjeto(id));
  };

  const abrirPacote = async () => {
    if (!a) return;
    setErro(null);
    setJaInstalado(null);
    try {
      const r = await a.projeto.abrirPacote();
      if ('erro' in r) {
        if (r.erro === 'cancelado') return; // fechou o diálogo sem escolher: nada a dizer
        if (r.erro === 'ja-instalado') {
          setErro(`${r.detalhe} Use o projeto da lista ou abra-o por aqui.`);
          setJaInstalado(r.idProjeto);
          setProjetos(await a.projeto.listar());
        } else if (r.erro === 'invalido') {
          setErro(`Este pacote não pode ser instalado. ${r.detalhe ?? 'O arquivo não é um pacote do Sistemica.'}`);
        } else {
          setErro(r.detalhe ?? 'Não foi possível instalar o pacote. Confira o espaço livre no disco e tente de novo.');
        }
        return;
      }
      setProjetos(await a.projeto.listar());
      await abrir(r.idProjeto);
    } catch {
      setErro('Não foi possível abrir o pacote. Tente de novo.');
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
          <button type="button" className="botao botao-principal" onClick={() => void abrirPacote()}>
            Abrir pacote
          </button>
          <Info texto="O pacote é o arquivo .zip que você recebeu do pesquisador. Ele é instalado neste computador e fica na lista acima." />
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
