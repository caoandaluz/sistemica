import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MotivoBackup } from '../../../src/compartilhado/tipos';
import { AgendaBackup } from '../../../src/main/backup/agenda';
import { ErroBackup } from '../../../src/main/backup/backups';

// Agenda dos backups (contrato 3.5): periódico a cada 30 min só se houve lote desde o último backup; falha avisa uma
// vez por motivo; parar() espera o backup em andamento.

const MIN = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Projeto de mentira: `lotes` sobe a cada ação; o backup guarda até onde copiou. */
function cena(fazerExtra: (motivo: MotivoBackup) => Promise<void> = async () => undefined) {
  const estado = { lotes: 0, copiado: 0 };
  const feitos: MotivoBackup[] = [];
  const fazer = vi.fn(async (motivo: MotivoBackup) => {
    await fazerExtra(motivo);
    feitos.push(motivo);
    estado.copiado = estado.lotes;
  });
  const agenda = new AgendaBackup({ fazer, houveLoteDesde: () => estado.lotes > estado.copiado });
  const avisos: string[] = [];
  agenda.aoAvisar((m) => avisos.push(m));
  return { estado, feitos, fazer, agenda, avisos };
}

describe('AgendaBackup', () => {
  test('sem lote novo, nenhum backup periódico', async () => {
    const { agenda, fazer } = cena();
    agenda.iniciar();
    await vi.advanceTimersByTimeAsync(3 * 30 * MIN);
    expect(fazer).not.toHaveBeenCalled();
    await agenda.parar();
  });

  test('com lote, um backup a cada 30 min (nem antes, nem mais de um)', async () => {
    const { agenda, estado, feitos } = cena();
    agenda.iniciar();
    estado.lotes++;
    await vi.advanceTimersByTimeAsync(29 * MIN);
    expect(feitos).toEqual([]);
    await vi.advanceTimersByTimeAsync(1 * MIN);
    expect(feitos).toEqual(['periodico']);
    // lotes seguidos durante a meia hora: um backup só, no fim dela
    for (let i = 0; i < 5; i++) {
      estado.lotes++;
      await vi.advanceTimersByTimeAsync(5 * MIN);
    }
    expect(feitos).toEqual(['periodico']);
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(feitos).toEqual(['periodico', 'periodico']);
    // sem lote novo depois do backup: nada
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(feitos).toEqual(['periodico', 'periodico']);
    await agenda.parar();
  });

  test('o intervalo pode ser trocado; fazerAgora roda na hora (abertura)', async () => {
    const fazer = vi.fn(async () => undefined);
    let houve = true;
    const agenda = new AgendaBackup({ intervaloMs: 10 * MIN, fazer, houveLoteDesde: () => houve });
    agenda.iniciar();
    await agenda.fazerAgora('abertura');
    expect(fazer).toHaveBeenCalledWith('abertura');
    houve = true;
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(fazer).toHaveBeenLastCalledWith('periodico');
    expect(fazer).toHaveBeenCalledTimes(2);
    houve = false;
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(fazer).toHaveBeenCalledTimes(2);
    await agenda.parar();
  });

  test('falha do fazer avisa uma vez por motivo, e a agenda continua tentando', async () => {
    const falhas: unknown[] = [new ErroBackup('espaco', 'Falta espaço.'), new ErroBackup('espaco', 'Falta espaço.'), new ErroBackup('disco', 'Disco falhou.'), new Error('inesperado com /um/caminho')];
    const { agenda, estado, avisos, fazer } = cena(async () => {
      const f = falhas.shift();
      if (f) throw f;
    });
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      agenda.iniciar();
      estado.lotes++;
      await vi.advanceTimersByTimeAsync(30 * MIN);
      await vi.advanceTimersByTimeAsync(30 * MIN);
      expect(avisos).toEqual(['Falta espaço.']);
      await vi.advanceTimersByTimeAsync(30 * MIN);
      expect(avisos).toEqual(['Falta espaço.', 'Disco falhou.']);
      await vi.advanceTimersByTimeAsync(30 * MIN);
      expect(avisos).toHaveLength(3);
      // erro sem classe conhecida: aviso genérico, sem a mensagem original
      expect(avisos[2]).not.toContain('/um/caminho');
      expect(avisos[2]).toMatch(/backup/);
      // a quinta tentativa passou: sem aviso novo
      await vi.advanceTimersByTimeAsync(30 * MIN);
      expect(fazer).toHaveBeenCalledTimes(5);
      expect(avisos).toHaveLength(3);
      // um espaco depois de uma tentativa boa ainda não volta a avisar na mesma sessão
      falhas.push(new ErroBackup('espaco', 'Falta espaço.'));
      estado.lotes++;
      await vi.advanceTimersByTimeAsync(30 * MIN);
      expect(avisos).toHaveLength(3);
    } finally {
      erro.mockRestore();
    }
    await agenda.parar();
  });

  test('parar() resolve só depois que o backup em andamento termina, e nenhum backup começa depois', async () => {
    let liberar: () => void = () => undefined;
    const { agenda, estado, fazer } = cena(() => new Promise<void>((r) => (liberar = r)));
    agenda.iniciar();
    estado.lotes++;
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(fazer).toHaveBeenCalledTimes(1);
    let parou = false;
    const p = agenda.parar().then(() => (parou = true));
    await vi.advanceTimersByTimeAsync(1000);
    expect(parou).toBe(false);
    liberar();
    await p;
    expect(parou).toBe(true);
    estado.lotes++;
    await vi.advanceTimersByTimeAsync(2 * 30 * MIN);
    await agenda.fazerAgora('manual');
    expect(fazer).toHaveBeenCalledTimes(1);
  });

  test('parar() sem nada em andamento resolve na hora; tique durante um backup não começa outro', async () => {
    let liberar: () => void = () => undefined;
    const { agenda, estado, fazer } = cena((m) => (m === 'abertura' ? new Promise<void>((r) => (liberar = r)) : Promise.resolve()));
    agenda.iniciar();
    const abertura = agenda.fazerAgora('abertura');
    estado.lotes++;
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(fazer).toHaveBeenCalledTimes(1);
    liberar();
    await abertura;
    const outra = new AgendaBackup({ fazer: vi.fn(async () => undefined), houveLoteDesde: () => false });
    await expect(outra.parar()).resolves.toBeUndefined();
    await agenda.parar();
  });

  test('reprogramar (intervaloBackup, contrato 2.4, v1.9): o relógio passa a valer o intervalo novo na hora', async () => {
    const { agenda, estado, feitos } = cena();
    agenda.iniciar();
    expect(agenda.intervaloMs).toBe(30 * MIN);
    await vi.advanceTimersByTimeAsync(20 * MIN);
    estado.lotes++;
    agenda.reprogramar(15 * MIN);
    expect(agenda.intervaloMs).toBe(15 * MIN);
    // conta de novo a partir de agora: nada aos 10 min (os 30 antigos teriam vencido), um backup aos 15
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(feitos).toEqual([]);
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(feitos).toEqual(['periodico']);
    estado.lotes++;
    agenda.reprogramar(60 * MIN);
    await vi.advanceTimersByTimeAsync(59 * MIN);
    expect(feitos).toEqual(['periodico']);
    await vi.advanceTimersByTimeAsync(1 * MIN);
    expect(feitos).toEqual(['periodico', 'periodico']);
    await agenda.parar();
    // parada, reprogramar não religa o relógio
    estado.lotes++;
    agenda.reprogramar(15 * MIN);
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(feitos).toEqual(['periodico', 'periodico']);
  });

  test('intervalo pedido na criação vale desde o começo; reprogramar antes de iniciar só guarda o valor', async () => {
    const estado = { lotes: 1, copiado: 0 };
    const feitos: MotivoBackup[] = [];
    const agenda = new AgendaBackup({ intervaloMs: 15 * MIN, fazer: async (m) => void feitos.push(m), houveLoteDesde: () => estado.lotes > estado.copiado });
    agenda.reprogramar(60 * MIN);
    await vi.advanceTimersByTimeAsync(120 * MIN);
    expect(feitos).toEqual([]);
    agenda.iniciar();
    await vi.advanceTimersByTimeAsync(59 * MIN);
    expect(feitos).toEqual([]);
    await vi.advanceTimersByTimeAsync(1 * MIN);
    expect(feitos).toEqual(['periodico']);
    await agenda.parar();
  });
});
