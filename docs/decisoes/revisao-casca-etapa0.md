# Revisão da casca (Etapa 0, Tarefas 2 a 5 e 4b)

26/11/2026. Revisor: Opus 5.5 em contexto novo, só leitura, sobre `main` em `f3cc41b` (organização do Fable: "Opus em contexto novo" para a casca). 14 achados; tratamento abaixo.

| ID | Gravidade | Achado | Tratamento |
|---|---|---|---|
| 1 | média | `transacao`: BEGIN que falha deixava o nível preso, e as próximas viravam SAVEPOINT (adiadas, não IMMEDIATE) | corrigido (`abrir.ts`); teste com duas conexões |
| 2 | média | `transacao`: ROLLBACK depois de o SQLite já ter desfeito escondia o erro original | corrigido (só desfaz se `isTransaction`; erro original sempre); função assíncrona recusada; testes |
| 3 | baixa-média | criação do banco não atômica no disco (queda no meio travava a próxima tentativa) | corrigido: monta em `projeto.sqlite.criando`, fsync, rename; teste de falha no meio e de sobra |
| 4 | baixa | backup deixava `.parcial` em falhas; sem fsync antes do rename | corrigido: limpeza em `finally`, fsync do arquivo e da pasta (fora do Windows) |
| 5 | média | CI só imprimia os fusíveis | corrigido: `scripts/conferir-fusiveis.cjs` compara e falha; CI também testa asar adulterado e depuração remota |
| 6 | baixa-média | "`allowScripts` não tem efeito no npm" | **recusado**: no npm 11.17 daqui o campo é aplicado. O binário do Electron só baixou depois de `npm approve-scripts electron`, e o npm avisa a cada instalação dos scripts não aprovados (esbuild, electron-winstaller) |
| 7 | baixa | `SISTEMICA_TESTE` ligava os ganchos também no instalador; `SISTEMICA_MIDIA` malformado derrubava a abertura | corrigido: ganchos só fora do instalador; erro de registro só vai para o console. Conferido: no binário empacotado, `SISTEMICA_TESTE=1 SISTEMICA_MIDIA=X=C:/Windows/win.ini` não registra nada |
| 8 | baixa | `--fumaca` sobrescrevia qualquer arquivo; `--fumaca-video` aceitava qualquer arquivo no instalador | corrigido: grava só arquivo novo (`wx`, falha com código 1 se existir); `--fumaca-video` só fora do instalador |
| 9 | baixa | nenhum fusível barra `--remote-debugging-port` | corrigido: no instalador, o app sai com código 1 se receber a chave; conferido à mão e no CI |
| 10 | baixa | vídeo de zero bytes sem Range dava 500 | corrigido: 200 vazio; teste |
| 11 | dúvida | nulo e texto vazio têm o mesmo hash (como o contrato 3.1 define) | aceito como está: só `desfaz_lote` é nulo e a coluna é INTEGER; a leitura trata `''` como nulo. Muda só com nova versão do contrato |
| 12 | baixa | `checar-dados` pulava `docs/` inteira e não via vídeos de outros formatos nem arquivos de origem | corrigido: `docs/` conferida; extensões `mov mkv avi mp3 wav parcial criando`; nomes de arquivo de origem de projeto barrados |
| 13 | baixa | rota `app` sem `realpath` (atalho simbólico) | corrigido fora do `app.asar` (no asar não há atalhos); teste quando o sistema permite criar atalho |
| 14 | doc | restrição dizia que a build de teste difere só num fusível | corrigido o texto do plano: o Playwright roda o Electron sem fusíveis; os da build final são conferidos no CI |

O que o revisor conferiu e achou sólido: canal IPC (remetente, quadro e origem), opções da janela, bloqueio de rede e CSP, travessia na rota `app`, faixas e limpeza dos fluxos, fusíveis e integridade do asar, CI (ações fixadas, permissões mínimas), banco (pragmas, `VACUUM INTO ?`, sem extensões), fumaça.
