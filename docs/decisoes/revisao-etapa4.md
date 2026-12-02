# Revisões, medidas e decisões da Etapa 4

30/11 e 01/12/2026. Registro da Etapa 4 no mesmo formato do das Etapas 1 a 3: o que as revisões encontraram, as medidas pedidas pelo plano e as decisões tomadas sem consultar o pesquisador, com o custo de cada uma se estiver errada.

## Tarefa 1: contratos v1.9, dependência, versão, harmonização reescrita

30/11/2026. Commits a3abdce (contrato v1.9, `saxes` 5.0.1 em `devDependencies`, versão 0.4.0) e fc770f8 (harmonização, feita pelo principal), mais duas rodadas de correção do contrato, 5d9d331 e 4997d5f. O banco continua `user_version = 2`.

A revisão do Opus pediu correções antes de seguir, sem nenhum crítico, com sete importantes e nove menores. A citação corrigida à mão que escapava da resposta do Verificar (I1) foi ao pesquisador, e a definição única do conflito do D1 ficou com o principal; I2 e I3 fixaram o estado da conferência (ii) e prenderam a confirmação ao evento mostrado (`PedidoConfirmacao.evento`, `confirmar: <evento>`; um evento velho devolve um pedido recalculado); I4 tirou a duplicação da anotação de várias linhas; I5 ampliou o verificador da harmonização para `…`, blocos e trechos de 1 a 3 palavras; I6 trouxe a validação de nome de código e de usuário do ATLAS.ti; I7 separou H3, H4 e H9 para o pesquisador olhar e tirou as aspas da H6. O re-check do Fable levou à segunda rodada: desalinhamento definido pelo texto e pelo código, `antes: null` em `codigo.criar` também ao reaproveitar `ATLAS-<n>`, a exceção da citação só para aplicações do especialista a partir de 1.000.000, os erros de item que faltavam na 2.9 e "sem conflito, grava".

Harmonização (D3). O principal reescreveu H1 a H9 e o critério em `src/origem/harmonizacao.ts`, sem citação nem trecho de comentário. A conferência mecânica (`scripts/conferir-harmonizacao.ts`, só local, imprime só contagens) deu 30 trechos de 4 palavras ou mais e 0 coincidências na primeira versão. Com o verificador do I5, foram 35 trechos e 0 coincidências, e 15 trechos curtos aparecem no texto: são os apelidos da H4, que o pesquisador aprovou como parte da regra (figuras públicas). O texto inteiro vai para ele no relatório da etapa (Tarefa 17).

Medidas: 1.160 testes de unidade passando e 51 pulados (1.161 depois das correções); `npm audit --audit-level=high` sem achado alto, com os 8 moderados que já existiam (`minimatch` na cadeia do `electron-builder`, `uuid` via `exceljs`). O SHA-256 do projeto real foi anotado em `sha-projeto-real.txt` e era o mesmo de antes da instalação da 0.3.0.

| Decisão | Custo se estiver errada |
|---|---|
| **D6 = B com uma regra só para a primeira resposta e para a troca**: sempre compor (a′) e o (c) forçado dentro da transação; conflito é sobrescrever um valor que não é nem o pressuposto nem o alvo, com (c) avaliado depois de (a′); aplicações são binárias, e `codigo.remover` de uma aplicação já inativa conta como "já estava" | numa troca, um comentário cujos atores foram mexidos antes da primeira resposta (e pulados na Etapa 2) também pede confirmação |
| **A exceção da citação corrigida à mão só varre aplicações acrescentadas depois da origem** (`aplicacaoId >= 1.000.000` e `fonte = 'especialista'`), em (a′) e em (c); `SEM` fica fora | uma correção feita por outro caminho (reativar uma aplicação da origem) não aparece como conflito |
| **Sem conflito, a resposta grava** com `confirmar` velho, atual ou ausente; o pedido só volta com conflito | nenhum |
| **`mudou: 'livro'` também em `codigo.criar`**, não só em `categoria.renomear`, porque a importação do QDPX cria códigos | uma releitura do livro a mais em cada importação que cria código |
| **Teto de 1.000.000 de eventos no banco trazido num pacote** (a revisão pedia um teto e não dava o número) | um projeto com mais de um milhão de eventos não reabre por pacote |
| **Formas que o plano não fixava**: `trabalho/info.json` = `{ formato: 1, versaoPrograma, exportadoEm, comVideos, idProjeto, ultimoEvento, hashUltimoEvento }`; `resumo` = `{ itens, operacoes }`; `_sistemica.vista` = `sim`/`nao`; datas do filtro do histórico em `AAAA-MM-DD`, no fuso local, inclusivas; nomes sugeridos `Sistemica - QDPX - AAAA-MM-DD - e<n>.qdpx` e `Sistemica - registro - AAAA-MM-DD - e<n>.<ext>` | uma forma que não sirva pede mudança de contrato |
| **"Usar a padrão" da pasta de exportação** passa por `exportar.escolherPasta({ padrao: true })`, que grava `null` sem diálogo, porque `preferencias.mudar` recusa `pastaExportacao` | nenhum |
| **`SISTEMICA_EXPORTAR_PARA` vale também para `backup.exportar`** ("todos os canais de exportar", ao pé da letra) | nenhum fora dos testes |
| **`Grupos do esquema ativo` na aba Comentários usa só a camada literal**, como as colunas 0/1; os grupos dos códigos R17 aparecem na aba Códigos | quem procura o grupo de um tema R17 na aba Comentários não o acha ali |
| **O `formato` da planilha não decide a leitura**: as colunas são achadas pelo cabeçalho, e coluna ausente vira aviso; uma planilha da 0.3.0 com a marca também é lida | uma planilha com um cabeçalho trocado à mão é lida pelo que o cabeçalho diz |
| **Permissões fora da regra óbvia**: `importar.analisar` grava (é recusado em só leitura antes do diálogo); `projeto.restaurarGuiado` não grava (existe para o projeto aberto só para leitura); `backup.criar` grava; `diagnostico.exportar` e `link.abrirExterno` estão na tabela 4.2 marcados para a Etapa 5 | nenhum |
| **Linha nova da aba Códigos de um comentário cuja linha foi apagada da aba Comentários, com `vista = nao`**: aceita, com o aviso "sem linha na aba Comentários" (interpretação aceita pelo coordenador) | se o pesquisador apagou a linha para desistir do comentário, a linha nova entra mesmo assim, com aviso |
| **Limites zod**: `VistaExportada.alvos` de 1 a 5.000, `FiltroHistorico.tipos` até 30, `autor` de 1 a 200; `importar.aplicar.escolhidos` sem teto próprio, porque o limite de 5.000 operações já recusa | nenhum |
| **`projeto.tamanhoPacote` é uma estimativa por `stat`**, sem compressão e com o tamanho atual do banco, sem cópia instantânea | o número da tela é maior que o pacote comprimido |

## Tarefa 2: trabalhos fora da janela, permissões centrais e saída

30/11/2026. Commit 255056f; correções da revisão em 56b4b95. A revisão do Opus pediu correção antes de seguir. No I1, o backup saía rotulado com o evento errado: depois que a limpeza do `.parcial` passou a ser assíncrona, um lote podia entrar entre o começo do backup e o `VACUUM INTO`, e o nome dizia e1 com a cópia em e2. A sobra de antes voltou a sair de forma síncrona antes da cópia, e o id e o evento do `.json` passaram a vir da própria cópia (o `.parcial` tem um nome provisório com sorteio). No I2, a saída não esperava as gravações do principal: `gravarComParcial` registra a gravação inteira como operação longa, e depois do cancelamento a saída espera por até 3 s tudo o que ainda está em andamento.

Os menores: uma pasta de processo vivo nunca sai pela regra de 1 h (M1); os 10 s contam desde o clique em fechar, com a descarga dentro, e a saída é uma só (M2); da thread só atravessam a classe e o código do erro, com o texto fixo "O trabalho falhou." (M3); restaurar confere o modo administrador de novo depois de esperar a série (M4); o plano ganhou a nota dos canais pendentes (M5); `teste-lento` saiu de `TRABALHOS` para uma entrada só de teste (M7). O M8 ficou como estava. O re-check aprovou. Por causa do M3, uma recusa em português de um trabalho (marca, tetos, XML hostil) volta como dado (`{ recusa }`), e as Tarefas 3 a 9 seguiram essa regra.

| Medida | Limite | Medido |
|---|---|---|
| Atraso do laço do principal com `teste.trabalhoLento` na thread | 100 ms | 15 ms; 14,6 ms depois das correções |
| Saída com um trabalho longo que coopera | 12 s | 10.283 ms; 10.239 ms depois |
| `esperarLongas(10_000)` com um trabalho preso | — | 12.012 e 12.013 ms (10 s, mais 2 s até terminar a thread, mais a limpeza) |
| `gravarComParcial` com `EPERM`, relógio de 50 ms | — | maior intervalo de 65,7 a 67,4 ms |
| Cancelar | — | menos de 1,5 s cooperando; cerca de 2,2 s sem resposta |

Testes no fim: 1.214 de unidade passando e 51 pulados; a suíte de ponta a ponta inteira, antes das correções, com 99 passando e 6 pulados, em 5,3 min.

| Decisão | Custo se estiver errada |
|---|---|
| **Fora da janela = `worker_threads`** (decisão do plano; o E1 falava em processo utilitário): um trabalho por vez, 1.024 MiB de heap, prazo de 120 s sem progresso contado desde que o trabalho começa a rodar; cancelar pede o fim e termina a thread depois de 2 s | **revertida na Tarefa 7 para a leitura de arquivo vindo de fora**, que passou a um processo isolado. O resto (exportar, montar, reconstruir, comparar) continua em thread, onde uma queda nativa derrubaria o principal |
| **`PERMISSOES` traz a tabela inteira da 4.2 já nesta tarefa**, e `tests/apoio/canais-pendentes.ts` lista os canais ainda sem registro; cada tarefa tira o seu canal dessa lista, e a Tarefa 17 confere que ela ficou vazia | nenhum: uma tarefa que esquecesse o canal faria o teste de permissões falhar |
| **Ordem da saída** (`encerrar`): para a agenda de backups, espera as operações longas até 10 s, pede o cancelamento, espera até 3 s e fecha o projeto com o que sobrou do prazo; fechar a janela e o `will-quit` dividem a mesma promessa | com um backup ou uma gravação sem trabalho que não termina, a saída leva até ~13,3 s (10 s + 3 s + ~0,3 s do Electron), acima dos 12 s do Review Focus 5; o que sobrar fica pela metade, e a próxima abertura limpa o `.parcial` |
| **Pastas temporárias com o pid** (`sistemica-trabalho-<pid>-*`, `sistemica-reconstruir-<pid>-*`); a varredura apaga as deste processo e as de processo que já saiu, nunca as de processo vivo; as sem pid saem com mais de 1 h | no Windows, um pid reusado deixaria a pasta para sempre; a Tarefa 15 tirou as de pid vivo com mais de 24 h |
| **Recusa central antes de "sem projeto"**: canal admin com o modo desligado dá `Recusa`, mesmo sem projeto e com entrada inválida, sem abrir diálogo; `backup.criar` em só leitura também dá `Recusa` | nenhum |
| **`__sistemicaChamadas` conta também os diálogos** (`dialogo.abrir`, `dialogo.salvar`, `dialogo.mensagem`), extensão pequena do contrato 4.1 | nenhum fora dos testes |
| **Falha de trabalho vai para `diario/erros.log` só com o projeto aberto para escrita**, com a classe e o código | em só leitura, a falha fica só no console |
| **Frases de `DESCRICAO_ADMIN` redigidas a partir do 7.10**; a das restaurações é a do contrato | nenhum |

