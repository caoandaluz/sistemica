import { beforeEach, describe, expect, test } from 'vitest';
import { EsquemaZ, type Esquema } from '../../../src/compartilhado/esquema';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { abrirProjeto, recarregarTudo } from '../../../src/renderer/estado/app';
import type { EsquemaSalvo } from '../../../src/compartilhado/tipos';
import { lojaRecorte, pararSimulacao, reiniciarRecorte } from '../../../src/renderer/analise/lojaRecorte';
import {
  abrirNoRascunho,
  conferirVinculo,
  conferirVinculoAgora,
  MOTIVO_SEM_CONFERIR,
  adicionarAoGrupo,
  apagar,
  desfazerRascunho,
  desligarSalvo,
  marcarSalvo,
  MAXIMO_HISTORICO,
  simularRascunho,
  criarComCategorias,
  juntar,
  lojaAgrupar,
  rascunhoAtual,
  recomecar,
  reiniciarAgrupar,
  renomear,
  selecionar,
  sincronizar,
  tirarCategorias,
  trocarModo,
} from '../../../src/renderer/agrupar/lojaAgrupar';
import { esquema, LIVRO } from './analise/apoio';

// O rascunho da janela Agrupar (decisão da Tarefa 9a, em docs/decisoes/revisao-etapa3.md): nasce do esquema ativo (ou
// vazio); sem mudanças, acompanha o ativo quando ele muda (lote, desfazer, refazer, restauração, recarregarTudo); com
// mudanças, fica como está, com aviso; o livro que muda tira o que não está mais ativo; outro projeto começa do zero.

const ATIVO: Esquema = esquema([{ id: 'g1', nome: 'Primeiro', modo: 'agrupar', codigos: ['A1', 'A2'] }], 'Ativo');
const OUTRO: Esquema = esquema([{ id: 'h', nome: 'Outro grupo', modo: 'fundir', codigos: ['C1'] }], 'Outro');
const nome = (c: string) => LIVRO.find((x) => x.id === c)?.nome ?? c;
const s = () => lojaAgrupar.obter();
const valido = () => expect(EsquemaZ.safeParse(rascunhoAtual()).success).toBe(true);

beforeEach(() => reiniciarAgrupar());

describe('de onde o rascunho vem', () => {
  test('sem esquema ativo: vazio; com esquema ativo: uma cópia dele', () => {
    sincronizar('p', null, LIVRO);
    expect(rascunhoAtual()).toEqual({ formato: 1, nome: 'Novo esquema', grupos: [] });
    expect(s().alterado).toBe(false);
    reiniciarAgrupar();
    sincronizar('p', ATIVO, LIVRO);
    expect(rascunhoAtual()).toEqual(ATIVO);
    expect(s().mensagem).toBeNull();
  });

  test('um esquema ativo velho (código desativado no livro) entra conferido com o livro', () => {
    const velho = esquema([{ id: 'v', nome: 'Velho', modo: 'agrupar', codigos: ['X9', 'C1'] }]);
    sincronizar('p', velho, LIVRO);
    expect(rascunhoAtual()!.grupos).toEqual([{ id: 'v', nome: 'Velho', modo: 'agrupar', codigos: ['C1'] }]);
  });

  test('chamar de novo sem nada mudar não mexe no estado', () => {
    sincronizar('p', ATIVO, LIVRO);
    const antes = s();
    sincronizar('p', structuredClone(ATIVO), LIVRO);
    expect(s()).toBe(antes);
  });
});

