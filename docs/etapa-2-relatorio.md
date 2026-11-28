# Relatório da Etapa 2 (Revisão, Verificar, pontos de salvamento, backups e checagens ao abrir)

28/11/2026. A Etapa 2 entrega a aba **Revisão**: o pesquisador vê só os comentários que algum grupo de **Verificar** marcou como duvidosos, revisa cada um na revisão rápida e acompanha quantos já revisou. O trabalho fica protegido de três jeitos: pontos de salvamento com nome, que voltam o projeto a um momento escolhido; backups automáticos conferidos, ao abrir e a cada 30 minutos; e checagens ao abrir o projeto, que abrem só para leitura quando algo não confere e oferecem um backup quando o banco está danificado. Ficam abertas as pendências do fim deste documento. A principal é a conferência das duas ampliações pelo pesquisador: até ela, os botões de resposta em bloco ficam desligados.

> **Respostas em bloco desligadas até a conferência.** "Aprovar todos (sim)" e "Recusar todos (não)" das ampliações R10-H4 e R13-H3 ficam desligados, com o aviso "Aguardando conferência do pesquisador", até o pesquisador conferir a planilha `Pesquisa Rafa\app\conferencia-respostas.xlsx`. Aprovada a planilha, os dois valores abaixo entram em `src/main/db/conferidas.ts` (`RESPOSTAS_CONFERIDAS`) e os botões ligam. Se as respostas guardadas mudarem, o valor muda e os botões voltam a ficar desligados.
>
> - `r10-h4`: `4a970f8a10c65cdecaffd61681de4094014629a318886f7d620008f1fa1d1515`
> - `r13-h3`: `453bb03a39ba9c7d47cff39554f916a6dfd3ceb232f9312bf02043df1731aed9`

> **Mac ainda não provado em máquina real.** Os instaladores dos dois Macs são gerados e testados nos runners do GitHub, mas ninguém abriu o app num Mac de verdade (pendência S1). O Rafael está testando a Etapa 1 num MacBook M2 com macOS Sequoia 15.3.1; o resultado dele vale também para esta etapa, porque a montagem do instalador do Mac não mudou.

## Como testar

1. Baixar o instalador do Windows (artefato `Sistemica-windows-x64`) ou do Mac (`Sistemica-mac-arm64` para Apple Silicon, como o M2, ou `Sistemica-mac-x64`) da execução do CI indicada em Resultados. Quem já tem a Etapa 1 instalada pode instalar por cima: o projeto instalado e o trabalho feito continuam.
2. Instalar. No Windows, sem certificado, o SmartScreen pede "Mais informações" e "Executar assim mesmo". No Mac, a primeira abertura pede para autorizar o app em Ajustes do Sistema, Privacidade e Segurança, "Abrir mesmo assim".
3. Abrir o projeto em Início. Se ele ainda não estiver instalado, "Abrir pacote" e escolher `Pesquisa Rafa\app\pacote\Sistemica-pacote-teste.zip`.
4. Clicar na aba **Revisão**. Os cartões do alto mostram quantos comentários há para revisar e quantos já foram revisados (hoje e no total). Os botões de grupo, abaixo, mostram só os comentários daquele grupo. Cada parte tem o botão "i", que explica o que ela faz.
5. Clicar em **Revisar** numa linha. Na janela, escolher posição e estado, escrever um comentário se quiser e apertar **Salvar e próximo** (ou Enter). O próximo comentário da lista aparece. **Pular** passa sem gravar; Esc fecha. Ctrl+Z (no Mac, Cmd+Z) desfaz o comentário inteiro de uma vez.
6. Para guardar um momento do trabalho, clicar em **Criar ponto de salvamento** (no alto da tela) e dar um nome. Na aba Histórico aparecem os pontos e os backups. Para voltar a um ponto ou a um backup, ligar o modo administrador em Configurações e clicar em "Restaurar". Antes de restaurar um ponto, o programa cria sozinho outro ponto, "antes de restaurar …", que desfaz a restauração se for preciso.
7. Em Configurações, "Pasta de cópias de segurança" pode apontar para uma pasta do Google Drive ou do OneDrive: cada backup ganha uma cópia lá.

## O que foi construído

