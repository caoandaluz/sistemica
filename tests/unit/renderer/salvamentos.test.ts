import { beforeEach, describe, expect, it } from 'vitest';
import { ROTULO_MOTIVO_BACKUP } from '../../../src/compartilhado/rotulos';
import type { BackupInfo, PontoInfo } from '../../../src/compartilhado/tipos';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import {
  abrirProjetoDetalhado,
  atualizar,
  acompanhar,
  lojaApp,
  lojaAtualizacao,
  mostrarAviso,
  restaurarGuiado,
} from '../../../src/renderer/estado/app';
import {
  carregarSalvamentos,
  criarPonto,
  exportarBackup,
  fazerBackupAgora,
  garantirSalvamentos,
  inscreverAvisosDeBackup,
  lojaSalvamentos,
  restaurarBackup,
  restaurarPonto,
  tamanhoDoNome,
} from '../../../src/renderer/estado/salvamentos';
import { dataHora, tamanho } from '../../../src/renderer/historico/formatos';
import { lojaRevisao } from '../../../src/renderer/revisao/lojaRevisao';

const ABERTO = { idProjeto: 'teste', somenteLeitura: false, videoDisponivel: { L: true, E: false } } as const;
const PONTO: PontoInfo = { id: 1, nome: 'Antes da revisão', evento: 3, autor: 'Ana', criadoEm: '2026-11-28T12:00:00.000Z', automatico: false };
const BACKUP: BackupInfo = { id: '20261128-101500-e12-manual', criadoEm: '2026-11-28T13:15:00.000Z', evento: 12, motivo: 'manual', bytes: 3_400_000, protegido: false };

function preparar() {
  const a = criarApiSimulada();
  definirApi(a);
  mostrarAviso(null);
  lojaApp.definir({ projeto: { ...ABERTO }, mensagemInicio: null });
  lojaSalvamentos.definir({ pontos: [], backups: [], carregado: false, falhou: false, ocupado: false });
  return a;
}

describe('restaurar ponto', () => {
  beforeEach(() => void preparar());

  it('descarrega o que está em andamento antes de chamar o canal, e só então chama', async () => {
    const a = preparar();
    const ordem: string[] = [];
    let soltar: () => void = () => undefined;
    acompanhar(new Promise<void>((r) => (soltar = r))).then(() => ordem.push('lote terminou'));
    const original = a.ponto!.restaurar;
    a.ponto!.restaurar = async (p) => {
      ordem.push('restaurar chamado');
      return original(p);
    };
    const feito = restaurarPonto(PONTO);
    await new Promise((r) => setTimeout(r, 60));
    expect(ordem).toEqual([]); // a gravação pendente ainda não terminou: nada foi chamado
    soltar();
    await feito;
    expect(ordem).toEqual(['lote terminou', 'restaurar chamado']);
  });

  it('recarrega tudo: pilha, Tabela e Ficha (versão de "Atualizar") e os grupos de Verificar', async () => {
    const a = preparar();
    let gruposLidos = 0;
    const grupos = a.verificar!.grupos;
    a.verificar!.grupos = async () => {
      gruposLidos++;
      return grupos();
    };
    let pilhaLida = 0;
    const obter = a.pilha.obter;
    a.pilha.obter = async () => {
      pilhaLida++;
      return obter();
    };
    lojaRevisao.definir({ gruposCarregados: true });
    const antes = lojaAtualizacao.obter().versao;
    await a.ponto!.criar({ nome: 'Antes da revisão' });
    const criado = ((await a.ponto!.listar()) as PontoInfo[])[0]!;
    const ponto = { ...PONTO, id: criado.id };
    // sem o modo administrador o principal recusa: nada é recarregado
    expect(await restaurarPonto(ponto)).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toContain('modo administrador');
    expect(lojaAtualizacao.obter().versao).toBe(antes);
    await a.preferencias.mudar({ chave: 'modoAdministrador', valor: true });
    expect(await restaurarPonto(ponto)).toBe(true);
    expect(lojaAtualizacao.obter().versao).toBe(antes + 1);
    expect(gruposLidos).toBeGreaterThan(0);
    expect(pilhaLida).toBeGreaterThan(0);
    expect(lojaApp.obter().pilha.desfazer).toBeNull(); // a pilha zerou
    expect(lojaApp.obter().aviso?.texto).toBe('Ponto restaurado: Antes da revisão');
    expect(lojaSalvamentos.obter().pontos.some((p) => p.automatico)).toBe(true); // o ponto automático entra na lista
    lojaRevisao.definir({ gruposCarregados: false });
  });

  it('sem projeto aberto no principal: volta ao Início com a mensagem', async () => {
    const a = preparar();
    a.ponto!.restaurar = async () => ({ erro: 'sem-projeto' });
    expect(await restaurarPonto(PONTO)).toBe(false);
    expect(lojaApp.obter().projeto).toBeNull();
    expect(lojaApp.obter().mensagemInicio).toContain('Nenhum projeto aberto');
  });

  it('libera a trava e não deixa a tela ocupada quando o canal falha', async () => {
    const a = preparar();
    a.ponto!.restaurar = async () => {
      throw new Error('ipc');
    };
    expect(await restaurarPonto(PONTO)).toBe(false);
    expect(lojaSalvamentos.obter().ocupado).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('Não foi possível restaurar o ponto. Tente de novo.');
    // a trava soltou: outra ação grava logo
    a.ponto!.restaurar = async () => ({ recusado: true, motivo: 'x', pilha: { desfazer: null, refazer: null, ultimoLoteEm: null } });
    await restaurarPonto(PONTO);
    expect(lojaApp.obter().aviso?.texto).toBe('x');
  });
});

