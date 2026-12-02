import { contextBridge, ipcRenderer } from 'electron';
import type { Progresso } from '../compartilhado/tipos';
import type { ApiSistemica } from './api';

// Cada método só repassa a entrada ao canal de mesmo nome; validação, permissão e remetente são conferidos no principal.
const chamar =
  (canal: string) =>
  (entrada?: unknown): Promise<never> =>
    ipcRenderer.invoke(canal, entrada) as Promise<never>;

const antesDeFechar = new Set<() => Promise<void>>();
const avisosBackup = new Set<(msg: string) => void>();
const ouvintesProgresso = new Set<(p: Progresso) => void>();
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

// progresso dos trabalhos fora da janela (contrato 4, v1.9): só repassa o que tem a forma de `Progresso`
ipcRenderer.on('tarefa.progresso', (_e, p: unknown) => {
  const x = p as Partial<Progresso> | null;
  if (!x || typeof x.id !== 'string' || typeof x.rotulo !== 'string' || typeof x.feito !== 'number' || !(typeof x.total === 'number' || x.total === null)) return;
  const copia: Progresso = { id: x.id, rotulo: x.rotulo, feito: x.feito, total: x.total };
  for (const fn of ouvintesProgresso) {
    try {
      fn({ ...copia });
    } catch {
      /* um ouvinte com defeito não impede os outros */
    }
  }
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
    exportarPacote: chamar('projeto.exportarPacote'),
    tamanhoPacote: () => ipcRenderer.invoke('projeto.tamanhoPacote') as Promise<never>,
  },
  tabela: { obter: chamar('tabela.obter'), linhas: chamar('tabela.linhas') },
  comentario: { obter: chamar('comentario.obter') },
  transcricao: { obter: chamar('transcricao.obter') },
  livro: {
    obter: chamar('livro.obter'),
    regras: () => ipcRenderer.invoke('livro.regras') as Promise<never>,
    exemplos: chamar('livro.exemplos'),
  },
  lote: { aplicar: chamar('lote.aplicar') },
  desfazer: () => ipcRenderer.invoke('desfazer') as Promise<never>,
  refazer: () => ipcRenderer.invoke('refazer') as Promise<never>,
  pilha: { obter: chamar('pilha.obter') },
  historico: {
    consultar: chamar('historico.consultar'),
    buscar: chamar('historico.buscar'),
    eventos: chamar('historico.eventos'),
    autores: () => ipcRenderer.invoke('historico.autores') as Promise<never>,
    exportar: chamar('historico.exportar'),
  },
  reconstruir: { conferir: chamar('reconstruir.conferir'), substituir: chamar('reconstruir.substituir') },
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
  exportar: {
    tabela: chamar('exportar.tabela'),
    grafico: chamar('exportar.grafico'),
    planilha: chamar('exportar.planilha'),
    qdpx: chamar('exportar.qdpx'),
    escolherPasta: chamar('exportar.escolherPasta'),
  },
  diagnostico: { exportar: () => ipcRenderer.invoke('diagnostico.exportar') as Promise<never> },
  importar: {
    analisar: chamar('importar.analisar'),
    aplicar: chamar('importar.aplicar'),
    descartar: chamar('importar.descartar'),
  },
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
  tarefa: {
    cancelar: chamar('tarefa.cancelar'),
    aoProgresso(fn) {
      if (typeof fn !== 'function') throw new TypeError('aoProgresso precisa de uma função');
      ouvintesProgresso.add(fn);
      return () => {
        ouvintesProgresso.delete(fn);
      };
    },
  },
  // o canal só existe no principal com SISTEMICA_TESTE=1, fora do instalador (contrato 4.1); sem ele, a promessa rejeita
  teste: { trabalhoLento: chamar('teste.trabalhoLento') },
  aoAntesDeFechar(fn) {
    if (typeof fn !== 'function') throw new TypeError('aoAntesDeFechar precisa de uma função');
    antesDeFechar.add(fn);
    return () => {
      antesDeFechar.delete(fn);
    };
  },
};

contextBridge.exposeInMainWorld('sistemica', api);
