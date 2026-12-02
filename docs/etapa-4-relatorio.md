# Relatório da Etapa 4 (Importar e exportar, Histórico completo, Livro de códigos, Configurações)

01/12/2026. A Etapa 4 leva o trabalho para fora do programa e o traz de volta sem perder nada. A tabela mestre sai em xlsx (no formato da v1.4), csv ou ods, inteira ou só a vista filtrada; o QDPX vai para o ATLAS.ti; o pacote do projeto reabre noutro computador. O xlsx exportado e o QDPX devolvido pelo ATLAS.ti voltam por uma tela de diferenças, comentário por comentário, sempre com uma cópia de segurança antes e um só Ctrl+Z para desfazer a importação inteira. O **Histórico** mostra o registro inteiro, com filtros, a reconstrução a partir da origem e a exportação do registro. O **Livro de códigos** traz regras, decisões de harmonização, contagens e exemplos, e renomeia categorias. As **Configurações** ficaram completas, a troca de resposta de um grupo de Verificar passou a pedir confirmação, e a Ficha mostra o grupo do esquema ativo. O banco continua na versão 2: nenhuma migração nesta etapa.

> **A ida e volta pelo ATLAS.ti de verdade foi feita em 01/12/2026** (ATLAS.ti 26.2, projeto fictício): 12 das 13 mudanças do roteiro voltaram como itens e avisos exatos, e aplicar, reconstruir, exportar de novo e desfazer deram zero diferenças. Ficou de fora redimensionar uma citação à mão; o caso NFD exercita esse caminho. O teste achou um defeito, corrigido: com a supercategoria original fora do arquivo (o ATLAS.ti não exporta pasta vazia), a retirada de uma codificação sumia; agora vem desmarcada. Os arquivos estão em `tests/fixtures/qdpx/` (LEIA-ME).

> **Mac ainda não provado em máquina real** (pendência S1), como nas etapas anteriores: os instaladores dos dois Macs são gerados e testados nos runners do GitHub.

> **Respostas em bloco continuam desligadas** até a conferência da planilha A13 pelo pesquisador.

## Como testar

1. Pegar o instalador do Windows ("com projeto", em `D:\sistemica-tmp\release-etapa4`, ou o comum, artefato `Sistemica-windows-x64` da execução do CI indicada em Resultados) ou o do Mac (`Sistemica-0.4.0-mac-arm64.dmg`, Apple Silicon; o de Intel é o artefato `Sistemica-mac-x64`). Quem tem a 0.3.0 instala por cima: o projeto e o trabalho feito continuam, sem atualização do banco.
2. Instalar. No Windows, sem certificado, o SmartScreen pede "Mais informações" e "Executar assim mesmo". No Mac, a primeira abertura pede a autorização em Ajustes do Sistema, Privacidade e Segurança, "Abrir mesmo assim".
3. **Importar e exportar** (aba nova). Exportar a tabela mestre em xlsx, csv ou ods, inteira ou "Só a vista" (a vista filtrada da Tabela); exportar o QDPX; exportar o pacote do projeto, com ou sem os vídeos. A pasta padrão é Documentos/Sistemica, que se troca em Configurações. Cada exportação mostra o progresso e pode ser cancelada.
4. **Importar** (com o modo administrador ligado em Configurações). Escolher um xlsx exportado pelo programa (mexido no Excel, no LibreOffice ou no Google Planilhas) ou um QDPX que voltou do ATLAS.ti. O programa compara, em três vias, o estado do projeto na hora da exportação, o arquivo e o estado de agora, e mostra a lista de mudanças: as sem conflito vêm marcadas, os conflitos vêm desmarcados, e cada item abre a Ficha. "Aplicar" faz antes uma cópia de segurança ("Antes da importação") e grava tudo num passo; Ctrl+Z (no Mac, Cmd+Z) desfaz a importação inteira. Na planilha, só voltam `Posição`, `Estado de revisão`, `Comentário rápido`, o texto acrescentado ao fim de `Anotações`, as linhas novas da aba Códigos e o `x` da coluna `Retirar`; o resto só se confere e vira aviso.
5. **Histórico**: a linha do tempo de todos os lotes, com filtros por autor, tipo, comentário e datas; "Ver mais" pagina; cada evento leva à Ficha. "Exportar o registro" grava os eventos filtrados em xlsx ou csv. "Conferir com a origem" reconstrói o projeto a partir da origem e compara; havendo diferença, "Substituir pelo reconstruído" (modo administrador) troca o banco, com uma cópia de segurança antes.
6. **Livro de códigos**: supercategorias e códigos na ordem do livro, com definição, regras R1 a R20, as decisões de harmonização H1 a H9, a contagem de comentários e as primeiras citações; "N comentários" abre a lista, e dela a Ficha. "Renomear" (modo administrador) troca o nome de uma categoria em todas as telas e exportações; Ctrl+Z volta.
7. **Configurações**: nome, modo administrador (com a lista do que ele libera), frequência do backup (15, 30 ou 60 minutos), pasta das cópias de segurança e pasta das exportações.
8. **Verificar**: trocar a resposta de um grupo, ou dar a primeira, quando algum comentário do grupo foi mexido à mão mostra os rótulos desses comentários e pede confirmação (D1 e D6). Confirmando, a resposta vale para o grupo inteiro; Ctrl+Z devolve a correção manual.
9. **Ficha**: o grupo do esquema ativo aparece ao lado de cada código.

