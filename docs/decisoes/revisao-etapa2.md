# Revisões, medidas e decisões da Etapa 2

28/11/2026. Registro da Etapa 2 no mesmo formato do da Etapa 1: o que as revisões encontraram, as medidas pedidas pelo plano e as decisões tomadas sem consultar o pesquisador, com o custo de cada uma se estiver errada.

## Tarefa 2: backups

### Medida do `VACUUM INTO` com o banco real (Step 8)

Cópia do `projeto.sqlite` instalado (`%LOCALAPPDATA%\Sistemica\projetos\<id>\projeto.sqlite`), medida em `D:\sistemica-tmp` e apagada logo depois. Nada do conteúdo foi impresso.

| Medida | Valor |
|---|---|
| Tamanho do `projeto.sqlite` | 3.678.208 bytes (898 páginas de 4 KiB) |
| `VACUUM INTO` pela conexão de escrita (`synchronous=FULL`), 10 vezes | mínimo 330 ms, mediana 367 ms, máximo 415 ms |
| O mesmo com `synchronous=NORMAL` / `OFF` (só para explicar o tempo) | mediana ~300 ms / ~165 ms |
| Backup completo (cópia, conferência na thread, `.json`, rotação), 5 vezes | 805 a 1.291 ms |
| Maior parada do processo principal durante o backup completo | 389 a 462 ms (é o `VACUUM INTO` mais o fsync da cópia; a conferência não para o principal) |

O disco da medida (`D:`) é um HD externo por USB, e o tempo é quase todo de fsync (com `synchronous=OFF` cai pela metade). O banco do pesquisador fica no `C:`, um SSD NVMe, onde o tempo deve ser bem menor; não medi lá porque o pedido era medir na cópia em `D:`. **Ficou abaixo de 500 ms**, então não é limitação registrada; mas está perto do limite no pior disco, e a Tarefa 10 mede o backup de abertura com o pacote real na máquina do pesquisador (meta: maior intervalo entre quadros na Tabela ≤ 100 ms). Se a janela engasgar ali, as saídas possíveis são fazer o `VACUUM INTO` com `synchronous=NORMAL` na cópia (o fsync explícito depois da cópia continua garantindo o disco antes do nome final) ou aceitar a parada uma vez a cada 30 min.

### Decisões da implementação

