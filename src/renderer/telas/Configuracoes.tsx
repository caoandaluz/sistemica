import { useEffect, useState } from 'react';
import { Info } from '../componentes/Info';
import { Sobre } from '../componentes/Sobre';
import { Versao } from '../componentes/Versao';
import { Voltar } from '../componentes/Voltar';
import { lojaApp, mudarPreferencia } from '../estado/app';
import { useLoja } from '../estado/loja';
import { escolherPastaDeCopias } from '../estado/salvamentos';

export function Configuracoes() {
  const prefs = useLoja(lojaApp, (s) => s.preferencias);
  const [nome, setNome] = useState(prefs?.nome ?? '');
  const [sobre, setSobre] = useState(false);
  useEffect(() => setNome(prefs?.nome ?? ''), [prefs?.nome]);
  if (!prefs) return null;

  const gravarNome = () => {
    const limpo = nome.trim();
    if (limpo && limpo !== prefs.nome) void mudarPreferencia('nome', limpo);
    else setNome(prefs.nome);
  };

  return (
    <section className="tela" aria-labelledby="titulo-config">
      <div className="tela-topo">
        <Voltar />
      </div>
      <h1 id="titulo-config">Configurações</h1>

      <div className="campo">
        <label htmlFor="cfg-nome">Seu nome</label>
        <input
          id="cfg-nome"
          type="text"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onBlur={gravarNome}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <Info texto="Aparece no histórico ao lado de cada mudança que você fizer." />
      </div>

      <div className="campo">
        <label htmlFor="cfg-admin">
          <input
            id="cfg-admin"
            type="checkbox"
            checked={prefs.modoAdministrador}
            onChange={(e) => void mudarPreferencia('modoAdministrador', e.target.checked)}
          />{' '}
          Modo administrador
        </label>
        <Info texto="Libera a edição dos códigos dos comentários: adicionar e remover códigos, na ficha e na Tabela mestre. Sem ele, o resto da revisão funciona normalmente." />
      </div>

      <fieldset className="campo">
        <legend>Tamanho da letra</legend>
        <label>
          <input type="radio" name="fonte" checked={prefs.tamanhoFonte === 'normal'} onChange={() => void mudarPreferencia('tamanhoFonte', 'normal')} /> Normal
        </label>
        <label>
          <input type="radio" name="fonte" checked={prefs.tamanhoFonte === 'grande'} onChange={() => void mudarPreferencia('tamanhoFonte', 'grande')} /> Grande
        </label>
      </fieldset>

      <fieldset className="campo">
        <legend>Aparência</legend>
        <label>
          <input type="radio" name="tema" checked={prefs.tema === 'claro'} onChange={() => void mudarPreferencia('tema', 'claro')} /> Claro
        </label>
        <label>
          <input type="radio" name="tema" checked={prefs.tema === 'escuro'} onChange={() => void mudarPreferencia('tema', 'escuro')} /> Escuro
        </label>
      </fieldset>

      <div className="campo" data-testid="cfg-pasta-copias">
        <span id="cfg-pasta-rotulo">Pasta de cópias de segurança</span>
        <button type="button" className="botao" aria-describedby="cfg-pasta-caminho" onClick={() => void escolherPastaDeCopias()}>
          Escolher…
        </button>
        <Info texto="Cada backup do projeto também é copiado para esta pasta (pode ser no Google Drive ou no OneDrive), para o caso de o computador falhar. Os backups no próprio computador continuam sendo feitos." />
        <span id="cfg-pasta-caminho" className="suave caminho-pasta" data-testid="cfg-pasta-caminho">
          {prefs.pastaCopias ?? 'Nenhuma pasta escolhida'}
        </span>
      </div>

      <p className="suave">As demais configurações chegam numa próxima versão.</p>
      <p className="suave">
        Versão <Versao />
      </p>
      <button type="button" className="botao" onClick={() => setSobre(true)}>
        Sobre o Sistemica
      </button>
      {sobre && <Sobre aoFechar={() => setSobre(false)} />}
    </section>
  );
}
