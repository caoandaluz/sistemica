import { contextBridge, ipcRenderer } from 'electron';
import type { ApiSistemica } from './api';

// Cada método só repassa a entrada ao canal de mesmo nome; validação, permissão e remetente são conferidos no principal.
const chamar =
  (canal: string) =>
  (entrada?: unknown): Promise<never> =>
    ipcRenderer.invoke(canal, entrada) as Promise<never>;

const antesDeFechar = new Set<() => Promise<void>>();

// o principal avisa que a janela vai fechar: roda as descargas registradas e responde (ele espera no máximo 3 s)
ipcRenderer.on('app.antesDeFechar', () => {
  void Promise.allSettled([...antesDeFechar].map((fn) => Promise.resolve().then(() => fn()))).then(() => ipcRenderer.invoke('app.prontoParaFechar'));
});

const api: ApiSistemica = {
  versao: chamar('app.versao'),
  provaBanco: chamar('prova.banco'),
  preferencias: { obter: chamar('preferencias.obter'), mudar: chamar('preferencias.mudar') },
  projeto: {
    abrirPacote: chamar('projeto.abrirPacote'),
    embutido: chamar('projeto.embutido'),
    listar: chamar('projeto.listar'),
    abrir: chamar('projeto.abrir'),
    mostrarPasta: chamar('projeto.mostrarPasta'),
  },
  tabela: { obter: chamar('tabela.obter'), linhas: chamar('tabela.linhas') },
  comentario: { obter: chamar('comentario.obter') },
  transcricao: { obter: chamar('transcricao.obter') },
  livro: { obter: chamar('livro.obter') },
  lote: { aplicar: chamar('lote.aplicar') },
  desfazer: () => ipcRenderer.invoke('desfazer') as Promise<never>,
  refazer: () => ipcRenderer.invoke('refazer') as Promise<never>,
  pilha: { obter: chamar('pilha.obter') },
  historico: { consultar: chamar('historico.consultar') },
  reconstruir: { conferir: chamar('reconstruir.conferir') },
  aoAntesDeFechar(fn) {
    if (typeof fn !== 'function') throw new TypeError('aoAntesDeFechar precisa de uma função');
    antesDeFechar.add(fn);
    return () => {
      antesDeFechar.delete(fn);
    };
  },
};

contextBridge.exposeInMainWorld('sistemica', api);