- **Conferência do SHA-256 antes do `antes-restauracao`.** O contrato (3.5) lista o `antes-restauracao` como passo 1 e a conferência do backup escolhido como passo 2. A restauração confere o SHA-256 do escolhido antes de qualquer coisa (backup adulterado é recusado sem criar uma cópia protegida, que nunca seria apagada) e confere de novo a cópia `projeto.sqlite.restaurando` antes do rename, que é o arquivo que de fato entra no lugar. Custo se estiver errado: nenhum dado; só a ordem dos passos difere do texto.
- **O diário do banco antigo é posto de lado (`projeto.sqlite-journal.restaurando`) logo antes do rename final**, depois de copiado para junto da cópia `danificado`/`antes-restauracao` (`backups/<id>.sqlite-journal`). Uma queda entre pôr o diário de lado e o rename deixa o `.restaurando` no lugar. Uma queda depois do rename deixa só o diário de lado.
- **A restauração interrompida se resolve antes de qualquer conexão abrir `projeto.sqlite`** (`recuperarRestauracaoInterrompida`, chamada por `abrirProjeto` antes de `abrirBanco` e por `restaurarBackup` antes da cópia `antes-restauracao`). Com o `.restaurando` e o diário de lado, o rename não aconteceu: o diário volta para o lado do banco de antes, e o SQLite desfaz a transação interrompida ao abrir; o `.restaurando` sai. Só o diário de lado: ele é do banco antigo e sai sem ser aplicado. Antes da revisão isso ficava em `limparSobras`, que roda com o banco já aberto: o banco antigo era lido sem o diário (páginas pela metade) e o diário reaparecia ao lado de uma conexão viva. Agora `limparSobras` nunca toca o diário de lado. Um diário no lugar e outro de lado ao mesmo tempo, ou um arquivo preso que impede resolver, recusa a abertura com `sem-acesso` sem mexer em nada.
- **Abertura só para leitura com sobra de restauração pendente** (`projeto.sqlite.restaurando` ou `projeto.sqlite-journal.restaurando` na pasta): recusada com `sem-acesso`, porque resolver a sobra exige gravar e só leitura nunca grava; ler o banco nesse estado poderia mostrar páginas pela metade. A Tarefa 3, que cria a abertura só para leitura, chama `recuperarRestauracaoInterrompida(pasta, 'leitura')` antes de abrir o banco. Custo se estiver errado: um projeto em pasta de nuvem com essa sobra não abre até ser aberto uma vez para escrita fora da nuvem.
- **Cópia crua `danificado` só para banco danificado de verdade** (contrato 1.8, d): `SQLITE_CORRUPT`, `SQLITE_NOTADB` e `SQLITE_READONLY_ROLLBACK` (o diário quente que a conexão só de leitura não desfaz; aberta para escrita, a cópia crua com o diário ao lado volta ao estado de antes da transação). `SQLITE_CANTOPEN`, `SQLITE_IOERR`, `SQLITE_PERM`, `EACCES`, `EPERM` e `EBUSY` recusam a restauração com `sem-acesso` ("Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo."), sem cópia nenhuma. Banco em uso por outro programa (`SQLITE_BUSY`/`LOCKED`) também recusa.
- **Esperas pelo backup em andamento**: abrir outro projeto e restaurar esperam sem prazo; só a saída do programa tem o prazo de 10 s. Fechar a janela é o começo da saída (a janela é única, e fechá-la sai do programa), então usa o mesmo prazo que o `will-quit`; sem isso, o prazo do `will-quit` nunca valeria.
- **A rotação nunca apaga o backup que acabou de ser criado**, mesmo que o relógio tenha voltado e a data dele pareça antiga.
- **A cópia `danificado` não se exporta** ("Esta cópia guarda um banco danificado e não pode ser exportada."): sem o diário ao lado, o arquivo sozinho mostraria páginas pela metade.
- **"Uma vez por motivo" = por código de falha** (`espaco`, `conferencia`, `disco`, ou falha genérica) na agenda, e por texto do aviso no `backup.aviso`, dentro da sessão do projeto (desde a abertura). Disco cheio a cada 30 min avisa uma vez só.
- **`listarBackups` exige o `.sqlite` ao lado do `.json`**, e o `evento` e o motivo do `.json` iguais aos do nome; senão, o `.json` é ignorado. Cópia sem `.json` que não passa na conferência fica como está (nunca é apagada); a `danificado` sem `.json` também.
- **Espelho**: a pasta escolhida tem de existir (pen drive removido ou pasta apagada dá aviso, e o programa não a recria); só a subpasta `<idProjeto>` é criada. A cópia no espelho é conferida pelo SHA-256 antes do nome final. As cópias `antes-restauracao`/`danificado` feitas com o projeto fechado não vão para o espelho.
- **`electron.vite.config.mts` não mudou**: como o trabalhador da criação do banco, o de backup sai em arquivo próprio pelo `?modulePath` (`out/main/chunks/trabalhador-backup-<hash>.js`).

## Tarefa 5: Verificar no motor

### Decisões registradas (Step 1)

