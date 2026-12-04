// Entrada da thread dos trabalhos fora da janela (contrato 4, v1.9), carregada pelo principal pelo `?modulePath` do
// electron-vite (um arquivo próprio em out/main). Serve os trabalhos do registro.
import { parentPort, workerData } from 'node:worker_threads';
import { TRABALHOS } from './registro';
import { servir } from './servir';

if (parentPort) servir(parentPort, workerData, TRABALHOS);
