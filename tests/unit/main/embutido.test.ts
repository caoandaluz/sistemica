import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import {
  acharPacoteEmbutido, DETALHE_FALHA, instalarEmbutido, lerRegistro, NOME_EMBUTIDO, pendente, prepararEmbutido, type OpcoesEmbutido,
} from '../../../src/main/projeto/embutido';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import { listarProjetos } from '../../../src/main/projeto/projetos';
import { comManifesto, entradasDoProjeto, limparAjuda, manifestoDe, montarZip, pacoteFicticio, projetoFicticio } from './ajuda-pacote';

// O pacote embutido no instalador "com projeto" passa pelo mesmo instalarPacote de "Abrir pacote"; o resultado fica
// registrado para nunca tentar de novo o mesmo pacote, e falha de disco tenta de novo só na partida seguinte.

const temporarias: string[] = [];
const novaBase = () => {
  const p = mkdtempSync(join(tmpdir(), 'sis-embutido-'));
  temporarias.push(p);
  return p;
};

let idFicticio = '';
let zipFicticio = '';

beforeAll(async () => {
  idFicticio = (JSON.parse(readFileSync(join(projetoFicticio(), 'manifesto.json'), 'utf8')) as { idProjeto: string }).idProjeto;
  zipFicticio = await pacoteFicticio(join(novaBase(), 'Sistemica-pacote.zip'));
}, 60_000);

afterAll(() => {
  for (const p of temporarias) rmSync(p, { recursive: true, force: true });
  limparAjuda();
});

const PREFS = { formato: 1, nome: '', modoAdministrador: false, tamanhoFonte: 'normal', tema: 'claro', ultimoProjeto: null, abertoEm: {}, filtrosSalvos: {}, pastaCopias: null, pastaExportacao: null, intervaloBackup: 30 } as const;

/** Uma instalação nova: `<base>/resources/projeto/<nome>` (cópia do pacote fictício), raiz e registro vazios. */
function cenario(zip: string | null = zipFicticio, nome = NOME_EMBUTIDO): OpcoesEmbutido & { pasta: string } {
  const base = novaBase();
  const pasta = join(base, 'resources', 'projeto');
  mkdirSync(pasta, { recursive: true });
  if (zip) copyFileSync(zip, join(pasta, nome));
  return { pasta, raiz: join(base, 'projetos'), arquivoRegistro: join(base, 'dados', 'projeto-embutido.json') };
}

describe('acharPacoteEmbutido', () => {
  test('pasta ausente ou sem .zip: nada', () => {
    const base = novaBase();
    expect(acharPacoteEmbutido(join(base, 'nao-existe'))).toBeNull();
    writeFileSync(join(base, 'leia-me.txt'), 'x');
    expect(acharPacoteEmbutido(base)).toBeNull();
  });

  test('o primeiro .zip em ordem de nome; a chave muda com tamanho e data', () => {
    const base = novaBase();
    writeFileSync(join(base, 'b.zip'), 'bb');
    writeFileSync(join(base, 'a.zip'), 'a');
    mkdirSync(join(base, '0.zip')); // pasta com nome de zip não conta
    const p = acharPacoteEmbutido(base)!;
    expect(p.arquivo).toBe(join(base, 'a.zip'));
    writeFileSync(join(base, 'a.zip'), 'aaa');
    utimesSync(join(base, 'a.zip'), new Date(2026, 0, 1), new Date(2026, 0, 1));
    expect(acharPacoteEmbutido(base)!.chave).not.toBe(p.chave);
  });
});