| Decisão | Custo se estiver errada |
|---|---|
| **Lista de atores de origem** de um comentário (contrato 2.3): o `antes` do primeiro evento `atores.mudar` daquele alvo, lido pelo índice `evento_alvo`; sem nenhum, a lista atual. Antes do primeiro `atores.mudar` a lista só pode ser a da origem, então o primeiro `antes` é sempre ela, mesmo depois de desfazer, refazer ou trocar a resposta. O `atores.mudar` de uma resposta só se aplica se a lista atual é igual a essa; senão é pulado com aviso | um comentário cujos atores foram mudados e depois voltaram à mão para a lista exata da origem conta como "não mexido" e recebe a resposta |
| **Lote da resposta vigente** (contrato 3.2, item 8; definição corrigida na revisão, abaixo): o lote original de resposta que ainda está valendo. Trocar a resposta inverte, em ordem inversa, só os eventos de dados que vêm **depois** do `verificar.responder` nesse lote (as operações da resposta vigente, com os `SEM` e os `estado.mudar` compostos com elas); nunca os inversos da resposta anterior que o mesmo lote guarda. Sem lote assim, nada é invertido. Cada inverso passa pela conferência da seção 3.3 e conflito recusa tudo | se alguém mexer à mão num comentário depois da resposta, trocar a resposta é recusado até desfazer a mudança manual (nunca grava dado errado em silêncio) |
| **Conferência por SHA-256** (decisão do pesquisador): responder só vale para grupo cujo SHA-256 dos bytes UTF-8 de `grupo_verificar.respostas`, exatamente como guardado, está em `RESPOSTAS_CONFERIDAS`. A lista começa vazia; o relatório `scripts/relatorio-respostas.ts` dá os hashes; o gancho `SISTEMICA_CONFERIDAS` (contrato 4.1) só vale com `SISTEMICA_TESTE=1` fora do instalador | até o pesquisador aprovar, os botões de resposta ficam desligados |
| **"Aprovar todos (sim)" marca Confiável só os membros `nao_revisado`**; os outros são pulados com o aviso "<Laje\|Eduardo> <id>: já tinha sido revisado; o estado ficou como estava" (vale também para quem está em `analisar`, que não conta como revisado, para não apagar uma decisão já tomada) | quem esperasse ver os `analisar` virarem Confiável precisa mudá-los à mão |

### Decisões da implementação

| Decisão | Custo se estiver errada |
|---|---|
| A regra do SEM só olha as operações da resposta nova (item c); os inversos do item (a) se aplicam como estão, como num desfazer (contrato 2.2 e 3.2: "os eventos de SEM compostos com elas"). Trocar a resposta desfaz exatamente o que a resposta anterior fez | se o pesquisador mexeu à mão nos códigos do mesmo comentário entre as duas respostas (por exemplo, tirou o último código e ele ganhou SEM), o código que volta pode ficar ao lado do SEM até a próxima edição de código daquele comentário |
| Mesma resposta de novo: nada é gravado (`lote: 0`), com o aviso `O grupo já estava com a resposta "não".` (ou `"sim"`, ou `O grupo já estava sem resposta.`) | nenhum |
| Conflito nos inversos recusa tudo com `<Laje\|Eduardo> <id> mudou depois da resposta atual; a resposta do grupo não foi trocada.`; o canal devolve as mensagens de Verificar sem o prefixo "Não foi possível aplicar:" | nenhum |
| Descrição do lote (o que aparece em Desfazer): `Aprovar todos (sim): <título>`, `Recusar todos (não): <título>`, `Limpar resposta: <título>` | só o texto |
| O "sim" de todo grupo com respostas soma, às operações guardadas do `sim`, Confiável para os membros `nao_revisado`; hoje só as duas ampliações têm respostas | quando as perguntas de regra entrarem, se o "sim" delas não deve marcar Confiável, `responderGrupo` precisa de uma marca por grupo |
| `resumoGrupos` e `responderGrupo` recebem a lista de conferidas (padrão `RESPOSTAS_CONFERIDAS`); o canal passa a do gancho; `SISTEMICA_CONFERIDAS=*` vale para todos os grupos com respostas do projeto aberto, com o hash calculado na hora. Gancho fora do formato é ignorado (com uma linha no registro) | nenhum, só testes |
| `membrosDoGrupo` devolve Laje antes de Eduardo, por id: `grupo_membro` não guarda a ordem da origem (tabela sem `rowid`) | a ordem da lista difere da do mestre |
| Reconstrução: `grupo_verificar` é copiado do banco vivo (título, explicação, respostas) com `resposta_atual = NULL` antes dos eventos; só `resposta_atual` é comparada | nenhum |
| Um "não" que esvazia um comentário cria uma linha `SEM` nova (`fonte = 'programa'`); limpar a resposta a desativa, mas a linha fica (nada se apaga das tabelas de estado), e o próximo "não" reativa a mesma linha. Nos dados reais, o "não" de `r13-h3` esvazia 12 comentários: depois de "não" e `null`, as linhas da origem e o estado ativo ficam iguais aos de antes e sobram 12 linhas `SEM` desativadas | "igual ao inicial" vale para as linhas da origem e o estado ativo, não para a contagem de linhas de `aplicacao` |
| `revisadosHoje`: o dia local de `agora`; `lote.criado_em` (ISO em UTC) comparado como texto com o começo e o fim do dia local; lotes de desfazer, refazer, respostas e restauração contam como qualquer outro (o último `estado.mudar` do dia decide) | nenhum |
| Relatório (`scripts/relatorio-respostas.ts`): lê uma cópia do `projeto.sqlite` numa pasta temporária, recusa saída dentro do repositório ou da pasta do projeto e recusa projeto com `projeto.sqlite-journal` (gravação pela metade). A planilha traz o texto do comentário ao lado de cada operação, para o pesquisador conferir sem trocar de janela; o console só mostra números, ids de grupo e hashes | nenhum |