- **Revisão:** cartões de andamento ("Para revisar", "Perguntas de regra", "Ampliações", "Revisados hoje"), um botão por grupo de Verificar com a contagem, busca sem diferenciar acentos, "Só pendentes" ligado por padrão e "Mudar estado dos selecionados" num passo só. A lista mostra só os comentários de algum grupo: o programa não sugere revisar tudo. Um comentário em dois grupos conta uma vez no andamento.
- **Respostas em bloco:** um grupo com respostas mostra a explicação, a resposta atual e "Aprovar todos (sim)", "Recusar todos (não)" e "Limpar resposta". Cada resposta é um passo de desfazer. "Sim" marca Confiável os comentários ainda não revisados e deixa os outros como estavam, com aviso. "Não" tira os códigos ou atores da ampliação, depois de uma confirmação que diz quantos saem. Trocar a resposta desfaz exatamente o que a anterior fez. Se o pesquisador mexeu à mão num comentário depois da resposta, a troca é recusada, e a mensagem lista todos os comentários em conflito (decisão pendente abaixo).
- **Revisão rápida:** a janela de um comentário, com o texto e as citações destacadas, códigos (editáveis só no modo administrador), posição, estado e "Comentário da revisão", que vira uma anotação do comentário. "Salvar e próximo" grava tudo num passo. Mudanças não gravadas pedem confirmação antes de pular ou fechar, e fechar o programa grava o rascunho. "Ficha completa" e "Próximo da fila" na Ficha seguem a ordem da Revisão.
- **Pontos de salvamento:** criar com nome (pela barra do topo ou pela Ficha), listar e restaurar. Restaurar grava, como novos eventos, o contrário de tudo o que veio depois do ponto. Nada do histórico se apaga, e o ponto automático "antes de restaurar …" permite voltar.
- **Backups:** ao abrir o projeto, a cada 30 minutos se houve mudança e no botão "Fazer backup agora". Cada cópia é conferida (integridade e SHA-256) antes de ganhar o nome final. A rotação guarda os 20 mais recentes, um por dia dos últimos 30 dias e os protegidos (os manuais e as cópias feitas antes de uma restauração). Com espelho opcional numa pasta de nuvem. Restaurar um backup guarda antes o banco atual como cópia protegida.
- **Checagens ao abrir:** descrição do projeto, pasta de nuvem, trava de pasta (o mesmo projeto aberto em dois computadores), banco ausente, em uso ou danificado, versão do banco, encadeamento do registro de mudanças, SHA-256 dos arquivos de origem e tamanho e data dos vídeos (com o SHA-256 conferido em segundo plano). Conforme o caso, o projeto abre normalmente, abre só para leitura (com uma faixa amarela que explica o motivo e os botões de gravação desligados) ou o Início oferece restaurar um backup sem o modo administrador. Reabrir logo depois de o programa ter sido fechado à força agora diz "O projeto ainda está sendo fechado por outra janela", e não mais "banco danificado".
- **Pendências da Etapa 1 fechadas:** editar uma anotação em várias pausas da digitação vira um passo só de desfazer; o instalador "com projeto" reinstala o projeto se a pasta dele foi apagada; os avisos de partes em construção não citam mais o número da etapa; os testes não deixam mais pastas temporárias para trás. A lista completa está em `docs/decisoes/pendencias-etapa1.md`.

## Resultados

