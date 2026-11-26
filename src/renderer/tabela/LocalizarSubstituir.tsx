import { useEffect, useMemo, useState } from 'react';
import { chaveAlvo, type Alvo, type LinhaTabela } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { api } from '../api';
import { useLoja } from '../estado/loja';
import { Menu } from './BarraFiltros';
import { AVISO_MUITAS_OPERACOES, LIMITE_OPERACOES, descricaoDoLote, substituirEm } from './edicao';
import { aplicarLote } from '../estado/lotes';
import { linhaDoAlvo, lojaTabela, selecionadosVisiveis } from './lojaTabela';

type Anotacoes = Map<string, { anotacaoId: number; texto: string }[]>;
const SIMULTANEAS = 6;

function Painel({ aoFechar }: { aoFechar: () => void }) {
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const vista = useLoja(lojaTabela, (s) => s.vista);
  const selecionados = useLoja(lojaTabela, (s) => s.selecionados);
  const [de, setDe] = useState('');
  const [para, setPara] = useState('');
  const [noRapido, setNoRapido] = useState(true);
  const [nasAnotacoes, setNasAnotacoes] = useState(true);
  const [escopo, setEscopo] = useState<'vista' | 'selecionados'>('vista');
  const [confirmando, setConfirmando] = useState(false);
  const [anotacoes, setAnotacoes] = useState<Anotacoes>(new Map());
  const [pendentes, setPendentes] = useState(0);
  // comentários cujas anotações não deu para ler: a contagem ficaria menor que a real
  const [semLeitura, setSemLeitura] = useState<Set<string>>(new Set());

  const alvos: Alvo[] = useMemo(() => (escopo === 'vista' ? vista : selecionadosVisiveis()), [escopo, vista, selecionados]);
  const doEscopo = useMemo(() => alvos.map((a) => linhaDoAlvo(linhas, a)).filter((l): l is LinhaTabela => l !== undefined), [alvos, linhas]);

  // as anotações não vêm na linha leve: lê da ficha as dos comentários do escopo que têm alguma (uma vez cada)
  useEffect(() => {
    const leitor = api()?.comentario;
    if (!nasAnotacoes || !leitor) return;
    const faltam = doEscopo.filter((l) => l.nAnotacoes > 0 && !anotacoes.has(chaveAlvo(l)) && !semLeitura.has(chaveAlvo(l)));
    if (faltam.length === 0) return;
    let vivo = true;
    setPendentes(faltam.length);
    void (async () => {
      const lidas: Anotacoes = new Map();
      const falhas = new Set<string>();
      let proximo = 0;
      const trabalhar = async () => {
        while (vivo && proximo < faltam.length) {
          const l = faltam[proximo++]!;
          try {
            const ficha = await leitor.obter({ video: l.video, id: l.id });
            if ('erro' in ficha) falhas.add(chaveAlvo(l));
            else lidas.set(chaveAlvo(l), ficha.anotacoes.map((a) => ({ anotacaoId: a.anotacaoId, texto: a.texto })));
          } catch {
            falhas.add(chaveAlvo(l));
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(SIMULTANEAS, faltam.length) }, trabalhar));
      if (!vivo) return;
      setAnotacoes((antes) => new Map([...antes, ...lidas]));
      if (falhas.size > 0) setSemLeitura((antes) => new Set([...antes, ...falhas]));
      setPendentes(0);
    })();
    return () => {
      vivo = false;
    };
  }, [nasAnotacoes, doEscopo, anotacoes, semLeitura]);

  const lendo = nasAnotacoes && pendentes > 0;
  const { operacoes, ocorrencias } = useMemo(
    () => substituirEm(doEscopo, anotacoes, de, para, { comentarioRapido: noRapido, anotacoes: nasAnotacoes }),
    [doEscopo, anotacoes, de, para, noRapido, nasAnotacoes],
  );
  const alvosAfetados = useMemo(() => {
    const vistos = new Map<string, Alvo>();
    for (const o of operacoes) if ('alvo' in o) vistos.set(chaveAlvo(o.alvo), o.alvo);
    return [...vistos.values()];
  }, [operacoes]);

  const f = (x: number) => x.toLocaleString('pt-BR');
  const trocas = `${f(ocorrencias)} ${ocorrencias === 1 ? 'ocorrência' : 'ocorrências'} em ${f(alvosAfetados.length)} ${alvosAfetados.length === 1 ? 'comentário' : 'comentários'}`;
  const demais = operacoes.length > LIMITE_OPERACOES;
  const falhouLeitura = nasAnotacoes && doEscopo.some((l) => semLeitura.has(chaveAlvo(l)));
  const podeSubstituir = de !== '' && ocorrencias > 0 && !lendo && !demais && !falhouLeitura && (noRapido || nasAnotacoes);

  const confirmar = async () => {
    const ok = await aplicarLote(descricaoDoLote({ tipo: 'substituir', de, para, ocorrencias }, alvosAfetados), operacoes);
    if (ok) aoFechar();
    else setConfirmando(false);
  };

  if (confirmando) {
    return (
      <>
        <div className="popover-cab">
          <strong>Confirmar a substituição</strong>
        </div>
        <p data-testid="confirmacao-substituir">
          Vai trocar “{de}” por “{para}”: <strong>{trocas}</strong>. É um passo só de desfazer (Ctrl+Z).
        </p>
        <div className="popover-rodape">
          <button type="button" className="botao" onClick={() => setConfirmando(false)}>
            Voltar
          </button>
          <button type="button" className="botao botao-principal" onClick={() => void confirmar()}>
            Confirmar
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="popover-cab">
        <strong>Localizar e substituir</strong>
        <Info texto="Troca texto só no comentário rápido e nas anotações; o texto dos comentários, os códigos e os demais campos não mudam por aqui. Diferencia maiúscula de minúscula e acento. Mostra quantas trocas serão feitas antes de confirmar, e tudo vira um passo só de desfazer." />
      </div>
      <label className="campo">
        <span>Localizar</span>
        <input type="text" aria-label="Texto a localizar" value={de} onChange={(e) => setDe(e.target.value)} />
      </label>
      <label className="campo">
        <span>Substituir por</span>
        <input type="text" aria-label="Substituir por" value={para} onChange={(e) => setPara(e.target.value)} />
      </label>
      <fieldset className="campo">
        <legend>Onde</legend>
        <label>
          <input type="checkbox" checked={noRapido} onChange={(e) => setNoRapido(e.target.checked)} /> Comentário rápido
        </label>
        <label>
          <input type="checkbox" checked={nasAnotacoes} onChange={(e) => setNasAnotacoes(e.target.checked)} /> Anotações
        </label>
      </fieldset>
      <fieldset className="campo">
        <legend>Em quais comentários</legend>
        <label>
          <input type="radio" name="escopo-substituir" checked={escopo === 'vista'} onChange={() => setEscopo('vista')} /> Todos os da tabela agora ({f(vista.length)})
        </label>
        <label>
          <input type="radio" name="escopo-substituir" checked={escopo === 'selecionados'} onChange={() => setEscopo('selecionados')} /> Só os selecionados
        </label>
      </fieldset>
      <p data-testid="contagem-substituir" role="status">
        {lendo ? `Lendo anotações (${f(pendentes)} comentários)…` : de === '' ? 'Digite o texto a localizar.' : ocorrencias === 0 ? 'Nenhuma ocorrência.' : trocas}
        {demais && ` ${AVISO_MUITAS_OPERACOES}`}
        {falhouLeitura && ' Não deu para ler as anotações de alguns comentários, então a contagem pode estar incompleta. Feche e abra este painel para tentar de novo, ou desmarque Anotações.'}
      </p>
      <div className="popover-rodape">
        <button type="button" className="botao" onClick={aoFechar}>
          Voltar
        </button>
        <button type="button" className="botao botao-principal" disabled={!podeSubstituir} onClick={() => setConfirmando(true)}>
          Substituir…
        </button>
      </div>
    </>
  );
}

export function LocalizarSubstituir() {
  return (
    <Menu rotulo="Localizar e substituir" testid="menu-substituir">
      {(fechar) => <Painel aoFechar={fechar} />}
    </Menu>
  );
}