## Tarefa 3: exportar a tabela mestre

30/11/2026. Commit 289e112; menores em 3a923f9. A revisão do Opus aprovou, sem crítico nem importante. Seis menores foram feitos antes da Tarefa 4: a data das anotações no fuso local (`dataLocal`); o escape `_xHHHH_` → `_x005F_` no xlsx, com uma regex que também pega padrões sobrepostos; CR e CRLF trocados por LF, controles tirados e metade de surrogate trocada por U+FFFD no mesmo passo (`textoParaXml`); a normalização antes do corte de 32.767 no xlsx e no ods (`formaNaPlanilha`); o teste de cancelar pelo canal; e os textos da recusa da vista e do filtro do csv. O principal levou ao contrato 2.9 a remoção dos caracteres de controle, o LF no xlsx e no ods, a decodificação de `_xHHHH_` como a do leitor do ExcelJS (o normalizador não repete) e a metade de surrogate como U+FFFD.

A paridade com os dados reais deu 0 diferenças célula a célula (8 de 8): Comentários com as 57 colunas da v1.4, as 4 novas no fim e 4.336 linhas; Códigos com as 10 colunas da v1.4; Contagens com 168 fórmulas iguais; Leia primeiro com as 13 linhas da v1.4; o ods igual ao xlsx nas abas de texto. A paridade inteira com o gancho deu 54 de 54, e o SHA-256 do projeto real continuou o mesmo.

| Medida | Limite | Medido |
|---|---|---|
| xlsx do projeto sintético grande pelo programa, com a Tabela rolando | 20 s | 2.463 e 2.482 ms; 2.332 ms depois dos menores |
| Atraso do laço fora da janela da cópia | 100 ms | 16 ms; 15 ms |
| Janela da cópia, até o primeiro progresso com total | atraso até 600 ms | 889 ms, com atraso de 123 ms; 760 ms, com 122,5 ms |
| Dados reais, xlsx | — | 2.093 ms (cópia 32 ms), 1.852 KiB, 335 MiB de memória |
| Dados reais, ods | — | 1.602 ms, 33.507 KiB, 735 MiB |
| Dados reais, csv | — | 217 ms, 2.171 KiB, 721 MiB |

| Decisão | Custo se estiver errada |
|---|---|
| **Pasta padrão das exportações** (plano): a preferência `pastaExportacao` ou, sem ela, Documentos/Sistemica, criada se faltar; vale para os diálogos de `exportar.tabela`, `exportar.grafico` e `exportar.planilha`, não para `backup.exportar` | quem procura a pasta `exportacoes/` do desenho 5.2 não a acha (ela ficou nos dados do programa desde o A1) |
| **Vista filtrada** (plano): Comentários e Códigos só com os comentários da vista, na ordem dela; Contagens com as mesmas fórmulas; Excluídos só com o cabeçalho e a nota "Vista filtrada: os excluídos não entram"; a Leia primeiro diz "N de M comentários. Filtro: …" | nenhum |
| **Marca da exportação** (plano) na aba oculta `_sistemica` (formato 2) e, de reserva, nas linhas da Leia primeiro; o ods sai sem a `_sistemica`, como diz o contrato 2.8 | um ods editado depende só da marca de reserva |
| **CR e CRLF viram LF no xlsx e no ods; o csv fica byte a byte**. O ExcelJS grava o CR cru, e o SheetJS o apaga na leitura, então a volta mudaria o texto | um texto com CR volta do xlsx com LF; a importação trata os dois como LF, sem diferença |
| **Alvo da vista que não é linha da tabela mestre recusa**, comentário excluído também, antes do diálogo e de novo na thread | nenhum |
| **O atraso "fora da janela da cópia" é medido a partir do primeiro progresso com total**, que só sai depois da cópia, da partida da thread e da leitura do modelo | a janela medida é maior que a cópia sozinha |
| **O ods não leva escape `_xHHHH_`** (o ODF não tem esse mecanismo); o SheetJS decodifica o padrão até no ods, o que é defeito do leitor | um `_x0041_` literal lido de um ods pelo SheetJS vira "A" |
| **`Marca` não entrou em `tipos.ts`** (o nome já era das marcas de segmento da transcrição); virou `MarcaExportacao` na Tarefa 6 | nenhum |

## Tarefa 4: pacote do projeto, ida e volta (D4 = A)

30/11/2026. Os Steps 1 a 3 (exportar) estão em feeed9a. Os Steps 4 a 6 (reabrir) vieram depois da Tarefa 5, porque usam `montarEstado`, em bbaf4c7, e as correções da volta em 49fef56.

A revisão do Opus dos Steps 1 a 3 aprovou e mandou menores para os Steps 4 a 6, todos feitos: o progresso `(0, null)` depois de cada conferência lenta (M1); os testes de cancelar no meio da gravação e de SHA-256 que não confere no meio (M2); erro de leitura do projeto separado do erro do destino, com `ELEITURA` e mensagem própria (M3); a conferência da estrutura do banco também na exportação (M5); `TETOS`, `ARQUIVOS_ORIGEM` e `InfoPacoteZ` numa fonte só (`pacote-formato.ts`), com tetos por arquivo, 64 MiB por arquivo de origem e 2 GiB por vídeo (M7). O M4 foi aceito (abaixo). O contrato 1.5 ganhou a recusa de cadeia quebrada e de `integrity_check` na exportação, e o `info.json` como autoridade (M6).

Na volta, Opus e Fable pediram correção antes de seguir, com os mesmos dois importantes. No I1, a recusa da montagem citava o alvo do evento, que vem do banco trazido e pode ter até 1 MiB; agora ela diz só o número e o tipo ("o evento N (tipo) não se aplica"). No I2, um erro de disco do SQLite dentro da thread virava `invalido`, porque o `errcode` se perdia; o `errcode` passou a atravessar, o trabalho sobe `ENOSPC` ou `EIO`, e a thread que nem começou dá falha. Os menores trouxeram a ordem das conferências (`user_version`, `sqlite_master`, `integrity_check`, `foreign_key_check` e só então as varreduras), progresso a cada 5.000 eventos ou linhas, `{ erro: 'cancelado', detalhe }` ao cancelar, a varredura das pastas `*.instalando` na partida, a recusa do gancho do projeto real quando o caminho fica na pasta de dados do programa, a forma da carga de cada evento (`carga-evento.ts`) com `evento.versao` igual a 1, e a contagem dos grupos antes de lê-los. Os re-checks aprovaram. O menor do Fable sobre o `antes` no modo sem confiança foi para a Tarefa 6.

Conferência com uma cópia do projeto real, feita por cópia de arquivo e apagada no fim (5 de 5): o evento `n = 1` igual ao que a origem cria hoje, coluna a coluna; a reconstrução igual, com 0 diferenças (697 ms); a montagem sem confiança igual (447 ms); `conferirBancoTrazido` passa (banco v1); a ida e volta do pacote sem vídeos igual (exportar 535 ms, instalar 869 ms). Depois das correções, de novo 5 de 5 (exportar 266 ms, reabrir 2.518 ms, agora pela thread). O SHA-256 do projeto real ficou igual.

| Pacote (pelo programa) | Exportar sem vídeos | Exportar com vídeos | Abrir |
|---|---|---|---|
| Fictício (50 comentários) | 301 ms (205 a 827 ms nas rodadas anteriores) | 254 ms | 1.054 ms, do clique até a Tabela |
| Sintético grande, com 16.000 eventos de dados | 766 ms (2,38 MB) | 792 ms | 2.376 a 2.870 ms |
| Dois vídeos sintéticos de 300 MiB (medida avulsa) | 35 ms | 4.132 ms para 629 MB, cerca de 150 MB/s com o SHA-256 | — |

O atraso do laço do principal na exportação ficou entre 6 e 15 ms fora da cópia. Ao abrir o pacote grande, deu 24,8, 106 e 172,7 ms em três rodadas, por causa das chamadas síncronas de `instalarDe` (`fsync`, `rmSync`, `renameSync`); a Tarefa 15 as tornou assíncronas.

| Decisão | Custo se estiver errada |
|---|---|
| **A exportação recusa cadeia quebrada, `integrity_check` ruim e banco fora da estrutura do programa**: um pacote assim não reabriria | quem quer levar um projeto com o registro quebrado precisa restaurar um backup antes |
| **O SHA-256 da origem e dos vídeos é conferido na ida**, contra o manifesto, enquanto lê; tamanho diferente recusa antes de gravar, conteúdo diferente recusa no meio | um arquivo mexido na pasta do projeto impede o pacote |
| **Teto de 3 GiB na ida** (o da instalação) e espaço livre conferido na thread (zip descompactado + 0,1% + 1 MiB) | um sistema que não informa o espaço segue sem essa conferência |
| **O teto de 1 MiB vale para toda célula de toda tabela do banco trazido**, em bytes do UTF-8 | nenhuma célula legítima passa disso no uso real; só `atores.mudar` não tinha teto, e ganhou 200 atores na Tarefa 15 |
| **O `sqlite_master` de referência é o de um banco em memória levado à versão por `aplicarMigracoes`**, comparado exatamente | qualquer mudança no texto do DDL de um `user_version` já publicado faz os pacotes antigos serem recusados; mudança de esquema só com versão nova e migração |
| **Nenhum nome vindo do banco trazido nas mensagens** ("uma tabela a mais", "um índice a menos") | o pesquisador não vê qual objeto estranho o pacote trazia |
| **Thread que cai ou para no meio → `invalido`; thread que nem começa, cancelamento e disco → falha**; no pacote embutido, a interrupção também é falha, e a próxima partida tenta de novo | um pacote legítimo, numa máquina sem memória, aparece como inválido |
| **O trabalho `banco-trazido` é de escrita**: fechar o projeto aberto não cancela a instalação de um pacote | nenhum |
| **`midia/` com `comVideos: false` recusa**, inclusive a entrada de pasta vazia | um pacote montado à mão com a pasta vazia é recusado |
| **`ja-instalado` só depois de conferir o `info.json` e a regra de `midia/`** | nenhum: um pacote malformado de projeto instalado dá `invalido` |
| **Campos fora da cadeia de hash** (`lote.descricao`, `lote.desfazivel`, pontos de salvamento, esquemas salvos) vêm do banco trazido só com o tipo conferido (os esquemas pelo `EsquemaZ` e pelo nome) | um pacote mexido nesses campos reabre com eles mexidos; nada da análise muda |
| **Banco v1 trazido é montado direto na v2**, sem o evento `projeto.migrar` | o pacote de um projeto v1 reabre como v2 sem esse evento no registro |
| **M4 aceito**: um descritor aberto pela thread só vaza quando ela é terminada à força (cancelar sem resposta, prazo, saída); nos caminhos que cooperam, tudo é fechado antes de responder | o descritor fica até o fim do processo; no Windows 11 o `.parcial` sai da pasta mesmo aberto |
| **O teste da cópia do projeto real fica versionado** (`tests/paridade/projeto-real-copia.test.ts`, gancho `SISTEMICA_PROJETO_REAL_COPIA`) e pula sem o gancho | nenhum |

