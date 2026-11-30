import { contextBridge, ipcRenderer } from 'electron';
import type { ApiSistemica } from './api';

// Cada método só repassa a entrada ao canal de mesmo nome; validação, permissão e remetente são conferidos no principal.
const chamar =
  (canal: string) =>
  (entrada?: unknown): Promise<never> =>
    ipcRenderer.invoke(canal, entrada) as Promise<never>;

const antesDeFechar = new Set<() => Promise<void>>();
const avisosBackup = new Set<(msg: string) => void>();
// avisos que chegam antes de a interface se inscrever (o backup de abertura falha logo ao abrir) esperam aqui
const avisosPendentes: string[] = [];

ipcRenderer.on('backup.aviso', (_e, msg: unknown) => {
  if (typeof msg !== 'string') return;
  if (avisosBackup.size === 0) {
    if (avisosPendentes.length < 20) avisosPendentes.push(msg);
    return;
  }
  for (const fn of avisosBackup) fn(msg);
});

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
    restaurarGuiado: chamar('projeto.restaurarGuiado'),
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
  verificar: {
    grupos: () => ipcRenderer.invoke('verificar.grupos') as Promise<never>,
    membros: chamar('verificar.membros'),
    responder: chamar('verificar.responder'),
  },
  revisao: { revisadosHoje: () => ipcRenderer.invoke('revisao.revisadosHoje') as Promise<never> },
  ponto: {
    criar: chamar('ponto.criar'),
    listar: () => ipcRenderer.invoke('ponto.listar') as Promise<never>,
    restaurar: chamar('ponto.restaurar'),
  },
  esquema: {
    listar: () => ipcRenderer.invoke('esquema.listar') as Promise<never>,
    salvar: chamar('esquema.salvar'),
    apagar: chamar('esquema.apagar'),
    ativo: () => ipcRenderer.invoke('esquema.ativo') as Promise<never>,
    ativar: chamar('esquema.ativar'),
  },
  atores: {
    listar: () => ipcRenderer.invoke('atores.listar') as Promise<never>,
    classificar: chamar('atores.classificar'),
  },
  exportar: { tabela: chamar('exportar.tabela'), grafico: chamar('exportar.grafico') },
  backup: {
    criar: () => ipcRenderer.invoke('backup.criar') as Promise<never>,
    listar: () => ipcRenderer.invoke('backup.listar') as Promise<never>,
    restaurar: chamar('backup.restaurar'),
    exportar: chamar('backup.exportar'),
    escolherPasta: () => ipcRenderer.invoke('backup.escolherPasta') as Promise<never>,
    aoAvisar(fn) {
      if (typeof fn !== 'function') throw new TypeError('aoAvisar precisa de uma função');
      avisosBackup.add(fn);
      for (const msg of avisosPendentes.splice(0)) fn(msg);
      return () => {
        avisosBackup.delete(fn);
      };
    },
  },
  aoAntesDeFechar(fn) {
    if (typeof fn !== 'function') throw new TypeError('aoAntesDeFechar precisa de uma função');
    antesDeFechar.add(fn);
    return () => {
      antesDeFechar.delete(fn);
    };
  },
};

contextBridge.exposeInMainWorld('sistemica', api);
