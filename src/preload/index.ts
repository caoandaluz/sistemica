import { contextBridge, ipcRenderer } from 'electron';
import type { ApiSistemica } from './api';

const api: ApiSistemica = {
  versao: () => ipcRenderer.invoke('app.versao') as Promise<string>,
};

contextBridge.exposeInMainWorld('sistemica', api);
