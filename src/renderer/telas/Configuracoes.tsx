import { useEffect, useRef, useState } from 'react';
import { DESCRICAO_ADMIN } from '../../compartilhado/permissoes-texto';
import type { Preferencias } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { Sobre } from '../componentes/Sobre';
import { Versao } from '../componentes/Versao';
import { Voltar } from '../componentes/Voltar';
import { lojaApp, mudarPreferencia } from '../estado/app';
import { useLoja } from '../estado/loja';
import { escolherPastaDeCopias, escolherPastaDeExportacao, exportarDiagnostico } from '../estado/salvamentos';

/** O "i" de "Exportar diagnóstico" (plano da Etapa 5, Tarefa 1). */
export const TEXTO_DIAGNOSTICO = 'Gera um arquivo para mandar ao Alexandre quando algo der errado. Leva só números e o registro de erros, nunca o texto dos comentários.';

/** As frequências do backup periódico (contrato 2.4, v1.9): não há "desligado". */
const FREQUENCIAS: Preferencias['intervaloBackup'][] = [15, 30, 60];
const PASTA_PADRAO_EXPORTACAO = 'Pasta padrão (Documentos\\Sistemica)';

export function Configuracoes() {
  const prefs = useLoja(lojaApp, (s) => s.preferencias);
  const [nome, setNome] = useState(prefs?.nome ?? '');
  const [sobre, setSobre] = useState(false);
  const [exportando, setExportando] = useState(false);
  const escolherExportacao = useRef<HTMLButtonElement>(null);
  useEffect(() => setNome(prefs?.nome ?? ''), [prefs?.nome]);
  if (!prefs) return null;

  const diagnostico = async () => {
    setExportando(true);
    await exportarDiagnostico();
    setExportando(false);
  };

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

      <div className="campo" data-testid="cfg-nome">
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

      <div className="campo" data-testid="cfg-admin">
        <label htmlFor="cfg-admin">
          <input
            id="cfg-admin"
            type="checkbox"
            checked={prefs.modoAdministrador}
            onChange={(e) => void mudarPreferencia('modoAdministrador', e.target.checked)}
          />{' '}
          Modo administrador
        </label>
        <Info texto="Separa o que o dia a dia da revisão faz do que muda o livro de códigos, os esquemas ou o projeto inteiro. As duas listas abaixo dizem o que cada lado permite." />
      </div>
      <div className="cfg-admin-listas" data-testid="cfg-admin-listas">
        <div data-testid="cfg-admin-sem">
          <p id="cfg-admin-sem-titulo" className="cfg-lista-titulo">
            Com o modo desligado
          </p>
          <ul aria-labelledby="cfg-admin-sem-titulo">
            {DESCRICAO_ADMIN.semAdmin.map((frase) => (
              <li key={frase}>{frase}</li>
            ))}
          </ul>
        </div>
        <div data-testid="cfg-admin-com">
          <p id="cfg-admin-com-titulo" className="cfg-lista-titulo">
            Com o modo ligado, além disso
          </p>
          <ul aria-labelledby="cfg-admin-com-titulo">
            {DESCRICAO_ADMIN.comAdmin.map((frase) => (
              <li key={frase}>{frase}</li>
            ))}
          </ul>
        </div>
        <div data-testid="cfg-admin-tambem">
          {DESCRICAO_ADMIN.tambemAdmin.map((frase) => (
            <p key={frase} className="suave">
              {frase}
            </p>
          ))}
        </div>
      </div>

      <fieldset className="campo" data-testid="cfg-backup">
        <legend>Frequência do backup automático</legend>
        {FREQUENCIAS.map((minutos) => (
          <label key={minutos}>
            <input
              type="radio"
              name="frequencia-backup"
              checked={prefs.intervaloBackup === minutos}
              onChange={() => void mudarPreferencia('intervaloBackup', minutos)}
            />{' '}
            A cada {minutos} minutos
          </label>
        ))}
        <Info texto="De quanto em quanto tempo o programa guarda uma cópia de segurança do projeto enquanto você trabalha, se algo mudou. A mudança vale na hora. Não dá para desligar o backup automático." />
      </fieldset>

      <div className="campo" role="group" aria-labelledby="cfg-exportacao-rotulo" data-testid="cfg-pasta-exportacao">
        <span id="cfg-exportacao-rotulo">Pasta de exportação</span>
        <button ref={escolherExportacao} type="button" className="botao" aria-label="Escolher a pasta de exportação" aria-describedby="cfg-exportacao-caminho" onClick={() => void escolherPastaDeExportacao()}>
          Escolher…
        </button>
        <button
          type="button"
          className="botao"
          aria-describedby="cfg-exportacao-caminho"
          disabled={prefs.pastaExportacao === null}
          // o botão se desliga quando a padrão passa a valer: o foco vai para "Escolher…", não para o corpo da página
          onClick={() => void escolherPastaDeExportacao(true).then(() => escolherExportacao.current?.focus())}
        >
          Usar a padrão
        </button>
        <Info texto="A pasta onde as janelas de salvar das exportações (planilhas, gráficos, pacote do projeto) já abrem. Você ainda escolhe o nome e pode trocar de pasta na hora de salvar. Sem escolha, vale Documentos\Sistemica." />
        <span id="cfg-exportacao-caminho" className="suave caminho-pasta" data-testid="cfg-exportacao-caminho">
          {prefs.pastaExportacao ?? PASTA_PADRAO_EXPORTACAO}
        </span>
      </div>

      <fieldset className="campo" data-testid="cfg-fonte">
        <legend>Tamanho da letra</legend>
        <label>
          <input type="radio" name="fonte" checked={prefs.tamanhoFonte === 'normal'} onChange={() => void mudarPreferencia('tamanhoFonte', 'normal')} /> Normal
        </label>
        <label>
          <input type="radio" name="fonte" checked={prefs.tamanhoFonte === 'grande'} onChange={() => void mudarPreferencia('tamanhoFonte', 'grande')} /> Grande
        </label>
        <Info texto="Aumenta o texto de todas as telas. Vale na hora e fica para as próximas vezes." />
      </fieldset>

      <fieldset className="campo" data-testid="cfg-tema">
        <legend>Aparência</legend>
        <label>
          <input type="radio" name="tema" checked={prefs.tema === 'claro'} onChange={() => void mudarPreferencia('tema', 'claro')} /> Claro
        </label>
        <label>
          <input type="radio" name="tema" checked={prefs.tema === 'escuro'} onChange={() => void mudarPreferencia('tema', 'escuro')} /> Escuro
        </label>
        <Info texto="Escolhe entre o fundo claro e o escuro. Vale na hora e fica para as próximas vezes." />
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

      <section aria-labelledby="cfg-ajuda-titulo" data-testid="cfg-ajuda">
        <h2 id="cfg-ajuda-titulo">Ajuda</h2>
        <div className="campo">
          <button type="button" className="botao" disabled={exportando} onClick={() => void diagnostico()}>
            Exportar diagnóstico
          </button>
          <Info texto={TEXTO_DIAGNOSTICO} />
        </div>
      </section>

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