describe('restaurar backup', () => {
  beforeEach(() => void preparar());

  it('depois de restaurar o projeto reaberto vale (leitura incluída) e tudo é recarregado', async () => {
    const a = preparar();
    a.backup!.restaurar = async () => ({ somenteLeitura: true, motivo: 'O registro de mudanças não confere.', videoDisponivel: { L: true, E: true } });
    const antes = lojaAtualizacao.obter().versao;
    expect(await restaurarBackup(BACKUP)).toBe(true);
    const p = lojaApp.obter().projeto;
    expect(p).toMatchObject({ idProjeto: 'teste', somenteLeitura: true, motivo: 'O registro de mudanças não confere.', videoDisponivel: { L: true, E: true } });
    expect(lojaAtualizacao.obter().versao).toBe(antes + 1);
    expect(lojaApp.obter().aviso?.texto).toBe('Backup restaurado.');
  });

  it('reabertura que falha: o projeto não está mais aberto, então volta ao Início com a mensagem', async () => {
    const a = preparar();
    a.backup!.restaurar = async () => ({ erro: 'banco-danificado', backups: [] });
    expect(await restaurarBackup(BACKUP)).toBe(false);
    expect(lojaApp.obter().projeto).toBeNull();
    expect(lojaApp.obter().mensagemInicio).toContain('danificado');
  });

  it('recusa depois de fechar: a casca segue o que a reabertura disse (só leitura) e mostra o motivo', async () => {
    const a = preparar();
    a.backup!.restaurar = async () => ({
      recusado: true, motivo: 'O projeto está aberto em outro computador.', pilha: { desfazer: null, refazer: null, ultimoLoteEm: null },
      reaberto: { somenteLeitura: true, motivo: 'Aberto só para leitura: outro computador está com ele.', videoDisponivel: { L: true, E: true } },
    });
    expect(await restaurarBackup(BACKUP)).toBe(false);
    expect(lojaApp.obter().projeto).toMatchObject({
      idProjeto: 'teste', somenteLeitura: true, motivo: 'Aberto só para leitura: outro computador está com ele.', videoDisponivel: { L: true, E: true },
    });
    expect(lojaApp.obter().aviso?.texto).toBe('O projeto está aberto em outro computador.');
  });

  it('recusa (modo administrador desligado): fica no projeto, mostra o motivo e relê tudo', async () => {
    const a = preparar();
    expect(await restaurarBackup(BACKUP)).toBe(false); // a simulação recusa sem o modo administrador
    expect(lojaApp.obter().projeto?.idProjeto).toBe('teste');
    expect(lojaApp.obter().aviso?.texto).toContain('modo administrador');
    void a;
  });
});

