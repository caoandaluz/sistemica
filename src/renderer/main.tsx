import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { prepararApi } from './api';
import './estilo.css';

const raiz = document.getElementById('raiz');
if (raiz) {
  void prepararApi().then(() => {
    createRoot(raiz).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
}
