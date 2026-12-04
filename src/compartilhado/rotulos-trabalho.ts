// Os rótulos do progresso (`tarefa.progresso`, contrato 4, v1.9) dos trabalhos que a interface dispara e acompanha, iguais
// aos que o principal manda (um teste de unidade, `tests/unit/main/rotulos-trabalho.test.ts`, confere). A interface não
// importa os módulos do principal; a análise do QDPX tem o rótulo dela, e a tela aceita qualquer rótulo que comece com
// "Analisando".
export const ROTULOS_TRABALHO = {
  planilha: 'Exportando a tabela mestre',
  qdpx: 'Exportando o QDPX',
  pacote: 'Exportando o pacote do projeto',
  analisar: 'Analisando a planilha',
  bancoDoPacote: 'Conferindo o banco do pacote',
} as const;