| Prova | Resultado |
|---|---|
| Testes de unidade | 672 passaram em três rodadas completas (46 pulados, os que exigem os dados reais) |
| Testes de ponta a ponta | 71 passaram em duas rodadas completas antes do achado do CI (3 pulados, os de dados reais); depois do conserto da Revisão, que trouxe um teste novo, a Revisão e as telas que passam por ela rodaram de novo aqui, e o CI rodou os 72 nos três sistemas |
| Paridade com os dados reais | 46 de 46 com a pasta temporária no SSD; no HD externo (`D:`), 45 de 46: só falhou o teto de 50 ms para gravar uma mudança, que deu 110 a 280 ms por causa do disco (4 a 9 ms no SSD) |
| CI nos três alvos | todos os jobs verdes na execução [46181275584](https://github.com/caoandaluz/sistemica/actions/runs/46181275584): verificação, Windows (instalar, usar, desinstalar e reinstalar), Mac Apple Silicon e Mac Intel, com 72 testes de ponta a ponta passando em cada sistema; instaladores de 107,8, 112,2 e 119,2 MiB (artefatos compactados). O job do Mac Apple Silicon foi rodado de novo uma vez: os testes tinham passado, mas o envio do artefato ao GitHub esgotou o tempo |
| Instalador "com projeto" (Windows) | feito com o pacote real (382,1 MiB), não instalado nesta máquina; conferido numa pasta à parte: fumaça e fusíveis ok, a primeira partida instala o projeto embutido, e com o projeto já instalado dá "já instalado" sem mudar nada no banco |

Tempos medidos com o pacote real neste computador (Windows, disco D: lento, HD externo por USB):

| Medida | Meta | Medido |
|---|---|---|
| Abrir o projeto com as checagens (inclui o SHA-256 dos arquivos de origem) | 3 s | 0,55 a 1,3 s em 10 aberturas (9 delas abaixo de 0,81 s) |
| Do clique no projeto à primeira linha da Tabela mestre | 2 s | cerca de 1,1 s (0,75 s na Etapa 1: agora a tabela espera o começo do backup de abertura) |
| Backup de abertura, do pedido de abrir até a cópia conferida | não travar a janela | 0,7 a 1,5 s |
| Maior intervalo entre quadros na Tabela, rolando durante a abertura e o backup | 100 ms | 17 a 67 ms em 10 aberturas |
| Restaurar um ponto com 501 mudanças depois dele | — | 154 e 165 ms |

A tabela continua rolando enquanto o backup corre. O que espera, por cerca de 0,35 s, é qualquer pedido ao banco feito nesse instante. Os detalhes estão em `docs/decisoes/revisao-etapa2.md` (Tarefa 10).

O CI achou um defeito de verdade na Revisão: em janela baixa (tela de 1024 x 768, ou a janela no tamanho mínimo), os botões de grupo ficavam inalcançáveis. Na janela padrão, com o convite da pasta de cópias aberto, eles ficavam escondidos. Agora o alto da Revisão aparece sempre inteiro, e a tela rola quando não cabe tudo.

## Limitações conhecidas

- A troca de resposta de um grupo de Verificar é recusada inteira quando algum comentário do grupo foi mexido à mão depois da resposta. A mensagem lista os comentários; desfazer as mudanças manuais destrava. A alternativa está na pendência V1.
- Ctrl+Z pode agir por trás de um diálogo de confirmação quando o foco cai fora dele (no fundo da página). O diálogo continua exigindo um clique para agir, e o que o Ctrl+Z fez se refaz com Ctrl+Y.
- Ao fechar o programa com a revisão rápida aberta, o rascunho é gravado. Se outra gravação segurar o banco por cerca de 2 s nesse exato momento, o programa fecha no prazo de 3 s e esse rascunho pode se perder (como a última anotação na Etapa 1).
- Quando a cópia de segurança feita antes de uma restauração falha por um erro raro de leitura, a mensagem pede para conferir o espaço livre no disco, mesmo que o disco não esteja cheio. Nada muda no projeto.
- Algumas mensagens de casos raros ainda são pouco claras: a recusa de uma restauração depois da reabertura não diz que o projeto ficou só para leitura; um projeto numa pasta de nuvem com o diário de outro programa gravando aparece como "em uso" enquanto durar; a seção Salvamentos recarrega duas vezes depois de restaurar.
- A pilha de desfazer continua valendo por sessão, e restaurar um ponto ou um backup a esvazia. O histórico de eventos fica inteiro no banco.
- O Histórico mostra um "Desfazer" por gravação quando várias gravações da mesma anotação foram agrupadas num passo só.
- O backup manual ("Fazer backup agora") é protegido e não sai na rotação: muitos cliques ocupam disco.

## Pendências

| ID | O quê | Quem decide |
|---|---|---|
| A13 | Conferir as respostas de R10-H4 e R13-H3 na planilha `conferencia-respostas.xlsx`; aprovadas, os valores SHA-256 acima entram no programa e os botões de resposta em bloco ligam | pesquisador |
| V1 | Trocar a resposta de um grupo quando o pesquisador já revisou à mão um dos comentários: manter o bloqueio (como está: a troca é recusada e a mensagem lista todos os comentários em conflito) ou pular esses comentários com um aviso e trocar a resposta dos outros | pesquisador |
| S1 | Abrir o instalador num Mac real. O Rafael testa a Etapa 1 num MacBook M2 (Apple Silicon) com macOS Sequoia 15.3.1 | pesquisador (acesso a um Mac) |
| E5/S2 | No Windows, o Controle Inteligente de Aplicativos pode barrar um instalador sem certificado | pesquisador |
| C1 | Edição de códigos só com o modo administrador ligado (como está) ou também no modo comum | pesquisador |
| 8.4b | Ida e volta do xlsx pelo Google Planilhas, com o projeto fictício | pesquisador (conta Google e autorização) |

As decisões tomadas durante a construção, com o custo de cada uma se estiver errada, estão em `docs/decisoes/revisao-etapa2.md`. Os contratos foram para a v1.7. Os achados menores que ficaram para depois estão no registro de trabalho da etapa e seguem para o plano da Etapa 3.
