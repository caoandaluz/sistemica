import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, test } from 'vitest';
import {
  adquirirTrava, ARQUIVO_TRAVA, avaliarTrava, MENSAGEM_EM_USO, MENSAGEM_OUTRA_MAQUINA, pidVivo, travaVelha, type Trava,
} from '../../../src/main/projeto/trava';

// Trava de pasta (contrato 1.7, v1.6): `projeto.trava` com pid, máquina e as datas; velha passados 2 min sem
// renovação, ou quando é desta máquina e o pid morreu.

const base = mkdtempSync(join(tmpdir(), 'sis-trava-'));
let n = 0;
const novaPasta = () => mkdtempSync(join(base, `p${n++}-`));
const filhos: ChildProcess[] = [];

afterEach(() => {
  for (const f of filhos.splice(0)) f.kill();
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

/** Processo filho vivo (60 s), com o pid já conhecido. */
function filhoVivo(): number {
  const f = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
  filhos.push(f);
  if (!f.pid) throw new Error('o filho não começou');
  return f.pid;
}

/** Pid de um processo que já terminou. */
async function pidMorto(): Promise<number> {
  const f = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  const pid = f.pid!;
  await new Promise((res) => f.once('exit', res));
  return pid;
}

const trava = (o: Partial<Trava> = {}): Trava => ({
  formato: 1, pid: 1234, maquina: hostname(), criadaEm: '2026-11-28T10:00:00.000Z', renovadaEm: '2026-11-28T10:00:00.000Z', ...o,
});
const plantar = (pasta: string, t: Trava | string) => writeFileSync(join(pasta, ARQUIVO_TRAVA), typeof t === 'string' ? t : JSON.stringify(t));
const lida = (pasta: string) => JSON.parse(readFileSync(join(pasta, ARQUIVO_TRAVA), 'utf8')) as Trava;

describe('travaVelha (pura)', () => {
  const agora = new Date('2026-11-28T10:01:00.000Z');
  test('desta máquina: pid vivo e renovada há 1 min não é velha; pid morto é velha', () => {
    expect(travaVelha(trava(), agora, () => true, hostname())).toBe(false);
    expect(travaVelha(trava(), agora, () => false, hostname())).toBe(true);
  });
  test('outra máquina: renovada há 3 min é velha, há 1 min não (o pid de lá não se confere)', () => {
    const outra = trava({ maquina: 'outro-computador' });
    expect(travaVelha(outra, agora, () => false, hostname())).toBe(false);
    expect(travaVelha({ ...outra, renovadaEm: '2026-11-28T09:58:00.000Z' }, agora, () => true, hostname())).toBe(true);
  });
  test('data ilegível conta como velha', () => {
    expect(travaVelha(trava({ renovadaEm: 'ontem' }), agora, () => true, hostname())).toBe(true);
  });
});

describe('pidVivo', () => {
  test('o próprio processo e um filho vivo sim; um processo que terminou não', async () => {
    expect(pidVivo(process.pid)).toBe(true);
    expect(pidVivo(filhoVivo())).toBe(true);
    expect(pidVivo(await pidMorto())).toBe(false);
  });
});

describe('avaliarTrava e adquirirTrava', () => {
  test('sem trava: grava a nossa (pid, máquina, datas); renovar atualiza renovadaEm; soltar apaga o arquivo', () => {
    const pasta = novaPasta();
    expect(avaliarTrava(pasta)).toBe('livre');
    const r = adquirirTrava(pasta, new Date('2026-11-28T10:00:00.000Z'));
    if (!r.ok) throw new Error(r.motivo);
    expect(lida(pasta)).toEqual({ formato: 1, pid: process.pid, maquina: hostname(), criadaEm: '2026-11-28T10:00:00.000Z', renovadaEm: '2026-11-28T10:00:00.000Z' });
    expect(r.renovar(new Date('2026-11-28T10:00:30.000Z'))).toBe(true);
    expect(lida(pasta)).toMatchObject({ criadaEm: '2026-11-28T10:00:00.000Z', renovadaEm: '2026-11-28T10:00:30.000Z' });
    r.soltar();
    expect(existsSync(join(pasta, ARQUIVO_TRAVA))).toBe(false);
    r.soltar(); // de novo: nada acontece
  });

  test('trava de outro pid vivo desta máquina: em-uso, com a mensagem, e a trava fica como estava', () => {
    const pasta = novaPasta();
    const t = trava({ pid: filhoVivo(), renovadaEm: new Date().toISOString() });
    plantar(pasta, t);
    expect(avaliarTrava(pasta)).toBe('em-uso');
    expect(adquirirTrava(pasta)).toEqual({ ok: false, situacao: 'em-uso', motivo: MENSAGEM_EM_USO });
    expect(lida(pasta)).toEqual(t);
  });

  test('trava desta máquina com pid morto é velha: adquirir troca pela nossa', async () => {
    const pasta = novaPasta();
    plantar(pasta, trava({ pid: await pidMorto(), renovadaEm: new Date().toISOString() }));
    expect(avaliarTrava(pasta)).toBe('livre');
    const r = adquirirTrava(pasta);
    expect(r.ok).toBe(true);
    expect(lida(pasta).pid).toBe(process.pid);
  });

  test('trava viva de outra máquina: outra-maquina (só leitura), sem mexer no arquivo; velha (3 min) é trocada', () => {
    const pasta = novaPasta();
    const agora = new Date('2026-11-28T10:01:00.000Z');
    const t = trava({ maquina: 'outro-computador' });
    plantar(pasta, t);
    expect(avaliarTrava(pasta, { agora })).toBe('outra-maquina');
    expect(adquirirTrava(pasta, agora)).toEqual({ ok: false, situacao: 'outra-maquina', motivo: MENSAGEM_OUTRA_MAQUINA });
    expect(lida(pasta)).toEqual(t);
    const depois = new Date('2026-11-28T10:03:00.001Z');
    expect(avaliarTrava(pasta, { agora: depois })).toBe('livre');
    expect(adquirirTrava(pasta, depois).ok).toBe(true);
    expect(lida(pasta)).toMatchObject({ pid: process.pid, maquina: hostname() });
  });

  test('trava ilegível (JSON quebrado ou fora do formato) conta como velha', () => {
    for (const ruim of ['{', '{"formato":2}', '']) {
      const pasta = novaPasta();
      plantar(pasta, ruim);
      expect(avaliarTrava(pasta)).toBe('livre');
      expect(adquirirTrava(pasta).ok).toBe(true);
      expect(lida(pasta).pid).toBe(process.pid);
    }
  });

  test('a nossa própria trava (mesmo pid) não impede: é retomada', () => {
    const pasta = novaPasta();
    plantar(pasta, trava({ pid: process.pid, renovadaEm: new Date().toISOString() }));
    expect(avaliarTrava(pasta)).toBe('livre');
    expect(adquirirTrava(pasta).ok).toBe(true);
  });

  test('renovar e soltar não mexem numa trava que passou a ser de outro', () => {
    const pasta = novaPasta();
    const r = adquirirTrava(pasta);
    if (!r.ok) throw new Error(r.motivo);
    const deOutro = trava({ maquina: 'outro-computador', renovadaEm: new Date().toISOString() });
    plantar(pasta, deOutro);
    expect(r.renovar()).toBe(false);
    r.soltar();
    expect(lida(pasta)).toEqual(deOutro);
  });
});
