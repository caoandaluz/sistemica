import { useEffect, useState } from 'react';
import { ROTULO_MOTIVO_BACKUP } from '../../compartilhado/rotulos';
import type { BackupInfo, PontoInfo } from '../../compartilhado/tipos';
import { DialogoConfirmar } from '../componentes/DialogoConfirmar';
import { Info } from '../componentes/Info';
import { lojaApp, lojaAtualizacao } from '../estado/app';
import { useLoja } from '../estado/loja';
import {
  carregarSalvamentos,
  exportarBackup,
  fazerBackupAgora,
  garantirSalvamentos,
  lojaSalvamentos,
  MENSAGEM_ADMIN_RESTAURAR_BACKUP,
  MENSAGEM_ADMIN_RESTAURAR_PONTO,
  MENSAGEM_SO_LEITURA,
  restaurarBackup,
  restaurarPonto,
} from '../estado/salvamentos';
import { dataHora, tamanho } from './formatos';

type Pedido = { tipo: 'ponto'; ponto: PontoInfo } | { tipo: 'backup'; backup: BackupInfo };

function ConfirmarRestauracao({ pedido, aoConfirmar, aoCancelar }: { pedido: Pedido; aoConfirmar: () => void; aoCancelar: () => void }) {
  if (pedido.tipo === 'ponto') {
    return (
      <DialogoConfirmar titulo={`Restaurar o ponto “${pedido.ponto.nome}”?`} confirmar="Restaurar" aoConfirmar={aoConfirmar} aoCancelar={aoCancelar}>
        <p>{`As mudanças feitas depois deste ponto serão revertidas. Antes, o programa cria o ponto 'antes de restaurar ${pedido.ponto.nome}'.`}</p>
      </DialogoConfirmar>
    );
  }
  return (
    <DialogoConfirmar titulo={`Restaurar o backup de ${dataHora(pedido.backup.criadoEm)}?`} confirmar="Restaurar" aoConfirmar={aoConfirmar} aoCancelar={aoCancelar}>
      <p>
        {"O banco atual será trocado por este backup: as mudanças feitas depois dele serão perdidas. O projeto fecha e reabre sozinho. Antes, o programa guarda uma cópia do banco de agora (motivo 'antes de restaurar'), que nunca é apagada."}
      </p>
    </DialogoConfirmar>
  );
}