describe('instalarEmbutido', { timeout: 60_000 }, () => {
  test('sem pasta (instalador comum, fora do instalador) ou sem pacote: nenhum, e nada é gravado', async () => {
    const o = cenario(null);
    expect(await instalarEmbutido({ ...o, pasta: undefined })).toEqual({ estado: 'nenhum' });
    expect(await instalarEmbutido(o)).toEqual({ estado: 'nenhum' });
    expect(existsSync(o.arquivoRegistro)).toBe(false);
    expect(existsSync(o.raiz)).toBe(false);
  });

  test('instala pelo instalarPacote, registra e não tenta de novo (nem se o projeto for apagado depois)', async () => {
    const o = cenario();
    const instalar = vi.fn(instalarPacote);
    expect(await instalarEmbutido({ ...o, instalar })).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    expect(instalar).toHaveBeenCalledTimes(1);
    expect(instalar).toHaveBeenCalledWith(join(o.pasta, NOME_EMBUTIDO), o.raiz);
    expect(listarProjetos(o.raiz, PREFS).map((p) => p.idProjeto)).toEqual([idFicticio]);
    expect(existsSync(join(o.raiz, idFicticio, 'projeto.sqlite'))).toBe(true);
    expect(Object.values(lerRegistro(o.arquivoRegistro).pacotes)).toEqual([{ resultado: 'instalado', idProjeto: idFicticio, em: expect.any(String) }]);
    // sem apagarDepois (fora do instalador), o pacote fica
    expect(existsSync(join(o.pasta, NOME_EMBUTIDO))).toBe(true);

    rmSync(join(o.raiz, idFicticio), { recursive: true, force: true });
    expect(pendente(o)).toBeNull();
    expect(await instalarEmbutido({ ...o, instalar })).toEqual({ estado: 'nenhum' });
    expect(instalar).toHaveBeenCalledTimes(1);
    expect(readdirSync(o.raiz)).toEqual([]);
  });

  test('projeto já instalado (por "Abrir pacote"): ja-instalado, nada muda no projeto', async () => {
    const o = cenario();
    expect(await instalarPacote(zipFicticio, o.raiz)).toEqual({ idProjeto: idFicticio });
    const antes = readFileSync(join(o.raiz, idFicticio, 'projeto.sqlite'));
    expect(await instalarEmbutido(o)).toEqual({ estado: 'ja-instalado', idProjeto: idFicticio });
    expect(readFileSync(join(o.raiz, idFicticio, 'projeto.sqlite')).equals(antes)).toBe(true);
    expect(Object.values(lerRegistro(o.arquivoRegistro).pacotes)[0]).toMatchObject({ resultado: 'ja-instalado', idProjeto: idFicticio });
  });

  test('pacote recusado: erro em português com o motivo do instalarPacote; registrado, não tenta de novo', async () => {
    const entradas = entradasDoProjeto();
    const m = manifestoDe(entradas);
    const ruim = await montarZip(join(novaBase(), 'ruim.zip'), comManifesto(entradas, { ...m, formato: 2 }));
    const o = cenario(ruim);
    const r = await instalarEmbutido({ ...o, apagarDepois: true });
    expect(r.estado).toBe('erro');
    expect(r.estado === 'erro' && r.detalhe).toMatch(/^O projeto da pesquisa que veio com o instalador não pôde ser instalado\. manifesto\.json fora do formato .*Use "Abrir pacote"/);
    expect(existsSync(o.raiz) ? readdirSync(o.raiz) : []).toEqual([]);
    expect(Object.values(lerRegistro(o.arquivoRegistro).pacotes)[0]).toMatchObject({ resultado: 'invalido' });
    expect(existsSync(join(o.pasta, NOME_EMBUTIDO))).toBe(true); // recusado não é apagado, mesmo com apagarDepois
    expect(await instalarEmbutido(o)).toEqual({ estado: 'nenhum' });
  });

  test('arquivo que nem é zip: recusado do mesmo jeito', async () => {
    const base = novaBase();
    writeFileSync(join(base, 'falso.zip'), 'isto não é um zip');
    const r = await instalarEmbutido(cenario(join(base, 'falso.zip')));
    expect(r).toEqual({ estado: 'erro', detalhe: expect.stringContaining('O arquivo não é um pacote .zip legível.') });
  });

  test('falha de disco: erro sem registro; a próxima partida tenta de novo e instala', async () => {
    const o = cenario();
    const disco = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await instalarEmbutido({ ...o, instalar: () => Promise.reject(disco) })).toEqual({ estado: 'erro', detalhe: DETALHE_FALHA });
      expect(erro.mock.calls.flat().join(' ')).not.toContain('no space left'); // só classe e código no registro
    } finally {
      erro.mockRestore();
    }
    expect(existsSync(o.arquivoRegistro)).toBe(false);
    expect(await instalarEmbutido(o)).toEqual({ estado: 'pronto', idProjeto: idFicticio });
  });

  test('com apagarDepois (instalador): o pacote embutido some depois de instalado ou já instalado', async () => {
    const o = { ...cenario(), apagarDepois: true };
    expect(await instalarEmbutido(o)).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    expect(readdirSync(o.pasta)).toEqual([]);

    copyFileSync(zipFicticio, join(o.pasta, NOME_EMBUTIDO)); // versão nova feita com o mesmo pacote, mas data nova
    utimesSync(join(o.pasta, NOME_EMBUTIDO), new Date(2026, 5, 1), new Date(2026, 5, 1));
    expect(await instalarEmbutido(o)).toEqual({ estado: 'ja-instalado', idProjeto: idFicticio });
    expect(readdirSync(o.pasta)).toEqual([]);
  });

  test('reinstalar o programa devolve o mesmo pacote com a mesma data (chave já registrada): é apagado de novo, sem instalar', async () => {
    const o = { ...cenario(), apagarDepois: true };
    const zip = join(o.pasta, NOME_EMBUTIDO);
    const data = statSync(zip).mtimeMs / 1000; // em segundos, sem arredondar o milissegundo (um Date arredondaria)
    expect(await instalarEmbutido(o)).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    expect(existsSync(zip)).toBe(false);

    // como o NSIS faz: o mesmo arquivo volta com a data original
    copyFileSync(zipFicticio, zip);
    utimesSync(zip, data, data);
    const instalar = vi.fn(instalarPacote);
    const banco = readFileSync(join(o.raiz, idFicticio, 'projeto.sqlite'));
    const p = prepararEmbutido({ ...o, instalar });
    expect(p.estado()).toEqual({ estado: 'nenhum' });
    expect(await p.esperar()).toEqual({ estado: 'nenhum' });
    expect(instalar).not.toHaveBeenCalled();
    expect(existsSync(zip)).toBe(false);
    expect(readFileSync(join(o.raiz, idFicticio, 'projeto.sqlite')).equals(banco)).toBe(true);
  });

  test('apagar falhou antes (ou o programa rodou sem apagar): a próxima partida com apagarDepois apaga o pacote já registrado', async () => {
    const o = cenario();
    expect(await instalarEmbutido(o)).toEqual({ estado: 'pronto', idProjeto: idFicticio }); // sem apagarDepois: fica
    expect(existsSync(join(o.pasta, NOME_EMBUTIDO))).toBe(true);
    expect(pendente({ ...o, apagarDepois: true })).toBeNull();
    expect(existsSync(join(o.pasta, NOME_EMBUTIDO))).toBe(false);
  });

  test('projeto apagado à mão e o mesmo instalador rodado de novo: com apagarDepois, instala de novo antes de apagar o pacote', async () => {
    const o = { ...cenario(), apagarDepois: true };
    const zip = join(o.pasta, NOME_EMBUTIDO);
    const data = statSync(zip).mtimeMs / 1000;
    expect(await instalarEmbutido(o)).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    expect(existsSync(zip)).toBe(false);

    rmSync(join(o.raiz, idFicticio), { recursive: true, force: true }); // o pesquisador apagou o projeto
    copyFileSync(zipFicticio, zip); // e rodou o mesmo instalador: o pacote volta com a data original (chave já registrada)
    utimesSync(zip, data, data);
    const instalar = vi.fn(instalarPacote);
    const p = prepararEmbutido({ ...o, instalar });
    expect(p.estado()).toEqual({ estado: 'instalando' });
    expect(existsSync(zip)).toBe(true); // não foi apagado na partida
    expect(await p.esperar()).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    expect(instalar).toHaveBeenCalledTimes(1);
    expect(existsSync(join(o.raiz, idFicticio, 'projeto.sqlite'))).toBe(true);
    expect(existsSync(zip)).toBe(false); // agora sim, apagado
  });

  test('pacote recusado já registrado não é apagado nem com apagarDepois', async () => {
    const base = novaBase();
    writeFileSync(join(base, 'falso.zip'), 'isto não é um zip');
    const o = { ...cenario(join(base, 'falso.zip')), apagarDepois: true };
    expect((await instalarEmbutido(o)).estado).toBe('erro');
    expect(pendente(o)).toBeNull();
    expect(existsSync(join(o.pasta, NOME_EMBUTIDO))).toBe(true);
  });

  test('registro ilegível vira vazio: tenta de novo e recebe já instalado', async () => {
    const o = cenario();
    expect(await instalarEmbutido(o)).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    writeFileSync(o.arquivoRegistro, '{ quebrado');
    expect(await instalarEmbutido(o)).toEqual({ estado: 'ja-instalado', idProjeto: idFicticio });
    expect(Object.values(lerRegistro(o.arquivoRegistro).pacotes)[0]).toMatchObject({ resultado: 'ja-instalado' });
  });
});

