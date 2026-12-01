import { expect, it } from 'vitest';
import { ROTULOS_TRABALHO } from '../../../src/compartilhado/rotulos-trabalho';
import { ROTULO_PLANILHA } from '../../../src/exportar/planilha-entrada';
import { ROTULO_QDPX } from '../../../src/exportar/qdpx-entrada';
import { ROTULO_ANALISAR } from '../../../src/main/importar/analisar-entrada';
import { ROTULO_BANCO_TRAZIDO } from '../../../src/main/projeto/bancoTrazido-entrada';
import { ROTULO_PACOTE } from '../../../src/main/projeto/exportarPacote-entrada';

it('os rótulos do progresso que a interface acompanha são os mesmos do principal', () => {
  expect(ROTULOS_TRABALHO).toEqual({ planilha: ROTULO_PLANILHA, qdpx: ROTULO_QDPX, pacote: ROTULO_PACOTE, analisar: ROTULO_ANALISAR, bancoDoPacote: ROTULO_BANCO_TRAZIDO });
});