describe('restauração guiada pelo Início', () => {
  beforeEach(() => void preparar());

  it('banco danificado: oferece os backups (nunca a cópia danificado) e, depois de restaurar, o projeto abre', async () => {
    const r = await abrirProjetoDetalhado('danificado');
    expect(r.tipo).toBe('falha');
    if (r.tipo !== 'falha') return;
    expect(r.mensagem).toContain('danificado');
    expect(r.restauracao?.idProjeto).toBe('danificado');
    expect(r.restauracao?.backups.map((b) => b.motivo)).not.toContain('danificado');
    expect(r.restauracao?.backups.length).toBeGreaterThan(0);
    lojaApp.definir({ projeto: null });
    const feito = await restaurarGuiado('danificado', r.restauracao!.backups[0]!.id);
    expect(feito).toEqual({ tipo: 'aberto' });
    expect(lojaApp.obter().projeto?.idProjeto).toBe('danificado');
  });

  it('banco ausente também oferece; sem backups restauráveis, só a mensagem de pedir ajuda', async () => {
    const ausente = await abrirProjetoDetalhado('ausente');
    expect(ausente).toMatchObject({ tipo: 'falha', mensagem: expect.stringContaining('não foi encontrado'), restauracao: { idProjeto: 'ausente' } });
    const a = preparar();
    a.projeto.abrir = async () => ({ erro: 'banco-danificado', backups: [{ ...BACKUP, motivo: 'danificado' }] });
    const sem = await abrirProjetoDetalhado('x');
    expect(sem).toEqual({ tipo: 'falha', mensagem: 'O banco deste projeto está danificado. Peça ajuda a quem enviou o pacote.' });
    // banco ausente sem cópia restaurável: a mensagem própria, de reinstalar
    a.projeto.abrir = async () => ({ erro: 'banco-ausente', backups: [] });
    expect(await abrirProjetoDetalhado('x')).toEqual({
      tipo: 'falha',
      mensagem: 'O banco deste projeto não foi encontrado e não há cópia de segurança. Reinstale o projeto pelo pacote.',
    });
  });

  it('manifesto inválido: mensagem de reinstalar, sem oferecer restauração (restaurar não conserta o manifesto)', async () => {
    const r = await abrirProjetoDetalhado('manifesto-invalido');
    expect(r).toEqual({
      tipo: 'falha',
      mensagem: 'O arquivo de descrição deste projeto (manifesto.json) está ausente ou foi alterado. Reinstale o projeto pelo pacote.',
    });
  });

  it('cadeia quebrada (só leitura com backups): o Início oferece restaurar ou abrir só para leitura', async () => {
    lojaApp.definir({ projeto: null });
    const r = await abrirProjetoDetalhado('cadeia');
    expect(r).toMatchObject({ tipo: 'falha', restauracao: { idProjeto: 'cadeia' } });
    if (r.tipo !== 'falha') return;
    expect(r.mensagem).toContain('O registro de mudanças não confere.');
    expect(lojaApp.obter().projeto).toBeNull(); // ainda não entrou
    await r.soLeitura!();
    expect(lojaApp.obter().projeto).toMatchObject({ idProjeto: 'cadeia', somenteLeitura: true, motivo: 'O registro de mudanças não confere.' });
  });

  it.each([
    ['em-uso', 'O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos.'],
    ['sem-acesso', 'Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo.'],
    ['versao-nova', 'Este projeto foi gravado por uma versão mais nova do Sistemica.'],
  ])('%s mostra a mensagem do contrato', async (id, mensagem) => {
    expect(await abrirProjetoDetalhado(id)).toEqual({ tipo: 'falha', mensagem });
  });

  it('recusa depois de o projeto ter sido fechado: nunca fica numa tela de projeto', async () => {
    const a = preparar();
    a.projeto.restaurarGuiado = async () => ({ erro: 'recusado', detalhe: 'O backup não confere com o SHA-256.' });
    // mesmo chamada com a casca ainda mostrando um projeto (já fechado no principal), volta ao Início
    expect(lojaApp.obter().projeto).not.toBeNull();
    const r = await restaurarGuiado('teste', 'qualquer');
    expect(r).toEqual({ tipo: 'falha', mensagem: 'O backup não confere com o SHA-256.' });
    expect(lojaApp.obter().projeto).toBeNull();
  });

  it('outro erro (a reabertura deu em-uso, ou o canal rejeitou) também volta ao Início', async () => {
    const a = preparar();
    a.projeto.restaurarGuiado = async () => ({ erro: 'em-uso' });
    expect(await restaurarGuiado('teste', 'x')).toMatchObject({ tipo: 'falha', mensagem: expect.stringContaining('ainda está sendo fechado') });
    expect(lojaApp.obter().projeto).toBeNull();
    lojaApp.definir({ projeto: { ...ABERTO } });
    a.projeto.restaurarGuiado = async () => {
      throw new Error('ipc');
    };
    expect(await restaurarGuiado('teste', 'x')).toMatchObject({ tipo: 'falha' });
    expect(lojaApp.obter().projeto).toBeNull();
  });
});