## Tarefa 5: estado num evento, reconstruir e substituir

Decisões apontadas pelas revisões (Opus e Fable) e mantidas.

| Decisão | Custo se estiver errada |
|---|---|
| **O backup `reconstrucao` não passa pela rotação nem vai para o espelho** (`guardarComoBackup`), como o `antes-restauracao` da restauração de backup. Ele é protegido pelo nome, então a rotação nunca o apagaria; ela só apagaria outros backups, e isso fica para o próximo backup periódico. O espelho na pasta de cópias também fica para o próximo backup comum, que já é o banco depois da troca | a pasta de backups pode ter, por algum tempo, alguns backups comuns a mais que a regra dos 20 e de um por dia; a pasta de cópias não recebe o banco reconstruído enquanto o próximo backup não sai |
| **Queda (ou saída forçada) entre o backup `reconstrucao` e a restauração deixa um backup válido e protegido, sem a troca** (revisão do Fable, M5). O backup está conferido (`integrity_check`, último evento e SHA-256) e com o `.json`; o `projeto.sqlite` continua o de antes, inteiro. Na próxima abertura, nada se resolve sozinho: o pesquisador confere de novo e substitui, ou restaura esse backup pela tela de Salvamentos | um backup protegido a mais (o tamanho do banco) que nunca sai na rotação; o pesquisador pode ver um "Reconstrução" na lista sem que a troca tenha acontecido |

30/11/2026. Commit 40e5ae6; correções em 48d9d7e; os esclarecimentos foram para o contrato 4.3. A revisão do Fable pediu correção antes da próxima tarefa. O crítico (C1) era um esquema salvo ou apagado entre conferir e substituir, que a substituição revertia em silêncio, porque `mudou()` só olhava o último evento; agora o `preparar` anota `total_changes()` da conexão logo depois da cópia instantânea, e a substituição o confere antes de gravar e de novo na volta do laço em que o projeto fecha. O I1 mostrou que `montarEstado` não estava pronto para um banco de fora (o evento 1 não era conferido com a origem, os grupos se sobrepunham aos da origem, os tipos não eram conferidos, havia erros fora de `ErroMontagem` e faltavam pragmas); `confiavel` virou obrigatório, o evento 1 é conferido nos dois modos, os tipos de cada coluna copiada também, e a cópia é aberta como desconfiada. No I2, `ate` passou a `{ n, hash }`. O Opus aprovou com uma correção (I-1, linhas de diferença que mostravam texto de comentário) e sete menores; os re-checks dos dois aprovaram. A conferência da reconstrução numa cópia do banco real (M-8 do Opus) foi feita na Tarefa 4 e é repetida na Tarefa 17.

| Medida (ponta a ponta, disco D:) | Fictício | Sintético grande, 16.000 eventos de dados |
|---|---|---|
| Conferir, igual | 319 ms (887 ms na primeira da sessão, depois das correções) | 1.454 ms; 1.675 ms depois das correções |
| Conferir, com diferença | 259 e 268 ms | 1.720 ms; 1.868 ms |
| Substituir, com a reabertura | 166 e 168 ms | 746 ms; 779 ms |

O atraso do laço do principal durante a conferência, fora da janela da cópia, ficou entre 7 e 14 ms. A diferença entre as rodadas vem da conferência da origem dentro do trabalho e da comparação do esquema, acrescentadas nas correções.

| Decisão | Custo se estiver errada |
|---|---|
| **A comparação cobre todas as tabelas do `sqlite_master`** e a estrutura (`user_version`, colunas, índices, gatilhos e visões, sem o SQL), um superconjunto do contrato. Substituir troca o banco inteiro, e o teste confere que o banco substituído difere do anterior só nas linhas mostradas | a conferência ficou mais lenta (medido acima) |
| **Diferenças sem texto de comentário**: o valor só aparece nas colunas codificadas ou curtas (a lista está no contrato 4.3); as de texto dizem "coluna X difere"; uma tabela desconhecida é descrita só pela chave | quem quer ver o valor de uma citação diferente abre a Ficha |
| **`comRegistro` só com `ate` nulo**: o registro inteiro com o estado de um evento antigo daria um banco incoerente | nenhum dos três usos (reconstruir, pacote, base da importação) precisa de outro caso |
| **`truncado: true` na resposta quando há mais de 50 diferenças**, em vez de uma linha marcadora | nenhum |
| **A conferência guardada fica na pasta temporária do sistema**, uma só, com o prefixo que a varredura conhece; sai numa conferência nova, ao fechar o projeto, depois de 1 h, ao ser consumida e quando deixa de valer | um banco inteiro, com os textos, fica na pasta temporária enquanto vale |
| **Uma escrita desfeita também move `total_changes()`**: um lote recusado entre conferir e substituir faz a substituição pedir conferência nova; o `VACUUM INTO` dos backups não move o contador | uma conferência a mais |
| **Com confiança, os grupos de Verificar e os membros vêm do banco atual; sem confiança, os da origem têm de ser iguais aos do banco trazido** | nenhum |
| **Durante a saída, `substituir` e `backup.restaurar` terminam a troca e não reabrem o projeto**, e devolvem `SemProjeto` | nenhum: a janela está fechando |

## Tarefa 6: importação, três vias e aplicar

30/11 e 01/12/2026. Commits 7b50946 e a682b39 (o acréscimo de anotação começa numa linha nova, achado na revisão própria); correções em f4d7c6b. Esta tarefa entregou o núcleo sem canais (a Tarefa 7 os liga): o normalizador, o estado comparável, `lerBaseEAtual`, `compararTresVias`, `aplicarImportacao`, a sessão da análise e, no motor, eventos de registro no lote e `motivo` por evento. Também fez o item que o Fable deixou da Tarefa 4: no modo sem confiança, o `antes` de cada evento é conferido antes de aplicá-lo.

Os dois revisores pediram correção antes de seguir. O acréscimo de anotação se perdia quando a última anotação exportada terminava em espaço (I-1 do Fable, I1 do Opus); agora o acréscimo vale quando o que vem depois da célula exportada tem só espaços e tabulações antes da primeira quebra. Um GUID podia ser gravado numa segunda chave ou sobrescrever outro (I-2 do Fable); agora ele vai sempre na forma canônica (minúsculas, sem chaves), um GUID que já está noutro par é pulado com aviso e um par que já tem GUID nunca é sobrescrito. O `texto` ausente desligava a conferência de desalinhamento (I2 do Opus); ele passou a `string | null` obrigatório, a célula sem texto desalinha a linha e a coluna ausente só vale quando o leitor a declara, com os itens desmarcados. O reaproveitamento de `ATLAS-<n>` inativo (I-3) foi para a Tarefa 9, com `reaproveita?: true` já na comparação. A montagem sem confiança no projeto real (I-4) fica para depois da junção dos ramos (Tarefa 17), porque o real só tem um evento. Os menores trouxeram id de código novo repetido como erro, nomes comparados depois do normalizador, `superRefine` mais estrito, a citação da retirada não conferida no QDPX, valores para mostrar cortados e o aviso das anotações que já existiam. Os re-checks aprovaram.

Medidas: o maior lote, 5.000 operações (144 de campo, 1.000 `anotacao.criar`, 3.856 `codigo.adicionar` com GUID de codificação nova), deu 8.858 eventos aplicados em 427 ms, com a validação zod dos 5.000 itens (teto de 3 s). Conferir o `antes` na montagem sem confiança custou de 60 a 110 ms a mais numa cópia com 16.000 eventos de dados. Testes de unidade: 1.488 e, depois das correções, 1.503 passando.

| Decisão | Custo se estiver errada |
|---|---|
| **Anotações na volta do xlsx** (plano [I6]): só o texto acrescentado no fim da célula vira **uma** `anotacao.criar`, depois de tirar as linhas que já existem nas anotações ativas, então importar o mesmo arquivo duas vezes não duplica; qualquer outra mudança na célula vira aviso; a célula cortada na exportação nunca é importada [C3] | uma anotação reescrita na planilha não entra, só o aviso |
| **Havendo anotações antes, o acréscimo tem de começar numa linha nova** (com no máximo espaços e tabulações antes da quebra); texto grudado na última anotação é edição dela (aviso, nada) | quem digita grudado na última anotação perde o acréscimo e vê o aviso |
| **Linha nova da aba Códigos com a citação fora do texto: aceita, com aviso; comentário que existe no projeto mas não está na vista exportada: aceito, com o aviso "fora da vista exportada"** (plano) | nenhum além do aviso |
| **Dependência não escolhida recusa a aplicação**; o principal não a marca sozinho (a interface marca junto, Tarefa 11) | nenhum |
| **Ordem das recusas de `importar.aplicar`**: modo administrador; cabeçalho da análise; escolhidos existem e há ao menos um; cada item escolhido conferido de novo (cada operação pelo `OperacaoZ`, do tipo, do alvo e do código do item); dependência; mais de 5.000 operações; backup `antes-importacao`; projeto ainda aberto; último evento na transação | nenhum |
| **Sem evento de dados, `lote: 0`**: nada gravado, nem o registro nem os GUIDs; o backup fica; os itens que já estavam no estado final vêm num aviso agregado | um backup a mais |
| **"Lote vazio" no motor passou a ser "nenhum evento de dados"** para todos os chamadores | nenhum para quem não passa eventos de registro |
| **GUID sempre canônico e nunca sobrescrito**; um GUID já gravado noutro par é pulado, e o par que já tem outro GUID fica com o dele, os dois com aviso agregado | um GUID novo do ATLAS.ti para um objeto que já tinha outro não fica guardado |
| **Códigos criados e renomeados são validados na comparação** (erro do item), para não recusarem o lote inteiro no motor; nomes comparados depois do normalizador; um id de código novo repetido é erro em todas as ocorrências e nas aplicações dele | nenhum |
| **`Posição` e `Estado de revisão` só pelos rótulos**, sem a letra nem o valor interno | quem digita `C` em vez de "contrário" recebe erro do item |
| **Valores para mostrar cortados em 10.000 unidades UTF-16**, por grafema, com "…"; as operações levam o valor inteiro | nenhum |
| **Fuso horário das anotações (M-6), aceito**: a forma exportada usa a data no fuso local, e a análise roda na mesma máquina | uma planilha exportada num fuso e importada noutro pode não reconhecer uma anotação feita perto da meia-noite; nada se perde nem é sobrescrito |
| **`aplicarImportacao` sem `pastaProjeto`**: o backup vem por `criarBackup`, e o parâmetro do plano ficaria morto | nenhum |

