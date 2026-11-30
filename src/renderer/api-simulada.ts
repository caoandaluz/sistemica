// Só para desenvolvimento e testes de unidade: nunca é o caminho de produção (ver api.ts).
import type { BackupInfo, PilhaEstado, PontoInfo, Preferencias, RespostaAbrirProjeto } from '../compartilhado/tipos';
import type { ApiCasca, ProjetoInstalado, RespostaDesfazer } from './api';
import { CODIGOS_SIMULADOS, fichaSimulada, gruposSimulados, LINHAS_SIMULADAS } from './dados-simulados';

/** Backups da simulação (do mais recente ao mais antigo), com um `danificado` que nunca se oferece. */
function backupsIniciais(): BackupInfo[] {
  return [
    { id: '20261128-101500-e12-manual', criadoEm: '2026-11-28T13:15:00.000Z', evento: 12, motivo: 'manual', bytes: 3_400_000, protegido: false },
    { id: '20261128-090000-e8-abertura', criadoEm: '2026-11-28T12:00:00.000Z', evento: 8, motivo: 'abertura', bytes: 3_300_000, protegido: false },
    { id: '20261127-180000-e0-danificado', criadoEm: '2026-11-27T21:00:00.000Z', evento: 0, motivo: 'danificado', bytes: 1_000_000, protegido: true },
  ];
}

