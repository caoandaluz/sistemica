# Relatório da Etapa 1 (base: dados, Tabela mestre e Ficha)

27/11/2026. A Etapa 1 entrega o primeiro Sistemica que o pesquisador consegue abrir e usar com os dados reais. Ele instala o pacote do projeto, percorre os 4.335 comentários na Tabela mestre, filtra, classifica, edita na célula e abre cada comentário na Ficha. Lá encontra os trechos codificados destacados, as anotações, as categorias, o vídeo parado no momento certo e a transcrição acompanhando. Toda mudança vira um evento no banco, com desfazer de até 40 passos. Ficam abertas as pendências do fim deste documento, quase todas decisões do pesquisador, e uma ressalva de desempenho na primeira abertura.

> **Mac ainda não provado em máquina real.** Os instaladores dos dois Macs são gerados e testados nos runners do GitHub, como na Etapa 0, mas ninguém abriu o app num Mac de verdade (pendência S1).

## Como testar

1. Baixar o instalador do Windows (artefato `Sistemica-windows-x64`) ou do Mac (`Sistemica-mac-arm64` ou `Sistemica-mac-x64`) da execução do CI indicada em Resultados.
2. Instalar. No Windows, sem certificado, o SmartScreen pede "Mais informações" e "Executar assim mesmo". O Controle Inteligente de Aplicativos pode barrar o instalador (pendência E5/S2).
3. Na primeira abertura, informar o nome. Depois, em Início, "Abrir pacote" e escolher `Pesquisa Rafa\app\pacote\Sistemica-pacote-teste.zip` (277 MiB, com os dois vídeos).
4. Abrir o projeto. A Tabela mestre aparece com os 4.335 comentários e o botão "i" em cada parte explica o que ela faz.
5. Para editar códigos, ligar o modo administrador em Configurações (pendência C1). Posição, ironia, estado, origem, atores, comentário rápido e anotações se editam sem ele.

"Sobre o Sistemica" (em Configurações e no rodapé do Início) mostra a versão e o crédito do desenvolvedor.

## O que foi construído

- **Pacote do projeto:** o `.zip` é conferido entrada por entrada contra uma lista fechada, com tetos de tamanho contados nos bytes reais e SHA-256 de cada arquivo. A instalação vai para uma pasta provisória e só depois ganha o nome final, e uma falha no meio não deixa nada pela metade. Um erro de disco aparece como erro de disco, não como pacote ruim.
- **Motor de eventos:** cada ação do usuário é um lote numa transação só, com os eventos encadeados por hash. A regra do `SEM` age sozinha quando o lote mexe em códigos. Desfazer e refazer conferem o estado de cada alvo antes de aplicar e recusam o lote inteiro em caso de conflito. "Reconstruir" aplica todos os eventos numa cópia nova e compara seis tabelas com o banco.
- **Canais entre a tela e o banco:** cada canal confere quem chama e valida a entrada; a tela nunca envia caminho de arquivo; o modo administrador é conferido no processo principal. Ao fechar a janela, o programa grava o que estiver sendo digitado (anotação, comentário rápido, origem, atores) antes de fechar o banco.
- **Tabela mestre:** grade virtual com as 19 colunas, colunas congeladas, filtro por coluna com contagens, "e" e "ou", classificação em até três níveis, colunas e filtros salvos por projeto, localizar. Edição na célula, ações nos selecionados (só nas linhas visíveis, com o contador "N selecionados (M visíveis)") e localizar e substituir em comentário rápido e anotações. Uma linha editada continua no lugar até "Atualizar", mesmo que deixe de casar com o filtro.
- **Ficha:** texto do comentário com as citações destacadas sem cortar emoji ou bandeira, comentário pai nas respostas, anotações, nota e dúvida do codificador, faixa de categorias, cartões de código, temas R17, Anterior e "Próximo da fila" seguindo a ordem da tabela.
- **Vídeo e transcrição:** o vídeo abre parado no início do momento citado e nunca toca som sozinho. Os botões de momento levam ao trecho, a transcrição destaca o segmento atual e rola com o vídeo, e um clique num segmento leva o vídeo até ele. Rolar a transcrição à mão suspende o acompanhamento até "voltar a seguir".
- **Início:** lista de projetos instalados, mensagens de erro em português e o crédito "Desenvolvido por Alexandre Prados - alexandreprados@live.com", pedido em 26/11/2026.

## Resultados

