import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ_FICTICIO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../fixtures/projeto-ficticio',
);
export const VIDEO_TESTE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../fixtures/midia/teste-20s.mp4',
);
export const fixture = (relativo: string): string => path.join(RAIZ_FICTICIO, relativo);
