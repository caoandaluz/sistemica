// Só para desenvolvimento e testes de unidade: nunca é o caminho de produção (ver api.ts).
import type { PilhaEstado, Preferencias } from '../compartilhado/tipos';
import type { ApiCasca, ProjetoInstalado, RespostaDesfazer } from './api';
import { CODIGOS_SIMULADOS, fichaSimulada, LINHAS_SIMULADAS } from './dados-simulados';

export function criarApiSimulada(): ApiCasca & { contadores: { desfazer: number; refazer: number } } {
  let prefs: Preferencias = {
    formato: 1,
    nome: '',
    modoAdministrador: false,
    tamanhoFonte: 'normal',
    tema: 'claro',
    ultimoProjeto: null,
    abertoEm: {},
    filtrosSalvos: {},
    pastaCopias: null,
  };
  const projetos: ProjetoInstalado[] = [{ idProjeto: 'teste', titulo: 'Projeto de teste', ultimaAbertura: null }];
  // `feitos` simula o que já foi aplicado: um passo para desfazer e outro depois de desfeito
  let feitos = 1;
  let desfeitos = 0;
  const contadores = { desfazer: 0, refazer: 0 };
  const pilha = (): PilhaEstado => ({
    desfazer: feitos > 0 ? `Mudar posição (passo ${feitos})` : null,
    refazer: desfeitos > 0 ? `Mudar posição (passo ${feitos + 1})` : null,
    ultimoLoteEm: feitos > 0 ? new Date().toISOString() : null,
  });
  return {
    contadores,
    preferencias: {
      obter: async () => prefs,
      mudar: async ({ chave, valor }) => {
        prefs = { ...prefs, [chave]: valor };
      },
    },
    projeto: {
      abrirPacote: async () => {
        if (!projetos.some((p) => p.idProjeto === 'pacote')) projetos.push({ idProjeto: 'pacote', titulo: 'Projeto do pacote', ultimaAbertura: null });
        return { idProjeto: 'pacote' };
      },
      listar: async () => [...projetos],
      abrir: async () => ({ somenteLeitura: false, videoDisponivel: { L: true, E: false } }),
    },
    tabela: { obter: async () => LINHAS_SIMULADAS.map((l) => ({ ...l })) },
    livro: { obter: async () => CODIGOS_SIMULADOS.map((c) => ({ ...c })) },
    comentario: { obter: async (alvo) => fichaSimulada(alvo.video, alvo.id) },
    pilha: { obter: async () => pilha() },
    desfazer: async (): Promise<RespostaDesfazer> => {
      contadores.desfazer++;
      if (feitos === 0) return { recusado: true, motivo: 'Nada para desfazer.', pilha: pilha() };
      feitos--;
      desfeitos++;
      return { lote: feitos + 1, resumo: 'Mudar posição', avisos: [], alvos: [{ video: 'E', id: 'C0474' }], pilha: pilha() };
    },
    refazer: async (): Promise<RespostaDesfazer> => {
      contadores.refazer++;
      if (desfeitos === 0) return { recusado: true, motivo: 'Nada para refazer.', pilha: pilha() };
      desfeitos--;
      feitos++;
      return { lote: feitos, resumo: 'Mudar posição', avisos: [], alvos: [{ video: 'E', id: 'C0474' }], pilha: pilha() };
    },
  };
}