### Correções da revisão (rodadas 1 e 2)

| Decisão | Custo se estiver errada |
|---|---|
| **Lote da resposta vigente por reaplicação** (decisão do controlador): a regra anterior ("o mais recente sem `desfaz_lote` com `depois` igual a `resposta_atual`") escolhia um lote já desfeito ou revertido. Agora o vigente sai de reaplicar, na ordem de `n`, os lotes com um `verificar.responder` do grupo (os de desfazer e refazer de uma resposta também o têm) e os de `ponto.restaurar`: original → vigente; desfazer de um lote que aplicou um original → o vigente de antes dele; refazer → o original da cadeia. Por último, um vigente cujo `verificar.responder` não leva à `resposta_atual` (mudada por fora do registro) também vira nenhum. Contrato 3.2, item 8, atualizado | nenhum conhecido |
| **Restauração devolve o vigente do ponto** (decisão do controlador na rodada 2, que troca a da rodada 1, "restauração zera o vigente"). A restauração inverte todos os eventos de dados depois do ponto, então os dados voltam exatamente ao que eram no ponto, e o lote vigente no ponto volta a valer. Na reaplicação, o lote de `ponto.restaurar` põe como vigente o resultado da mesma reaplicação só até o evento do ponto (`depois.eventoDoPonto`, ou `ponto_salvamento.evento`); sem resposta valendo no ponto, nenhum. Assim, não → ponto → sim → não → restaurar → sim inverte só os eventos do "não" original (o passo "atravessando Verificar" da Tarefa 4), e uma restauração para um ponto depois da última resposta não muda o vigente | nenhum conhecido; a conferência da seção 3.3 continua protegendo os inversos |
| **Só o `estado.mudar` composto pelo "sim" exige `nao_revisado`** (`comporLote`, opção `soNaoRevisados`, pela identidade das operações compostas); um `estado.mudar` guardado nas respostas segue a regra comum | nenhum |
| **`codigo.remover` guardado com aplicação inexistente ou de outro comentário é pulado** com o aviso "mudou depois da preparação" (contrato 1.3: só se aplica com a aplicação ativa, com o mesmo id, naquele comentário), em vez de recusar a resposta inteira | uma resposta com id errado no pacote passa com aviso em vez de parar; o teste de paridade cruza os ids com o banco |

### Medidas com os dados reais (Step 4 e Step 5)

`tests/paridade/verificar.test.ts` sobre uma cópia de `Pesquisa Rafa\app\projeto-teste`: membros 472, 24, 47, 73, 216, 222, 128, 159, 391, 118, 147 (contrato 1.3). `r10-h4`: 27 operações no "não" (18 códigos R10-H4 em 15 comentários e 9 listas de atores; 24 comentários). `r13-h3`: 47 operações (47 códigos). Responder "não" a `r13-h3` leva ~220 ms no disco `D:` (HD externo), e o de `r10-h4` ~180 ms; a reconstrução depois de "não" e `null`, 1,4 s. O relatório rodou com o projeto instalado e deu os mesmos hashes da origem de teste (planilha em `C:\Users\alexa\Desktop\Pesquisa Rafa\app\conferencia-respostas.xlsx`, fora do repositório).