## Tarefa 7: importar xlsx

**Decisão revertida: "Fora da janela = `worker_threads`, também para a análise da importação" [I7] (plano da Etapa 4).** A revisão (Opus e Fable) mostrou que um xlsx hostil de 150 a 210 KiB derruba o programa inteiro. Exemplos: milhões de `<xf/>` em `styles.xml`, uma parte enchida com um caractere fora do Latin-1 que o JSZip monta como um texto só, e 25 milhões de trechos `<r/>` num texto. A premissa do plano ("`ERR_WORKER_OUT_OF_MEMORY` derruba só a thread") só vale quando a memória cresce aos poucos. O Node dá à thread ~16 MiB de folga no limite; uma alocação grande ali passa da folga, e o V8 encerra o **processo** (`FATAL ERROR: Reached heap limit`), que no app é o principal. Por isso a leitura de um arquivo que vem de fora (o xlsx importado; na Tarefa 9, o QDPX) roda num processo à parte.

| Decisão | Custo se estiver errada |
|---|---|
| **A leitura do arquivo importado roda num `utilityProcess` do Electron, um por leitura** (`src/main/trabalho/isolado.ts`, lado do principal; `isolado-servir.ts`, lado do processo; as tarefas em `isolado-tarefas.ts`). O processo lê o arquivo, confere o tamanho, calcula o SHA-256 e chama `lerPlanilhaExportada`. O resultado vai para `lida.bin` (serialização do V8) na pasta do trabalho. A comparação em três vias, o modelo da base e todo acesso ao banco continuam na thread do trabalho, que lê `lida.bin`. Se o processo cai (falta de memória, abort), não começa ou passa 120 s sem progresso, a análise responde a `Recusa` "O arquivo não pôde ser lido com segurança: a leitura parou no meio (arquivo grande ou malformado demais). Nada foi importado." O `diario/erros.log` recebe só `ErroIsolado (EISOLADO)`, e o programa segue. Nos testes, o mesmo lado do processo roda por `child_process.fork` (`iniciarPorFork`) | um processo a mais por importação. Medido no e2e do projeto grande, a análise inteira levou 3.751 ms com o processo, contra 3.816 e 4.406 ms antes, na thread: diferença dentro do ruído. Uma queda nativa ou uma falta de memória ali custa só a recusa daquela importação |
| **O limite de memória do processo isolado é o de uma thread dentro dele** (`resourceLimits.maxOldGenerationSizeMb`, 1.024 MiB), não o `--max-old-space-size`. No Electron 45, o `utilityProcess.fork` ignora `--max-old-space-size` no `execArgv` (o limite fica em ~4 GiB), e `v8.setFlagsFromString` também não o muda (os dois conferidos). Então o processo roda a tarefa numa thread do mesmo arquivo de entrada. Se ela fica sem memória aos poucos, cai sozinha, e o processo sai com o código 70. Numa alocação grande, cai o processo isolado inteiro. Nos dois casos não há resposta, e o principal recusa. `SISTEMICA_ISOLADO_HEAP_MB` (só com `SISTEMICA_TESTE=1`) baixa o limite no e2e | duas camadas (processo e thread) onde uma bastaria, se o Electron aceitasse o limite. Se uma versão futura do Electron passar a aceitar, a thread fica sobrando, mas não atrapalha |
| **Os tetos de leitura continuam, como defesa em profundidade.** Todo processo de leitura passa primeiro por uma passada SAX que conta e reescreve cada parte usada. Os estilos ficam reduzidos aos formatos de célula: até 64.000 `<xf>` por lista, até 4.000 fontes, preenchimentos, bordas, formatos de número e formatos diferenciais, e até 1.000.000 de elementos. Cada aba lida fica só com o `<sheetData>`, com até 5.000.000 de elementos somados. Cada parte usada pode ter até 48 MiB, e a fórmula até 8.192 caracteres. O ExcelJS só recebe essas partes reescritas | um arquivo legítimo com mais estilos que o Excel admite seria recusado (o Excel não grava mais de 64.000 formatos) |
| **A fumaça do instalador confere o processo isolado** (`provaIsolado`): o processo começa de dentro do `app.asar`, com os fusíveis, roda a leitura de um arquivo que não é zip na thread com o limite de memória e responde com o erro do leitor (`EZIP`); a linha de resultado termina em `isolado`. Conferido aqui num `electron-builder --dir` (Windows x64), com `--user-data-dir` e `%LOCALAPPDATA%` numa pasta temporária | a fumaça leva ~1 s a mais |
| **Reutilizável na Tarefa 9 (QDPX).** Uma tarefa nova entra em `TAREFAS_ISOLADAS`; o `preparar` do trabalho chama `rodarIsolado(tipo, entrada, { progresso, aoCancelar })`, que repassa o progresso (que zera o prazo) e o cancelamento | nenhum |

01/12/2026. Commits 30d0540, 8a53a05, 1bc2f57, 90c6fa0 e 8f5826c; correções da revisão em 4600499, ef08274 e 65375a1; o teto do resultado da leitura em 5d724ed. Os dois revisores acharam o mesmo crítico: um xlsx hostil de 153 KB derrubava o processo, porque `styles.xml` e os elementos não eram contados e a parte inteira ia para o ExcelJS. Daí a decisão do processo isolado, acima, e os tetos completados. O Fable também apontou o ID com texto ecoado na mensagem (I2) e as células mescladas lidas como vazias (I3); o Opus, o ID ecoado e a paridade que podia imprimir texto. A afirmação do primeiro relatório de que os tetos mantinham a memória "abaixo de ~0,8 GiB" estava errada (não contava os estilos nem o texto inteiro que o JSZip montava), e a garantia passou a ser o processo isolado. No re-check, o Fable achou o R1: o resultado da leitura (`lida.bin`) não tinha teto, e um texto compartilhado apontado por muitas células fazia um arquivo de 52 KB virar 1.248 MiB. Vieram o teto de texto nas abas lidas, o teto do resultado e a marca conferida já no processo isolado. O re-check do Opus aprovou depois de passar os seis arquivos de `mem\` pelo `utilityProcess` real (Recusa em menos de 2 s, programa vivo); dos 26 arquivos da revisão, os 25 hostis deram Recusa em 1,5 a 2,7 s cada.

Step 5, feito pelo principal no Excel 16, no LibreOffice 26.8.3.1 (instalado com a autorização do F1) e no Google Planilhas (F2, com o arquivo fictício mandado para a lixeira no fim): o arquivo aberto e salvo sem mudança deu 0 itens, 0 erros e 0 avisos nos três; o arquivo com as três mudanças no Excel deu exatamente os 3 itens e o aviso esperado. No Step 5b, com os casos que o Fable listou, o Excel real deu 0 itens ao ordenar e mover uma coluna, 2 itens certos com Alt+Enter e um link digitado, e 0 itens com o aviso numa mescla. Step 4 numa cópia do projeto real: exportar 2,1 s, analisar 2,1 s, 0 itens, 0 erros e 0 avisos; o SHA-256 do real ficou o mesmo.

| Medida (projeto sintético grande, com a Tabela rolando) | Limite | Medido |
|---|---|---|
| Analisar, com a leitura na thread | 15 s | 3.816 e 4.406 ms |
| Analisar, com o processo isolado | 15 s | 3.751 e 3.784 ms; 3.809 ms depois do R1 |
| Atraso do laço fora da janela da cópia | 100 ms | 15 a 31 ms |
| Janela da cópia | atraso até 600 ms | 317 a 376 ms (atraso de 176 ms dentro dela) |
| Memória do ExcelJS | — | ~220 bytes por célula, ~270 com textos compartilhados |
| Arquivo logo abaixo do teto de texto (1.950 células × 32.701 caracteres) | — | lido; `lida.bin` com 121,7 MiB, thread em 134 MiB de heap depois de lê-lo |

| Decisão | Custo se estiver errada |
|---|---|
| **A passada em fluxo é própria, com o `saxes`**, e não o `stream.xlsx.WorkbookReader` do plano. O leitor em fluxo do ExcelJS ignora as mesclagens, grava abas em arquivos temporários do sistema (texto de comentário fora da pasta do trabalho), não decodifica `_xHHHH_` como o leitor completo e traria um terceiro leitor de zip | um leitor de XML a mais para manter |
| **O ID só vale com a forma `C` + 4 dígitos (+ `.R` + 2 dígitos)**; fora dela, erro do item "o ID não é de um comentário", sem repetir o valor | um ID digitado com espaço no meio é erro do item |
| **Numa coluna importada, só a primeira célula de cada mescla é lida**; as outras dão aviso agregado | uma mescla feita para preencher várias linhas muda só a primeira |
| **Célula acima de 32.767 caracteres recusa o arquivo** (o tamanho é contado como o leitor a vê, depois dos `_xHHHH_`) | uma célula cortada na exportação que alguém aumentou fora do Excel faz a importação inteira recusar; no Excel a célula não passa do limite |
| **Teto de 64.000.000 de caracteres nas abas Comentários e Códigos** (um texto compartilhado conta uma vez por célula que o usa) e de 256 MiB no resultado da leitura | uma planilha legítima acima disso é recusada |
| **Arquivo aberto em outro programa** (trava `~$<nome>` ou `.~lock.<nome>#` ao lado): aviso, o primeiro da lista | mudanças não salvas no Excel ficam de fora, sem bloquear |
| **Elemento de XML com prefixo** (`x:row`) numa parte lida dá uma Recusa própria, que pede para salvar de novo no Excel ou no LibreOffice | um gerador de planilha que usa prefixos não importa |
| **UTF-8 conferido só nas partes lidas; DTD em todo XML do zip** | nenhum |
| **`t="d"` é erro de item "data não é importada"; `t="str"` sem fórmula vale como texto**, com as entidades decodificadas uma vez | nenhum |
| **A marca de outro projeto é recusada já no processo isolado**, antes de ler as abas de dados | nenhum |

O gravador sem fluxo do ExcelJS (`writeBuffer`), usado nos testes como "outro programa", parte um par de surrogates na fronteira de um bloco interno. O programa só usa o gravador em fluxo, e as paridades das Tarefas 3 e 7 dão zero diferenças.

## Tarefa 8: exportar QDPX e ida ao ATLAS.ti real

30/11 e 01/12/2026. Ramo `etapa-4-qdpx`, cortado de 83413e7: Steps 1 a 4 em 25a7d73, correções em 4cfd0f2, reticências com a janela mais curta em 75b9fdb; o texto do contrato 2.10 foi para o ramo (de19412 e 217c8b2) antes da junção.

