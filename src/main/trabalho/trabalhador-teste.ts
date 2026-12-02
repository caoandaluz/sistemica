// Entrada da thread dos trabalhos com o gancho de teste (contrato 4.1, v1.9): os trabalhos do app mais o do canal
// `teste.trabalhoLento`. O app só a usa com `SISTEMICA_TESTE=1`, fora do instalador; no instalador o arquivo existe,
// mas nada o carrega.
import { parentPort, workerData } from 'node:worker_threads';
import { TRABALHOS } from './registro';
import { servir } from './servir';
import { TRABALHOS_DE_TESTE_DO_APP } from './teste';

if (parentPort) servir(parentPort, workerData, { ...TRABALHOS, ...TRABALHOS_DE_TESTE_DO_APP });