## O que foi construído

- **Trabalhos fora da janela** (Tarefa 2): toda leitura pesada (exportar, montar o estado num evento, reconstruir, zipar o pacote, analisar uma importação) roda numa thread à parte, sobre uma cópia instantânea do banco, com 1.024 MiB de memória e um prazo de 120 s sem progresso. A leitura de um arquivo que vem de fora (o xlsx e o QDPX importados) roda num processo isolado (Tarefa 7): um arquivo hostil derruba só esse processo, e a importação é recusada. Todo canal passa pela tabela central de permissões (`src/main/permissoes.ts`: comum, administrador, grava). Fechar o programa com um trabalho em andamento cancela o trabalho e sai em cerca de 10 s, sem `.parcial` no destino.
- **Exportar a tabela mestre** (Tarefa 3): xlsx no formato da v1.4, com as colunas novas no fim (estado de revisão, comentário rápido, anotações, grupos do esquema ativo; na aba Códigos, grupo e `Retirar`), a marca da exportação na aba oculta `_sistemica` e, de reserva, na Leia primeiro; csv (UTF-8 com BOM, `;` ou `,`) e ods. Texto que começa com `=`, `+`, `-` ou `@` nunca vira fórmula.
- **Pacote do projeto** (Tarefa 4, D4 = A): o pacote leva a origem, o registro (`trabalho/`) e, se pedido, os vídeos. Reaberto noutro computador, o banco trazido nunca é adotado como está: o programa cria o banco da origem, reaplica os eventos do registro e confere, tabela por tabela, que o resultado é igual ao trazido.
- **Estado num evento, reconstruir e substituir** (Tarefa 5): a base comum da importação, do pacote e da conferência com a origem.
- **Importação em três vias** (Tarefa 6): um normalizador único de célula, a comparação por campo (muda, nada, conflito), a aplicação como um lote só do motor, com backup antes, reconferência do último evento dentro da transação e um evento de registro `importacao.aplicar`.
- **Importar xlsx** (Tarefa 7) e **QDPX** (Tarefas 8 e 9): ida ao ATLAS.ti com um documento por comentário, supercategorias como códigos-pai e os temas R17 num conjunto próprio; na volta, códigos novos do ATLAS.ti entram como `ATLAS-<n>`, e o usuário do ATLAS.ti vai no motivo de cada evento.
- **Canais e telas** (Tarefas 10 a 14): Histórico, Livro, renomear, preferências, a aba Importar e exportar e as Configurações completas.
- **Menores das Etapas 2 e 3** (Tarefa 15), com o destino de cada um em `docs/decisoes/revisao-etapa2.md` e `revisao-etapa3.md`.
- **Verificar com confirmação** (Tarefa 16, D1 e D6).

## Decisões do Alexandre

