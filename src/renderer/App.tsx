import { useEffect, useState } from 'react';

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
    </main>
  );
}
