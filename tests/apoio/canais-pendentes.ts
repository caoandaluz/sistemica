// Canais da tabela de permissões (contrato 4.2, v1.9) que ainda não estão registrados no principal nem no preload:
// entram nas tarefas seguintes da Etapa 4. Os testes de permissões (unidade e ponta a ponta) conferem que todo canal
// registrado tem entrada em `PERMISSOES` e que a diferença entre as duas listas é exatamente esta; a tarefa que
// registrar um destes canais o tira daqui.
export const CANAIS_PENDENTES: readonly string[] = [
];