| # | Decisão | Onde |
|---|---|---|
| D1 | Trocar a resposta de um grupo com comentários mexidos à mão mostra um aviso com esses comentários e pede confirmação; confirmando, vale para o grupo inteiro (a correção manual é substituída; Ctrl+Z desfaz); cancelando, nada muda | Tarefa 16 |
| D2 | Adicionar e remover código continua só com o modo administrador (C1 = A) | sem mudança |
| D3 | As nove decisões de harmonização vão para o programa reescritas sem trechos de comentário (texto inteiro no fim deste relatório) | Tarefa 1 |
| D4 | O pacote exportado reabre no Sistemica | Tarefa 4 |
| D5 | Coluna "Retirar" na aba Códigos: só `x` ou `X` retira | Tarefas 3 e 6 |
| D6 | A primeira resposta de um grupo segue a mesma regra da troca | Tarefa 16 |
| F1 | Instalar o LibreOffice oficial, só para planilhas fictícias (LibreOffice 26.8.3.1) | Tarefas 7 e 17 |
| F2 | Subir uma planilha fictícia no Google Drive, abrir no Planilhas, baixar e mandar para a lixeira | Tarefa 7 |

## Resultados

| Prova | Resultado |
|---|---|
| Testes de unidade | 2.011 passaram em duas rodadas completas (65 pulados, os que exigem os dados reais) |
| Testes de ponta a ponta | 130 passaram em duas rodadas completas, de 8,0 min cada (7 e 8 pulados, os de dados reais; a segunda rodada já tinha o segundo teste novo, o da 0.3.0) |
| Permissões | `tests/apoio/canais-pendentes.ts` está vazio: todo canal da tabela 4.2 está registrado no principal e no preload; `permissoes.test.ts` e os três de `permissoes.spec.ts` passaram sem pular canal |
| Conferências do repositório | `checar-dados` (587 arquivos versionados, nenhum problema) e `checar-atalhos` (nenhum atalho só do Windows nos ponta a ponta) |
| Paridade com os dados reais | 64 de 65 nas duas rodadas; falha só o teto de 50 ms de "aplicarLote de 1 operação" no disco USB `D:` (428 e 624 ms; ambiente, como nas Etapas 2 e 3). Temas nas duas audiências: **12 de 33 com R17, 11 de 33 sem**. Harmonização: 35 trechos entre aspas com 4 palavras ou mais no original, **0 coincidências** no texto embutido |
| Cópia do projeto real | o evento 1 igual ao que a origem cria hoje, coluna a coluna; reconstrução igual (0 diferenças); montagem como banco trazido igual (0); ida e volta do pacote igual (0); exportado e reimportado sem mudança: 0 itens, 0 erros, 0 avisos |
| Ponta a ponta com os dados reais | os 8 passaram: `etapa4-real` (novos, abaixo), `etapa3-real` (telas e a migração de uma cópia do projeto da Etapa 2), `etapa2-real`, `tabela-real`, `ficha-real` e `video-real` |
| Projeto da 0.3.0 aberto pela 0.4.0 | a 0.3.0 instalou o pacote real numa pasta temporária (banco v2, 3 lotes, 472 eventos); a 0.4.0 abriu em 1,1 s sem migração e sem evento novo, exportou o xlsx e o reimportou com 0 itens |
| Planilha no LibreOffice | o ods real exportado pelo programa abre no LibreOffice 26.8.3.1 (conversão sem tela para xlsx, 17 s para os 33 MiB) e volta (xlsx → ods → xlsx) igual: 0 diferenças nas abas Comentários (208.013 células com valor), Códigos (68.019), Livro de códigos e Excluídos, contra o xlsx do programa e entre as duas conversões |
| CI nos três alvos | todos os jobs verdes na execução [46632152975](https://github.com/caoandaluz/sistemica/actions/runs/46632152975), do ramo `etapa-4-ci` (a árvore do `etapa-4` sobre a `main`, num commit só), na segunda tentativa do job do Windows: verificação (tipos, 2.011 testes de unidade, `checar-dados`, `checar-atalhos`, `npm audit`), Windows (130 de ponta a ponta, fumaça `OK 0.4.0 … win32-x64 … isolado`, fusíveis, asar adulterado e depuração remota recusados, instalar, desinstalar e reinstalar com os projetos preservados), Mac Apple Silicon (130, `codesign` ad hoc `valid on disk`, fumaça `OK 0.4.0 … darwin-arm64`) e Mac Intel (130, fumaça `OK 0.4.0 … darwin-x64`). Artefatos compactados: 109,1 MiB (Windows), 114,2 MiB (Mac Apple Silicon) e 121,2 MiB (Mac Intel). Antes dela, o `npm audit` barrou um aviso crítico novo no `cross-spawn` (corrigido no `package-lock.json`), e o job do Windows falhou quatro vezes só pelo atraso do laço (abaixo, nas limitações) |
| Instalador "com projeto" (Windows) | `Sistemica-0.4.0-win-x64-com-projeto.exe`, 383,5 MiB, feito com o pacote real em 77 s, não instalado; conferido numa cópia do `win-unpacked` com `LOCALAPPDATA` e `--user-data-dir` numa pasta temporária: fumaça `OK 0.4.0 node:sqlite sqlite-3.54.1 win32-x64 video-20s isolado`, os sete fusíveis, a primeira partida instalou o projeto embutido (7,7 s até o registro; banco v2 com 4.335 comentários, 7.937 aplicações e o evento 1) e apagou o `.zip` da pasta do programa; com o `.zip` de volta e preferências novas, "já instalado" em 1,6 s, com o banco igual byte a byte |

Instaladores em `D:\sistemica-tmp
elease-etapa4` (não instalados):

| Arquivo | Tamanho | SHA-256 |
|---|---|---|
| `Sistemica-0.4.0-win-x64-com-projeto.exe` | 383,5 MiB (402.170.086 bytes) | `718393466323e438c45e86f66df15a9861a5240472751bb83ec50ac9b8d6c084` |
| `Sistemica-0.4.0-mac-arm64.dmg` (artefato da execução 46632152975) | 114,5 MiB (120.026.211 bytes) | `86e65beb2b6f3a2abe4fc4f910538ea15a09436dfe18e23caeda2f1266559649` |

### Medidas

Neste computador (Windows, disco `D:` lento, HD externo por USB), na build 0.4.0. "Real" é o pacote real instalado numa pasta de dados temporária; "grande" é o projeto sintético com 4.335 comentários fictícios. O atraso do laço é o do processo principal fora da janela da cópia instantânea (a cópia pode chegar a 600 ms no disco USB). Duas rodadas no real; uma no grande pela mesma prova (`etapa4-real`) e as da suíte de ponta a ponta.

| Medida | Meta | Real | Grande |
|---|---|---|---|
| Exportar xlsx | 20 s | 1,9 e 3,3 s; 1,8 MiB | 1,9 s (suíte: 2,0 s com a Tabela rolando) |
| Exportar csv | 20 s | 0,7 s; 2,1 MiB | 0,7 s; 2,4 MiB |
| Exportar ods (na thread, com o limite de 1.024 MiB) | 20 s | 1,8 s; 32,7 MiB | 2,0 s; 36,5 MiB |
| Exportar QDPX | 20 s | 1,6 s; 2,0 MiB | 1,9 s (suíte: 1,5 s) |
| Exportar o pacote sem vídeos | — | 0,8 e 0,9 s; 2,3 MiB | 0,8 s (suíte: 0,8 s; 2,4 MB) |
| Analisar o xlsx exportado, sem mudança | 15 s | 3,3 s; 0 itens | 3,7 s (suíte: 4,0 s); 0 itens |
| Analisar o xlsx com uma célula mudada | 15 s | 3,3 e 3,4 s; 1 item | 6,1 s; 1 item |
| Analisar o QDPX exportado, sem mudança | 15 s | 1,7 e 1,8 s; 0 itens | 1,9 s (suíte: 2,0 s) |
| Reconstruir, conferir | — | 1,9 e 2,2 s; igual | 1,8 s; igual (suíte, com 16.000 eventos de dados: 1,5 s) |
| Abrir o pacote exportado numa pasta de dados vazia | — | 3,4 e 3,1 s; a Tabela igual | 3,6 s (suíte, 16.000 eventos: 2,6 s) |
| Histórico, primeira página | 300 ms | 116 e 114 ms | 141 ms (suíte, 50 lotes × 200 eventos: 211 ms) |
| Livro de códigos | 1 s | 158 e 156 ms | 172 ms (suíte: 156 ms) |
| Atraso do laço, exportações e análises | 100 ms | 6 a 15 ms | 5 a 24 ms |
| Atraso do laço ao abrir o pacote | — | 289 e 44 ms | 41 ms (suíte: 12 ms) |
| Saída com um trabalho longo em andamento | 12 s | — | 10,2 s (suíte, `saida-longa`) |

Na cópia do projeto real pelos testes de paridade (no processo do vitest): xlsx 3,5 e 3,7 s; ods 2,1 s, com 734 a 736 MiB de memória do processo; csv 1,0 e 1,4 s; QDPX 2,9 e 3,0 s; reconstrução 1,9 e 2,4 s; analisar o xlsx 2,6 a 3,5 s.

## Limitações conhecidas

- **A primeira abertura de um projeto da Etapa 2 é mais lenta** (2,5 s no disco USB até a primeira linha da Tabela), uma vez só, pela migração da Etapa 3 e pelos dois backups. Um projeto da 0.3.0 abre na 0.4.0 sem migração.
- **Fechar com um trabalho longo** leva cerca de 10 s (10,2 s medido). Se um backup ou uma gravação que não é trabalho passar do prazo, a saída pode chegar a ~13,3 s (10 s de espera, 3 s depois do cancelamento e ~0,3 s do Electron), acima dos 12 s do Review Focus 5; o que sobrar fica pela metade, e a próxima abertura limpa o `.parcial`.
- **O ods sai sem compressão**, e o `mimetype` não é a primeira entrada do zip, como a norma ODF pede. O LibreOffice abre e converte sem reclamar, mas o arquivo real tem 32,7 MiB, contra 1,8 MiB do xlsx. Na aba Contagens, o ods leva os números, não as fórmulas.
- **Fuso horário das anotações**: a planilha leva a data da anotação no fuso do computador. Exportada num fuso e importada noutro, uma anotação feita perto da meia-noite pode não ser reconhecida como a mesma; nada se perde nem é sobrescrito, ela vira aviso.
- **O Histórico mostra os nomes atuais dos códigos**: um evento de antes de uma renomeação aparece com o nome novo (o evento guarda o id).
- **Não volte para a 0.3.0 depois de importar um QDPX.** A 0.3.0 abre o banco (a versão do banco é a mesma), mas desfazer ou reconstruir com um evento `qdpx.guid` falha nela.
- **No mesmo computador, o pacote não restaura nada**: o projeto já instalado dá "já instalado". Restaurar é pelos backups, em Histórico, Salvamentos.
- **A reconstrução mostra até 50 diferenças**; com mais, a tela diz "as 50 primeiras" e o resto fica fora da lista (a substituição troca o banco inteiro mesmo assim).
- **Citações com reticências no QDPX**: das 592 aplicações cuja citação não está inteira no texto (todas com "…"), 586 se resolvem pelas partes, marcando do primeiro ao último pedaço; 149 delas cobrem mais de 80% do comentário, e o especialista verá no ATLAS.ti um trecho maior que a citação. 4 caem no documento inteiro e 2 ficam fora do texto.
- **Exportar o QDPX no Windows do CI parou o processo principal por 1,6 a 2,5 s** em algumas tentativas (limite do teste: 300 ms). A revisão final achou a causa provável: o fim do backup de abertura, síncrono e com novas tentativas que dormiam 200 ms, caindo no meio da exportação, mais o flush herdado nas cópias temporárias. Os dois foram corrigidos na revisão final; a confirmação vem nas próximas rodadas do CI.
- **Atraso do laço ao abrir um pacote**: numa rodada com os dados reais, 289 ms (na outra, 44 ms). A abertura não tem meta de atraso; a janela não trava, só o principal responde mais devagar nesse instante.
- **Renomear à mão um código com o nome de uma supercategoria** continua aceito pelo motor, e o QDPX seguinte recusa até o nome mudar.
- **Da revisão final (Menores que ficam como estão):** o cartão "Importação aplicada… Ctrl+Z desfaz" continua na tela depois do Ctrl+Z; depois de Confirmar no diálogo de resposta de grupo, o foco cai no corpo da página; Configurações mostra "Documentos\Sistemica" com barra invertida também no Mac; "As 1 mudança escolhida" na tela de diferenças; um pedido mal formado sem projeto aberto recebe "Pedido inválido" em vez de "sem projeto" (a tela nunca manda isso); `exportar.tabela` monta o xlsx no processo principal (as tabelas da tela são pequenas); `reconstruir.substituir` guarda o backup com cópia síncrona (modo administrador, raro); o motivo de um item desmarcado na tela de diferenças é deduzido dos avisos.
- **Testes de ponta a ponta frouxos ou faltando** (revisão final): `importar-exportar.spec.ts` aceita dois resultados num ponto; a recusa de resposta e a primeira resposta com pedido (D6) não têm ponta a ponta pela tela; `agrupar.spec.ts` às vezes falha no CI como primeiro teste da rodada (corrida de foco do próprio teste).
- As limitações das Etapas 2 e 3 continuam (pilha de desfazer por sessão, backup manual protegido, siglas de UF contam como Brasil, esquemas salvos fora do histórico).

## Pendências

| ID | O quê | Quem |
|---|---|---|
| A13 | Conferir as respostas de R10-H4 e R13-H3 na planilha `conferencia-respostas.xlsx` (da Etapa 2); aprovadas, os botões de resposta em bloco ligam | Alexandre e pesquisador |
| H | Ler o texto de H1 a H9 abaixo e dizer se a reescrita serve | Alexandre |
| M1 | Forma do merge da `etapa-4` na `main` (como na Etapa 3, um commit só, igual ao ramo `etapa-4-ci`) | Alexandre |
| S1 | Abrir o instalador num Mac real (MacBook M2 do Rafael) | pesquisador |
| E5/S2 | No Windows, o Controle Inteligente de Aplicativos pode barrar um instalador sem certificado | pesquisador |

Os achados menores que ficaram para depois estão no fim de `docs/decisoes/revisao-etapa4.md`. As decisões tomadas durante a construção, com o custo de cada uma, estão no mesmo arquivo. Os contratos ficam na v1.9 (final da Etapa 4).

## Decisões de harmonização H1 a H9 (texto embutido no programa)

O texto abaixo é o de `src/origem/harmonizacao.ts`, que o Livro de códigos mostra. Foi reescrito pelo Claude a partir de `Decisoes de harmonizacao v1.4.md`, sem citação nem trecho de comentário (D3). A conferência mecânica (`scripts/conferir-harmonizacao.ts`, rodada só nesta máquina) achou 35 trechos entre aspas com 4 palavras ou mais no original e **0** deles no texto embutido; 15 trechos de 1 a 3 palavras do original aparecem, e são os apelidos da H4, que o Alexandre aprovou manter como parte da regra (figuras públicas).

Dois pontos para a leitura: a **H9** e o exemplo da **H3** (mudança de seções ou locais de votação) descrevem casos específicos do corpus, sem citar o texto; e a lista de apelidos da **H4** foi aprovada em 30/11/2026.

**Critério.** As decisões H1 a H9 completam a versão 1.3 do livro e formam a 1.4. Foram tomadas pelo Claude a pedido do pesquisador e ficam marcadas para o especialista revisar. Na dúvida, valeu a leitura mais próxima do que o especialista já tinha decidido; sem decisão dele, a mais conservadora, que exige a palavra escrita. Os comentários afetados foram recodificados numa camada própria, e a codificação anterior continua na base bruta.

**H1. R17 e Macron.** Comentário que faz um juízo, uma comparação, uma ironia ou uma previsão sobre Macron recebe da R17 os dois temas Batalha cultural e Religião na disputa política, sempre juntos, haja ou não o mesmo código literal. A comparação conta, porque a decisão mais recente do especialista foi justamente sobre uma comparação. Ficam de fora o comentário que só cita ou só pergunta por Macron, a informação factual sem juízo e o uso de Macron apenas como medida para falar de outra pessoa. Uma decisão anterior do especialista que contraria esta regra não foi mudada e ficou registrada como conflito para ele resolver. Grafia errada evidente e diminutivo que contém o nome identificam Macron; apelido que não contém o nome não identifica.

**H2. R18 e saudações.** A R18 (posição alinhada) vale para a bênção dirigida ao produtor e para a saudação que escreve afeto, como abraço, beijo ou carinho, em qualquer língua. Saudação neutra, sem afeto escrito, não dá posição e fica indeterminada.

**H3. R13 e Integridade eleitoral.** A R13 exige que fraude, urna, contagem ou interferência estejam escritas, e exclui a insinuação. Contam essas palavras em qualquer língua, a afirmação de que a eleição foi ou será roubada (afirmar o roubo é nomear a fraude) e a defesa do voto impresso ou auditável. Contam também, com a etiqueta R13-H3, a tomada ou a permanência no poder fora do voto, quando o ato está escrito junto com a eleição, o governo ou quem o pratica, e a afirmação de um ato concreto que frauda, manipula ou sabota a eleição; a palavra golpe sozinha, sem objeto, não basta. Não contam a suspeita, a pergunta e a insinuação sem essas palavras, como a de que mudaram seções ou locais de votação, que fica fora até o especialista decidir. Quando a suspeita recai sobre o órgão eleitoral, o código é Instituições capturadas.

**H4. R10, apelidos e descrições.** A lista da R10 foi ampliada com apelidos de uso corrente que só podem designar uma pessoa da política brasileira ou latino-americana. Lula: Larápio, Ladrão, Luladrão, Luladrón, Mula, molusco (também o emoji de lula ao lado de uma crítica a ele), nove dedos e descondenado. Alexandre de Moraes: Xandão, Xandy e Alexandre do Mal. Eduardo Bolsonaro: Bananinha (os apelidos afetivos Dudu e Edu continuam fora, porque a R6 exclui apelidos). Emmanuel Macron: Lacron. Donald Trump: el naranja. Jair Bolsonaro: Mito, e capitão quando a palavra designa uma pessoa. Os demais apelidos não identificam ninguém e vão ao especialista. O cargo identifica quem o ocupava em outubro de 2026 quando a descrição só cabe a uma pessoa (o presidente do Brasil é Lula; os presidentes da França, do Panamá, do México e da Espanha, Macron, José Raúl Mulino, Claudia Sheinbaum e Pedro Sánchez); descrição sem cargo nem país não identifica. O governo atual registra o ator Governo Lula, e o apelido pejorativo dos kirchneristas registra o ator kirchnerismo, sem Esquerda como inimiga se a ideologia não estiver escrita. Tudo o que depende da lista ampliada leva a etiqueta R10-H4, para o especialista aprovar ou reverter por filtro.

**H5. Livros do produtor.** Mencionar ou elogiar um livro do produtor não é META; vale o livro de códigos, e não o mapa dos vídeos. O elogio ao livro é Apoio ao discurso.

**H6. Respostas do próprio produtor.** No vídeo do Laje, as seis respostas escritas pelo próprio Agustín Laje saíram do corpus com a exclusão de resposta do produtor, porque não são recepção; com isso, a amostra de concordância passou a 420 comentários. A menção ao perfil dele vale como vocativo ao produtor (R6), também dentro de uma resposta. No vídeo do Eduardo não há respostas do produtor.

**H7. Temas sem código próprio.** Forças Armadas tratadas como vendidas, a serviço do adversário ou sob suspeita vão para Instituições capturadas; o BRICS como ameaça, para Potências estrangeiras; a maçonaria como poder oculto, para Globalismo e elites; o voto impresso, para Integridade eleitoral (H3). O pedido de saída de Lula registra o ator Lula com posição alinhada, sem código temático; o mesmo pedido contra um ministro do STF continua Instituições capturadas. População armada e nostalgia das Forças Armadas ficam sem código (SEM), anotadas para o especialista avaliar um código novo.

**H8. Bandeira comunista do vídeo.** Apenas identificar a bandeira que aparece no vídeo não é Esquerda como inimiga: registra-se o momento do vídeo e o comentário fica sem tema. Quando o comentário trata o comunismo ou os comunistas como adversário, é Esquerda como inimiga.

**H9. Texto idêntico com códigos diferentes.** Dois comentários com o mesmo texto tinham recebido códigos diferentes. Os dois passaram a ter a mesma codificação, tirada do que o texto escreve: Ataque ao discurso, A direita em debate, Pobreza e economia e, conforme o texto, Estados Unidos e Europa. Ficou de fora Eleição › Previsão e resultado, porque nenhuma eleição é escrita nele.
