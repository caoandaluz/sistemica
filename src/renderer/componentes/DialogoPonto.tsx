import { useId, useRef, useState, type FormEvent } from 'react';
import { useLoja } from '../estado/loja';
import { criarPonto, fecharDialogoPonto, lojaDialogoPonto, MAXIMO_NOME_PONTO, tamanhoDoNome } from '../estado/salvamentos';
import { Info } from './Info';
import { useDialogo } from './useDialogo';

/** Janela "Criar ponto de salvamento": nome obrigatório (até 120 caracteres); Enter cria; Esc e "Cancelar" fecham. */
function Caixa() {
  const idTitulo = useId();
  const idErro = useId();
  const campo = useRef<HTMLInputElement>(null);
  const caixa = useDialogo(fecharDialogoPonto, campo);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const tamanho = tamanhoDoNome(nome);
  const valido = tamanho >= 1 && tamanho <= MAXIMO_NOME_PONTO;

  const criar = async (e: FormEvent) => {
    e.preventDefault();
    if (!valido || criando) return;
    setCriando(true);
    setErro(null);
    const r = await criarPonto(nome);
    setCriando(false);
    if (r.ok) fecharDialogoPonto();
    else setErro(r.mensagem);
  };

  return (
    <div className="sobre-fundo" onMouseDown={(e) => e.target === e.currentTarget && fecharDialogoPonto()}>
      <div className="sobre-caixa cartao" role="dialog" aria-modal="true" aria-labelledby={idTitulo} ref={caixa} data-testid="dialogo-ponto" data-sem-desfazer>
        <form onSubmit={(e) => void criar(e)}>
          <div className="linha">
            <h2 id={idTitulo}>Criar ponto de salvamento</h2>
            <Info texto="O ponto marca o estado atual do projeto, com o nome que você der. Mais tarde ele pode ser restaurado no modo administrador (aba Histórico): as mudanças feitas depois do ponto são revertidas. Criar um ponto não muda nenhum comentário." />
          </div>
          <div className="campo">
            <label htmlFor="ponto-nome">Nome do ponto</label>
            <input
              id="ponto-nome"
              ref={campo}
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              aria-describedby={erro ? idErro : undefined}
              autoComplete="off"
            />
            <span className={tamanho > MAXIMO_NOME_PONTO ? 'contador contador-excedido' : 'contador suave'} data-testid="ponto-contador">
              {tamanho}/{MAXIMO_NOME_PONTO}
            </span>
          </div>
          {erro && (
            <p role="alert" id={idErro} data-testid="ponto-erro">
              {erro}
            </p>
          )}
          <div className="linha sobre-acoes">
            <button type="button" className="botao" onClick={fecharDialogoPonto}>
              Cancelar
            </button>
            <button type="submit" className="botao botao-principal" disabled={!valido || criando}>
              Criar ponto
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Desenhado uma vez pela casca; a barra do topo e a Ficha o abrem por `abrirDialogoPonto`. */
export function DialogoPonto() {
  const aberto = useLoja(lojaDialogoPonto, (s) => s.aberto);
  return aberto ? <Caixa /> : null;
}