describe('criar ponto, backup agora e exportar', () => {
  beforeEach(() => void preparar());

  it('ponto: nome válido grava e avisa; nome fora do tamanho volta como mensagem do principal', async () => {
    expect(await criarPonto('  Antes de mexer  ')).toEqual({ ok: true });
    expect(lojaApp.obter().aviso?.texto).toBe('Ponto de salvamento criado: Antes de mexer');
    const ruim = await criarPonto('x'.repeat(121));
    expect(ruim).toEqual({ ok: false, mensagem: 'O nome do ponto de salvamento precisa ter de 1 a 120 caracteres.' });
  });

  it('o tamanho do nome conta caracteres, não unidades', () => {
    expect(tamanhoDoNome('  abc  ')).toBe(3);
    expect(tamanhoDoNome('😀'.repeat(120))).toBe(120);
  });

  it('Fazer backup agora acrescenta uma linha; Exportar cancelado não é erro', async () => {
    const a = preparar();
    expect(await fazerBackupAgora()).toBe(true);
    expect(lojaSalvamentos.obter().backups.length).toBe(4);
    expect(lojaApp.obter().aviso?.texto).toBe('Backup criado.');
    a.backup!.criar = async () => ({ erro: 'Não há espaço livre suficiente.' });
    expect(await fazerBackupAgora()).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('Não há espaço livre suficiente.');
    // só leitura (contrato 4.2, v1.9): Recusa, nunca "Backup criado."
    a.backup!.criar = async () => ({ recusado: true, motivo: 'Este projeto está aberto só para leitura.', pilha: { desfazer: null, refazer: null, ultimoLoteEm: null } });
    expect(await fazerBackupAgora()).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('Este projeto está aberto só para leitura.');
    mostrarAviso(null);
    a.backup!.exportar = async () => ({ erro: 'cancelado' });
    expect(await exportarBackup(BACKUP)).toBe(false);
    expect(lojaApp.obter().aviso).toBeNull();
  });
});

describe('avisos do principal', () => {
  it('backup.aviso aparece no rodapé e a inscrição se desfaz', () => {
    const a = preparar();
    let ouvinte: ((m: string) => void) | null = null;
    a.backup!.aoAvisar = (fn) => {
      ouvinte = fn;
      return () => {
        ouvinte = null;
      };
    };
    const desfazer = inscreverAvisosDeBackup();
    ouvinte!('Não há espaço livre suficiente para o backup.');
    expect(lojaApp.obter().aviso?.texto).toBe('Não há espaço livre suficiente para o backup.');
    desfazer();
    expect(ouvinte).toBeNull();
  });
});

