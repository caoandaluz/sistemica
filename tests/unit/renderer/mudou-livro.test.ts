import { describe, expect, it } from 'vitest';
import { avisarMudou, lojaAtualizacao } from '../../../src/renderer/estado/app';

// `mudou: 'livro'` (contrato 3.2, v1.9): um nome de código mudou ou um código entrou; a interface relê o livro (a Tabela
// mestre, a Ficha, a análise e o livro de códigos) pela versão de `atualizar`, uma vez por lote.

describe("mudou: 'livro'", () => {
  it('relê o livro uma vez; esquema e atores sozinhos não mexem na versão', async () => {
    const antes = lojaAtualizacao.obter().versao;
    await avisarMudou(['livro']);
    expect(lojaAtualizacao.obter().versao).toBe(antes + 1);
    await avisarMudou(['esquema', 'atores']);
    expect(lojaAtualizacao.obter().versao).toBe(antes + 1);
    await avisarMudou(['esquema', 'livro']);
    expect(lojaAtualizacao.obter().versao).toBe(antes + 2);
    await avisarMudou([]);
    expect(lojaAtualizacao.obter().versao).toBe(antes + 2);
  });
});
