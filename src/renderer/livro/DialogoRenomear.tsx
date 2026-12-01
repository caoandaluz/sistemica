import { useId, useRef, useState, type FormEvent } from 'react';
import type { CodigoInfo } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { useDialogo } from '../componentes/useDialogo';
import { renomearCategoria } from '../estado/lotes';
import { MAXIMO_NOME, nomeDoCodigoValido } from './modelo';

const INFO =
  'O nome novo vale para o projeto todo: a Tabela mestre, a Ficha, o Painel e os gráficos passam a mostrá-lo. Precisa ter de 1 a 80 caracteres e ser diferente do nome de qualquer outro código, sem diferenciar maiúsculas nem acentos. O id do código não muda. É uma ação só: Desfazer (Ctrl+Z, fora desta janela) devolve o nome anterior.';

type Props = { codigo: CodigoInfo; aoFechar: () => void };

/**
 * Janela "Renomear categoria" (modo administrador): o campo começa no nome atual; Enter renomeia; Esc e "Cancelar"
 * fecham. A recusa do principal (nome repetido, fora de 1 a 80 caracteres…) aparece aqui, com o texto dele. Marcada
 * `data-sem-desfazer`: o Ctrl+Z global não age por trás dela.
 */
export function DialogoRenomear({ codigo, aoFechar }: Props) {
  const idTitulo = useId();
  const idErro = useId();
  const campo = useRef<HTMLInputElement>(null);
  const caixa = useDialogo(aoFechar, campo);
  const [nome, setNome] = useState(codigo.nome);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const { valido, tamanho } = nomeDoCodigoValido(nome);
  const mudou = nome.trim() !== codigo.nome;

  const renomear = async (e: FormEvent) => {
    e.preventDefault();
    if (!valido || !mudou || gravando) return;
    setGravando(true);
    setErro(null);
    const r = await renomearCategoria(codigo.id, nome.trim());
    setGravando(false);
    if (r.resultado === 'gravou' || r.resultado === 'nada') aoFechar();
    else setErro(r.motivo ?? 'Não foi possível renomear. Tente de novo.');
  };

  return (
    <div className="sobre-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="sobre-caixa cartao" role="dialog" aria-modal="true" aria-labelledby={idTitulo} ref={caixa} data-testid="dialogo-renomear" data-sem-desfazer>
        <form onSubmit={(e) => void renomear(e)}>
          <div className="linha">
            <h2 id={idTitulo}>Renomear categoria</h2>
            <Info texto={INFO} />
          </div>
          <p className="suave">
            Código <strong>{codigo.id}</strong>, hoje chamado de “{codigo.nome}”.
          </p>
          <div className="campo">
            <label htmlFor="renomear-nome">Nome novo</label>
            <input
              id="renomear-nome"
              ref={campo}
              type="text"
              value={nome}
              onChange={(e) => {
                setNome(e.target.value);
                setErro(null);
              }}
              aria-describedby={erro ? idErro : undefined}
              aria-invalid={erro !== null || !valido}
              autoComplete="off"
              onFocus={(e) => e.currentTarget.select()}
            />
            <span className={tamanho > MAXIMO_NOME ? 'contador contador-excedido' : 'contador suave'} data-testid="renomear-contador">
              {tamanho}/{MAXIMO_NOME}
            </span>
          </div>
          {erro && (
            <p role="alert" id={idErro} data-testid="renomear-erro">
              {erro}
            </p>
          )}
          <div className="linha sobre-acoes">
            <button type="button" className="botao" onClick={aoFechar}>
              Cancelar
            </button>
            <button type="submit" className="botao botao-principal" disabled={!valido || !mudou || gravando}>
              Renomear
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
