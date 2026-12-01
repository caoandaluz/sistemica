// GANCHO PARA OS ARQUIVOS REAIS DO ATLAS.ti (Tarefa 9; roteiro do Step 5 da Tarefa 8, `passo5-atlas-checklist.md` e
// `ROTEIRO.md`). O ATLAS.ti 26.2 importa o `ida-ficticio.qdpx` (fictício) e devolve dois arquivos, que entram em
// `tests/fixtures/qdpx/` depois da limpeza (sem `.docx`, todo `User` como "Pessoa de teste", anotado no LEIA-ME):
// - `volta-sem-mudanca.qdpx` (Parte 1 do roteiro: importar e exportar sem mexer);
// - `volta-com-mudancas.qdpx` (Parte 3: as mudanças do roteiro).
// Cada describe PULA enquanto o arquivo dele não existe. As expectativas são as que seguem do roteiro; os valores exatos
// de cada mudança (qual código, qual citação) ficam para quando os arquivos e o `anotacoes.txt` chegarem: os pontos
// marcados com "PREENCHER" dizem o que conferir. As contagens do casamento (pelo GUID ou pelo nome/trecho) vão para a
// saída do teste, só números.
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
const comecaCom = (avisos: readonly string[], frase: string) => avisos.filter((x) => x.startsWith(`${frase} (`));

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
  for (const u of r.usuarios) expect(['Sistemica', 'Pessoa de teste'], `usuário ${u.guid ?? '(sem GUID)'}`).toContain(u.nome);
  for (const u of r.usuarios) if (u.guid === sistemica) expect(u.nome).toBe('Sistemica');
  for (const nome of ['Sistemica', 'Pessoa de teste']) expect(r.usuarios.filter((u) => u.nome === nome).length, nome).toBeLessThanOrEqual(1);
}

describe.skipIf(!existsSync(VOLTA_SEM_MUDANCA))('volta real do ATLAS.ti sem mudança (Parte 1 do roteiro)', () => {
  test('limpa (sem .docx, usuários "Pessoa de teste") e, analisada, dá zero itens, zero erros e zero avisos', async () => {
    await conferirLimpeza(VOLTA_SEM_MUDANCA);
    const a = await analisar(projeto(), VOLTA_SEM_MUDANCA, 'volta-sem-mudanca');
    expect(a.erros).toEqual([]);
    expect(a.itens).toEqual([]);
    // a quebra final do ATLAS.ti não dá aviso; documento com texto diferente daria (a saída diz por quê: quebras, NFC, outro)
    expect(a.avisos).toEqual([]);
  });
});

