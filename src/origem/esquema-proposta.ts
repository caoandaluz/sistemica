// Esquema "proposta do especialista" (contrato 2.7, v1.8): só ids de código e nomes de grupo. Criado uma única vez por
// projeto, como rascunho, na abertura para escrita (evento `esquema.propor`), depois de conferido com o livro: os
// códigos que faltam no livro ou estão desativados saem, um grupo que fica vazio sai e um nome igual ao de uma
// supercategoria ganha o sufixo " (grupo)" (contrato 2.5). Os códigos de cada grupo estão na ordem do livro real
// (`ORDEM_CODIGOS`, `src/origem/codigos.ts`), a ordem em que `esquema.salvar` grava (revisão final da Etapa 3).
import type { Esquema } from '../compartilhado/esquema';

export const ESQUEMA_PROPOSTO: Esquema = {
  formato: 1,
  nome: 'Proposta do especialista',
  grupos: [
    { id: 'alinhamento', nome: 'Alinhamento transnacional da direita', modo: 'agrupar', codigos: ['REGIAO', 'DIR', 'LIB', 'EUA'] },
    { id: 'nacionalismo', nome: 'Nacionalismo', modo: 'agrupar', codigos: ['PATRIA', 'EUROPA', 'ISLA'] },
    { id: 'valores', nome: 'Valores e pautas morais', modo: 'agrupar', codigos: ['MORAL', 'REL-POL', 'BEMMAL'] },
    { id: 'conspiracao', nome: 'Conspiração', modo: 'agrupar', codigos: ['FORO', 'GLOB', 'GEO', 'INST'] },
  ],
};
