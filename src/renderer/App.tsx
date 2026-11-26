import { useEffect, useState } from 'react';

// modo de prova (Etapa 0): ?video=<id> mostra o vídeo registrado pelo principal, sempre sem som
const idVideo = new URLSearchParams(location.search).get('video');
const videoProva = idVideo && /^[A-Za-z0-9_-]{1,32}$/.test(idVideo) ? idVideo : null;

export function App() {
  const [versao, setVersao] = useState('');
  useEffect(() => {
    void window.sistemica.versao().then(setVersao);
  }, []);
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>Sistemica</h1>
      <p>
        Versão <span data-testid="versao">{versao}</span>
      </p>
      {videoProva && (
        <video data-testid="video" src={`sistemica://midia/video/${videoProva}`} muted controls preload="auto" width={640} />
      )}
    </main>
  );
}
