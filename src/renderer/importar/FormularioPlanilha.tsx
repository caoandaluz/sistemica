import { useId, useState } from 'react';
import { lojaTarefa } from '../estado/historicoTarefa';
import { useLoja } from '../estado/loja';
import { lojaTabela } from '../tabela/lojaTabela';
import { exportarPlanilha, situacaoDaVista, type ResultadoTela } from './exportar';
import './importar.css';

const n = (x: number) => x.toLocaleString('pt-BR');

/**
 * O formulário de exportar a tabela mestre: formato (xlsx, csv com o separador, ods) e o que vai (a tabela inteira ou só a
 * vista da Tabela mestre). Usado na tela Importar e exportar e no botão "Exportar" da Tabela mestre. O botão fica
 * desligado enquanto outro trabalho roda (o principal roda um de cada vez).
 */
export function FormularioPlanilha({ soVistaInicial = false, aoComecar, aoTerminar }: { soVistaInicial?: boolean; aoComecar?: () => void; aoTerminar: (r: ResultadoTela) => void }) {
  const id = useId();
  const [formato, setFormato] = useState<'xlsx' | 'csv' | 'ods'>('xlsx');
  const [separador, setSeparador] = useState<';' | ','>(';');
  // relê a situação da vista quando a Tabela mestre muda (filtro, ordem, carga)
  useLoja(lojaTabela, (s) => s.vista);
  useLoja(lojaTabela, (s) => s.filtro);
  useLoja(lojaTabela, (s) => s.ordem);
  const carregado = useLoja(lojaTabela, (s) => s.carregado);
  const totalLinhas = useLoja(lojaTabela, (s) => s.linhas.length);
  const situacao = situacaoDaVista();
  const [soVista, setSoVista] = useState(soVistaInicial && situacao.ok);
  const ocupado = useLoja(lojaTarefa, (s) => s.ativa !== null);
  const vistaValida = soVista && situacao.ok;

  const exportar = async () => {
    const pedido = exportarPlanilha({ formato, separador, soVista: vistaValida });
    aoComecar?.();
    aoTerminar(await pedido);
  };

  return (
    <div className="form-planilha" data-testid="form-planilha">
      <fieldset className="campo">
        <legend>Formato</legend>
        <label>
          <input type="radio" name={`${id}-formato`} checked={formato === 'xlsx'} onChange={() => setFormato('xlsx')} />
          xlsx (Excel; o único que volta pela importação)
        </label>
        <label>
          <input type="radio" name={`${id}-formato`} checked={formato === 'csv'} onChange={() => setFormato('csv')} />
          csv (só a aba Comentários)
        </label>
        <label>
          <input type="radio" name={`${id}-formato`} checked={formato === 'ods'} onChange={() => setFormato('ods')} />
          ods (LibreOffice)
        </label>
      </fieldset>
      {formato === 'csv' && (
        <div className="campo">
          <label htmlFor={`${id}-separador`}>Separador</label>
          <select id={`${id}-separador`} value={separador} onChange={(e) => setSeparador(e.target.value as ';' | ',')}>
            <option value=";">ponto e vírgula (Excel em português)</option>
            <option value=",">vírgula</option>
          </select>
        </div>
      )}
      <fieldset className="campo">
        <legend>O que exportar</legend>
        <label>
          <input type="radio" name={`${id}-alcance`} checked={!vistaValida} onChange={() => setSoVista(false)} />
          {carregado ? `A tabela inteira (${n(totalLinhas)} comentários)` : 'A tabela inteira'}
        </label>
        <label>
          <input type="radio" name={`${id}-alcance`} checked={vistaValida} disabled={!situacao.ok} onChange={() => setSoVista(true)} />
          {situacao.ok ? `Só a vista da Tabela mestre (${n(situacao.n)} de ${n(situacao.total)} comentários, na ordem dela)` : 'Só a vista da Tabela mestre'}
        </label>
        {!situacao.ok && <span className="suave form-planilha-nota">{situacao.motivo}</span>}
      </fieldset>
      <button type="button" className="botao botao-principal" disabled={ocupado} onClick={() => void exportar()}>
        {vistaValida ? 'Exportar a vista' : 'Exportar a tabela mestre'}
      </button>
    </div>
  );
}