describe.skipIf(!existsSync(VOLTA_COM_MUDANCAS))('volta real do ATLAS.ti com as mudanças (Parte 3 do roteiro)', () => {
  test('cada mudança do roteiro vira o item (ou o aviso) certo, e nada mais; aplicada, a exportação seguinte leva os GUIDs do ATLAS.ti', async () => {
    await conferirLimpeza(VOLTA_COM_MUDANCAS);
    const p = projeto();
    const a = await analisar(p, VOLTA_COM_MUDANCAS, 'volta-com-mudancas');
    expect(a.erros).toEqual([]);
    const tipos = (t: string) => a.itens.filter((i) => i.tipo === t);
    const usados = new Set<string>();
    const livres = (t: string) => tipos(t).filter((i) => !usados.has(i.id));
    const pegar = (i: ItemComOperacoes | undefined, o: string): ItemComOperacoes => {
      expect(i, o).toBeDefined();
      usados.add(i!.id);
      return i!;
    };
    const textoDoComentario = (alvo: Alvo) => (p.banco.prepare('SELECT texto FROM comentario WHERE video = ? AND id = ?').get(alvo.video, alvo.id) as { texto: string }).texto;

    // primeiro os passos que fixam documento e citação (9 e 10), para o passo 4 não tomar um deles
    // 9. em Eduardo C0016, uma citação que atravessa uma quebra de linha; outra até o fim de um documento
    pegar(livres('codigo.adicionar').find((i) => ehDe(i, ALVO_ESTRANHO_2) && citacao(i).includes('\n')), '9. atravessa a quebra');
    pegar(
      livres('codigo.adicionar').find((i) => i.alvo !== null && citacao(i).trim() !== '' && textoDoComentario(i.alvo).trimEnd().endsWith(citacao(i).trimEnd())),
      '9. até o fim do documento',
    );
    // 10. uma citação redimensionada: com os GUIDs mantidos, aviso; sem eles, retirada e acréscimo do mesmo código no mesmo comentário
    if (comecaCom(a.avisos, AVISOS_QDPX.redimensionada).length === 0) {
      const r = pegar(
        livres('codigo.remover').find((x) => livres('codigo.adicionar').some((y) => y.codigo === x.codigo && ehDe(y, x.alvo!))),
        '10. redimensionada sem GUID: retirada',
      );
      pegar(livres('codigo.adicionar').find((y) => y.codigo === r.codigo && ehDe(y, r.alvo!)), '10. redimensionada sem GUID: acréscimo');
    }
    // 1. tira ACOMPANHAR da citação dupla de Eduardo C0010; DECRETO fica
    pegar(livres('codigo.remover').find((i) => ehDe(i, ALVO_DIFICIL) && i.codigo === 'ACOMPANHAR'), '1. ACOMPANHAR retirado');
    expect(tipos('codigo.remover').some((i) => ehDe(i, ALVO_DIFICIL) && i.codigo === 'DECRETO')).toBe(false);
    // 2. citação nova "alguém pergunta pelo reajuste" com o código novo "Teste reajuste"
    const novo = pegar(livres('codigo.criar').find((i) => i.arquivo === 'Teste reajuste'), '2. código novo');
    const reajuste = pegar(
      livres('codigo.adicionar').find((i) => ehDe(i, ALVO_DIFICIL) && i.codigo === novo.codigo && citacao(i) === 'alguém pergunta pelo reajuste'),
      '2. a citação parcial exata, depois do emoji e da bandeira',
    );
    expect(reajuste.dependeDe).toEqual([novo.id]);
    expect(reajuste.motivo).toBe('ATLAS.ti: Pessoa de teste');
    // 3. Laje C0017: um código tirado de uma citação
    pegar(livres('codigo.remover').find((i) => ehDe(i, { video: 'L', id: 'C0017' })), '3. retirada em Laje C0017');
    // 5. um código renomeado (PREENCHER: qual; o roteiro sugere DECRETO → "Decreto renomeado")
    pegar(livres('categoria.renomear')[0], '5. renomeação');
    // 7. um código novo dentro de um pai nosso e outro na raiz
    const outros = livres('codigo.criar');
    const supers = outros.map((i) => (i.operacoes[0] as { supercategoria: string }).supercategoria);
    expect(supers.some((s) => s !== SUPERCATEGORIA_NOVOS), '7. código novo dentro de um pai nosso').toBe(true);
    expect(supers.some((s) => s === SUPERCATEGORIA_NOVOS), '7. código novo na raiz').toBe(true);
    for (const i of outros) usados.add(i.id);
    // 4. um código que já existe acrescentado a uma citação que já existe (PREENCHER: o documento e o código do anotacoes.txt)
    pegar(livres('codigo.adicionar').find((i) => !(i.codigo ?? '').startsWith('ATLAS-')), '4. acréscimo de um código existente');

    // os avisos, fechados: 6 (pai renomeado), 8 (código apagado), 11 (memo) e, se o GUID ficou, 10 (redimensionada); nenhum
    // de documento ausente, texto diferente, pai apagado, R17 apagado ou retiradas demais
    expect(comecaCom(a.avisos, AVISOS_QDPX.paiRenomeado), '6. código-pai renomeado').toHaveLength(1);
    expect(comecaCom(a.avisos, AVISOS_QDPX.codigoApagado), '8. código apagado').toHaveLength(1);
    expect(comecaCom(a.avisos, AVISOS_QDPX.memos), '11. memo').toHaveLength(1);
    const permitidos = [AVISOS_QDPX.paiRenomeado, AVISOS_QDPX.codigoApagado, AVISOS_QDPX.memos, AVISOS_QDPX.redimensionada];
    expect(a.avisos.filter((x) => !permitidos.some((f) => x.startsWith(`${f} (`)))).toEqual([]);

    // passos opcionais do roteiro (o principal os acrescenta ao ROTEIRO.md): mover um código para outro pai não dá item
    // (casa pelo GUID; a supercategoria não se importa); juntar dois códigos dá "código apagado" para o que sumiu e
    // acréscimos do outro nas citações dele. Tolerante: os acréscimos que sobram só valem se o aviso de código apagado
    // lista mais de um código (o apagado do passo 8 e o juntado).
    const sobra = a.itens.filter((i) => !usados.has(i.id));
    const apagados = Number(/\((\d+)\):/.exec(comecaCom(a.avisos, AVISOS_QDPX.codigoApagado)[0] ?? '')?.[1] ?? 0);
    if (sobra.length && apagados > 1) expect(sobra.every((i) => i.tipo === 'codigo.adicionar' && !(i.codigo ?? '').startsWith('ATLAS-'))).toBe(true);
    else expect(sobra.map((i) => [i.id, i.tipo])).toEqual([]);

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