describe('depois de lote, desfazer, refazer, restauração ou recarregarTudo (o esquema ativo relido)', () => {
  test('sem mudanças, o rascunho acompanha o novo ativo, com aviso; a seleção fica', () => {
    sincronizar('p', null, LIVRO);
    selecionar(['B1'], 'B1');
    sincronizar('p', ATIVO, LIVRO);
    expect(rascunhoAtual()).toEqual(ATIVO);
    expect(s().alterado).toBe(false);
    expect(s().mensagem?.texto).toBe('O esquema ativo mudou; o rascunho agora parte de "Ativo".');
    expect(s().selecao).toEqual(['B1']);
    sincronizar('p', null, LIVRO);
    expect(rascunhoAtual()!.grupos).toEqual([]);
    expect(s().mensagem?.texto).toBe('O esquema ativo foi tirado; o rascunho recomeçou vazio.');
  });

  test('com mudanças, o rascunho sobrevive à troca do ativo, com aviso uma vez só', () => {
    sincronizar('p', null, LIVRO);
    criarComCategorias(LIVRO, 'agrupar', ['B1', 'B2']);
    const editado = rascunhoAtual();
    expect(s().alterado).toBe(true);
    sincronizar('p', ATIVO, LIVRO);
    expect(rascunhoAtual()).toBe(editado);
    expect(s().alterado).toBe(true);
    const aviso = s().mensagem;
    expect(aviso?.texto).toContain('O esquema ativo mudou. O seu rascunho continua como estava');
    sincronizar('p', structuredClone(ATIVO), LIVRO);
    expect(s().mensagem).toBe(aviso);
    // desfazer a aplicação: o ativo volta a ser nenhum; o rascunho continua
    sincronizar('p', null, LIVRO);
    expect(rascunhoAtual()).toBe(editado);
  });

  test('o novo ativo é o próprio rascunho (aplicado): volta a acompanhar, sem aviso', () => {
    sincronizar('p', null, LIVRO);
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    const aplicado = structuredClone(rascunhoAtual()!);
    const msg = s().mensagem;
    sincronizar('p', aplicado, LIVRO);
    expect(s().alterado).toBe(false);
    expect(s().mensagem).toBe(msg);
    sincronizar('p', ATIVO, LIVRO);
    expect(rascunhoAtual()).toEqual(ATIVO);
  });

  test('"Recomeçar do esquema ativo" descarta as mudanças', () => {
    sincronizar('p', ATIVO, LIVRO);
    trocarModo('g1', 'fundir');
    expect(s().alterado).toBe(true);
    recomecar(ATIVO, LIVRO);
    expect(rascunhoAtual()).toEqual(ATIVO);
    expect(s().alterado).toBe(false);
    sincronizar('p', OUTRO, LIVRO);
    expect(rascunhoAtual()).toEqual(OUTRO);
  });

  test('o livro mudou (restauração desativou um código): sai do rascunho e da seleção, com aviso; o rascunho continua editado', () => {
    sincronizar('p', ATIVO, LIVRO);
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    selecionar(['A2', 'C1'], 'A2');
    const livro = LIVRO.map((c) => (c.id === 'A2' || c.id === 'B1' ? { ...c, ativo: false } : c));
    sincronizar('p', ATIVO, livro);
    expect(rascunhoAtual()!.grupos.map((g) => [g.id, g.codigos])).toEqual([['g1', ['A1']]]);
    expect(s().selecao).toEqual(['C1']);
    expect(s().alterado).toBe(true);
    expect(s().mensagem?.texto).toBe('2 categorias saíram do rascunho porque não estão mais ativas no livro (A2, B1). O grupo "Novo grupo" ficou vazio e saiu.');
    valido();
  });

  test('outro projeto (ou o mesmo aberto de novo) começa do zero', async () => {
    sincronizar('p', null, LIVRO);
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    selecionar(['C1'], 'C1');
    sincronizar('q', null, LIVRO);
    expect(rascunhoAtual()!.grupos).toEqual([]);
    expect(s().selecao).toEqual([]);
    expect(s().alterado).toBe(false);
    // abrir um projeto pelo caminho do app também zera
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    definirApi(criarApiSimulada());
    await abrirProjeto('x');
    expect(rascunhoAtual()).toBeNull();
    expect(s().projeto).toBeNull();
  });
});

