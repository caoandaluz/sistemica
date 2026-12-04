// GANCHO PARA OS ARQUIVOS REAIS DO ATLAS.ti (Tarefa 9; roteiro do Step 5 da Tarefa 8, `passo5-atlas-checklist.md` e
// `ROTEIRO.md`). O ATLAS.ti 26.2 importa o `ida-ficticio.qdpx` (fictício) e devolve dois arquivos, que entram em
// `tests/fixtures/qdpx/` depois da limpeza (sem `.docx`, todo `User` como "Pessoa de teste", anotado no LEIA-ME):
// - `volta-sem-mudanca.qdpx` (Parte 1 do roteiro: importar e exportar sem mexer);
// - `volta-com-mudancas.qdpx` (Parte 3: as mudanças do roteiro).
// Cada describe PULA enquanto o arquivo dele não existe. As expectativas são as que seguem do roteiro; os valores exatos
// de cada mudança estão no teste da Parte 3 (o que foi feito no ATLAS.ti, passo a passo). As contagens do casamento
// (pelo GUID ou pelo nome/trecho) vão para a saída do teste, só números.
import { cpSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { guidCalculado } from '../../../src/exportar/guid';
import { lerMarca } from '../../../src/exportar/modelo';
import { montarQdpx } from '../../../src/exportar/qdpx';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { Pilha } from '../../../src/main/db/pilha';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { analisarQdpx } from '../../../src/main/importar/analisar';
import { aplicarImportacao } from '../../../src/main/importar/aplicar';
import type { AnaliseGuardada, ItemComOperacoes } from '../../../src/main/importar/comparar';
import { lerQdpx } from '../../../src/main/importar/ler-qdpx';
import { AVISOS_QDPX, SUPERCATEGORIA_NOVOS, type CasamentosQdpx } from '../../../src/main/importar/qdpx-para-arquivo';
import { lerZip } from '../../../src/main/importar/zip-seguro';
import { ALVO_DIFICIL, ALVO_ESTRANHO_2, criarProjetoQdpx, ID_PROJETO_QDPX } from '../../apoio/fazer-qdpx';
import { VOLTA_COM_MUDANCAS, VOLTA_SEM_MUDANCA } from '../../apoio/volta-qdpx';
import { limparTemporarias, temporaria } from '../../temporarias';
import { contexto, guidDe } from './projeto-teste';

type Projeto = { pasta: string; banco: Banco };
const abertos: Banco[] = [];
let modelo = '';
const algumReal = existsSync(VOLTA_SEM_MUDANCA) || existsSync(VOLTA_COM_MUDANCAS);
beforeAll(() => {
  if (!algumReal) return;
  const pasta = temporaria(join(tmpdir(), 'sis-qdpx-real-modelo-'));
  criarProjetoQdpx(pasta).fechar();
  modelo = join(pasta, 'projeto');
}, 60_000);
afterAll(() => {
  for (const b of abertos.splice(0)) b.fechar();
  limparTemporarias();
});

function projeto(): Projeto {
  const pasta = join(temporaria(join(tmpdir(), 'sis-qdpx-real-')), 'projeto');
  cpSync(modelo, pasta, { recursive: true });
  const banco = abrirBanco(join(pasta, 'projeto.sqlite'));
  abertos.push(banco);
  return { pasta, banco };
}
async function analisar(p: Projeto, arquivo: string, rotulo: string): Promise<AnaliseGuardada> {
  const dir = mkdtempSync(join(tmpdir(), 'sis-qdpx-real-analise-'));
  copiaInstantanea(p.banco, join(dir, 'copia.sqlite'));
  let casamentos: CasamentosQdpx | null = null;
  const r = await analisarQdpx(
    { bytes: readFileSync(arquivo), nomeArquivo: 'volta.qdpx', pastaProjeto: p.pasta, copiaViva: join(dir, 'copia.sqlite'), destinoBase: join(dir, 'base.sqlite') },
    { aoCasar: (c) => (casamentos = c) },
  );
  if ('recusa' in r) throw new Error(`recusou: ${r.recusa}`);
  // só frases e contagens (os avisos já não levam texto de comentário)
  console.log(`${rotulo}: ${r.itens.length} itens, ${r.erros.length} erros; casamento ${JSON.stringify(casamentos)}; avisos:\n  ${r.avisos.join('\n  ') || '(nenhum)'}`);
  return r;
}
const ehDe = (i: ItemComOperacoes, a: Alvo) => i.alvo?.video === a.video && i.alvo.id === a.id;
const citacao = (i: ItemComOperacoes) => (i.operacoes[0] as { citacao?: string }).citacao ?? '';

/**
 * A limpeza do fixture (LEIA-ME; decisão do coordenador): sem `.docx`; todo usuário do ATLAS.ti como "Pessoa de teste",
 * menos o "Sistemica" da ida, que fica (dois usuários com o mesmo nome colidiriam na chave `usuario` de `qdpx_guid`).
 */
async function conferirLimpeza(arquivo: string): Promise<void> {
  const bytes = readFileSync(arquivo);
  const zip = await lerZip(bytes, { entradas: 60_000, porArquivo: 64 * 1024 * 1024, total: 512 * 1024 * 1024, ignorar: (n) => /\.docx$/i.test(n) });
  expect([...zip.keys()].filter((n) => /\.docx$/i.test(n))).toEqual([]);
  const r = await lerQdpx(bytes, { idProjeto: ID_PROJETO_QDPX });
  if ('recusa' in r) throw new Error(`recusou: ${r.recusa}`);
  // o "Sistemica" fica (pelo nome, ou pelo GUID da ida se o ATLAS.ti o manteve); cada nome no máximo uma vez
  const sistemica = guidCalculado(ID_PROJETO_QDPX, 'usuario', 'Sistemica').toUpperCase();
  for (const u of r.usuarios) expect(u.nome, `usuário ${u.guid ?? '(sem GUID)'}`).toMatch(/^(Sistemica|Pessoa de teste( \d+)?)$/);
  for (const u of r.usuarios) if (u.guid === sistemica) expect(u.nome).toBe('Sistemica');
  for (const nome of new Set(r.usuarios.map((u) => u.nome))) expect(r.usuarios.filter((u) => u.nome === nome).length, nome).toBeLessThanOrEqual(1);
}

// O que o ATLAS.ti 26.2 faz com a ida, visto nos dois arquivos reais (e que a importação trata sem mexer em nada):
// - tira os espaços das pontas do texto (Laje C0009 termina com espaço; Eduardo C0016 começa e termina com espaços): o
//   texto difere, e nada desses documentos se importa;
// - em texto NFD (Eduardo C0013, marcas combinantes), as citações depois de uma marca saem deslocadas: os GUIDs as
//   seguram, com o aviso de redimensionada (8 codificações).
const DOCS_APARADOS = `${AVISOS_QDPX.textoDiferente} (2): Laje C0009, Eduardo C0016.`;
const NFD_DESLOCADAS = `${AVISOS_QDPX.redimensionada} (8): ${Array(8).fill('Eduardo C0013').join(', ')}.`;

describe.skipIf(!existsSync(VOLTA_SEM_MUDANCA))('volta real do ATLAS.ti sem mudança (Parte 1 do roteiro)', () => {
  test('limpa (sem .docx, usuários "Pessoa de teste") e, analisada, dá zero itens, zero erros e só os avisos do ATLAS.ti', async () => {
    await conferirLimpeza(VOLTA_SEM_MUDANCA);
    const a = await analisar(projeto(), VOLTA_SEM_MUDANCA, 'volta-sem-mudanca');
    expect(a.erros).toEqual([]);
    expect(a.itens).toEqual([]);
    // a quebra final do ATLAS.ti não dá aviso; as pontas aparadas e o NFD dão (acima)
    expect(a.avisos).toEqual([DOCS_APARADOS, NFD_DESLOCADAS]);
  });
});

describe.skipIf(!existsSync(VOLTA_COM_MUDANCAS))('volta real do ATLAS.ti com as mudanças (Parte 3 do roteiro)', () => {
  test('cada mudança do roteiro vira o item (ou o aviso) certo, e nada mais; aplicada, a exportação seguinte leva os GUIDs do ATLAS.ti', async () => {
    await conferirLimpeza(VOLTA_COM_MUDANCAS);
    const p = projeto();
    const a = await analisar(p, VOLTA_COM_MUDANCAS, 'volta-com-mudancas');
    expect(a.erros).toEqual([]);
    // As mudanças feitas (anotacoes.txt), pelo conector MCP do ATLAS.ti e pela tela (13):
    //  1. Eduardo C0010, citação dupla: Acompanhamento tirado (fica Decreto);
    //  2. Eduardo C0010: citação nova "alguém pergunta pelo reajuste" com o código novo "Teste reajuste" (raiz);
    //  3. Laje C0017: "Custo da obra" tirado de "la obra es cara" (a citação fica sem código);
    //  4. Laje C0017: Segurança acrescentado a "La obra es necesaria";
    //  5. Decreto → "Decreto renomeado";  6. a pasta Institucional → "Institucional renomeado";
    //  7. "Teste novo na pasta" (pasta Custo) e "Teste solto na raiz";  8. "Crítica à transparência" apagado;
    //  9. Eduardo C0016: citação que atravessa a quebra (o documento é um dos aparados: não entra); Eduardo C0010: citação
    //     até o fim, "Quarta linha só com LF.", com "Teste solto na raiz" (o ATLAS.ti corta a quebra final que ele mesmo põe);
    // 10. redimensionar: não feito (o conector não redimensiona e a tela do ATLAS.ti falhou); o NFD já cobre o caminho;
    // 11. memo;  12. Acompanhamento movido de Engajamento para Risco (Engajamento e Gestão ficam vazias e o ATLAS.ti não
    //     exporta pasta vazia);  13. "Ironia sobre uma frase" mesclado em "Ironia sobre um plano".
    const resumo = a.itens.map((i) => [i.tipo, i.alvo ? `${i.alvo.video}:${i.alvo.id}` : '-', i.codigo, i.tipo === 'codigo.adicionar' ? citacao(i) : i.arquivo, i.marcado]);
    expect(resumo).toEqual([
      ['codigo.criar', '-', 'ATLAS-1', 'Teste novo na pasta', true], // 7
      ['codigo.criar', '-', 'ATLAS-2', 'Teste reajuste', true], // 2
      ['codigo.criar', '-', 'ATLAS-3', 'Teste solto na raiz', true], // 7
      ['categoria.renomear', '-', 'DECRETO', 'Decreto renomeado', true], // 5
      ['codigo.remover', 'L:C0017', 'CUSTO-OBRA', '', true], // 3
      ['codigo.adicionar', 'L:C0017', 'SEG', 'La obra es necesaria', true], // 4
      ['codigo.adicionar', 'E:C0007', 'PLAN-IRONIA', expect.any(String), true], // 13: o que ficou ganha as citações do outro
      ['codigo.remover', 'E:C0010', 'ACOMPANHAR', '', false], // 1, desmarcada: a supercategoria dele não está no arquivo (12)
      ['codigo.adicionar', 'E:C0010', 'ATLAS-2', 'alguém pergunta pelo reajuste', true], // 2, depois do emoji, da família e da bandeira
      ['codigo.adicionar', 'E:C0010', 'ATLAS-3', 'Quarta linha só com LF.', true], // 9, até o fim
    ]);
    const item = (tipo: string, codigo: string) => a.itens.find((i) => i.tipo === tipo && i.codigo === codigo)!;
    const novo = item('codigo.criar', 'ATLAS-2');
    const reajuste = a.itens.find((i) => i.tipo === 'codigo.adicionar' && i.codigo === 'ATLAS-2')!;
    expect(reajuste.dependeDe).toEqual([novo.id]);
    expect(reajuste.motivo).toBe('ATLAS.ti: Pessoa de teste');
    expect((item('codigo.criar', 'ATLAS-1').operacoes[0] as { supercategoria: string }).supercategoria).toBe('Custo');
    expect((item('codigo.criar', 'ATLAS-3').operacoes[0] as { supercategoria: string }).supercategoria).toBe(SUPERCATEGORIA_NOVOS);
    expect(a.itens.some((i) => i.alvo !== null && ehDe(i, ALVO_ESTRANHO_2))).toBe(false);

    expect(a.avisos).toEqual([
      DOCS_APARADOS,
      `${AVISOS_QDPX.codigoApagado} (2): código CRITICA-TRANSPARENCIA, código FRASE-IRONIA.`, // 8 e 13
      `${AVISOS_QDPX.paiApagado} (2): supercategoria Engajamento, supercategoria Gestão.`, // 12 e 8: pastas vazias
      `${AVISOS_QDPX.paiRenomeado} (1): supercategoria Institucional.`, // 6
      NFD_DESLOCADAS,
      `${AVISOS_QDPX.memos} (1): memo 1 do arquivo.`, // 11
    ]);

    // aplicar tudo: um lote; reconstruir igual; a exportação seguinte não recusa e leva os GUIDs do ATLAS.ti do código, da
    // Coding e da seleção novos; a mesma volta de novo → zero itens; desfazer volta e reconstruir continua igual
    const pilha = new Pilha();
    const r = await aplicarImportacao(p.banco, a, new Set(a.itens.map((i) => i.id)), contexto(), { criarBackup: async () => undefined, projetoAberto: () => true });
    if ('recusa' in r) throw new Error(`recusou: ${r.recusa}`);
    pilha.registrar(r.lote, r.descricao, p.banco);
    expect(conferirReconstrucao(p.pasta, p.banco)).toEqual({ igual: true, diferencas: [] });
    const ida2 = montarQdpx(p.banco, lerMarca(p.banco));
    const app = p.banco.prepare('SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = ? AND ativa = 1').get(ALVO_DIFICIL.video, ALVO_DIFICIL.id, novo.codigo) as { id: number };
    const selecao = reajuste.guids.find((g) => 'chave' in g && g.chave.startsWith('trecho:'));
    const guids = [
      guidDe(p.banco, 'codigo', novo.codigo!),
      guidDe(p.banco, 'selecao', `codificacao:${Number(app.id)}`),
      selecao && 'chave' in selecao ? guidDe(p.banco, 'selecao', selecao.chave) : null,
    ];
    for (const g of guids) {
      expect(g, 'GUID do ATLAS.ti gravado (código, Coding e seleção novos)').not.toBeNull();
      expect(ida2.qde).toContain(`"${g!.toUpperCase()}"`);
    }
    expect((await analisar(p, VOLTA_COM_MUDANCAS, 'volta-com-mudancas de novo')).itens).toEqual([]);
    pilha.desfazer(p.banco, contexto());
    expect(conferirReconstrucao(p.pasta, p.banco)).toEqual({ igual: true, diferencas: [] });
  });
});
