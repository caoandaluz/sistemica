// Moldura de todo quadro de análise (Painel, Tabelas e gráficos, coluna lateral): título, "i", exportar (PNG do gráfico
// que está dentro, e xlsx e csv quando o quadro tem tabela), sempre com o recorte no título e no rodapé do arquivo, e um
// limite de erro próprio: um quadro que quebra mostra o aviso no lugar dele e não derruba a tela.
import { Component, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import type { ResultadoExportar } from '../../compartilhado/tipos';
import { lojaRecorte, molduraDaExportacao, recorteDe } from '../analise/lojaRecorte';
import type { Recorte } from '../analise/recorte';
import { lojaAnalise } from '../analise/useAnalise';
import { Info } from '../componentes/Info';
import { mostrarAviso } from '../estado/app';
import { exportarGrafico } from './exportarGrafico';
import { exportarTabela, type TabelaExportavel } from './exportarTabela';
import { SELETOR_GRAFICO } from './Marca';
import { cortarEmUnidades } from './texto';
import './graficos.css';

type PropsLimite = { chave?: string; children: ReactNode };

/** Limite de erro do quadro. `chave` diferente (outro recorte, outros dados) tenta desenhar de novo. */
export class LimiteDoQuadro extends Component<PropsLimite, { erro: boolean; chave: string | undefined }> {
  override state = { erro: false, chave: this.props.chave };

  static getDerivedStateFromError(): Partial<{ erro: boolean }> {
    return { erro: true };
  }

  static getDerivedStateFromProps(p: PropsLimite, s: { erro: boolean; chave: string | undefined }) {
    return p.chave !== s.chave ? { erro: false, chave: p.chave } : null;
  }

  override componentDidCatch(_erro: unknown, _info: ErrorInfo): void {
    // nada é registrado: a mensagem de um erro de desenho pode trazer texto de comentário
  }

  override render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="quadro-erro" role="alert">
        <p>Não foi possível desenhar este quadro.</p>
        <button type="button" className="botao" onClick={() => this.setState({ erro: false })}>
          Tentar de novo
        </button>
      </div>
    );
  }
}

type Formato = 'png' | 'xlsx' | 'csv';

export type PropsQuadro = {
  titulo: string;
  /** Texto do "i" (obrigatório em todo quadro). */
  info: string;
  /** Nome do arquivo exportado, sem extensão (o principal saneia); padrão: o título. */
  nomeArquivo?: string;
  /** Recorte que vai no título e no rodapé; padrão: o recorte atual (`lojaRecorte` com o esquema ativo). */
  recorte?: Recorte;
  /** Frase a mais no rodapé do arquivo exportado, depois do recorte (a janela Datas: o fuso do computador). */
  notaRodape?: string;
  /** `false` tira o "PNG" (quadro sem gráfico). */
  png?: boolean;
  /** Com `tabela`, o quadro exporta também em xlsx e csv. */
  tabela?: () => TabelaExportavel;
  /** Controles a mais no cabeçalho (filtros do quadro, "ver todas"…). */
  acoes?: ReactNode;
  /** Muda quando os dados mudam: um quadro que quebrou tenta desenhar de novo. */
  chaveErro?: string;
  className?: string;
  children?: ReactNode;
};

const ROTULO: Record<Formato, string> = { png: 'PNG', xlsx: 'xlsx', csv: 'csv' };

export function Quadro({ titulo, info, nomeArquivo, recorte, notaRodape, png = true, tabela, acoes, chaveErro, className, children }: PropsQuadro) {
  const corpo = useRef<HTMLDivElement>(null);
  const [exportando, setExportando] = useState(false);
  const formatos: Formato[] = [...(png ? (['png'] as const) : []), ...(tabela ? (['xlsx', 'csv'] as const) : [])];

  async function exportar(formato: Formato): Promise<void> {
    if (exportando) return;
    setExportando(true);
    try {
      const r = recorte ?? recorteDe(lojaRecorte.obter(), lojaAnalise.obter().esquemaAtivo);
      const moldura = await molduraDaExportacao(titulo, r, undefined, notaRodape);
      const nome = cortarEmUnidades(nomeArquivo ?? titulo, 200);
      let resultado: ResultadoExportar;
      if (formato === 'png') {
        const svg = corpo.current?.querySelector<SVGSVGElement>(SELETOR_GRAFICO);
        resultado = svg ? await exportarGrafico(svg, { nome, ...moldura }) : { erro: 'Este quadro não tem gráfico para exportar.' };
      } else {
        let dados: TabelaExportavel | null = null;
        try {
          dados = tabela ? tabela() : null;
        } catch {
          dados = null;
        }
        resultado = dados ? await exportarTabela({ nome, formato, ...moldura, ...dados }) : { erro: 'Não foi possível montar a tabela deste quadro.' };
      }
      if ('ok' in resultado) mostrarAviso({ texto: `Exportado: ${titulo} (${ROTULO[formato]}).` });
      else if (resultado.erro !== 'cancelado') mostrarAviso({ texto: resultado.erro });
    } finally {
      setExportando(false);
    }
  }

  return (
    <section className={className ? `grafico-quadro ${className}` : 'grafico-quadro'} aria-label={titulo}>
      <header className="grafico-quadro-cab">
        <h2>{titulo}</h2>
        <Info texto={info} />
        <span className="grafico-quadro-espaco" />
        {acoes}
        {formatos.length > 0 && (
          <span className="grafico-quadro-exportar" role="group" aria-label={`Exportar ${titulo}`}>
            <span className="suave" aria-hidden="true">
              Exportar
            </span>
            {formatos.map((f) => (
              <button
                key={f}
                type="button"
                className="botao botao-leve"
                aria-label={`Exportar ${titulo} em ${ROTULO[f]}`}
                disabled={exportando}
                onClick={() => void exportar(f)}
              >
                {ROTULO[f]}
              </button>
            ))}
          </span>
        )}
      </header>
      <div className="grafico-quadro-corpo" ref={corpo}>
        <LimiteDoQuadro chave={chaveErro}>{children}</LimiteDoQuadro>
      </div>
    </section>
  );
}