describe('edição pelo rascunho', () => {
  beforeEach(() => sincronizar('p', null, LIVRO));

  test('criar pela seleção: limpa a seleção, abre o nome e põe o foco no grupo', () => {
    selecionar(['B2', 'A1'], 'A1');
    const id = criarComCategorias(LIVRO, 'fundir');
    expect(id).toBe('novo-grupo');
    expect(rascunhoAtual()!.grupos).toEqual([{ id: 'novo-grupo', nome: 'Novo grupo', modo: 'fundir', codigos: ['A1', 'B2'] }]);
    expect(s().selecao).toEqual([]);
    expect(s().renomeando).toBe('novo-grupo');
    expect(s().foco).toBe('novo-grupo');
    expect(s().mensagem?.texto).toBe('Grupo "Novo grupo" criado no modo Fundir com 2 categorias. Dê um nome a ele.');
    valido();
  });

  test('recusa: o motivo vira alerta e nada muda', () => {
    selecionar(['SEM'], 'SEM');
    expect(criarComCategorias(LIVRO, 'agrupar')).toBeNull();
    expect(rascunhoAtual()!.grupos).toEqual([]);
    expect(s().mensagem).toMatchObject({ texto: 'O SEM não entra em nenhum grupo.', alerta: true });
    expect(s().alterado).toBe(false);
  });

  test('adicionar, renomear, mudar o modo, tirar, juntar e apagar', () => {
    criarComCategorias(LIVRO, 'agrupar', ['A1']);
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    const [g1, g2] = rascunhoAtual()!.grupos.map((g) => g.id) as [string, string];
    selecionar(['A2', 'C1'], 'A2');
    expect(adicionarAoGrupo(LIVRO, g1)).toBe(true);
    expect(s().selecao).toEqual([]);
    expect(s().mensagem?.texto).toBe('2 categorias no grupo "Novo grupo".');
    expect(rascunhoAtual()!.grupos[0]!.codigos).toEqual(['A1', 'A2', 'C1']);

    expect(renomear(LIVRO, g1, 'Religião')).toBe('"Religião" é o nome de uma supercategoria do livro. Escolha outro nome para o grupo.');
    expect(renomear(LIVRO, g1, 'Campo')).toBeNull();
    expect(s().renomeando).toBeNull();
    expect(rascunhoAtual()!.grupos[0]!.nome).toBe('Campo');
    // o mesmo nome: só fecha o campo
    const antes = rascunhoAtual();
    expect(renomear(LIVRO, g1, ' Campo ')).toBeNull();
    expect(rascunhoAtual()).toBe(antes);

    trocarModo(g2, 'fundir');
    expect(rascunhoAtual()!.grupos[1]!.modo).toBe('fundir');

    expect(tirarCategorias(['C1'], nome)).toBe(true);
    expect(s().mensagem?.texto).toBe('"Fé" saiu do grupo "Campo".');
    expect(tirarCategorias(['C1'], nome)).toBe(false);

    juntar(LIVRO, g1, g2);
    expect(rascunhoAtual()!.grupos).toEqual([{ id: g1, nome: 'Campo', modo: 'agrupar', codigos: ['A1', 'A2', 'B1'] }]);
    expect(s().mensagem?.texto).toBe('"Novo grupo 2" entrou em "Campo".');

    apagar(g1);
    expect(rascunhoAtual()!.grupos).toEqual([]);
    expect(s().mensagem?.texto).toBe('Grupo "Campo" apagado; as categorias dele voltaram a ficar fora de grupo.');
    expect(s().foco).toBeNull();
    valido();
  });

  test('mover a única categoria de um grupo para outro: o grupo vazio sai, com aviso', () => {
    criarComCategorias(LIVRO, 'agrupar', ['A1']);
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    const [g1, g2] = rascunhoAtual()!.grupos.map((g) => g.id) as [string, string];
    adicionarAoGrupo(LIVRO, g1, ['B1']);
    expect(rascunhoAtual()!.grupos.map((g) => g.id)).toEqual([g1]);
    expect(s().mensagem?.texto).toBe('1 categoria no grupo "Novo grupo". O grupo "Novo grupo 2" ficou vazio e saiu.');
    expect(g2).toBe('novo-grupo-2');
  });

  test('uma edição que não muda nada não marca o rascunho como mexido', () => {
    criarComCategorias(LIVRO, 'agrupar', ['A1']);
    lojaAgrupar.definir({ alterado: false });
    const g = rascunhoAtual()!.grupos[0]!.id;
    trocarModo(g, 'agrupar');
    adicionarAoGrupo(LIVRO, g, ['A1']);
    expect(s().alterado).toBe(false);
  });
});