| Prova | Resultado |
|---|---|
| Testes de unidade | 452 passaram (41 pulados, os que exigem os dados reais) |
| Testes de ponta a ponta | 41 passaram em duas rodadas completas seguidas (3 pulados, os de dados reais) |
| Processo morto no meio de um lote de 500 operações | o lote ficou inteiro ou ausente, conforme o instante da morte; `integrity_check` ok e reconstrução igual em todas as rodadas |
| Paridade das consultas com o `mestre.csv` | regras iguais nas 4.335 linhas |
| CI nos três alvos | todos os jobs verdes na execução [45942545811](https://github.com/caoandaluz/sistemica/actions/runs/45942545811): verificação, Windows (instalar, usar, desinstalar e reinstalar), Mac Apple Silicon e Mac Intel; instaladores de 107, 112 e 119 MiB |

Tempos medidos com o pacote real neste computador (Windows, disco D: lento):

| Medida | Meta | Medido |
|---|---|---|
| Empacotar o projeto | — | 74,6 s |
| Instalar o pacote | — | 12,4 s |
| Primeira linha da Tabela mestre | 2 s | cerca de 750 ms |
| Maior intervalo entre quadros ao rolar a tabela | 100 ms | 50 a 100 ms; 133 e 167 ms em duas rodadas logo após instalar |
| Abrir uma Ficha com o segmento destacado | 1 s | 77 a 190 ms; 1,9 e 2,1 s na primeira Ficha de duas rodadas logo após instalar |
| Achar o segmento do instante do vídeo (941 segmentos) | 0,5 s | 138 ms |

As duas falhas de tempo apareceram nas primeiras rodadas depois de instalar o pacote de 277 MiB e não voltaram nas sete seguintes nem nas rodadas instrumentadas. A hipótese é a varredura do antivírus sobre os arquivos recém-gravados, que não foi provada. Convém medir de novo no computador do pesquisador.

## Limitações conhecidas

- A pilha de desfazer vale por sessão: fechar o projeto (ou voltar ao Início e reabrir) a esvazia. O histórico de eventos fica inteiro no banco.
- "Exportar esta vista", "Ver no livro de códigos" e "Criar ponto de salvamento" aparecem desligados, com o aviso da etapa em que chegam.
- Ao abrir, o programa ainda não confere o SHA-256 da origem, a trava de pasta, a pasta de nuvem nem o tamanho e a data dos vídeos instalados (Etapa 2). Por isso o modo "somente leitura" nunca é ligado nesta etapa.
- Abrir um segundo projeto mantém a seleção e os filtros do anterior. Com um projeto só, como agora, não aparece.
- Reabrir o programa poucos segundos depois de ele ter sido fechado à força (pelo Gerenciador de Tarefas, por exemplo) pode mostrar "O banco deste projeto está danificado". O banco não está danificado: o Windows ainda não terminou de encerrar o processo anterior, que segura o arquivo. Basta esperar alguns segundos e abrir de novo; a mensagem certa para esse caso entra na Etapa 2.
- Se uma gravação ficar presa por mais de 2 s no exato momento de fechar a janela, o programa fecha no prazo de 3 s e pode perder a última anotação digitada.
- Um erro de leitura permanente do arquivo de preferências (sem permissão, por exemplo) recusa as ações até alguém apagar o arquivo. A escolha protege as preferências de um erro passageiro do disco.

## Pendências

| ID | O quê | Quem decide |
|---|---|---|
| S1 | Abrir o instalador num Mac real (Apple Silicon e, se houver, Intel) | pesquisador (acesso a um Mac) |
| E5/S2 | Sistema e máquina do Rafael; no Windows, o Controle Inteligente de Aplicativos pode barrar um instalador sem certificado | pesquisador |
| C1 | Edição de códigos só com o modo administrador ligado (como está) ou também no modo comum | pesquisador |
| A13 | Conferir as operações de "sim" e "não" de cada pergunta de Verificar antes de elas entrarem no pacote | pesquisador |
| 8.4b | Ida e volta do xlsx pelo Google Planilhas, com o projeto fictício | pesquisador (conta Google e autorização) |

As decisões tomadas durante a construção, com o custo de cada uma se estiver errada, estão em `docs/decisoes/revisao-etapa1.md`. Os contratos foram para a v1.4.

A Etapa 2 traz Revisão e Verificar, pontos de salvamento, backups automáticos com restauração e as checagens ao abrir o projeto, e começa por um plano próprio, como esta começou.
