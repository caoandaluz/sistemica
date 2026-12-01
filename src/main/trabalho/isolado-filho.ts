// Entrada do processo isolado (revisão da Tarefa 7, Critical): no app, um `utilityProcess` do Electron, carregado pelo
// principal pelo `?modulePath` do electron-vite (um arquivo próprio em out/main). Atende um pedido com as tarefas do
// registro e sai (o principal o termina quando a resposta chega).
import { servirIsolado } from './isolado-servir';
import { TAREFAS_ISOLADAS } from './isolado-tarefas';

servirIsolado(TAREFAS_ISOLADAS);