describe('Tarefa 9b: desfazer no rascunho, esquemas salvos e simulação', () => {
  beforeEach(() => {
    reiniciarRecorte();
    sincronizar('p', null, LIVRO);
  });

  test('cada edição guarda o rascunho anterior; desfazer volta um passo e, de volta ao começo, "sem mudanças"', () => {
    expect(desfazerRascunho()).toBe(false);
    const vazio = rascunhoAtual();
    const g = criarComCategorias(LIVRO, 'agrupar', ['A1', 'B1'])!;
    const criado = rascunhoAtual();
    trocarModo(g, 'fundir');
    expect(s().historico).toEqual([vazio, criado]);
    expect(desfazerRascunho()).toBe(true);
    expect(rascunhoAtual()).toBe(criado);
    expect(s().alterado).toBe(true);
    expect(s().mensagem?.texto).toBe('Desfeito no rascunho: ele voltou a como estava antes da última mudança.');
    expect(desfazerRascunho()).toBe(true);
    expect(rascunhoAtual()).toBe(vazio);
    expect(s().alterado).toBe(false);
    expect(s().foco).toBeNull();
    expect(desfazerRascunho()).toBe(false);
  });

  test('desfazer depois de o livro mudar: o rascunho de antes volta conferido com o livro de agora', () => {
    criarComCategorias(LIVRO, 'agrupar', ['A1', 'A2']);
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    const livro = LIVRO.map((c) => (c.id === 'A2' ? { ...c, ativo: false } : c));
    expect(desfazerRascunho(livro)).toBe(true);
    expect(rascunhoAtual()!.grupos.map((g) => g.codigos)).toEqual([['A1']]);
    valido();
  });

  test('os rascunhos do histórico nunca mudam (imutáveis) e o histórico tem teto', () => {
    const g = criarComCategorias(LIVRO, 'agrupar', ['A1'])!;
    const congelado = structuredClone(s().historico);
    adicionarAoGrupo(LIVRO, g, ['A2']);
    renomear(LIVRO, g, 'Campo');
    expect(s().historico.slice(0, 1)).toEqual(congelado);
    for (let i = 0; i < MAXIMO_HISTORICO + 10; i++) trocarModo(g, i % 2 === 0 ? 'fundir' : 'agrupar');
    expect(s().historico).toHaveLength(MAXIMO_HISTORICO);
  });

  test('uma edição recusada ou que não muda nada não entra no histórico', () => {
    selecionar(['SEM'], 'SEM');
    criarComCategorias(LIVRO, 'agrupar');
    const g = criarComCategorias(LIVRO, 'agrupar', ['A1'])!;
    trocarModo(g, 'agrupar');
    expect(s().historico).toHaveLength(1);
  });

  test('abrir um esquema salvo: não acompanha o ativo; com o livro mudado, entra conferido e "com mudanças"', () => {
    criarComCategorias(LIVRO, 'agrupar', ['B1']);
    abrirNoRascunho({ id: 4, conteudo: OUTRO }, null, LIVRO);
    expect(rascunhoAtual()).toEqual(OUTRO);
    expect(s()).toMatchObject({ fonte: 'salvo', salvo: { id: 4, nome: 'Outro' }, alterado: false, historico: [] });
    expect(s().mensagem?.texto).toBe('O esquema salvo "Outro" foi aberto no rascunho.');
    sincronizar('p', ATIVO, LIVRO);
    expect(rascunhoAtual()).toEqual(OUTRO);
    expect(s().mensagem?.texto).toBe('O esquema ativo mudou. O rascunho continua com o esquema que você abriu.');
    const velho = esquema([{ id: 'v', nome: 'Velho', modo: 'agrupar', codigos: ['X9', 'C1'] }], 'Antigo');
    abrirNoRascunho({ id: 5, conteudo: velho }, ATIVO, LIVRO);
    expect(rascunhoAtual()!.grupos[0]!.codigos).toEqual(['C1']);
    expect(s().alterado).toBe(true);
    expect(s().mensagem?.texto).toBe('O esquema salvo "Antigo" foi aberto no rascunho. 1 categoria saiu porque não está mais ativa no livro (X9).');
    valido();
  });

  test('o livro mudou com um esquema salvo aberto: "alterado" compara com o salvo (o que partiu do ativo fica como na 9a)', () => {
    abrirNoRascunho({ id: 4, conteudo: OUTRO }, null, LIVRO);
    expect(s().alterado).toBe(false);
    const semC1 = LIVRO.map((c) => (c.id === 'C1' ? { ...c, ativo: false } : c));
    sincronizar('p', null, semC1);
    expect(rascunhoAtual()!.grupos).toEqual([]);
    expect(s().alterado).toBe(true);
    // o livro volta: o rascunho conferido não traz o grupo de volta, e continua diferente do salvo
    sincronizar('p', null, LIVRO);
    expect(s().alterado).toBe(true);
  });

  test('marcarSalvo: o rascunho que difere do que foi gravado continua "com mudanças"', () => {
    criarComCategorias(LIVRO, 'agrupar', ['A1']);
    const gravado = { ...rascunhoAtual()!, grupos: [] };
    marcarSalvo(3, gravado);
    expect(s()).toMatchObject({ fonte: 'salvo', salvo: { id: 3 }, alterado: true });
    marcarSalvo(3, rascunhoAtual()!);
    expect(s().alterado).toBe(false);
  });

  test('esquema novo (vazio): não acompanha o ativo', () => {
    abrirNoRascunho(null, null, LIVRO);
    expect(s()).toMatchObject({ fonte: 'novo', salvo: null, alterado: false });
    sincronizar('p', ATIVO, LIVRO);
    expect(rascunhoAtual()!.grupos).toEqual([]);
  });

  test('salvar zera "alterado" e liga o rascunho ao esquema salvo; mexer de novo e desfazer volta a "salvo, sem mudanças"', () => {
    const g = criarComCategorias(LIVRO, 'agrupar', ['A1'])!;
    expect(s().alterado).toBe(true);
    marcarSalvo(8, { ...rascunhoAtual()!, nome: 'Meu esquema' });
    expect(s()).toMatchObject({ fonte: 'salvo', salvo: { id: 8, nome: 'Meu esquema' }, alterado: false });
    expect(rascunhoAtual()!.nome).toBe('Meu esquema');
    expect(s().mensagem?.texto).toBe('Esquema "Meu esquema" salvo.');
    trocarModo(g, 'fundir');
    expect(s().alterado).toBe(true);
    desfazerRascunho();
    expect(s().alterado).toBe(false);
    // o novo ativo é o próprio rascunho (aplicado): continua ligado ao salvo, sem aviso
    const msg = s().mensagem;
    sincronizar('p', structuredClone(rascunhoAtual()!), LIVRO);
    expect(s()).toMatchObject({ fonte: 'salvo', alterado: false });
    expect(s().mensagem).toBe(msg);
    // desfazer a aplicação (o ativo volta a nenhum): o rascunho salvo fica
    sincronizar('p', null, LIVRO);
    expect(rascunhoAtual()!.nome).toBe('Meu esquema');
    desligarSalvo('Meu esquema');
    expect(s()).toMatchObject({ salvo: null, fonte: 'novo', alterado: true });
  });

  test('a simulação segue o rascunho até parar; parada, as edições não a religam', () => {
    expect(lojaRecorte.obter().simulacao).toBeNull();
    const g = criarComCategorias(LIVRO, 'agrupar', ['A1'])!;
    simularRascunho();
    expect(lojaRecorte.obter().simulacao).toBe(rascunhoAtual());
    trocarModo(g, 'fundir');
    expect(lojaRecorte.obter().simulacao).toBe(rascunhoAtual());
    desfazerRascunho();
    expect(lojaRecorte.obter().simulacao).toBe(rascunhoAtual());
    pararSimulacao();
    trocarModo(g, 'fundir');
    expect(lojaRecorte.obter().simulacao).toBeNull();
  });
});

