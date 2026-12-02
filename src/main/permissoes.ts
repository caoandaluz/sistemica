// Permissões de todos os canais num lugar só (contrato 4.2, v1.9; desenho 7.10, D2 = A). Todo canal registrado tem
// entrada aqui; o registro de canais (`canal()` em ipc.ts) recusa, na partida, um canal sem entrada e aplica as regras
// antes de validar a entrada e de abrir qualquer diálogo: `admin` com o modo administrador desligado → `Recusa`; `grava`
// com o projeto aberto só para leitura → `Recusa`. `por-operacao` é `lote.aplicar`: o motor exige o modo administrador
// para as operações de `operacaoExigeAdmin`. Os eventos do principal (`backup.aviso`, `app.antesDeFechar`,
// `tarefa.progresso`) não são canais e não entram. As frases de Configurações estão em
// `src/compartilhado/permissoes-texto.ts`.
import type { Operacao } from '../compartilhado/operacoes';

export type Acesso = 'comum' | 'admin' | 'por-operacao';
export type Permissao = { acesso: Acesso; grava: boolean };

const comum: Permissao = { acesso: 'comum', grava: false };
const comumGrava: Permissao = { acesso: 'comum', grava: true };
const admin: Permissao = { acesso: 'admin', grava: true };

/** A tabela da seção 4.2 do contrato. */
export const PERMISSOES: Readonly<Record<string, Permissao>> = {
  'app.versao': comum,
  'prova.banco': comum,
  'preferencias.obter': comum,
  'preferencias.mudar': comum,
  'app.prontoParaFechar': comum,

  'projeto.abrirPacote': comum,
  'projeto.embutido': comum,
  'projeto.listar': comum,
  'projeto.abrir': comum,
  // grava, mas existe para o projeto aberto só para leitura por banco danificado, ausente ou com cadeia quebrada
  'projeto.restaurarGuiado': comum,
  'projeto.mostrarPasta': comum,
  'projeto.exportarPacote': comum,
  'projeto.tamanhoPacote': comum,

  'tabela.obter': comum,
  'tabela.linhas': comum,
  'comentario.obter': comum,
  'transcricao.obter': comum,
  'livro.obter': comum,
  'livro.regras': comum,
  'livro.exemplos': comum,
  'pilha.obter': comum,

  'lote.aplicar': { acesso: 'por-operacao', grava: true },
  desfazer: comumGrava,
  refazer: comumGrava,
  'ponto.criar': comumGrava,
  'ponto.listar': comum,
  'ponto.restaurar': admin,

  'historico.consultar': comum,
  'historico.buscar': comum,
  'historico.eventos': comum,
  'historico.autores': comum,
  'historico.exportar': comum,
  'reconstruir.conferir': comum,
  'reconstruir.substituir': admin,

  'backup.criar': comumGrava,
  'backup.listar': comum,
  'backup.exportar': comum,
  'backup.escolherPasta': comum,
  'backup.restaurar': admin,

  'verificar.grupos': comum,
  'verificar.membros': comum,
  'revisao.revisadosHoje': comum,
  'verificar.responder': comumGrava,

  'esquema.listar': comum,
  'esquema.ativo': comum,
  'atores.listar': comum,
  'esquema.salvar': comumGrava,
  'esquema.apagar': comumGrava,
  'atores.classificar': comumGrava,
  'esquema.ativar': admin,

  'exportar.tabela': comum,
  'exportar.grafico': comum,
  'exportar.planilha': comum,
  'exportar.qdpx': comum,
  'exportar.escolherPasta': comum,
  // com e sem projeto, também em só leitura: não grava no projeto (contrato 4.2, v1.10)
  'diagnostico.exportar': comum,

  // não grava nada, mas só leva a importar.aplicar: em só leitura é recusado antes do diálogo
  'importar.analisar': admin,
  'importar.aplicar': admin,
  'importar.descartar': comum,
  'tarefa.cancelar': comum,

  // só registrado com o gancho de teste (contrato 4.1)
  'teste.trabalhoLento': comum,
};

/** Os canais `admin` (contrato 4.2: exatamente estes seis). */
export const CANAIS_ADMIN: readonly string[] = Object.keys(PERMISSOES).filter((n) => PERMISSOES[n]!.acesso === 'admin');

/** A recusa de cada canal `admin` com o modo desligado (as frases que as telas já mostravam). */
export const MENSAGEM_ADMIN_CANAL: Readonly<Record<string, string>> = {
  'esquema.ativar': 'Ligue o modo administrador em Configurações para aplicar um esquema.',
  'ponto.restaurar': 'Ligue o modo administrador em Configurações para restaurar um ponto de salvamento.',
  'backup.restaurar': 'Ligue o modo administrador em Configurações para restaurar um backup.',
  'reconstruir.substituir': 'Ligue o modo administrador em Configurações para substituir pela reconstrução.',
  'importar.analisar': 'Ligue o modo administrador em Configurações para importar.',
  'importar.aplicar': 'Ligue o modo administrador em Configurações para importar.',
};

/** A permissão do canal; canal sem entrada lança (o registro falha na partida, nunca em silêncio). */
export function exigirPermissao(nome: string): Permissao {
  const p = Object.hasOwn(PERMISSOES, nome) ? PERMISSOES[nome] : undefined;
  if (!p) throw new Error(`canal sem entrada em PERMISSOES: ${nome}`);
  return p;
}

/** D2 = A (desenho 7.10): adicionar, remover, reativar e criar códigos e renomear categorias pedem o modo administrador. */
export function operacaoExigeAdmin(op: Pick<Operacao, 'tipo'>): boolean {
  return op.tipo.startsWith('codigo.') || op.tipo === 'categoria.renomear';
}