## Tarefa 7: revisão rápida e fila da Ficha

### Decisões da implementação

| Decisão | Custo se estiver errada |
|---|---|
| **"Comentário da revisão" vira `anotacao.criar`** (decisão do pesquisador): o texto escrito na janela entra no mesmo lote de "Salvar e próximo" como uma anotação do comentário, e aparece na ficha completa; só espaços não vira anotação, e o texto vai sem as bordas em branco | nenhum: um campo próprio exigiria coluna nova, e a anotação já tem desfazer e histórico |
| **Ordem das operações do lote**: códigos tirados, códigos acrescentados, posição, estado, anotação; só o que mudou em relação à ficha aberta na janela. Descrição na pilha: `Revisão rápida de <L\|E> <id>` | só a ordem dos eventos no histórico |
| **Enter** em qualquer lugar da janela que não seja botão, lista ou campo de procura = "Salvar e próximo"; **no campo de comentário, Enter fica sendo quebra de linha** e **Ctrl+Enter** salva e avança. **Esc** fecha sem gravar (o "i" aberto e o editor de códigos fecham primeiro) | quem esperasse que Enter no comentário salvasse precisa de Ctrl+Enter; o comentário de uma linha só é o caso comum, e perder o texto por um Enter sem querer é pior |
| **Posição e estado são botões de rádio** em forma de pílula (setas trocam; Enter fica livre para salvar). Sem nenhum estado marcado = "Não revisado", e nada muda se o pesquisador não escolher | nenhum |
| **Pular, Esc, "Abrir ficha completa" e o "x" da janela não gravam**: o que foi escrito se perde. Salvar e próximo sem mudança só avança, sem aviso de "nada para mudar". Se o lote falhar (trava, recusa), a janela fica como está, com o rascunho | quem abrir a ficha completa no meio de um rascunho perde o comentário escrito |
| **Sem modo administrador** (ou projeto só para leitura): etiquetas de código sem "x", sem "+ código", e o aviso `Ligue o modo administrador em Configurações para editar códigos.` no lugar (a mesma frase do principal, `MENSAGEM_ADMIN`; a cópia da interface é `AVISO_MODO_ADMIN`, em `EditorCodigos`). Posição, estado e comentário continuam valendo. Os temas R17 aparecem como etiquetas tracejadas, nunca editáveis | nenhum |
| **O próximo é o da vista da Revisão** (`lojaRevisao.vista`, fixa até "Atualizar"), mesmo que o comentário já esteja revisado; no fim, a janela fecha com o aviso "Fim da lista" | nenhum |
| **Fila da Ficha** (`estado/fila.ts`): quem abre a Ficha define a fila (a Tabela mestre com a vista dela, a Revisão com a vista dela), guardada como cópia. Se a Ficha é aberta de outro jeito (aviso de desfazer, por exemplo) ou o comentário não está na fila, vale a vista atual da Tabela mestre, como antes. A fila recomeça vazia a cada projeto aberto | a fila não acompanha filtros mudados depois de a Ficha abrir (é o que se quer: a ordem de quando abriu) |
| **Revisão compacta**: a busca e o filtro "Só pendentes" passam para a linha do título; cartões e painel do grupo ficam mais baixos; a lista tem sempre o lugar de 8 linhas (`min-height`), e se o bloco de cima ainda não couber (janela baixa, resposta com muitos avisos) ele rola por dentro | em janela muito baixa o bloco de cima rola |
| **Estado da Revisão recomeça a cada projeto aberto** (`reiniciarRevisao` via `aoAbrirProjeto`): grupo, busca, seleção, "Só pendentes" e a janela aberta | nenhum |