describe('revisão final: códigos fora da ordem do livro e o vínculo com o esquema salvo depois de restaurar', () => {
  // um livro fictício cuja ordem difere da do esquema salvo: B2 vem antes de B1
  const INVERTIDO = LIVRO.map((c) => (c.id === 'B1' ? { ...c, ordem: 4 } : c.id === 'B2' ? { ...c, ordem: 3 } : c));
  const SALVO: Esquema = esquema([{ id: 'e', nome: 'Eleições', modo: 'agrupar', codigos: ['B1', 'B2'] }], 'Proposta');
  const TROCADO: Esquema = esquema([{ id: 'f', nome: 'Fé', modo: 'fundir', codigos: ['C1'] }], 'Proposta');
  const linha = (id: number, conteudo: Esquema): EsquemaSalvo => ({ id, nome: conteudo.nome, atualizadoEm: '', conteudo });
  let lista: EsquemaSalvo[] | 'falha' = [];
  beforeEach(() => {
    reiniciarRecorte();
    lista = [];
    const api = criarApiSimulada();
    definirApi({
      ...api,
      esquema: {
        ...api.esquema!,
        listar: async () => {
          if (lista === 'falha') throw new Error('sem leitura');
          return lista;
        },
      },
    });
    sincronizar('p', null, INVERTIDO);
  });

  test('abrir um esquema salvo com os códigos em outra ordem: reordenado e "sem mudanças"; aplicado, o ativo é o mesmo', () => {
    abrirNoRascunho({ id: 1, conteudo: SALVO }, null, INVERTIDO);
    expect(rascunhoAtual()!.grupos[0]!.codigos).toEqual(['B2', 'B1']);
    expect(s()).toMatchObject({ fonte: 'salvo', alterado: false });
    expect(s().mensagem?.texto).toBe('O esquema salvo "Proposta" foi aberto no rascunho.');
    // o ativo vem com os bytes gravados (a ordem antiga): é o próprio rascunho, sem aviso
    const msg = s().mensagem;
    sincronizar('p', SALVO, INVERTIDO);
    expect(s()).toMatchObject({ fonte: 'salvo', alterado: false });
    expect(s().mensagem).toBe(msg);
  });

  test('o que partiu do ativo em outra ordem: reler o mesmo ativo não recomeça o rascunho nem avisa', () => {
    reiniciarAgrupar();
    sincronizar('p', SALVO, INVERTIDO);
    expect(rascunhoAtual()!.grupos[0]!.codigos).toEqual(['B2', 'B1']);
    const antes = s();
    sincronizar('p', structuredClone(SALVO), INVERTIDO);
    expect(s()).toBe(antes);
  });

  test('o livro muda só a ordem: o rascunho se reordena sem aviso e sem "com mudanças"', () => {
    abrirNoRascunho({ id: 1, conteudo: SALVO }, null, LIVRO);
    expect(rascunhoAtual()!.grupos[0]!.codigos).toEqual(['B1', 'B2']);
    const msg = s().mensagem;
    sincronizar('p', null, INVERTIDO);
    expect(rascunhoAtual()!.grupos[0]!.codigos).toEqual(['B2', 'B1']);
    expect(s().alterado).toBe(false);
    expect(s().mensagem).toBe(msg);
  });

  test('conferirVinculo: o mesmo conteúdo (em qualquer ordem) mantém o vínculo; id sumido ou outro conteúdo desliga, com alerta', () => {
    abrirNoRascunho({ id: 1, conteudo: SALVO }, null, INVERTIDO);
    expect(conferirVinculo([linha(1, SALVO)])).toBeNull();
    expect(conferirVinculo([linha(1, { ...SALVO, grupos: [{ ...SALVO.grupos[0]!, codigos: ['B2', 'B1'] }] })])).toBeNull();
    expect(conferirVinculo(null)).toBeNull();
    expect(s().salvo).toEqual({ id: 1, nome: 'Proposta' });
    // o mesmo id e o mesmo nome, outro conteúdo (ids reaproveitados depois de restaurar)
    expect(conferirVinculo([linha(1, TROCADO)])).toContain('mudou ou saiu');
    expect(s()).toMatchObject({ salvo: null, fonte: 'novo', alterado: true, base: '' });
    expect(s().mensagem?.alerta).toBe(true);
    // o rascunho continua na tela
    expect(rascunhoAtual()!.grupos[0]!.codigos).toEqual(['B2', 'B1']);
    // id que sumiu
    abrirNoRascunho({ id: 1, conteudo: SALVO }, null, INVERTIDO);
    expect(conferirVinculo([linha(2, SALVO)])).not.toBeNull();
    expect(s().salvo).toBeNull();
    // sem vínculo, nada a conferir
    expect(conferirVinculo([])).toBeNull();
  });

  test('depois de recarregarTudo (restauração), a loja relê a lista e desliga o vínculo que não vale mais', async () => {
    abrirNoRascunho({ id: 1, conteudo: SALVO }, null, INVERTIDO);
    lista = [linha(1, SALVO)];
    await recarregarTudo();
    expect(s().salvo).toEqual({ id: 1, nome: 'Proposta' });
    lista = [linha(1, TROCADO)];
    await recarregarTudo();
    expect(s()).toMatchObject({ salvo: null, fonte: 'novo', alterado: true });
    expect(s().mensagem?.texto).toContain('O rascunho continua na tela, sem estar salvo');
  });

  test('conferirVinculoAgora (antes de aplicar ou substituir): recusa o conteúdo trocado e a lista que não se lê', async () => {
    abrirNoRascunho({ id: 1, conteudo: SALVO }, null, INVERTIDO);
    lista = [linha(1, SALVO)];
    expect(await conferirVinculoAgora()).toBeNull();
    lista = 'falha';
    expect(await conferirVinculoAgora()).toBe(MOTIVO_SEM_CONFERIR);
    // sem ler a lista, o vínculo fica (nada se sabe dele), mas nada é gravado
    expect(s().salvo).toEqual({ id: 1, nome: 'Proposta' });
    lista = [linha(1, TROCADO)];
    expect(await conferirVinculoAgora()).toContain('nada foi aplicado nem substituído');
    expect(s().salvo).toBeNull();
    // sem vínculo: nada a conferir
    expect(await conferirVinculoAgora()).toBeNull();
  });

  test('salvo e gravado em outra ordem pelo principal: marcarSalvo e a conferência seguinte continuam valendo', async () => {
    criarComCategorias(INVERTIDO, 'agrupar', ['B1', 'B2']);
    const enviado = rascunhoAtual()!;
    marcarSalvo(7, enviado);
    // o principal grava na ordem do livro; aqui o livro de quem conferiu é o mesmo, mas a chave não depende da ordem
    lista = [linha(7, { ...enviado, grupos: enviado.grupos.map((g) => ({ ...g, codigos: [...g.codigos].reverse() })) })];
    expect(await conferirVinculoAgora()).toBeNull();
    expect(s()).toMatchObject({ salvo: { id: 7 }, alterado: false });
  });
});
