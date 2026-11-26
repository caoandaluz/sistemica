import { useEffect, useState, type FormEvent } from 'react';
import { api, type ProjetoInstalado } from '../api';
import { Info } from '../componentes/Info';
import { Versao } from '../componentes/Versao';
import { abrirProjeto, carregarPreferencias, lojaApp, mudarPreferencia } from '../estado/app';
import { useLoja } from '../estado/loja';

export function Inicio() {
  const prefs = useLoja(lojaApp, (s) => s.preferencias);
  const [projetos, setProjetos] = useState<ProjetoInstalado[] | null>(null);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const a = api();

  useEffect(() => {
    if (!a) return;
    const falha = () => setErro('Não foi possível carregar os dados. Feche e abra o Sistemica de novo.');
    carregarPreferencias().catch(falha);
    a.projeto.listar().then(setProjetos, falha);
  }, [a]);

  const abrir = async (id: string) => setErro(await abrirProjeto(id));

  const abrirPacote = async () => {
    if (!a) return;
    try {
      const r = await a.projeto.abrirPacote();
      if ('erro' in r) {
        setErro(r.erro);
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
        {projetos && projetos.length === 0 && <p className="suave">Nenhum projeto instalado ainda. Use "Abrir pacote".</p>}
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
        {erro && <p role="alert">{erro}</p>}
      </>
    );
  }

  return (
    <main className="inicio">
      <h1>Sistemica</h1>
      {corpo}
      <footer className="suave rodape">
        Versão <Versao />
      </footer>
    </main>
  );
}