O Fable pediu correção antes do ATLAS.ti. As chaves dos códigos dividiam o espaço com `super:<nome>`, `r17:<id>` e `pai-r17` (I1), e esses ids ficaram reservados no motor e na exportação. Os GUIDs podiam se repetir ou vir fora da forma (I2), e `resolverGuids` passou a resolver todos de uma vez. Os nomes de código podiam se repetir no ATLAS.ti (I3), e dois nomes iguais por `chaveNome` recusam a exportação. A fixture não tinha textos estranhos (I4) e ganhou duas classes de caracteres em dois comentários fictícios. A marca não tinha versão (I5) e ganhou `v: 1` e uma terceira cópia em `/Project/Description`. O Opus aprovou, com os GUIDs duplicados como importante e sete menores (metade de surrogate na citação, `fim` limitado ao texto, texto vazio sem seleção, entre outros). O M6, validar com `xmllint` contra o XSD, ficou de fora, porque exigiria baixar o esquema. No re-check, o Fable achou um crítico no contrato, erro do principal: a parte "Volta" da 2.10 tinha sumido junto com um marcador de texto. Ela foi restaurada, com a exceção do documento vazio e a regra do GUID canônico. O re-check do Opus achou o código certo.

Reticências. Nos dados reais, 592 das 7.378 aplicações (8%) tinham a citação fora do texto, todas com reticências, e cairiam no documento inteiro. O principal decidiu achar os pedaços em ordem e marcar do primeiro ao último. Com a regra, 586 se resolvem pelas partes (149 delas cobrem mais de 80% do comentário), 4 caem no documento inteiro pela parte curta e 2 continuam fora do texto. As seleções reais passaram de 6.913 (5.735 por citação, 1.178 do documento inteiro) para 7.035 (6.284 e 751). A janela mais curta e as partes aparadas, pedidas depois, mudaram 0 das 586. No QDPX real há 18.814 GUIDs sem repetição, 56 códigos sem nome repetido e 0 achados de texto de comentário no XML. Nos 4.335 textos reais, só contando: 5 com acento decomposto, 148 com seletor de variação, 103 com tom de pele, 389 com bandeira e 0 nas demais classes procuradas (CRLF, CR, NBSP, tabulação, U+200B, ZWJ, U+2028, espaço nas pontas, linhas em branco seguidas, U+FEFF no começo, vazio).

| Medida | Limite | Medido |
|---|---|---|
| QDPX do projeto sintético grande pelo programa, com a Tabela rolando | 20 s | 2.708 e 1.914 ms; 3.159 ms com a máquina carregada; 2.471 ms na última rodada |
| Atraso do laço fora da janela da cópia | 100 ms | 15 a 45 ms |
| Janela da cópia | atraso até 600 ms | 841 a 1.334 ms, com atraso de 129 a 505 ms |
| QDPX dos dados reais (no processo do vitest) | — | 1.983 ms e 2.033 KiB na primeira versão; 1.324 ms e 2.038 KiB na última |

A ida ao ATLAS.ti real (Step 5) ficou com o pesquisador: a fixture foi copiada para a pasta de teste com o `ROTEIRO.md`.

| Decisão | Custo se estiver errada |
|---|---|
| **Mapeamento do QDPX** (plano [I13]): um documento por comentário elegível, com o nome `Laje C0001` e o texto só nos `.txt`; supercategorias como códigos-pai não codificáveis; R17 como códigos próprios (`<nome> (R17)`), filhos de "Temas do vídeo (R17)" e reunidos num conjunto com esse nome; na volta, código novo do ATLAS.ti entra como `ATLAS-<n>`, e o usuário do ATLAS.ti vai no `motivo` | o especialista vê no ATLAS.ti uma árvore diferente da do livro (pais não codificáveis, variantes R17) |
| **Marca em três lugares**: a nota "Sistemica", a descrição do conjunto de códigos "Sistemica" e a `Description` do `Project` (último filho dele, conferido no `Project.xsd` do REFI-QDA), sempre com `v: 1` | se o ATLAS.ti perder as três, a volta é recusada |
| **Citação com reticências** (decisão do principal, contrato 2.10): a exata primeiro; senão, as partes aparadas, procuradas em ordem, e vale a janela mais curta (no empate, a mais à esquerda); parte com menos de 3 pontos de código, ou que falta, dá o documento inteiro | 149 trechos cobrem mais de 80% do comentário, e o especialista vê um trecho bem maior que a citação; aceito, e o pesquisador é avisado no relatório |
| **GUIDs em maiúsculas e sem chaves no arquivo**, comparados sem caixa nem chaves na volta | nenhum |
| **Um GUID guardado só vale nos pares guardáveis** (seleção, codificação, código não reservado, usuário), com a forma de GUID e sem colidir; senão vale o calculado, e a troca é contada | um GUID do ATLAS.ti fora da forma se perde, e o objeto volta com o calculado |
| **Ids `super:…`, `r17:…` e `pai-r17` são reservados**: `codigo.criar` os recusa, e a exportação também | nenhum id atual tem essa forma |
| **Dois códigos com o mesmo nome (`chaveNome`) recusam a exportação**, com as chaves na mensagem | um código renomeado à mão com o nome de uma supercategoria impede o QDPX até ser renomeado de novo (ver Tarefa 9) |
| **Variantes R17 só dos códigos com alguma aplicação R17 ativa** num comentário elegível; sem nenhuma, não há o pai nem o conjunto | nenhum |
| **O conjunto "Sistemica" leva todos os códigos exportados**, para não ser um conjunto vazio que o ATLAS.ti descarte | nenhum |
| **Os códigos vão sem definição, inclui, não inclui, cor e `Description`; as seleções sem `name`; nenhuma data** (podem trazer exemplos de comentário) | o especialista não vê a definição dentro do ATLAS.ti |
| **U+FEFF no começo de um texto sai do documento** (um leitor o tomaria por BOM), e o mapa de posições soma 1; texto vazio dá documento sem seleção, com as aplicações contadas e fora do arquivo | o corpus real não tem nenhum dos dois casos |
| **Limite de 20 s para exportar o QDPX**, o mesmo da planilha (o plano não dava um) | nenhum |

## Tarefa 9: importar QDPX

01/12/2026. Ramo `etapa-4-t9`: 4148bf6 (o motor passa a reativar, em `codigo.criar`, um código desativado que não é da origem) e d542521; correções em a8f1363; o re-check em 305e28d. A tarefa foi entregue com uma decisão já tomada: nome de código novo ou renomeado igual ao de uma supercategoria ou ao de R17 vira erro do item.

O Opus pediu correção. Uma codificação descartada antes do casamento (faixa inválida, código que não se resolve, código passado para um pai) virava retirada (I1); uma codificação movida para outra ocorrência do mesmo texto sumia (I2); a regra do nome de supercategoria não tinha sido feita (I3). Os menores trataram a posição limitada sem folga, o casamento pelo nome sem olhar se o código é codificável e os controles de direção no nome de usuário. O Fable também pediu correção: a citação movida (I1), uma amplificação de 3,4 MiB para 1 GB na saída (I2), mais casos de nome (I3), o gancho dos arquivos reais com as expectativas fechadas (I4), a regra da versão da marca quando o plano da ida muda (I5) e uma trava para retiradas em massa (I6), que foi adotada. O `ROTEIRO.md` ganhou os passos 12 (mover código de pai) e 13 (juntar códigos). No re-check, o Fable achou uma regressão (a regra "já nesse texto" com uma retirada pendente), resolvida comparando o texto depois do normalizador; o Opus achou a supressão de retiradas larga demais, e as retiradas desses documentos passaram a vir desmarcadas. O re-check final do Fable aprovou.

Os arquivos reais do ATLAS.ti ainda não existem: o teste deles (`importar-qdpx-real.test.ts`) pula sem os arquivos, e a lógica foi conferida duas vezes com arquivos sintéticos no lugar (2 de 2).

| Medida (projeto sintético grande, com a Tabela rolando) | Limite | Medido |
|---|---|---|
| Exportar o QDPX pelo canal | 20 s | 1.065 a 1.369 ms |
| Analisar o QDPX | 15 s | 1.797 a 2.070 ms |
| Ida e volta (exportar e analisar) | — | 2.934 a 3.439 ms |
| Atraso do laço fora da cópia | 100 ms | 15 a 18 ms |
| Janela da cópia até a leitura isolada | atraso até 600 ms | 466 e 475 ms, com atraso de 185 e 314 ms |

A volta sem mudança deu zero itens, zero avisos e zero erros. Testes de unidade no fim: 1.937 passando, 65 pulados, nenhuma falha.

| Decisão | Custo se estiver errada |
|---|---|
| **A volta refaz a ida** (`planejarQdpx` no estado da marca) e casa contra ela, em vez de casar só por `qdpx_guid`; o GUID de uma aplicação inativa nem está na ida | qualquer mudança no plano da ida exige subir o `v` da marca e manter o plano antigo para as marcas antigas, ou recusá-las |
| **O resultado da leitura isolada leva só resumos SHA-256 do texto de cada documento**, nunca o texto | um texto que não confere só se explica por contagem (quebras, NFC, outro) |
| **Arquivo QDPX até 256 MiB**; o `.docx` que o ATLAS.ti leva por documento é ignorado sem descompactar e fica fora dos tetos declarados; tetos de leitura novos (5.000.000 de elementos, 20.000 documentos, 10.000 códigos, 200.000 seleções, 400.000 codificações, entre outros) | um projeto do ATLAS.ti com anexos grandes pode passar de 256 MiB |
| **Casamento de códigos em quatro passos**: GUID da ida, GUID guardado de um código ativo fora da ida, nome da ida, nome atual de um código ativo fora da ida; pelo nome, um código codificável só casa com código nosso ou variante | nenhum |
| **Código novo vira `ATLAS-<n>`**, reaproveitando o desativado que casa pelo GUID guardado ou pelo nome; a supercategoria é a do pai nosso mais próximo, ou "Novos do ATLAS.ti"; código-pai novo e código novo dentro da camada R17 só dão aviso | um código-pai criado no ATLAS.ti não aparece no livro (os filhos dele, sim) |
| **Nome que quebraria a próxima exportação é erro do item** (decisão do coordenador): o de uma supercategoria de código ativo, o de uma supercategoria que o arquivo cria, "Temas do vídeo (R17)", e uma supercategoria com o nome de um código ativo | o motor continua aceitando esse nome por outros caminhos (renomear à mão), e o QDPX seguinte recusa; aceito |
| **Retiradas demais vêm desmarcadas**: acima de max(20, 10% das codificações exportadas nos documentos cujo texto confere), com aviso | uma limpeza grande e legítima no ATLAS.ti pede marcar as retiradas na tela |
| **Documento com uma codificação de código que não se resolve, ou de código-pai: as retiradas dele vêm desmarcadas**, com aviso; uma codificação descartada mantém a da ida com o mesmo GUID no mesmo documento | nenhum |
| **O mesmo texto em outro trecho** (outra ocorrência, ou só espaços a mais ou a menos, comparado depois do normalizador) não muda nada, com aviso; a aplicação que o arquivo retira não conta como "já está" | uma mudança intencional para outra ocorrência do mesmo texto não é registrada |
| **Teto da saída da comparação**: mais de 50.000 itens, ou operações que somam mais de 32 Mi caracteres, recusam a análise, no QDPX e no xlsx | uma planilha legítima extrema (30.000 linhas de Códigos com citações de 10.000 caracteres) é recusada; aceito |
| **`motivo`**: a codificação leva `ATLAS.ti: <usuário>` ("sem nome" sem usuário); `codigo.criar` leva o usuário da primeira codificação com o código; retirada e renomeação vão sem motivo, porque o REFI-QDA não diz quem apagou ou renomeou | o histórico não diz quem retirou um código no ATLAS.ti |
| **Nome de usuário sem caracteres de controle e de formato** (`\p{Cc}`, `\p{Cf}`), até 80 grafemas e 900 unidades UTF-16 | um nome real com esses caracteres aparece diferente |
| **Nos fixtures da volta real, o usuário "Sistemica" fica com esse nome, e todo outro vira "Pessoa de teste"** | nenhum |
| **Programa 0.3.0 abrindo um banco já tocado pela 0.4.0** (plano): sem troca de `user_version`, a 0.3.0 abre, mas desfazer ou reconstruir com um evento `qdpx.guid` falha nela; vale uma frase no relatório ("não volte para a 0.3.0 depois de importar um QDPX"), não uma migração | quem voltar à 0.3.0 depois de importar um QDPX não consegue desfazer nem reconstruir |
| **Dois U+FEFF no começo de um texto ficam documentados**, sem mudar a ida: o `.txt` começa com o segundo, e na volta o texto não confere (aviso, documento pulado, nenhuma retirada) | o corpus real não tem nenhum |