/**
 * Os projetos `danificado`, `ausente`, `cadeia`, `em-uso`, `sem-acesso`, `versao-nova` e `manifesto-invalido` abrem com o resultado que o nome diz
 * (contrato 1.8), para ver as mensagens do Início em desenvolvimento.
 */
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
  let backups = backupsIniciais();
  let pontos: PontoInfo[] = [];
  let proximoPonto = 1;
  const quebrados = new Set(['danificado', 'ausente', 'cadeia']);
  // `feitos` simula o que já foi aplicado: um passo para desfazer e outro depois de desfeito
  let feitos = 1;
  let desfeitos = 0;
  const contadores = { desfazer: 0, refazer: 0 };
  const pilha = (): PilhaEstado => ({
    desfazer: feitos > 0 ? `Mudar posição (passo ${feitos})` : null,
    refazer: desfeitos > 0 ? `Mudar posição (passo ${feitos + 1})` : null,
    ultimoLoteEm: feitos > 0 ? new Date().toISOString() : null,
  });
  const grupos = gruposSimulados();
  const membrosDe = (grupo: string) => LINHAS_SIMULADAS.filter((l) => l.grupos.includes(grupo)).map((l) => ({ video: l.video, id: l.id }));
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
      abrir: async ({ idProjeto }): Promise<RespostaAbrirProjeto> => {
        if (idProjeto === 'danificado') return { erro: 'banco-danificado', backups };
        if (idProjeto === 'ausente') return { erro: 'banco-ausente', backups };
        if (idProjeto === 'em-uso' || idProjeto === 'sem-acesso' || idProjeto === 'versao-nova' || idProjeto === 'manifesto-invalido') return { erro: idProjeto };
        if (idProjeto === 'cadeia') return { somenteLeitura: true, motivo: 'O registro de mudanças não confere.', videoDisponivel: { L: true, E: false }, backups };
        return { somenteLeitura: false, videoDisponivel: { L: true, E: false } };
      },
      restaurarGuiado: async ({ idProjeto, idBackup }) => {
        if (!quebrados.has(idProjeto)) return { erro: 'recusado', detalhe: 'Este projeto não está esperando uma restauração.' };
        if (!backups.some((b) => b.id === idBackup && b.motivo !== 'danificado')) return { erro: 'recusado', detalhe: 'Backup não encontrado.' };
        quebrados.delete(idProjeto);
        feitos = 0;
        desfeitos = 0;
        return { somenteLeitura: false, videoDisponivel: { L: true, E: false } };
      },
    },
    ponto: {
      criar: async ({ nome }) => {
        const limpo = nome.trim();
        if ([...limpo].length < 1 || [...limpo].length > 120) {
          return { recusado: true, motivo: 'O nome do ponto de salvamento precisa ter de 1 a 120 caracteres.', pilha: pilha() };
        }
        const id = proximoPonto++;
        pontos = [{ id, nome: limpo, evento: feitos, autor: prefs.nome || 'Pesquisador', criadoEm: new Date().toISOString(), automatico: false }, ...pontos];
        return { id };
      },
      listar: async () => pontos.map((p) => ({ ...p })),
      restaurar: async ({ id }) => {
        const p = pontos.find((x) => x.id === id);
        if (!p) return { recusado: true, motivo: 'Ponto de salvamento não encontrado.', pilha: pilha() };
        if (!prefs.modoAdministrador) return { recusado: true, motivo: 'Ligue o modo administrador em Configurações para restaurar um ponto de salvamento.', pilha: pilha() };
        pontos = [{ id: proximoPonto++, nome: `antes de restaurar ${p.nome}`, evento: feitos, autor: prefs.nome || 'Pesquisador', criadoEm: new Date().toISOString(), automatico: true }, ...pontos];
        feitos = 0;
        desfeitos = 0;
        return { lote: 99, avisos: [], alvos: [{ video: 'E', id: 'C0474' }], pilha: pilha(), mudou: [] };
      },
    },
    backup: {
      criar: async () => {
        const n = backups.filter((b) => b.motivo === 'manual').length + 1;
        const info: BackupInfo = { id: `20261128-12000${n}-e${feitos}-manual`, criadoEm: new Date().toISOString(), evento: feitos, motivo: 'manual', bytes: 3_500_000, protegido: false };
        backups = [info, ...backups];
        return { ok: true as const, id: info.id };
      },
      listar: async () => backups.map((b) => ({ ...b })),
      restaurar: async ({ id }) => {
        if (!prefs.modoAdministrador) return { recusado: true, motivo: 'Ligue o modo administrador em Configurações para restaurar um backup.', pilha: pilha() };
        if (!backups.some((b) => b.id === id && b.motivo !== 'danificado')) return { recusado: true, motivo: 'Backup não encontrado.', pilha: pilha() };
        feitos = 0;
        desfeitos = 0;
        return { somenteLeitura: false, videoDisponivel: { L: true, E: false } };
      },
      exportar: async ({ id }) => (backups.some((b) => b.id === id && b.motivo !== 'danificado') ? { ok: true as const } : { erro: 'Backup não encontrado.' }),
      escolherPasta: async () => {
        prefs = { ...prefs, pastaCopias: 'C:\Cópias de teste' };
        return { pasta: 'C:\Cópias de teste' };
      },
      aoAvisar: () => () => undefined,
    },
    // análise (Etapa 3): sem esquema ativo nem atores; nada se grava nem se exporta na simulação
    esquema: {
      listar: async () => [],
      salvar: async () => ({ recusado: true, motivo: 'A simulação não grava esquemas.', pilha: pilha() }),
      apagar: async () => ({ recusado: true, motivo: 'A simulação não grava esquemas.', pilha: pilha() }),
      ativo: async () => null,
      ativar: async () => ({ recusado: true, motivo: 'A simulação não aplica esquemas.', pilha: pilha() }),
    },
    atores: {
      listar: async () => [],
      classificar: async () => ({ recusado: true, motivo: 'A simulação não classifica atores.', pilha: pilha() }),
    },
    historico: { consultar: async () => [] },
    exportar: { tabela: async () => ({ erro: 'cancelado' }), grafico: async () => ({ erro: 'cancelado' }) },
    tabela: { obter: async () => LINHAS_SIMULADAS.map((l) => ({ ...l })) },
    livro: { obter: async () => CODIGOS_SIMULADOS.map((c) => ({ ...c })) },
    comentario: { obter: async (alvo) => fichaSimulada(alvo.video, alvo.id) },
    verificar: {
      grupos: async () => grupos.map((g) => ({ ...g })),
      membros: async ({ grupo }) => membrosDe(grupo),
      responder: async ({ grupo, resposta }) => {
        const g = grupos.find((x) => x.id === grupo);
        if (!g?.temResposta) return { recusado: true, motivo: 'Este grupo não tem resposta em bloco.', pilha: pilha() };
        if (!g.conferido) return { recusado: true, motivo: 'Este grupo aguarda a conferência do pesquisador.', pilha: pilha() };
        if (g.respostaAtual === resposta) return { lote: 0, avisos: ['O grupo já estava com essa resposta.'], alvos: [], pilha: pilha(), mudou: [] };
        g.respostaAtual = resposta;
        feitos++;
        return { lote: feitos, avisos: [], alvos: membrosDe(grupo), pilha: pilha(), mudou: [] };
      },
    },
    revisao: { revisadosHoje: async () => 0 },
    pilha: { obter: async () => pilha() },
    desfazer: async (): Promise<RespostaDesfazer> => {
      contadores.desfazer++;
      if (feitos === 0) return { recusado: true, motivo: 'Nada para desfazer.', pilha: pilha() };
      feitos--;
      desfeitos++;
      return { lote: feitos + 1, resumo: 'Mudar posição', avisos: [], alvos: [{ video: 'E', id: 'C0474' }], pilha: pilha(), mudou: [] };
    },
    refazer: async (): Promise<RespostaDesfazer> => {
      contadores.refazer++;
      if (desfeitos === 0) return { recusado: true, motivo: 'Nada para refazer.', pilha: pilha() };
      desfeitos--;
      feitos++;
      return { lote: feitos, resumo: 'Mudar posição', avisos: [], alvos: [{ video: 'E', id: 'C0474' }], pilha: pilha(), mudou: [] };
    },
  };
}
