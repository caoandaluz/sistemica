# Revisões da Etapa 5 e a revisão final das Etapas 4 e 5

02/12/2026. Registro das revisões, do que foi corrigido e do que ficou como limitação. Regra do Alexandre (01/12): corrigir todo Crítico e Importante; os Menores ficam registrados.

## Decisões do Claude (do plano)

- `link.abrirExterno` sai do contrato: nenhuma tela abre link; o S5 continua.
- Contrato v1.10, não 2.0: o banco não muda.
- Telas do guia só com o pacote fictício gerado na hora.
- Os passos do Windows no guia são ilustrações.
- Instaladores da entrega são os artefatos do CI, renomeados.
- O zip do projeto é o mesmo de 26/11, renomeado.

## Decisões do Alexandre (01 e 02/12)

- Revisão final da Etapa 4 por dois Opus; o Fable faz uma revisão única no fim, das Etapas 4 e 5.
- `cross-spawn` 7.1.2 aprovado. P1 = A (confere a planilha antes da build final). P4 = A (sem o instalador "com projeto" do Windows). P5 = B (um commit só, "Versão 1.0.0").
- CI: o `npm audit` barra só o que vai dentro do programa (o alerta do `tar` 7 do `electron-builder` só tem correção no 8, fora da faixa que a ferramenta aceita).
- Pacote hostil que trava a thread (Fable I2): correção mínima na 1.0.0; a conferência do banco trazido no processo isolado fica para uma 1.0.1.

## Tarefa 1 (diagnóstico), revisão Opus: aprovado com correções

- I1 cópia temporária esquecida quando a leitura falha, e I2 nada do projeto que não abre: corrigidos (`a942b47`; contrato `9889d0e`).
- M1 a M4: o gancho na 4.1 (contrato), títulos do `etapa4-real` com a versão atual e dois testes a mais: corrigidos no mesmo commit.

## Tarefa 3 (guia), revisão Opus: aprovado com correções

- C1 (remissão aos passos errados) e I1 a I9 (Ficha pela Tabela, Windows instala sem abrir, "Sistemica 2", migração morta no meio, lista da primeira abertura, "já instalado", o que baixar do Drive, "Aguardando conferência", tempo da primeira abertura): corrigidos (`076de22`).
- Menores de texto, das ilustrações e do script: corrigidos no mesmo commit, menos o tamanho do PDF (17 páginas, contra 8 a 10 do plano), que fica.

## Revisão final do Fable (Etapas 4 e 5): pronto com correções

Sem Crítico. Nenhum caminho de uso normal perde ou corrompe dado, nenhum texto de comentário vaza, nenhum canal escapa da tabela 4.2.

| Achado | Decisão |
|---|---|
| I1 menu padrão do Electron, com Recarregar e DevTools | corrigir: menu próprio no Mac, sem menu no Windows, sem DevTools na versão empacotada |
| I2 pacote hostil trava a thread, a fila e a saída | correção mínima (decisão do Alexandre); processo isolado numa 1.0.1 |
| I3 pedidos do macOS (pastas protegidas, Chaves) | guia e roteiro (`48a465b`); código numa 1.0.1, se a lista da primeira abertura mostrar o problema |
| I4 `npm audit --omit=dev` não audita nada | corrigir: script que barra alerta alto nas bibliotecas empacotadas |
| M1 a M10 | limitação (abaixo) |

### Limitações (Menores do Fable)

- O diagnóstico mostra "(linha fora do formato)" numa restauração guiada sem `antes-restauracao`.
- A recusa de um manifesto inválido no pacote mostra a frase do zod em inglês e as chaves do arquivo; `nomeVisivel` aceita caracteres de direção.
- Na volta do xlsx: número digitado numa célula de texto volta transformado ("10%" vira "0.1"); a comparação não normaliza NFC; ordenar uma coluna sozinha vira muitas mudanças marcadas. Tudo aparece na tela de diferenças e um Ctrl+Z desfaz.
- A exportação do pacote não confere que o estado bate com o registro; um banco divergente só é recusado ao abrir no outro computador.
- O console (não guardado no Mac) pode mostrar caminho com o nome do usuário; Reconstruir mostra o usuário do ATLAS.ti numa diferença.
- Mac: Ctrl+setas na Matriz (⌘ não serve; Ctrl+setas é do Mission Control); a trava usa o `hostname`, que muda com a rede; o programa sai com o ícone padrão do Electron; o instalador de chip Apple só rodou no macOS do runner, nunca no 15.
- Cópias temporárias do banco só são varridas na partida e na saída.
- O teste de propriedade só sorteia ações da Etapa 1; nenhum banco gerado pelo binário 0.0.1 serve de fixture.
- A descrição do lote de Localizar e substituir guarda os termos digitados (palavras do pesquisador).
- Da Tarefa 1 do plano anterior: o diagnóstico temporário do QDPX (M8) saiu em `a3ecdce`.

## CI no Windows

- A parada do laço ao exportar o QDPX (até 2,4 s no runner Windows) vinha de 4.336 compressões disparadas de uma vez pelo yazl; corrigida com uma compressão por vez (`049e747`), arquivo igual byte a byte. No CI: 37 a 63 ms.
- O runner Windows do GitHub (2 núcleos) ainda deixa o principal de 100 a 500 ms sem tique em trabalhos pesados, num teste diferente a cada rodada; nos Macs do CI e nesta máquina fica bem abaixo do limite. Decisão do Alexandre (02/12): manter o limite e repetir o job do Windows até passar.
- O medidor do teste (`__sistemicaAtrasoLaco`) pode não ver uma parada lida logo depois de acontecer; trocar por um vigia próprio fica para uma 1.0.1 (pode endurecer outros testes no Windows).

## Correções do Fable (I1, I2, I4)

- I1 menu próprio no Mac, sem menu no Windows, sem DevTools na versão empacotada (`98588ed`); I2 correção mínima da thread presa, com saída à força (`c2863b9`; contrato `277ea7f`); I4 auditoria das bibliotecas empacotadas (`36df2cc`).
- Limitação: no Windows, com a thread presa segurando o banco trazido aberto, a recusa do pacote aparece como erro de disco (`EBUSY` ao apagar a pasta de instalação) e o mesmo pacote só reabre depois de reiniciar o programa; no Mac a recusa aparece normalmente. A thread presa ocupa um núcleo até a saída.
- Reconferência das correções (Opus, esforço médio): aprovado com correções. I4-a (o script dava verde com o relatório num formato que mudou) corrigido: formato conferido e contagem do `metadata` cruzada, código 2 em qualquer desvio.
- Limitações (Menores da reconferência): a espera de 1 s pelo fim da thread também corta uma chamada nativa lenta e legítima ao cancelar (no Windows a pasta temporária fica até a próxima varredura); no Windows o `EBUSY` da limpeza toma o lugar da recusa do pacote; o menu do Mac não tem "Fechar janela" (⌘W); alguns testes provam menos do que dizem (`esperarThreadsPresas` sozinho, a saída à força, `about`/`quit` só no teste de unidade); a lista das bibliotecas auditadas é fixa no script.