## Tarefa 10: canais de histórico, livro, renomear e preferências

30/11/2026. Ramo `etapa-4-livro`, cortado de 83413e7: f1a1ce7; menores em 47aca9c. A revisão do Opus aprovou. Os menores: `tipos: []` vale como sem filtro de tipo (antes não achava nada); a leitura em transação usa `b.isTransaction` e não engole erro do `BEGIN`; a mensagem de tamanho do nome ficou neutra ("O nome do código precisa ter de 1 a 80 caracteres."); `lerRegras` só abre a seção num título que começa com "Regras de aplicação". Ficaram para a Tarefa 12, e foram feitos lá, o "i" que explica que o arquivo exportado difere da tela e o evento achado atrás de "Ver mais". Na junção com a Tarefa 9, o reaproveitamento de `ATLAS-<n>` passou pela validação do nome (`nomeDeCodigo`).

O principal rodou `lerRegras` no livro real, só com contagens: R1 a R20, 20 ids únicos em ordem, textos lidos, títulos todos vazios (a tabela tem duas colunas), uma regra com `**`, sem `<br>`, crase nem `|`. A Tarefa 13 mostra o id quando não há título e tira as marcas de ênfase.

| Página do histórico, 50.008 eventos sintéticos | Medido (limite 300 ms) |
|---|---|
| Primeira página; página do meio; última | 5,1 ms; 6,3 ms; 3,0 ms |
| Filtro por autor; por alvo; por datas | 5,5 ms; 9,2 ms; 5,6 ms |
| Tipo que só aparece nos lotes grandes; tipo que não existe | 19,8 ms; 10,9 ms |
| Primeira página sem a transação de leitura | 134 ms |

| Decisão | Custo se estiver errada |
|---|---|
| **Frequência de backup** (plano): 15, 30 ou 60 minutos, padrão 30, sem "desligado"; trocar a frequência recomeça a contagem do zero, sem backup extra na hora | quem quer desligar o backup periódico não pode |
| **Histórico sem índice novo**: a faixa de eventos de cada lote sai por busca binária na chave primária (os eventos de um lote têm números seguidos), o filtro por tipo percorre `evento` de trás para a frente em blocos de 2.000, e a página roda numa transação de leitura | a busca depende de duas garantias de `gravarLote`; se mudarem, será preciso um índice, e com ele uma migração |
| **`tipos` e `alvo` valem no mesmo evento; `autor` e as datas, no lote** | nenhum |
| **O registro exportado tem só os eventos que passam no filtro**, um por linha, em ordem de `n`; a tela mostra o lote inteiro | o arquivo pode ter menos linhas que a tela (o "i" diz isso) |
| **Colunas do registro**: data e hora no fuso local; tipo e alvo como estão no banco; antes e depois como o JSON guardado; no xlsx, só a aba `Registro`; no csv, só `;`; célula cortada em 32.000 unidades UTF-16 com "… (cortado)" | um evento com texto enorme sai cortado no arquivo |
| **Renomear e `codigo.criar`**: nome aparado, de 1 a 80 grafemas, diferente (sem caixa nem acentos) do nome de qualquer outro código, ativo ou inativo; supercategorias e grupos de esquema não entram na comparação; mudar só a caixa ou os acentos do próprio nome vale | dá para dar a um código o nome de uma supercategoria, e o QDPX seguinte recusa (Tarefa 9) |
| **`mudou: 'livro'` faz a interface reler tudo pela versão de `atualizar()`**, inclusive a Tabela | uma releitura pesada a cada renomear, que é raro |
| **`lerRegras`**: a seção abre num título que começa com "Regras de aplicação" (sem caixa nem acentos, depois de tirar ênfase e numeração); com duas células, o título fica vazio | um livro com outro título de seção não mostra as regras |
| **O arquivo do registro fica inteiro na memória da thread** (até 1.024 MiB), como a planilha mestre; o csv não foi para fluxo, porque os bytes voltam ao principal de uma vez | nenhum medido |

## Tarefa 11: tela Importar e exportar

01/12/2026. Commit 6428e48; correções em c3ed23a. A revisão do Opus pediu correção. O importante (I1) era o nome acessível da caixa de cada item, montado da costura dos `span` ("Estado de revisão , Laje C0002"); agora há um `aria-label` e uma descrição ligada por `aria-describedby` com o conflito e os três valores, cada um cortado em 300 grafemas. Os menores: a escolha fica travada enquanto aplica; o foco volta à linha certa depois de "Ver na ficha" e não é roubado depois de exportar; um resultado que chega com a aba fechada vai para o aviso do programa; a descrição da vista é cortada por grafema; e ponta a ponta novos para cancelar o QDPX e para a lista longa (48 linhas mudadas, 96 na lista, um valor de 9.984 caracteres). Também ficaram feitos aqui dois pendentes de outras tarefas: o Início mostra o `detalhe` de uma abertura de pacote cancelada (Tarefa 4), e Ctrl+Z não age com a confirmação da importação aberta (Tarefa 15).

A suíte de ponta a ponta inteira passou com 127 testes e 6 pulados, em 8,5 min; o arquivo novo rodou três vezes seguidas sem falha.

| Decisão | Custo se estiver errada |
|---|---|
| **Um item = uma operação** (é o que o principal manda hoje); a tela recusa acima de 5.000 escolhidas sem chamar o principal | se um item passar a ter várias operações, a conta da tela fica errada; o principal continua conferindo |
| **"Marcar todos os sem conflito" não marca uma mudança que depende de um conflito desmarcado**; marcar conflito é decisão de quem lê | nenhum |
| **A escolha inicial são os itens sem conflito, menos os que dependem de algo desmarcado** | nenhum |
| **A análise fica desatualizada pela pilha da interface**: lote, desfazer ou refazer depois dela desligam "Aplicar"; um evento só de registro não muda a pilha, e aí o principal recusa com o motivo | nenhum |
| **As edições pendentes são descarregadas antes de exportar e de analisar**, porque a cópia instantânea e o último evento conferido vêm dela | nenhum |
| **"Só a vista" fica desligado sem filtro nem classificação**, com o motivo escrito | nenhum |
| **Uma loja só de progresso** (`historicoTarefa.ts`, da Tarefa 12), que aceita rótulo ou predicado | nenhum |
| **A aba não tem botão próprio de pasta**; o "i" remete às Configurações | nenhum |

## Tarefa 12: Histórico completo

01/12/2026. Ramo `etapa-4-livro`, a partir de fb9b311: 2091fb3 (Salvamentos relê a lista uma vez só depois de restaurar) e e7ce4a9; correções em 81d2b25; a segunda correção em 96cfd0d. A revisão do Opus pediu correção. O campo do id do comentário não aceitava uma resposta (`C0001.R01`, 9 caracteres) (I1). O agrupamento juntava desfazer e refazer num falso "um passo só" (I2); agora só junta quando os lotes originais estão na lista e são, eles mesmos, um passo. Os menores trouxeram o texto do `truncado`, o "i" da reconstrução, a conferência velha marcada logo depois da descarga, Cancelar desligado até haver id, a página nova juntada à lista quando só a pilha muda e o foco quando "Ver mais" ou uma etiqueta somem. A segunda correção fez os lotes serem desenhados aos poucos sem quebrar o Tab. O merge com o ramo da junção não teve conflito.

Dois restos da Etapa 2 foram fechados: "N Desfazer para um passo agrupado" (a linha do tempo não tem botão Desfazer por lote) e "Salvamentos recarrega duas vezes" (`garantirSalvamentos`, uma leitura por versão).

| Medida (projeto sintético grande, 50 lotes × 200 eventos) | Medido |
|---|---|
| Leitura da página | 76 ms |
| Desenhar tudo de uma vez | ~890 ms; ~440 ms com `memo` e `content-visibility` |
| Primeira tela com o desenho perto da janela | 140 a 165 ms |
| Primeira tela com o desenho nas folgas do navegador (limite 300 ms) | 148 a 185 ms; os 10.000 eventos no documento em ~1,2 s |

| Decisão | Custo se estiver errada |
|---|---|
| **Sem botão Desfazer por lote**: a linha do tempo é um registro, e desfazer é pela pilha | quem quer voltar a um ponto antigo restaura um ponto ou um backup |
| **Agrupar pelos dados que `historico.buscar` devolve**, pela regra do contrato 3.3; desfazer e refazer só se juntam quando os originais estão na lista | sem os originais carregados, um passo desfeito aparece em dois itens |
| **A frase de um evento inverso de desfazer diz o que aconteceu** ("Anotação removida"); citação, anotação, origem declarada e comentário rápido cortados em 80 grafemas | nenhum |
| **Os nomes de código vêm do livro atual, por id** | eventos de antes de uma renomeação mostram o nome novo; o evento guarda o id |
| **"Substituir pelo reconstruído" fica escondido quando não vale** (sem id, sem o modo administrador, só leitura, conferência velha), com o motivo escrito | nenhum |
| **Uma página nova se junta à lista quando só a pilha muda**; "Atualizar", outro projeto e outro filtro recarregam do zero | nenhum |
| **Os eventos de cada lote são desenhados aos poucos** (perto da janela e nas folgas do navegador, 3 lotes por vez) | um evento ainda não desenhado não é achado pela busca da página até chegar |
| **Datas do filtro em `AAAA-MM-DD`, etiquetas em `DD/MM/AAAA`**; o campo do id aceita até 16 caracteres digitados e apara depois | nenhum |

