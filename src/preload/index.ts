import { contextBridge, ipcRenderer } from 'electron';
import type { ApiSistemica, ProvaBanco } from './api';

const api: ApiSistemica = {
  versao: () => ipcRenderer.invoke('app.versao') as Promise<string>,
  provaBanco: () => ipcRenderer.invoke('prova.banco') as Promise<ProvaBanco>,
};

contextBridge.exposeInMainWorld('sistemica', api);