describe('rótulos e formatos', () => {
  it('todo motivo de backup tem rótulo em português', () => {
    expect(Object.keys(ROTULO_MOTIVO_BACKUP).sort()).toEqual([
      'abertura', 'antes-esquema', 'antes-importacao', 'antes-migracao', 'antes-restauracao', 'danificado', 'manual', 'periodico', 'reconstrucao',
    ]);
    expect(ROTULO_MOTIVO_BACKUP.reconstrucao).toBe('Reconstrução');
    expect(ROTULO_MOTIVO_BACKUP['antes-importacao']).toBe('Antes de importar');
    expect(ROTULO_MOTIVO_BACKUP['antes-migracao']).toBe('Antes de atualizar o banco');
    expect(ROTULO_MOTIVO_BACKUP['antes-esquema']).toBe('Antes de aplicar esquema');
    expect(ROTULO_MOTIVO_BACKUP['antes-restauracao']).toBe('Antes de restaurar');
  });

  it('tamanhos e datas legíveis', () => {
    expect(tamanho(512)).toBe('512 B');
    expect(tamanho(2048)).toBe('2,0 KB');
    expect(tamanho(3_400_000)).toBe('3,2 MB');
    expect(tamanho(250 * 1024 * 1024)).toBe('250 MB');
    expect(dataHora('não é data')).toBe('não é data');
    expect(dataHora('2026-11-28T15:30:00')).toMatch(/28\/11\/2026/);
  });
});

// Etapa 4, Tarefa 12: depois de restaurar, a lista de Salvamentos se relê uma vez só (antes: a recarga geral subia a
// versão e a tela relia, e a própria restauração relia de novo). A tela relê a cada "Atualizar" pela mesma função.
describe('Salvamentos relê uma vez só', () => {
  it('restaurar ponto: a versão sobe, a tela pede a releitura e a restauração pede de novo; a leitura é uma', async () => {
    const a = preparar();
    let leituras = 0;
    const listar = a.backup!.listar;
    a.backup!.listar = async () => {
      leituras++;
      return listar();
    };
    await a.ponto!.criar({ nome: 'P' });
    const criado = ((await a.ponto!.listar()) as PontoInfo[])[0]!;
    await a.preferencias.mudar({ chave: 'modoAdministrador', valor: true });
    // a tela: ao subir a versão, pede a releitura (como o efeito do componente)
    const parar = lojaAtualizacao.assinar(() => void garantirSalvamentos());
    leituras = 0;
    expect(await restaurarPonto({ ...PONTO, id: criado.id })).toBe(true);
    await garantirSalvamentos(); // um efeito que roda depois também não relê
    parar();
    expect(leituras).toBe(1);
  });

  it('restaurar backup: o mesmo, com a reabertura do projeto no meio', async () => {
    const a = preparar();
    let leituras = 0;
    const listar = a.backup!.listar;
    a.backup!.listar = async () => {
      leituras++;
      return listar();
    };
    await a.preferencias.mudar({ chave: 'modoAdministrador', valor: true });
    const parar = lojaAtualizacao.assinar(() => void garantirSalvamentos());
    leituras = 0;
    expect(await restaurarBackup(BACKUP)).toBe(true);
    parar();
    expect(leituras).toBe(1);
  });

  it('"Atualizar" sem restaurar nada relê uma vez; abrir a aba sempre relê', async () => {
    const a = preparar();
    let leituras = 0;
    const listar = a.backup!.listar;
    a.backup!.listar = async () => {
      leituras++;
      return listar();
    };
    await carregarSalvamentos(); // abrir a aba
    await carregarSalvamentos(); // fechar e abrir de novo
    expect(leituras).toBe(2);
    atualizar();
    await garantirSalvamentos();
    await garantirSalvamentos();
    expect(leituras).toBe(3);
  });
});