## Tarefa 13: Livro de códigos

01/12/2026. Ramo `etapa-4-t13`, a partir de fb9b311: 5bba321; correções em c84485f. A revisão do Opus (esforço médio) aprovou, com dois importantes. A lista "N comentários" abria longe do botão (I1); passou a ficar dentro do cartão do código, com o foco na busca da lista e de volta ao botão ao fechar. Comentários excluídos contavam no livro (I2); a contagem e os exemplos passaram a exigir `exclusao = ''`, o mesmo critério da Tabela. No real, só contando, não há aplicação ativa em comentário excluído, e as definições não têm marcas de ênfase. Os menores: um teste dos seletores que seguram o Ctrl+Z, todas as falhas do renomear mostradas só no diálogo, a mensagem para o nome de um código desativado, as citações relidas a cada mudança, a busca e a lista aberta preservadas na volta da Ficha, o foco nas seções e um ponta a ponta em só leitura.

Tempos do clique na aba até haver códigos, regras e citações (limite 1 s): 82 a 198 ms na fixture e no projeto sintético grande (132 ms no grande antes das correções).

| Decisão | Custo se estiver errada |
|---|---|
| **"Ver no livro de códigos" da Ficha é um botão só**, que leva ao primeiro código literal do comentário (sem código, ao começo do livro) | quem quer outro código do comentário navega a partir dali |
| **Contagem e lista pelo mesmo critério**: código ativo em qualquer camada, comentário não excluído | nenhum |
| **Só os códigos ativos aparecem** | um código desativado não se consulta pelo livro |
| **Regra sem título mostra só o id** (`R1`), o caso das 20 regras reais; `**` e `*` saem só das regras e das decisões | nenhum |
| **Exemplos são as primeiras citações pela ordem do programa**, não escolhidos pelo livro (o "i" diz isso) | um exemplo pode ser pouco representativo |
| **A tela relê pelo próprio `livro.obter`**, para o nome novo aparecer sem esperar a releitura da Tabela | nenhum |
| **Renomear para o nome de um código desativado** diz que existe um desativado com esse nome, sem o id | nenhum |
| **Um diálogo modal com `data-sem-desfazer` segura Ctrl+Z e Ctrl+Y**, mesmo com o foco fora dele (vale para Renomear, Sobre, Salvar esquema e criar ponto) | nenhum |

## Tarefa 14: Configurações completas e grupo do esquema na Ficha

01/12/2026. Ramo `etapa-4-t14`, a partir de fb9b311: 7388b50; menores em 6d62e74. A revisão do Opus (esforço médio) aprovou e mandou seis menores, todos feitos antes do merge: a Ficha lê só o esquema ativo (`carregarEsquemaAtivo`, sem os atores) e relê no "Atualizar"; uma releitura que falha esconde o grupo em vez de mostrar um esquema velho; as oito frases do 7.10 conferidas no ponta a ponta; o contraste da Ficha também no tema escuro; o foco vai para "Escolher…" depois de "Usar a padrão"; e só o `cancelado` fica silencioso ao escolher a pasta.

| Decisão | Custo se estiver errada |
|---|---|
| **As listas do modo administrador saem de `DESCRICAO_ADMIN`** e ficam sempre visíveis, com o modo ligado ou desligado | nenhum |
| **O botão da pasta de exportação mostra "Escolher…" e tem o nome acessível "Escolher a pasta de exportação"**, para não colidir com o botão da pasta de cópias | nenhum |
| **"Usar a padrão" fica desligado quando a padrão já vale** | nenhum |
| **A Ficha segue o esquema ativo, nunca a simulação**, e só mostra o grupo depois de ler o esquema do projeto aberto | durante uma simulação, a Ficha mostra grupos diferentes das outras telas (o "i" diz isso) |
| **O grupo aparece também nos cartões dos temas R17** quando o esquema os lista | nenhum |
| **O teste de `exportar.escolherPasta` troca a pasta Documentos por uma temporária** | nenhum fora dos testes |

## Tarefa 15: menores escolhidos das Etapas 2 e 3

01/12/2026. Ramo `etapa-4-t15`, a partir de 0f33e1a: onze commits, até 3815aed; as correções da revisão em 9886dbb. A revisão do Opus aprovou e mandou três menores (`ENOTEMPTY` sem nova tentativa, o teto de atores também na carga do evento, o `totalEventos` da Ficha) e acertos no texto do contrato; a tarefa fechou em 9886dbb, com o contrato 4.3 atualizado. O destino de cada menor das Etapas 2 e 3 ficou escrito em `revisao-etapa2.md` e `revisao-etapa3.md`, seção "Destino na Etapa 4".

Além das listas das Etapas 2 e 3, a tarefa fechou as pendências da Etapa 4: `instalarDe` assíncrono, a varredura das pastas de pid reusado, o chunk `trabalhador-teste` fora do instalador, o Histórico da Ficha agrupado, o teto de atores e o teste do prazo com relógio de mentira (de ~18 s para ~1,6 s). `scripts/checar-atalhos.mjs` entrou no CI e achou 9 lugares nos ponta a ponta, passados a `ControlOrMeta`.

Uma ocorrência: a primeira fumaça do `win-unpacked` rodou sem trocar `LOCALAPPDATA` nem `--user-data-dir`. A partida comum leu a lista de projetos da pasta de dados do programa (os `manifesto.json`) e o cache do Electron em `%APPDATA%`; nenhum banco foi aberto. O principal conferiu o SHA-256 do projeto real, que continuou o mesmo. A segunda fumaça rodou isolada e deu o mesmo `OK`.

| Abrir o pacote grande sem vídeos (16.000 eventos, 7 rodadas, disco D:) | Atraso do laço | Tempo de abrir |
|---|---|---|
| Antes | 15,6 a 94,9 ms, e uma rodada de 700,9 ms | 2,5 a 5,0 s |
| Depois | 13,5 a 49,5 ms | 2,4 a 2,6 s |

| Decisão | Custo se estiver errada |
|---|---|
| **O banco trazido provisório não leva `fsync`** (é apagado antes do rename final); as outras esperas de disco da instalação são assíncronas | uma queda no meio da instalação perde a provisória, que a próxima partida varre |
| **Pasta de pid vivo com mais de 24 h sai da varredura** | uma instância aberta por mais de 24 h com um trabalho em andamento perderia a pasta dele |
| **Teto de 200 atores em `atores.mudar`** (no real, no máximo 29 atores num comentário, média 1,69); vale também na carga dos eventos conferida na montagem sem confiança; numa resposta guardada de Verificar, é erro de formato | uma lista maior é recusada |
| **A recusa depois de fechar e reabrir traz `reaberto`** (`RecusaReaberta`), e a interface segue o projeto reaberto antes de mostrar a recusa | nenhum |
| **O Histórico da Ficha agrupa pela regra da linha do tempo**; um lote que também toca outro comentário nunca entra num passo | nenhum |
| **O teste do prazo usa `setTimeout` de mentira no principal e a thread de verdade** | nenhum |

## Tarefa 16: Verificar, troca de resposta com confirmação (D1)

30/11 e 01/12/2026. Ramo `etapa-4-livro`: 1aff38c; correções em fb9b311. A regra deixou de ser condicional (D6 = B): a primeira resposta e a troca passam pelo mesmo caminho, e um conflito devolve um pedido com os rótulos dos comentários, nunca o texto. A revisão do Opus pediu correção. O importante (I1) era que (a′) reativava uma aplicação sem passar pela regra do SEM; agora o emissor de `antes` marca o comentário, e o SEM sai no mesmo lote. Os menores: o inverso de um SEM já inativo não conta como "já estava"; `atores.mudar` de um comentário inexistente recusa; o último evento é lido dentro da transação; o pedido pendente é descartado a cada mudança da pilha; o diálogo do pedido virou o `DialogoConfirmar` modal, com Ctrl+Z e Ctrl+Y bloqueados e o foco de volta ao botão que o abriu; `lerRegras` tira a numeração `3.1`. O re-check aprovou.

Tempos no projeto fictício: o pedido em 39 ms; o pedido com evento velho e a gravação depois em 52 ms; confirmar, trocar de novo, desfazer duas vezes e três reconstruções em 293 ms; a primeira resposta com confirmação e Ctrl+Z em 116 ms; o ponta a ponta do D1 em 2,4 s. A paridade do Verificar com dados reais não rodou nesta tarefa.

| Decisão | Custo se estiver errada |
|---|---|
| **O (c) forçado é composto pelo próprio Verificar, num gancho novo do motor (`forcadas`)**, e não pelas operações de `comporLote`, que pulariam do jeito antigo; a regra do SEM continua num lugar só, no motor | nenhum |
| **A regra do SEM corre para os comentários que (c) muda e para aqueles em que (a′) reativa uma aplicação que não é SEM** | nenhum |
| **"N mudanças já estavam" conta só os eventos forçados não gravados porque o alvo já estava**, sem o SEM, sem os membros pulados pelo "sim" e sem as aplicações fora da origem; os avisos vêm nessa ordem: os de cada operação, "já estavam", "substituídas" | nenhum |
| **Na exceção da citação corrigida à mão, a aplicação já inativa não ganha evento**; só as acrescentadas pelo especialista são desativadas, e trocar de novo ou Ctrl+Z as devolve | nenhum |
| **Reativar à mão nunca é conflito**; só desativar uma aplicação já inativa tem a exceção | nenhum |
| **"Primeira resposta" na interface é `respostaAtual === null` na hora do pedido**; um pedido de limpar usa sempre o texto da troca | nenhum |
| **Duas confirmações mantidas**: primeiro "Confirmar recusa" e, havendo conflito, o pedido | um clique a mais |

## Tarefa 17: ponta a ponta, dados reais, CI e instaladores

01/12/2026. Commits no ramo `etapa-4`: o `package-lock.json` com o `cross-spawn` 7.1.2, a prova `tests/e2e/etapa4-real.spec.ts` e este relatório. As suítes rodaram duas vezes cada: 2.011 testes de unidade passando (65 pulados) e 130 de ponta a ponta passando (7 e 8 pulados, os de dados reais), em 8,0 min por rodada. `tests/apoio/canais-pendentes.ts` está vazio, e os testes de permissões passaram sem pular canal. `checar-dados` e `checar-atalhos` passaram.

