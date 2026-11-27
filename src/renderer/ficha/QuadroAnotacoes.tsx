import { useEffect, useState } from 'react';
import { ROTULO_ESTADO } from '../../compartilhado/rotulos';
import type { Alvo, Ficha } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { anotacoes, aplicarLote } from './acoes';

function dataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

type Props = { ficha: Ficha; alvo: Alvo; somenteLeitura: boolean };

/** Anotações do comentário: lista (editar e remover), caixa para uma nova (grava sozinha), nota e dúvida do codificador. */
export function QuadroAnotacoes({ ficha, alvo, somenteLeitura }: Props) {
  const [novo, setNovo] = useState('');
  const [editando, setEditando] = useState<number | null>(null);
  const [textoEdicao, setTextoEdicao] = useState('');
  const [, redesenhar] = useState(0);

  useEffect(() => anotacoes.assinar(() => redesenhar((n) => n + 1)), []);

  // ao sair da ficha, a anotação em digitação é gravada e a caixa solta
  useEffect(
    () => () => {
      void anotacoes.gravarAgora(alvo, null).then(() => anotacoes.esquecer(alvo));
    },
    [alvo],
  );

  const daCaixa = novo !== '' ? anotacoes.idCriada(alvo) : null; // a anotação que a caixa está editando aparece na caixa, não na lista
  const lista = ficha.anotacoes.filter((a) => a.anotacaoId !== daCaixa);

  const digitarNovo = (texto: string) => {
    setNovo(texto);
    anotacoes.agendar(alvo, null, texto);
  };
  const sairDaCaixa = async () => {
    await anotacoes.gravarAgora(alvo, null);
    anotacoes.esquecer(alvo);
    setNovo('');
  };

  const comecarEdicao = (id: number, texto: string) => {
    setEditando(id);
    setTextoEdicao(texto);
  };
  const digitarEdicao = (id: number, texto: string) => {
    setTextoEdicao(texto);
    anotacoes.agendar(alvo, id, texto);
  };
  const terminarEdicao = async (id: number) => {
    await anotacoes.gravarAgora(alvo, id);
    setEditando(null);
  };
  const remover = (id: number) => void aplicarLote('Remover anotação', [{ tipo: 'anotacao.remover', alvo, anotacaoId: id }]);

  const { notaCodificador } = ficha.detalhe;
  const { duvida, estado } = ficha.linha;

  return (
    <section className="quadro quadro-anotacoes" aria-labelledby="ficha-titulo-anotacoes" data-testid="quadro-anotacoes">
      <header className="quadro-cab">
        <h2 id="ficha-titulo-anotacoes">Anotações</h2>
        <Info texto="Suas anotações sobre este comentário. A anotação é gravada sozinha quando você sai do campo, troca de comentário ou fecha o programa; cada gravação é um passo de desfazer." />
      </header>
      {lista.length > 0 && (
        <ul className="lista-anotacoes" data-testid="lista-anotacoes">
          {lista.map((a) => (
            <li key={a.anotacaoId} className="anotacao" data-testid="anotacao">
              <div className="anotacao-cab suave">
                {a.autor} · {dataHora(a.criadaEm)}
              </div>
              {editando === a.anotacaoId ? (
                <>
                  <textarea
                    className="anotacao-campo"
                    aria-label="Editar anotação"
                    value={textoEdicao}
                    onChange={(e) => digitarEdicao(a.anotacaoId, e.target.value)}
                    onBlur={() => void anotacoes.gravarAgora(alvo, a.anotacaoId)}
                    rows={3}
                    autoFocus
                  />
                  <button type="button" className="botao botao-leve" onClick={() => void terminarEdicao(a.anotacaoId)}>
                    Pronto
                  </button>
                </>
              ) : (
                <>
                  <p className="anotacao-texto">{a.texto}</p>
                  <div className="anotacao-acoes">
                    <button type="button" className="botao botao-leve" disabled={somenteLeitura} onClick={() => comecarEdicao(a.anotacaoId, a.texto)}>
                      Editar
                    </button>
                    <button type="button" className="botao botao-leve" disabled={somenteLeitura} onClick={() => remover(a.anotacaoId)}>
                      Remover
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <textarea
        className="anotacao-campo anotacao-nova"
        aria-label="Nova anotação"
        placeholder="Escreva uma anotação sobre este comentário…"
        value={novo}
        disabled={somenteLeitura}
        onChange={(e) => digitarNovo(e.target.value)}
        onBlur={() => void sairDaCaixa()}
        rows={3}
      />
      {notaCodificador !== '' && (
        <p className="nota-codificador" data-testid="nota-codificador">
          <strong>Codificador:</strong> {notaCodificador}
        </p>
      )}
      {duvida !== '' && (
        <p className="nota-codificador" data-testid="duvida-codificador">
          <strong>Dúvida:</strong> {duvida}
        </p>
      )}
      <p className="estado-linha">
        <strong>Estado:</strong> <span className={`pill pill-estado-${estado}`}>{ROTULO_ESTADO[estado]}</span>
      </p>
    </section>
  );
}
