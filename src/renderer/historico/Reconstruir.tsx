import { useState } from 'react';
import { DialogoConfirmar } from '../componentes/DialogoConfirmar';
import { Info } from '../componentes/Info';
import { lojaApp } from '../estado/app';
import { cancelarTarefa, lojaTarefa } from '../estado/historicoTarefa';
import { useLoja } from '../estado/loja';
import { conferenciaDesatualizada, conferirComAOrigem, lojaReconstruir, ROTULO_CONFERIR, substituirPeloReconstruido } from '../estado/reconstruir';
import { lojaSalvamentos, MENSAGEM_SO_LEITURA } from '../estado/salvamentos';
import './historico.css';

const TEXTO_RECONSTRUIR =
  'Refaz o banco do zero a partir da origem do projeto e de todos os eventos do registro, e compara com o banco de agora. Se for igual, está tudo certo. Se houver diferença, a lista mostra onde (o texto dos comentários nunca aparece; só o lugar da diferença e valores curtos e codificados, como o estado). Conferir não muda nada. Substituir pelo reconstruído só aparece quando a conferência foi completa e o modo administrador está ligado: o banco de agora vira um backup protegido e o projeto reabre com o reconstruído.';

export const MENSAGEM_ADMIN_SUBSTITUIR = 'Ligue o modo administrador em Configurações para substituir pela reconstrução.';

/** Seção "Reconstruir" da aba Histórico: conferir com a origem e, com diferença e modo administrador, substituir. */
export function Reconstruir() {
  const estado = useLoja(lojaReconstruir, (s) => s);
  const { fase, resposta, erro } = estado;
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const ativa = useLoja(lojaTarefa, (s) => s.ativa);
  const salvando = useLoja(lojaSalvamentos, (s) => s.ocupado);
  const ocupado = ativa !== null || salvando;
  const [confirmando, setConfirmando] = useState(false);

  const conferindo = fase === 'conferindo';
  const desatualizada = conferenciaDesatualizada(estado, pilha);
  const id = resposta?.idConferencia;
  const podeSubstituir = id !== undefined && admin && !somenteLeitura && !desatualizada;

  const substituir = () => {
    setConfirmando(false);
    if (!podeSubstituir) return; // a conferência pode ter ficado velha com o diálogo aberto
    void substituirPeloReconstruido();
  };

  return (
    <section className="reconstruir" aria-labelledby="titulo-reconstruir" data-testid="reconstruir">
      <div className="linha">
        <h2 id="titulo-reconstruir">Reconstruir</h2>
        <Info texto={TEXTO_RECONSTRUIR} />
      </div>
      <div className="linha reconstruir-acoes">
        <button type="button" className="botao" disabled={ocupado} onClick={() => void conferirComAOrigem()}>
          Conferir com a origem
        </button>
        {conferindo && ativa?.rotulo === ROTULO_CONFERIR && (
          <span role="status" className="suave" data-testid="progresso-conferir">
            {ativa.id === null ? `${ativa.rotulo}: aguardando o início…` : ativa.total === null ? `${ativa.rotulo}…` : `${ativa.rotulo}: ${ativa.feito} de ${ativa.total}`}
            <button type="button" className="botao botao-leve" disabled={ativa.id === null} onClick={() => void cancelarTarefa()}>
              Cancelar
            </button>
          </span>
        )}
      </div>

      {fase === 'cancelada' && (
        <p className="suave" role="status" data-testid="conferencia-cancelada">
          Conferência cancelada. Nada foi mudado.
        </p>
      )}
      {fase === 'falhou' && (
        <p role="alert" data-testid="conferencia-erro">
          {erro}
        </p>
      )}

      {fase === 'pronta' && resposta?.igual && (
        <p role="status" data-testid="conferencia-igual">
          Está igual: o banco de agora é o mesmo que a origem e os eventos reconstroem.
        </p>
      )}

      {fase === 'pronta' && resposta && !resposta.igual && (
        <div data-testid="conferencia-diferente">
          <p role="status">
            {resposta.truncado === true
              ? `O banco de agora difere do reconstruído em mais de ${resposta.diferencas.length} pontos.`
              : resposta.diferencas.length === 1
                ? 'O banco de agora difere do reconstruído em 1 ponto.'
                : `O banco de agora difere do reconstruído em ${resposta.diferencas.length} pontos.`}
          </p>
          {resposta.truncado === true && (
            <p className="suave" data-testid="conferencia-truncada">
              A lista para nas 50 primeiras diferenças; há mais do que isto.
            </p>
          )}
          <ul className="diferencas" tabIndex={0} aria-label="Diferenças encontradas" data-testid="diferencas">
            {resposta.diferencas.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
          {id === undefined && (
            <p className="suave" data-testid="sem-substituir">
              Esta conferência não permite substituir o banco (a primeira linha da lista explica o motivo, quando há um). Nada foi mudado.
            </p>
          )}
          {id !== undefined && desatualizada && (
            <p className="suave" role="status" data-testid="conferencia-velha">
              O projeto mudou depois desta conferência. Confira de novo antes de substituir.
            </p>
          )}
          {id !== undefined && !desatualizada && !podeSubstituir && (
            <p className="suave" data-testid="substituir-desligado">
              {somenteLeitura ? `${MENSAGEM_SO_LEITURA} Substituir fica desligado.` : MENSAGEM_ADMIN_SUBSTITUIR}
            </p>
          )}
          {podeSubstituir && (
            <div className="linha">
              <button type="button" className="botao botao-principal" disabled={ocupado} onClick={() => setConfirmando(true)}>
                Substituir pelo reconstruído
              </button>
              <Info texto="Troca o banco de agora pelo reconstruído. O banco de agora fica guardado como backup protegido (Reconstrução e Antes de restaurar). O projeto fecha e reabre sozinho, e o Ctrl+Z recomeça vazio." />
            </div>
          )}
        </div>
      )}

      {confirmando && (
        <DialogoConfirmar titulo="Substituir o banco pelo reconstruído?" confirmar="Substituir" aoConfirmar={substituir} aoCancelar={() => setConfirmando(false)}>
          <p>
            O banco de agora será trocado pelo que a origem e os eventos reconstroem: as diferenças da lista somem. O programa guarda o banco de agora como backup protegido
            (motivos Reconstrução e Antes de restaurar), fecha e reabre o projeto, e o que dava para desfazer com Ctrl+Z deixa de dar.
          </p>
        </DialogoConfirmar>
      )}
    </section>
  );
}
