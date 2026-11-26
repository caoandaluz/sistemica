import { useMemo, useState } from 'react';
import { ROTULO_ESTADO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type EstadoRevisao } from '../../compartilhado/tipos';
import { AVISO_MODO_ADMIN } from '../componentes/EditorCodigos';
import { Info } from '../componentes/Info';
import { lojaApp, mostrarAviso } from '../estado/app';
import { useLoja } from '../estado/loja';
import { Menu } from './BarraFiltros';
import { AVISO_MUITAS_OPERACOES, LIMITE_OPERACOES, descricaoDoLote, operacoesEmSelecao, type AcaoEmSelecao } from './edicao';
import { aplicarLote } from '../estado/lotes';
import { linhaDoAlvo, lojaTabela, selecionadosVisiveis } from './lojaTabela';

const ESTADOS = Object.keys(ROTULO_ESTADO) as EstadoRevisao[];

function Painel({ aoFechar }: { aoFechar: () => void }) {
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const livro = useLoja(lojaTabela, (s) => s.codigos);
  const vista = useLoja(lojaTabela, (s) => s.vista);
  const selecionados = useLoja(lojaTabela, (s) => s.selecionados);
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const [estado, setEstado] = useState<EstadoRevisao>('analisar');
  const [codigo, setCodigo] = useState('');
  const [nota, setNota] = useState('');

  const opcoesCodigo = useMemo(() => [...livro.values()].filter((c) => c.ativo && c.id !== 'SEM').sort((a, b) => a.ordem - b.ordem), [livro]);
  const n = useMemo(() => vista.filter((a) => selecionados.has(chaveAlvo(a))).length, [vista, selecionados]);
  const idCodigo = codigo || opcoesCodigo[0]?.id || '';

  const aplicar = async (acao: AcaoEmSelecao, descricao: (alvos: Alvo[]) => string) => {
    const alvos = selecionadosVisiveis();
    const mapa = new Map(alvos.flatMap((a) => {
      const l = linhaDoAlvo(linhas, a);
      return l ? [[chaveAlvo(a), l] as const] : [];
    }));
    const operacoes = operacoesEmSelecao(alvos, acao, mapa);
    if (operacoes.length > LIMITE_OPERACOES) {
      mostrarAviso({ texto: AVISO_MUITAS_OPERACOES });
      return;
    }
    const ok = await aplicarLote(descricao(alvos), operacoes);
    if (ok) aoFechar();
  };

  const nomeCodigo = livro.get(idCodigo)?.nome ?? idCodigo;
  const semSelecao = n === 0;
  const plural = n === 1 ? 'comentário' : 'comentários';

  return (
    <>
      <div className="popover-cab">
        <strong>Ações nos selecionados</strong>
        <Info texto="Cada ação vale para todos os comentários marcados que aparecem na tabela agora (os marcados que estão escondidos por um filtro ficam de fora) e vira um passo só de desfazer." />
      </div>
      {semSelecao && <p className="suave">Marque comentários na caixa à esquerda de cada linha (Shift marca um intervalo) para usar as ações.</p>}
      <fieldset className="campo acao-grupo" disabled={semSelecao}>
        <legend>Mudar estado</legend>
        <div className="linha">
          <select aria-label="Novo estado" value={estado} onChange={(e) => setEstado(e.target.value as EstadoRevisao)}>
            {ESTADOS.map((v) => (
              <option key={v} value={v}>
                {ROTULO_ESTADO[v]}
              </option>
            ))}
          </select>
          <button type="button" className="botao botao-principal" onClick={() => void aplicar({ tipo: 'estado', valor: estado }, (alvos) => descricaoDoLote({ tipo: 'estado', valor: estado }, alvos))}>
            Mudar estado de {n} {plural}
          </button>
        </div>
      </fieldset>
      <fieldset className="campo acao-grupo" disabled={semSelecao || !admin}>
        <legend>Códigos</legend>
        {!admin && <p className="editor-aviso" role="note">{AVISO_MODO_ADMIN}</p>}
        <div className="linha">
          <select aria-label="Código" value={idCodigo} onChange={(e) => setCodigo(e.target.value)}>
            {opcoesCodigo.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="linha">
          <button type="button" className="botao" disabled={idCodigo === ''} onClick={() => void aplicar({ tipo: 'adicionarCodigo', codigo: idCodigo }, (alvos) => descricaoDoLote({ tipo: 'adicionarCodigo', nome: nomeCodigo }, alvos))}>
            Adicionar código
          </button>
          <button type="button" className="botao" disabled={idCodigo === ''} onClick={() => void aplicar({ tipo: 'removerCodigo', codigo: idCodigo }, (alvos) => descricaoDoLote({ tipo: 'removerCodigo', nome: nomeCodigo }, alvos))}>
            Remover código
          </button>
        </div>
      </fieldset>
      <fieldset className="campo acao-grupo" disabled={semSelecao}>
        <legend>Anotar</legend>
        <textarea aria-label="Texto da anotação" rows={2} maxLength={10_000} value={nota} onChange={(e) => setNota(e.target.value)} />
        <div className="linha">
          <button type="button" className="botao" disabled={nota.trim() === ''} onClick={() => void aplicar({ tipo: 'anotar', texto: nota.trim() }, (alvos) => descricaoDoLote({ tipo: 'anotar' }, alvos))}>
            Anotar em {n} {plural}
          </button>
        </div>
      </fieldset>
    </>
  );
}

/** "N selecionados (M visíveis)": os que estão escondidos por filtro continuam marcados, mas as ações não os alcançam. */
export function AcoesSelecionados() {
  const vista = useLoja(lojaTabela, (s) => s.vista);
  const selecionados = useLoja(lojaTabela, (s) => s.selecionados);
  const total = selecionados.size;
  const visiveis = useMemo(() => vista.reduce((n, a) => n + (selecionados.has(chaveAlvo(a)) ? 1 : 0), 0), [vista, selecionados]);
  const f = (x: number) => x.toLocaleString('pt-BR');
  const rotulo = `${f(total)} ${total === 1 ? 'selecionado' : 'selecionados'}${visiveis !== total ? ` (${f(visiveis)} ${visiveis === 1 ? 'visível' : 'visíveis'})` : ''}`;

  return (
    <>
      <Menu rotulo="Ações nos selecionados" testid="menu-acoes">
        {(fechar) => <Painel aoFechar={fechar} />}
      </Menu>
      <span className="suave" data-testid="contador-selecao">
        {rotulo}
      </span>
      <Info texto="Marque as linhas na caixa à esquerda: clique marca uma, Shift+clique marca um intervalo, Ctrl+clique alterna uma. A caixa do cabeçalho marca todas as linhas da tabela agora." />
    </>
  );
}