describe('prepararEmbutido', { timeout: 60_000 }, () => {
  test('com pacote pendente: instalando na hora, pronto ao terminar', async () => {
    const o = cenario();
    const p = prepararEmbutido(o);
    expect(p.estado()).toEqual({ estado: 'instalando' });
    expect(await p.esperar()).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    expect(p.estado()).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    // partida seguinte: nada a fazer
    const q = prepararEmbutido(o);
    expect(q.estado()).toEqual({ estado: 'nenhum' });
    expect(await q.esperar()).toEqual({ estado: 'nenhum' });
  });

  test('a instalação só começa quando `comecar` se cumpre (a janela à vista); até lá, instalando', async () => {
    const o = cenario();
    const instalar = vi.fn(instalarPacote);
    let liberar: () => void = () => undefined;
    const p = prepararEmbutido({ ...o, instalar }, new Promise<void>((res) => (liberar = res)));
    await new Promise((r) => setTimeout(r, 50));
    expect(instalar).not.toHaveBeenCalled();
    expect(p.estado()).toEqual({ estado: 'instalando' });
    liberar();
    expect(await p.esperar()).toEqual({ estado: 'pronto', idProjeto: idFicticio });
    expect(instalar).toHaveBeenCalledTimes(1);
  });

  test('sem pacote: nenhum desde o começo', async () => {
    const p = prepararEmbutido(cenario(null));
    expect(p.estado()).toEqual({ estado: 'nenhum' });
    expect(await p.esperar()).toEqual({ estado: 'nenhum' });
  });
});