function ListaPontos({ pontos, podeRestaurar, motivoDesligado, ocupado, aoRestaurar }: {
  pontos: PontoInfo[];
  podeRestaurar: boolean;
  motivoDesligado: string;
  ocupado: boolean;
  aoRestaurar: (p: PontoInfo) => void;
}) {
  if (pontos.length === 0) {
    return (
      <p className="suave" data-testid="pontos-vazio">
        Nenhum ponto de salvamento ainda. Use o botão Criar ponto de salvamento, no alto da tela.
      </p>
    );
  }
  return (
    <table className="tabela-salvamentos" data-testid="lista-pontos">
      <thead>
        <tr>
          <th scope="col">Nome</th>
          <th scope="col">Autor</th>
          <th scope="col">Data</th>
          <th scope="col">
            <span className="so-leitor-de-tela">Ações</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {pontos.map((p) => (
          <tr key={p.id} data-testid="ponto" data-ponto-id={p.id}>
            <td>
              {p.nome}
              {p.automatico && (
                <span className="selo selo-pequeno" data-testid="ponto-automatico">
                  automático
                </span>
              )}
            </td>
            <td>{p.autor}</td>
            <td>{dataHora(p.criadoEm)}</td>
            <td>
              <button
                type="button"
                className="botao"
                disabled={!podeRestaurar || ocupado}
                title={podeRestaurar ? `Restaurar o ponto ${p.nome}` : motivoDesligado}
                onClick={() => aoRestaurar(p)}
              >
                Restaurar
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ListaBackups({ backups, podeRestaurar, motivoDesligado, ocupado, aoRestaurar, aoExportar }: {
  backups: BackupInfo[];
  podeRestaurar: boolean;
  motivoDesligado: string;
  ocupado: boolean;
  aoRestaurar: (b: BackupInfo) => void;
  aoExportar: (b: BackupInfo) => void;
}) {
  if (backups.length === 0) {
    return (
      <p className="suave" data-testid="backups-vazio">
        Nenhum backup ainda. O programa faz um ao abrir o projeto e outro a cada 30 minutos de trabalho.
      </p>
    );
  }
  return (
    <table className="tabela-salvamentos" data-testid="lista-backups">
      <thead>
        <tr>
          <th scope="col">Data</th>
          <th scope="col">Motivo</th>
          <th scope="col">Tamanho</th>
          <th scope="col">Protegido</th>
          <th scope="col">
            <span className="so-leitor-de-tela">Ações</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {backups.map((b) => {
          // a cópia do banco danificado fica na lista, mas nunca é oferecida para restaurar nem para exportar
          const oferecivel = b.motivo !== 'danificado';
          return (
            <tr key={b.id} data-testid="backup" data-backup-id={b.id} data-motivo={b.motivo}>
              <td>{dataHora(b.criadoEm)}</td>
              <td>{ROTULO_MOTIVO_BACKUP[b.motivo]}</td>
              <td>{tamanho(b.bytes)}</td>
              <td>{b.protegido ? 'Sim' : 'Não'}</td>
              <td className="acoes-linha">
                {oferecivel && (
                  <>
                    <button type="button" className="botao" disabled={ocupado} onClick={() => aoExportar(b)}>
                      Exportar…
                    </button>
                    <button
                      type="button"
                      className="botao"
                      disabled={!podeRestaurar || ocupado}
                      title={podeRestaurar ? `Restaurar o backup de ${dataHora(b.criadoEm)}` : motivoDesligado}
                      onClick={() => aoRestaurar(b)}
                    >
                      Restaurar
                    </button>
                  </>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Seção "Salvamentos" da aba Histórico: pontos de salvamento e backups, com restaurar e exportar. */
export function Salvamentos() {
  const { pontos, backups, carregado, falhou, ocupado } = useLoja(lojaSalvamentos, (s) => s);
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const [pedido, setPedido] = useState<Pedido | null>(null);

  // a lista se lê ao abrir a aba e a cada "Atualizar"; depois de restaurar, a recarga geral e a restauração dividem uma leitura
  useEffect(() => {
    void carregarSalvamentos();
  }, [idProjeto]);
  useEffect(() => {
    void garantirSalvamentos();
  }, [versao]);

  const podeRestaurar = admin && !somenteLeitura;
  const motivoPonto = somenteLeitura ? MENSAGEM_SO_LEITURA : MENSAGEM_ADMIN_RESTAURAR_PONTO;
  const motivoBackup = somenteLeitura ? MENSAGEM_SO_LEITURA : MENSAGEM_ADMIN_RESTAURAR_BACKUP;

  const confirmar = () => {
    const p = pedido;
    setPedido(null);
    if (p?.tipo === 'ponto') void restaurarPonto(p.ponto);
    else if (p?.tipo === 'backup') void restaurarBackup(p.backup);
  };

  return (
    <section className="salvamentos" aria-labelledby="titulo-salvamentos" data-testid="salvamentos">
      <div className="linha">
        <h2 id="titulo-salvamentos">Salvamentos</h2>
        <Info texto="Pontos de salvamento são marcas que você cria no estado do projeto; backups são cópias inteiras do banco, feitas pelo programa. Restaurar um ponto ou um backup só é permitido no modo administrador (Configurações)." />
      </div>
      {!podeRestaurar && (
        <p className="suave" data-testid="salvamentos-aviso-restaurar">
          {somenteLeitura ? `${MENSAGEM_SO_LEITURA} Restaurar fica desligado.` : 'Para restaurar um ponto ou um backup, ligue o modo administrador em Configurações.'}
        </p>
      )}
      {falhou && (
        <p role="alert" data-testid="salvamentos-erro">
          Não foi possível ler os pontos e os backups. Tente de novo mais tarde.
        </p>
      )}
      {!carregado && !falhou && <p className="suave">Carregando…</p>}

      <div className="linha">
        <h3>Pontos de salvamento</h3>
        <Info texto="Um ponto guarda o estado do projeto naquele momento, com um nome. Restaurar um ponto reverte as mudanças feitas depois dele, num passo só; antes, o programa cria um ponto automático ‘antes de restaurar …’, para você poder voltar atrás." />
      </div>
      {carregado && <ListaPontos pontos={pontos} podeRestaurar={podeRestaurar} motivoDesligado={motivoPonto} ocupado={ocupado} aoRestaurar={(ponto) => setPedido({ tipo: 'ponto', ponto })} />}

      <div className="linha">
        <h3>Backups</h3>
        <Info texto="Cópias inteiras do banco do projeto, com a data, o motivo e o tamanho. Os protegidos nunca são apagados: os feitos em “Fazer backup agora” (manuais) e as cópias guardadas antes de restaurar ficam sempre; os automáticos mais antigos saem aos poucos. Exportar grava uma cópia onde você escolher; restaurar troca o banco atual pelo backup (o banco de agora é guardado antes)." />
        <button type="button" className="botao" disabled={somenteLeitura || ocupado} title={somenteLeitura ? MENSAGEM_SO_LEITURA : 'Faz um backup agora'} onClick={() => void fazerBackupAgora()}>
          Fazer backup agora
        </button>
      </div>
      {carregado && <ListaBackups backups={backups} podeRestaurar={podeRestaurar} motivoDesligado={motivoBackup} ocupado={ocupado} aoRestaurar={(backup) => setPedido({ tipo: 'backup', backup })} aoExportar={(b) => void exportarBackup(b)} />}

      {pedido && <ConfirmarRestauracao pedido={pedido} aoConfirmar={confirmar} aoCancelar={() => setPedido(null)} />}
    </section>
  );
}
