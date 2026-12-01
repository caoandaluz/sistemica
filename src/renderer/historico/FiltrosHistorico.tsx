import { useId, useState, type FormEvent } from 'react';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { FiltroHistorico } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { lojaHistorico, mudarFiltro } from '../estado/historico';
import { useLoja } from '../estado/loja';
import { ROTULO_TIPO_EVENTO } from './descreverEvento';
import { etiquetasDoFiltro, filtroVazio, MAXIMO_DIGITADO_COMENTARIO, normalizarIdComentario } from './modeloHistorico';

type Campo = 'autor' | 'tipo' | 'comentario' | 'de' | 'ate';

const CAMPOS: { id: Campo; rotulo: string }[] = [
  { id: 'autor', rotulo: 'Pessoa' },
  { id: 'tipo', rotulo: 'Tipo de mudança' },
  { id: 'comentario', rotulo: 'Comentário' },
  { id: 'de', rotulo: 'A partir do dia' },
  { id: 'ate', rotulo: 'Até o dia' },
];

/** Os filtros da linha do tempo como etiquetas: escolhe o que filtrar, o valor, "Adicionar filtro"; cada etiqueta se remove. */
export function FiltrosHistorico() {
  const filtro = useLoja(lojaHistorico, (s) => s.filtro);
  const autores = useLoja(lojaHistorico, (s) => s.autores);
  const idCampo = useId();
  const [campo, setCampo] = useState<Campo>('autor');
  const [autor, setAutor] = useState('');
  const [tipo, setTipo] = useState('');
  const [video, setVideo] = useState<'L' | 'E'>('L');
  const [numero, setNumero] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [erro, setErro] = useState('');

  // a etiqueta que some leva o foco com ela: vai para o primeiro controle dos filtros
  const devolverFoco = () => document.getElementById(idCampo)?.focus();

  const etiquetas = etiquetasDoFiltro(filtro);

  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    const novo: FiltroHistorico = { ...filtro };
    if (campo === 'autor') {
      if (autor === '') return setErro('Escolha uma pessoa.');
      novo.autor = autor;
    } else if (campo === 'tipo') {
      if (tipo === '') return setErro('Escolha um tipo de mudança.');
      novo.tipos = [...(filtro.tipos ?? []), tipo];
    } else if (campo === 'comentario') {
      const id = normalizarIdComentario(numero);
      if (id === null) return setErro('Escreva o número do comentário como C0001 (ou C0001.R01).');
      novo.alvo = { video, id };
    } else if (campo === 'de') {
      if (de === '') return setErro('Escolha a data.');
      novo.de = de;
    } else {
      if (ate === '') return setErro('Escolha a data.');
      novo.ate = ate;
    }
    void mudarFiltro(novo);
  };

  return (
    <div className="filtros-historico" data-testid="filtros-historico">
      <form className="filtros-historico-form" onSubmit={adicionar}>
        <div className="linha filtros-historico-linha">
          <label htmlFor={idCampo}>Filtrar por</label>
          <select
            id={idCampo}
            value={campo}
            onChange={(e) => {
              setCampo(e.target.value as Campo);
              setErro('');
            }}
          >
            {CAMPOS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </select>
          {campo === 'autor' && (
            <select aria-label="Pessoa" value={autor} onChange={(e) => setAutor(e.target.value)}>
              <option value="">Escolha…</option>
              {autores.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}
          {campo === 'tipo' && (
            <select aria-label="Tipo de mudança" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Escolha…</option>
              {Object.entries(ROTULO_TIPO_EVENTO)
                .filter(([t]) => !(filtro.tipos ?? []).includes(t))
                .map(([t, rotulo]) => (
                  <option key={t} value={t}>
                    {rotulo}
                  </option>
                ))}
            </select>
          )}
          {campo === 'comentario' && (
            <>
              <select aria-label="Vídeo do comentário" value={video} onChange={(e) => setVideo(e.target.value as 'L' | 'E')}>
                <option value="L">{ROTULO_VIDEO.L}</option>
                <option value="E">{ROTULO_VIDEO.E}</option>
              </select>
              <input aria-label="Número do comentário" className="filtros-historico-numero" placeholder="C0001" value={numero} maxLength={MAXIMO_DIGITADO_COMENTARIO} onChange={(e) => setNumero(e.target.value)} />
            </>
          )}
          {campo === 'de' && <input type="date" aria-label="A partir do dia" value={de} onChange={(e) => setDe(e.target.value)} />}
          {campo === 'ate' && <input type="date" aria-label="Até o dia" value={ate} onChange={(e) => setAte(e.target.value)} />}
          <button type="submit" className="botao">
            Adicionar filtro
          </button>
          <Info texto="Pessoa e datas valem para o lote inteiro (quem gravou e quando). Tipo de mudança e Comentário olham os eventos: um lote aparece quando algum evento dele passa, e a lista mostra o lote inteiro. Vários tipos somam (um OU outro); os demais filtros se somam (E). Sem nenhum filtro, a lista traz todos os lotes." />
        </div>
        {erro !== '' && (
          <p role="alert" className="filtros-historico-erro" data-testid="filtro-erro">
            {erro}
          </p>
        )}
      </form>
      {etiquetas.length > 0 && (
        <div className="barra-linha etiquetas" data-testid="etiquetas-historico">
          {etiquetas.map((e) => (
            <span key={e.chave} className="etiqueta-filtro" data-testid="etiqueta-historico">
              {e.texto}
              <button type="button" className="etiqueta-x" aria-label={`Remover filtro: ${e.texto}`} onClick={() => void mudarFiltro(e.semEla).then(devolverFoco)}>
                ×
              </button>
            </span>
          ))}
          {!filtroVazio(filtro) && (
            <button type="button" className="botao botao-leve" onClick={() => void mudarFiltro({}).then(devolverFoco)}>
              Limpar filtros
            </button>
          )}
        </div>
      )}
    </div>
  );
}
