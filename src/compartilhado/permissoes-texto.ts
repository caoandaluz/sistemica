// As frases do modo administrador mostradas em Configurações (desenho 7.10; contrato 4.2, v1.9), lidas também pela
// interface. A regra de verdade está em `src/main/permissoes.ts`; um teste confere que cada canal ou operação `admin` de
// lá aparece numa frase daqui.
export const DESCRICAO_ADMIN: { semAdmin: string[]; comAdmin: string[]; tambemAdmin: string[] } = {
  semAdmin: [
    'Mudar estado, posição e ironia.',
    'Anotar e escrever o comentário rápido.',
    'Aprovar ou recusar as perguntas e ampliações de Verificar.',
  ],
  comAdmin: ['Adicionar e remover códigos.', 'Renomear categorias.', 'Aplicar esquemas de agrupamento.', 'Importar planilhas e arquivos do ATLAS.ti.'],
  tambemAdmin: ['Restaurar pontos e backups e substituir pela reconstrução também pedem o modo administrador.'],
};
