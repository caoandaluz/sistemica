import { useEffect } from 'react';
import { Aviso } from './componentes/Aviso';
import { Versao } from './componentes/Versao';
import { Casca } from './casca/Casca';
import { registrarDescargaAoFechar } from './casca/descargaAoFechar';
import { lojaApp } from './estado/app';
import { inscreverAvisosDeBackup } from './estado/salvamentos';
import { useLoja } from './estado/loja';
import { Inicio } from './telas/Inicio';

// modo de prova (Etapa 0): ?video=<id> mostra o vídeo registrado pelo principal, sempre sem som
const idVideo = new URLSearchParams(location.search).get('video');
const videoProva = idVideo && /^[A-Za-z0-9_-]{1,32}$/.test(idVideo) ? idVideo : null;

function Prova({ id }: { id: string }) {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>Sistemica</h1>
      <p>
        Versão <Versao />
      </p>
      <video data-testid="video" src={`sistemica://midia/video/${id}`} muted controls preload="auto" width={640} />
    </main>
  );
}

/** Tamanho da fonte e tema por classes no `body`. */
function useAparencia() {
  const tema = useLoja(lojaApp, (s) => s.preferencias?.tema ?? 'claro');
  const fonte = useLoja(lojaApp, (s) => s.preferencias?.tamanhoFonte ?? 'normal');
  useEffect(() => {
    document.body.classList.toggle('tema-escuro', tema === 'escuro');
    document.body.classList.toggle('tema-claro', tema !== 'escuro');
    document.body.classList.toggle('fonte-grande', fonte === 'grande');
  }, [tema, fonte]);
}

export function App() {
  if (videoProva) return <Prova id={videoProva} />;
  return <Aplicativo />;
}

function Aplicativo() {
  useAparencia();
  // uma descarga ao fechar para o app inteiro, desde a partida (não só depois de abrir uma ficha)
  useEffect(() => registrarDescargaAoFechar(), []);
  // avisos do principal sobre backups (espaço no disco, espelho): uma vez por motivo e sessão
  useEffect(() => inscreverAvisosDeBackup(), []);
  const aberto = useLoja(lojaApp, (s) => s.projeto !== null);
  // o aviso fica na raiz: aparece também no Início (ex.: falha ao gravar o nome na primeira vez)
  return (
    <>
      {aberto ? <Casca /> : <Inicio />}
      <Aviso />
    </>
  );
}