**Dados reais.** O SHA-256 do `projeto.sqlite` real foi conferido no começo e no fim da tarefa, igual ao de `sha-projeto-real.txt`. A cópia foi feita só por cópia de arquivo (`projeto.sqlite`, `manifesto.json` e `origem/`, sem `midia/` nem `backups/`) para `D:\sistemica-tmp`, e apagada no fim. Com ela: os cinco testes de `projeto-real-copia` (o evento 1 igual ao que a origem cria hoje; a reconstrução igual, 0 diferenças, que é a conferência de `reconstruir.conferir`; a montagem sem confiança igual, que fecha a I-4 do Fable da Tarefa 6; a ida e volta do pacote igual) e a reimportação sem mudança (0 itens, 0 erros, 0 avisos). A paridade inteira com os dados reais deu 64 de 65 nas duas rodadas, com a falha de ambiente de sempre (motor "aplicarLote de 1 operação em menos de 50 ms": 428 e 624 ms no disco USB). A paridade do Verificar com os dados reais, que não tinha rodado na Tarefa 16, passou (R10-H4 e R13-H3, reconstrução igual).

**Prova nova com o pacote real** (`etapa4-real.spec.ts`, só local, imprime só números). Instala o pacote real numa pasta de dados temporária; exporta xlsx, csv, ods, QDPX e o pacote; reimporta o xlsx sem mudança (0 itens) e com uma célula de estado mudada (exatamente 1 item); analisa de volta o QDPX exportado (0 itens); confere a reconstrução (igual); abre o Histórico e o Livro; reabre o pacote exportado numa pasta de dados vazia (a Tabela igual). Um segundo teste roda a 0.3.0 (o checkout da Etapa 3, `SISTEMICA_APP_030`) para instalar o pacote real, e então a 0.4.0 abre esse projeto: sem migração e sem evento novo, e o xlsx exportado volta com 0 itens. Os tempos estão no relatório da etapa. Com o mesmo teste sobre o projeto sintético grande, ods 2,0 s e 36,5 MiB, e o resto na mesma ordem.

**LibreOffice.** O ods real foi convertido sem tela (`soffice --headless --convert-to`, com um perfil temporário) para xlsx e de volta para ods e xlsx. As abas Comentários, Códigos, Livro de códigos e Excluídos ficaram iguais célula a célula ao xlsx do programa e entre as duas conversões (0 diferenças). Na aba Contagens, o ods leva números, e o xlsx, fórmulas; os 168 valores batem, com 62 diferindo só na 16.ª casa decimal. O `mimetype` do ods não é a primeira entrada do zip, e nada é comprimido (o ODF pede o `mimetype` primeiro e sem compressão); o LibreOffice não reclama. Fica como limitação.

**CI.** O primeiro disparo do `etapa-4-ci` falhou no `npm audit --audit-level=high`: um aviso crítico novo (GHSA-ghv9-86vm-4v8m, `cross-spawn` 7.0.0 a 7.0.6, publicado depois da Etapa 3) na cadeia do `electron-builder`. Só o `package-lock.json` mudou (`npm audit fix --package-lock-only`, 7.0.6 → 7.1.2); o `package.json` ficou como estava, e as suítes rodaram de novo depois do `npm ci`. No job do Windows, os testes de atraso do laço do principal falharam por tempo, cada vez num teste diferente, com o limite do CI de 300 ms (3 × 100): exportar o QDPX (2.544 ms) e analisá-lo (503 ms) na primeira tentativa, analisar o xlsx (391 ms) na segunda. Na terceira, de novo exportar o QDPX (2.049 ms). Nesta máquina esses atrasos ficam entre 6 e 24 ms, e os dois Macs ficaram em até 27 ms. Uma hipótese foi testada e descartada: o backup de abertura, cuja cópia (`VACUUM INTO`) roda na conexão do principal sem ser esperada pela abertura, cairia dentro da medida. Com os testes esperando esse backup antes de medir, o Windows parou de novo na exportação do QDPX (1.633 ms), e a mudança dos testes foi desfeita. A causa continua aberta. A parada aparece sobretudo na exportação do QDPX do projeto grande (4.335 documentos, cada um um arquivo comprimido no zip), e só no runner do Windows (3 de 5 tentativas); a análise do xlsx e a do QDPX passaram do limite uma vez cada. Na quarta execução, o Mac Intel também falhou uma vez num teste de foco do Agrupar (`toBeFocused`), que tinha passado nas três anteriores. A execução verde, [46632152975](https://github.com/caoandaluz/sistemica/actions/runs/46632152975), saiu da nova tentativa só do job do Windows, em que os atrasos ficaram em 44 ms (QDPX), 281 ms (análise do QDPX) e 293 ms (análise do xlsx), perto do limite de 300 ms. O programa não foi mudado; fica como pendência: medir no Windows do pesquisador e, se a parada aparecer lá, achar o passo que segura o principal durante a exportação do QDPX.

| Decisão | Custo se estiver errada |
|---|---|
| **`cross-spawn` 7.1.2 só no `package-lock.json`** (dependência de ferramenta de build, pelo `electron-builder`), para o `npm audit` do CI voltar a passar | uma versão publicada há três dias; o programa empacotado não usa o `cross-spawn` |
| **A parada do laço na exportação do QDPX no Windows do CI fica aberta**, sem mudar o programa nem o limite dos testes | se a parada existir também num Windows comum, a janela fica sem responder por 1,5 a 2,5 s numa exportação do QDPX, até alguém achar a causa |
| **A prova `etapa4-real.spec.ts` fica versionada** (só código; pula sem os ganchos `SISTEMICA_PACOTE_REAL`, `SISTEMICA_APP_030` e `SISTEMICA_REAL_GUARDAR`) | nenhum |
| **O teste da migração da Etapa 2 com os dados reais usa uma cópia sem `backups/` nem `midia/`**, com uma pasta `backups/` vazia (o teste conta os backups de antes), na pasta com o id do projeto | nenhum: a migração, a sugestão, a proposta e os backups deram o mesmo que na Etapa 3 (2,5 s do clique à primeira linha) |

## Achados menores que ficaram para depois

Do registro de trabalho da etapa (que não vai para o repositório) e dos relatórios das tarefas. Os que outra tarefa da etapa fechou estão no fim, com a tarefa que os fechou.

- **Contratos** (1): o texto inteiro de H1 a H9 e as contagens da conferência mecânica vão para o pesquisador no relatório (conferido na Tarefa 17).
- **Trabalhos e saída** (2): o M8 da revisão ficou como estava; a saída pode chegar a ~13,3 s quando um backup ou uma gravação sem trabalho passa do prazo (vai para o relatório, conferido na Tarefa 17).
- **Exportar a tabela mestre** (3): o `e<n>` do nome sugerido é lido do banco aberto antes de o trabalho entrar na fila e pode ficar um evento atrás da cópia (a marca dentro do arquivo é a que vale); o ods sai sem compressão (conferido na Tarefa 17, no LibreOffice, com a medida do ods real dentro da thread); a ordem "entrada antes de projeto" das recusas é herdada.
- **Pacote** (4): o descritor que vaza quando a thread é terminada à força (M4, aceito); a contagem de descritores dos testes só roda no Linux; a ida e volta e a montagem sem confiança na cópia do projeto real, repetidas depois da junção dos ramos, junto com a I-4 do Fable da Tarefa 6 (conferido na Tarefa 17).
- **Reconstruir** (5): a reconstrução numa cópia do banco real (M-8 do Opus), feita na Tarefa 4 e repetida na Tarefa 17.
- **Importação** (6): o fuso horário das anotações (M-6), aceito.
- **Importar xlsx** (7): a fumaça do processo isolado no Mac só pelo CI (conferido na Tarefa 17).
- **Exportar QDPX** (8): a validação com `xmllint` contra o XSD (M6) fica, porque exigiria baixar o esquema; as 149 janelas de reticências acima de 80% do comentário, aceitas, vão para o pesquisador no relatório; o atraso na janela da cópia medido sob carga (1.315 ms numa medida da revisão) é repetido com a máquina livre (conferido na Tarefa 17).
- **Ida e volta pelo ATLAS.ti real** (8 e 9): o Step 5 da Tarefa 8 e os arquivos reais da Tarefa 9 esperam o pesquisador; até lá, `importar-qdpx-real.test.ts` pula.
- **Importar QDPX** (9): renomear ou criar à mão um código com o nome de uma supercategoria continua aceito pelo motor, e o QDPX seguinte recusa (aceito); dois U+FEFF no começo de um texto, documentado, sem caso no real.
- **Histórico e livro, canais** (10): renomear relê a interface inteira; o registro exportado fica todo na memória da thread.
- **Tela Importar e exportar** (11): a Linha do tempo e a Reconstrução continuam com o desenho de progresso delas, e não o componente `Progresso` (fica para quem mexer nelas).
- **Histórico** (12): a leitura a olho foi feita só no tema claro; eventos de antes de uma renomeação mostram o nome novo do código; sem os lotes originais carregados, um passo desfeito aparece em dois itens; em desenvolvimento, a API simulada não tem `reconstruir` e mostra a falha genérica.
- **Livro** (13): `BotaoDesligado` ficou sem uso em `FaixaCategorias.tsx`; nenhum teste confere as 20 regras do livro real (a fixture tem 3; a contagem real foi do principal).
- **Configurações** (14): uma falha na primeira rodada de unidade depois dos menores não se repetiu e não foi investigada; `contrasteDe` ficou copiado em `ficha.spec.ts` em vez de ir para `ajuda.ts`.
- **Menores** (15): o teste de desempenho de `historico.spec.ts` (limite 300 ms) falhou três vezes com a máquina carregada (357 a 518 ms) e passou na rodada final (232 a 245 ms).
- **Verificar** (16): a paridade do Verificar com dados reais não rodou na tarefa (conferido na Tarefa 17, na paridade inteira).

Fechados noutra tarefa da etapa:

- o teste "o prazo zera a cada progresso" de `trabalho.test.ts`, que falhava sob carga nas Tarefas 6, 7, 8, 10, 13 e 16: prazo de 5 s na Tarefa 16, 8 s com 20 passos de 900 ms na junção dos ramos, e relógio de mentira na Tarefa 15;
- pasta de pid vivo reusado e `trabalhador-teste` no instalador (2): Tarefa 15;
- atraso do laço ao reabrir o pacote e teto de atores em `atores.mudar` (4): Tarefa 15;
- o Início mostrar a abertura de pacote cancelada (4): Tarefa 11;
- o `antes` conferido na montagem sem confiança (4): Tarefa 6;
- `truncado` em `api.d.ts` e a frase do conflito de `qdpx.guid` no desfazer (5): Tarefas 12 e 6;
- `codigo.criar` reativando um código inativo e o casamento por GUID que ignora a aplicação inativa (6): Tarefa 9;
- a contagem das regras do livro real (10): o principal, antes da Tarefa 13;
- o Histórico da Ficha agrupado (12): Tarefa 15;
- Ctrl+Z com a confirmação da importação aberta (15): Tarefa 11.
