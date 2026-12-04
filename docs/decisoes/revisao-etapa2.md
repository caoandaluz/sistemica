# Revisões, medidas e decisões da Etapa 2

28/11/2026. Registro da Etapa 2 no mesmo formato do da Etapa 1: o que as revisões encontraram, as medidas pedidas pelo plano e as decisões tomadas sem consultar o pesquisador, com o custo de cada uma se estiver errada.

## Tarefa 1: contratos v1.6

Uma rodada de revisão: um achado crítico (a regra de trocar a resposta de Verificar reaplicava, da terceira resposta em diante, inversos de respostas antigas), três importantes e quatro menores, todos corrigidos (`c0abac9..5f5c482`).

| Decisão | Custo se estiver errada |
|---|---|
| **Trava viva de outro processo desta máquina dá `em-uso`** (o item da trava vence o da nuvem): o programa tem instância única, então o pid vivo é o processo anterior ainda morrendo | um pid reutilizado mostra "em uso" por até 2 min |
| **`instalacao.json` com entrada `null` e tamanho igual ao do manifesto**: o vídeo fica disponível e o SHA-256 é conferido em segundo plano; conferindo, grava bytes e data. Assim um projeto antigo não perde o vídeo bom | um hash de ~290 MB em segundo plano, uma vez |
| **Trocar a resposta inverte só os eventos depois do `verificar.responder` do lote vigente**, na ordem (a) inversos, (b) evento, (c) operações novas | nenhum |
| A conferência da seção 3.3 vale também para os inversos de `verificar.responder`, como num desfazer | nenhum |
| Preferências sem `pastaCopias` continuam válidas (`null`), para não zerar preferências antigas | nenhum |
| **A cópia do backup sai da conexão de escrita** (o contrato vence a linha "Architecture" do plano, que falava em conexão própria na thread) | a thread principal para durante o `VACUUM INTO` (medido na Tarefa 2 e na Tarefa 10) |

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

## Tarefa 3: checagens ao abrir e restauração guiada

As checagens levaram ~50 ms no projeto real (sem o SHA-256 dos vídeos, que roda em segundo plano). Revisão aprovada na primeira rodada.

| Decisão | Custo se estiver errada |
|---|---|
| **`busy_timeout` de 3000 durante as checagens e 5000 depois**: no Windows a espera real passa ~1,5× disso, e `em-uso` aparece em ~4,8 s | uma trava legítima curta espera menos, só na abertura |
| **O aviso de vídeo desligado pela conferência em segundo plano sai pelo evento `backup.aviso`** (registrado no contrato v1.7) | só o nome do canal fica impreciso |
| **Só leitura por nuvem ou por trava de outra máquina pula a cadeia de hash e o SHA-256 da origem** (itens g e h): nada é gravado de qualquer jeito | uma divergência só aparece quando o projeto for aberto para escrita |
| A recuperação de uma restauração interrompida roda depois das checagens de nuvem e de trava; aberta só para leitura, recusa com `sem-acesso` | um projeto na nuvem com essa sobra não abre até ser aberto para escrita fora dela |
| Se o rename final e a volta do diário falham, o `.restaurando` fica (a próxima abertura resolve) | nenhum |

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
| Conflito nos inversos recusa tudo com `<Laje\|Eduardo> <id> mudou depois da resposta atual; a resposta do grupo não foi trocada.` (revisão final: a recusa lista todos os comentários em conflito, `<rótulo> <id>, …`, até 20 e "e mais N", com "mudaram" no plural); o canal devolve as mensagens de Verificar sem o prefixo "Não foi possível aplicar:" | nenhum |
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

## Tarefa 4: pontos de salvamento

Na medida da tarefa, restaurar um ponto com 524 eventos depois dele levou ~150 ms (a medida com o pacote real está na Tarefa 10). Revisão aprovada na primeira rodada.

| Decisão | Custo se estiver errada |
|---|---|
| `restaurarPonto` grava `depois.eventoDoPonto` no evento `ponto.restaurar`, para a reaplicação do lote vigente de Verificar (Tarefa 5) saber até onde ir; o caso "não → ponto → sim → não → restaurar → sim" foi repetido com o `restaurarPonto` real | nenhum |
| Depois de restaurar ponto ou backup, a interface recarrega códigos e grupos de Verificar, além das linhas (os `alvos` do lote só trazem comentários) | nenhum |

## Tarefa 9: pendências escolhidas da Etapa 1

| Decisão | Custo se estiver errada |
|---|---|
| **Anotação num passo só**: a entrada da pilha guarda uma lista de lotes; um `anotacao.editar` da mesma anotação, do mesmo autor, a menos de 2 min do anterior e sem outro lote no meio entra na entrada do topo (inclusive a que começou com o `anotacao.criar` dela). Desfazer e refazer compensam todos os lotes da entrada numa transação só; conflito em qualquer um recusa tudo. A pilha conta passos, não lotes (contrato 3.3) | o Histórico ainda mostra um "Desfazer" por lote de um passo agrupado |
| Os avisos de partes em construção dizem "chega numa próxima versão", sem número de etapa, também no rodapé do Histórico | nenhum |
| O rename do `.instalando` do pacote ganhou novas tentativas, como os backups | nenhum |

## Tarefa 6: Revisão, grupos e respostas

Revisão aprovada na primeira rodada. Ficaram para depois: o carregamento dos grupos duplicado entre telas; o resultado de uma resposta continua na tela depois de Ctrl+Z; papéis de acessibilidade da lista (`rowgroup`) ambíguos, herdados da Grade.

## Tarefa 7: revisão rápida e fila da Ficha

### Decisões da implementação

| Decisão | Custo se estiver errada |
|---|---|
| **"Comentário da revisão" vira `anotacao.criar`** (decisão do pesquisador): o texto escrito na janela entra no mesmo lote de "Salvar e próximo" como uma anotação do comentário, e aparece na ficha completa; só espaços não vira anotação, e o texto vai sem as bordas em branco | nenhum: um campo próprio exigiria coluna nova, e a anotação já tem desfazer e histórico |
| **Ordem das operações do lote**: códigos tirados, códigos acrescentados, posição, estado, anotação; só o que mudou em relação à ficha aberta na janela. Descrição na pilha: `Revisão rápida de <L\|E> <id>` | só a ordem dos eventos no histórico |
| **Enter** em qualquer lugar da janela que não seja botão, lista ou campo de procura = "Salvar e próximo"; **no campo de comentário, Enter fica sendo quebra de linha** e **Ctrl+Enter** salva e avança. **Esc** fecha sem gravar (o "i" aberto e o editor de códigos fecham primeiro) | quem esperasse que Enter no comentário salvasse precisa de Ctrl+Enter; o comentário de uma linha só é o caso comum, e perder o texto por um Enter sem querer é pior |
| **Posição e estado são botões de rádio** em forma de pílula (setas trocam; Enter fica livre para salvar). Sem nenhum estado marcado = "Não revisado", e nada muda se o pesquisador não escolher | nenhum |
| **Esc, "x" e Pular com mudanças não gravadas perguntam antes** ("Descartar o que você mudou neste comentário?": "Descartar" ou "Continuar revisando", este com o foco; Esc na pergunta = continuar revisando); sem mudança, fecham e pulam direto. **"Abrir ficha completa" grava antes o rascunho, como um lote só**, e abre a Ficha; se o principal recusar, fica na janela (o aviso traz o motivo). Salvar e próximo sem mudança só avança, sem aviso de "nada para mudar". Se o lote falhar, a janela fica como está, com o rascunho | uma pergunta a mais ao pular com mudanças |
| **Rascunho em três vias**: só o que o usuário tocou (posição, estado, conjunto de códigos) gera operação, comparado com a ficha mais recente; quando a ficha muda por baixo da janela (Ctrl+Z, outra tela), o que não foi tocado acompanha a ficha nova. Sem modo administrador, as operações de código ficam de fora do lote | nenhum |
| **Projeto só para leitura**: no lugar do aviso do modo administrador, "Este projeto está aberto só para leitura." | nenhum |
| **Sem modo administrador** (ou projeto só para leitura): etiquetas de código sem "x", sem "+ código", e o aviso `Ligue o modo administrador em Configurações para editar códigos.` no lugar (a mesma frase do principal, `MENSAGEM_ADMIN`; a cópia da interface é `AVISO_MODO_ADMIN`, em `EditorCodigos`). Posição, estado e comentário continuam valendo. Os temas R17 aparecem como etiquetas tracejadas, nunca editáveis | nenhum |
| **O próximo é o da vista da Revisão** (`lojaRevisao.vista`, fixa até "Atualizar"), mesmo que o comentário já esteja revisado; no fim, a janela fecha com o aviso "Fim da lista" | nenhum |
| **Fila da Ficha** (`estado/fila.ts`): quem abre a Ficha define a fila (a Tabela mestre com a vista dela, a Revisão com a vista dela), guardada como cópia. Se a Ficha é aberta de outro jeito (o "Abrir" do aviso de desfazer, por exemplo) a fila guardada é esquecida, e vale a vista atual da Tabela mestre, como antes (também quando o comentário não está na fila). A fila recomeça vazia a cada projeto aberto | a fila não acompanha filtros mudados depois de a Ficha abrir (é o que se quer: a ordem de quando abriu) |
| **Revisão compacta**: a busca e o filtro "Só pendentes" passam para a linha do título; cartões e painel do grupo ficam mais baixos; a lista tem sempre o lugar de 8 linhas (`min-height`), e se o bloco de cima ainda não couber (janela baixa, resposta com muitos avisos) ele rola por dentro | em janela muito baixa o bloco de cima rola |
| **Estado da Revisão recomeça a cada projeto aberto** (`reiniciarRevisao` via `aoAbrirProjeto`): grupo, busca, seleção, "Só pendentes" e a janela aberta | nenhum |

Comportamento conhecido: depois de Ctrl+Z, um código marcado à mão na janela pode voltar a aparecer marcado, porque o rascunho só acompanha a ficha nova no que não foi tocado.

## Tarefa 8: pontos, backups e avisos na interface

Revisão aprovada na primeira rodada.

| Decisão | Custo se estiver errada |
|---|---|
| O rodapé do Histórico diz "A linha do tempo completa chega numa próxima versão.", sem número de etapa, como os outros avisos | nenhum |
| Restauração guiada que falha volta ao Início com o motivo (nada fica aberto) | um clique a mais para tentar outro backup |

## Revisão final do ramo: onda de correções

Doze itens da revisão final, um commit cada; o contrato passou para a v1.7 (só texto). Decisões que as instruções não tomavam, com o custo se estiverem erradas:

| Decisão | Custo se estiver errada |
|---|---|
| **Manifesto que existe mas não se lê** (erro diferente de `ENOENT`, como `EISDIR`, `EBUSY` ou `EPERM`) dá `sem-acesso` ("tente de novo"), nunca `manifesto-invalido`: só arquivo ausente, JSON inválido, esquema inválido ou manifesto de outro projeto contam como manifesto ruim | um manifesto preso para sempre por permissão mostra "tente de novo" em vez de "reinstale" |
| **A descarga da Revisão rápida fecha a janela depois de gravar o rascunho**: o rascunho gravado não pode gravar de novo (o comentário da revisão viraria uma segunda anotação); se a gravação falhar, a janela fica com o rascunho | nenhum: a descarga só roda ao fechar o programa (e antes de restaurar, quando a janela modal não pode estar aberta) |
| **Confirmação de "Restaurar este" com banco ausente**: o texto pedido ("O banco atual é guardado como cópia protegida antes.") seria falso sem banco, então para `banco-ausente` o diálogo diz "Restaurar o banco deste projeto pela cópia de <data>?" e "O banco deste projeto não foi encontrado: ele passa a ser esta cópia." Para banco danificado e cadeia quebrada vale o texto pedido | dois textos para a mesma ação |
| **Ctrl+Z/Y também ignorados no diálogo de criar ponto e no Sobre** (`data-sem-desfazer`): o diálogo de ponto é `role="dialog"`, não `alertdialog`, mas estava na lista do pedido; o Sobre entrou pelo mesmo motivo (desfazer por trás de um diálogo, sem ver). A Revisão rápida, só `aria-modal`, continua com o Ctrl+Z | nenhum |
| **O "i" da faixa de só leitura só fala de restaurar quando o motivo é a cadeia quebrada**: é o único só leitura em que o Início oferece restaurar ao reabrir (nuvem, trava de outra máquina e origem que não confere, não) | nenhum |
| **Falha ao gravar a cópia `antes-restauracao`** depois de o banco ser lido: só banco em uso continua `em-uso`, banco danificado no meio da cópia continua indo para a cópia crua, disco cheio continua `espaco`; todo o resto (inclusive `SQLITE_CANTOPEN` do `.parcial`) vira "Não foi possível gravar a cópia de segurança antes de restaurar. Confira o espaço livre no disco." | um erro raro de leitura no meio do `VACUUM INTO` aparece como erro de gravação |
| **Recusa de Verificar**: a ordem dos comentários na mensagem é a dos inversos (a ordem inversa da resposta vigente), sem repetir comentário. A escolha entre manter o bloqueio e "pular com aviso" continua com o pesquisador, junto com a conferência dos grupos (ruling do controlador) | só a ordem da lista |
| **Testes sem paralelismo de arquivos não foram configurados**: as quatro rodadas completas do `vitest` desta onda (duas durante o trabalho e as duas da verificação final) passaram limpas sem isso; os arquivos pesados ficam lentos sob carga (o "limite de 40" da pilha levou 57,6 s), e por isso esse teste ganhou o prazo de 120 s | se a suíte cheia falhar por carga em outra máquina, configurar um projeto do vitest com `fileParallelism: false` para backups, pontos, checagens, pilha, reconstruir, verificar e paridade |

## Tarefa 10: ponta a ponta, dados reais e instalador

### Medidas com o pacote real (Step 2)

`tests/e2e/etapa2-real.spec.ts` (só roda com `SISTEMICA_PACOTE_REAL`), com a build de teste e uma pasta de dados temporária em `D:\sistemica-tmp`, apagada no fim; o projeto instalado em `%LOCALAPPDATA%\Sistemica` não foi tocado. Duas execuções, cinco reaberturas em cada. Só tempos e contagens foram impressos.

| Medida | Meta | Medido |
|---|---|---|
| `projeto.abrir` (fecha o projeto aberto, faz as checagens com o SHA-256 da origem e começa o backup de abertura) | até 3 s | 554 a 1.313 ms em 10 rodadas (9 delas entre 554 e 807 ms) |
| Do clique no projeto, no Início, à primeira linha da Tabela mestre | 2 s (Etapa 1) | 1.079 e 1.093 ms (750 ms na Etapa 1: a Tabela agora espera o `VACUUM INTO` do backup de abertura) |
| Backup de abertura, do pedido de abertura ao backup conferido e com nome final | não travar a janela | 714 a 1.487 ms; o `.parcial` aparece 208 a 475 ms depois do pedido e o backup fica pronto ~500 ms depois dele, ~160 ms depois da resposta de `projeto.abrir` |
| Maior intervalo entre quadros na Tabela, rolando um passo por quadro durante a reabertura e o backup | 100 ms | 17 a 67 ms em 10 rodadas |
| Restaurar um ponto com 501 eventos depois dele (um lote de 500 `estado.mudar`) | — | 154 e 165 ms |

A janela não engasga: o `VACUUM INTO` para o processo principal por ~350 ms, mas o desenho e a rolagem da Tabela são do processo da página e seguiram abaixo de 70 ms entre quadros. O que espera é qualquer pedido ao banco nesse intervalo (a primeira carga da Tabela, por exemplo). Pela interface, o backup termina junto com a primeira linha, então a Tabela nunca está na tela durante a parte do backup que para o principal; a medida com a Tabela à vista é a da reabertura pelo canal, com a Tabela já carregada. O disco das medidas é o `D:` (HD externo por USB); no SSD do pesquisador deve ser mais rápido.

### Paridade com os dados reais (Step 1)

`SISTEMICA_DADOS_REAIS` = `Pesquisa Rafa`, origem `app\projeto-teste`. Com a pasta temporária no `D:`, 45 de 46: o teste "aplicarLote de 1 operação em menos de 50 ms" (`tests/paridade/motor.test.ts`) deu 110 a 280 ms em quatro rodadas, sozinho ou com os outros arquivos. Com a pasta temporária no `C:` (SSD), o mesmo teste deu 4 a 9 ms e a paridade passou inteira (46 de 46). É o fsync do HD externo, não o código; o teto de 50 ms ficou como está.

### Achado do CI e conserto

A primeira execução do CI do ramo (46179924623) falhou no Windows: 7 testes de `revisao.spec.ts` não conseguiam clicar nos botões de grupo. O runner tem tela de 1024 x 768, e a lista, com a base do próprio conteúdo, espremia o bloco de cima (cartões, grupos e painel) até 11 px; no tamanho mínimo da janela (1100 x 700), até 0 px. Na janela padrão (1440 x 900) com o convite da pasta de cópias aberto, o bloco tinha 40 px dos 101 que precisa e os botões de grupo ficavam escondidos, rolando por dentro. Era defeito de verdade, não do ambiente.

Depois do conserto, a execução 46181275584 passou nos quatro jobs (72 testes de ponta a ponta em cada sistema). O job do Mac Apple Silicon rodou duas vezes: na primeira, os testes passaram, mas o envio do artefato deu `ETIMEDOUT` no serviço do GitHub.

| Decisão | Custo se estiver errada |
|---|---|
| **O bloco de cima da Revisão tem sempre a altura inteira; a lista fica com o resto, no mínimo 8 linhas; sem altura para os dois, a tela inteira da Revisão rola** (troca a decisão da Tarefa 7 de rolar o bloco de cima por dentro). Teste novo em `tests/e2e/revisao.spec.ts`, que falhava antes do conserto | em janela baixa, há duas barras de rolagem (a da tela e a da lista) |

### Instalador "com projeto" (Step 5)

Feito com o pacote real em `D:\sistemica-tmp\release-etapa2` (382,1 MiB, 76 s). Não foi instalado nesta máquina. O processo da Etapa 1 continua valendo, conferido sem instalar, numa cópia do `win-unpacked` com `LOCALAPPDATA` e `--user-data-dir` trocados para uma pasta temporária, apagada depois: fumaça `OK`; fusíveis conferidos; a primeira partida instalou o pacote embutido (`instalado`, 14 s) e apagou o `.zip` da pasta do programa; com o `.zip` de volta e preferências novas (outro computador com o projeto já instalado), `ja-instalado` em 8 s, sem mudar um byte do banco. O `.zip` embutido tem o mesmo SHA-256 do pacote.

## Achados menores que ficaram para depois

Copiados do registro de trabalho da etapa (que não vai para o repositório), em notação de trabalho, para o plano da Etapa 3 decidir. Os que a onda de correções da revisão final fechou não estão aqui; os da lista não foram conferidos um a um de novo nesta tarefa.

- **Contrato**: 3.5 diz "todo backup `.parcial` conferido", mas a cópia `danificado` é sem conferência; frase do espaço livre (2×) duplicada.
- **Saída do programa**: `will-quit` não espera abertura ou restauração em andamento (`serieAbertura`); `fecharProjetoAtual` para a renovação da trava antes de esperar o backup sem prazo.
- **Novas tentativas no Windows** ainda faltando em `backupPara` (`rmSync`) e no `copyFileSync` do `.restaurando`.
- **Espelho**: `.sqlite` órfão sem `.json` nunca é limpo; a cópia para o espelho é síncrona.
- **Testes faltando**: só leitura recusa `backup.criar`/`backup.restaurar`; fechar ou sair espera o backup no nível do IPC; e2e de ponto em só leitura e em conflito; teste de conflito no segundo lote de um passo agrupado; recusa de "Abrir ficha completa"; a parada do teste de morte depende da contagem de escritas.
- **Trava**: renovação que acha outro dono só registra; trava apagada à mão não é recriada (decisão de interface).
- **Abertura**: a reabertura no ramo de corrida fica fora do `try` (`projetos.ts`); banco são com diário quente aberto só para leitura vira "em uso" (776) e, numa pasta de nuvem, fica assim enquanto durar.
- **Verificar**: a consulta da reaplicação do lote vigente não tem índice por `evento(lote)`; um `SEM` num `codigo.remover` guardado recusa a resposta; `relatorio-respostas` confere "dentro" sem `realpath`; corrida de pasta temporária entre `paridade/motor.test` e `reconstruir.test`.
- **Revisão**: carregamento dos grupos duplicado; o resultado da resposta fica na tela depois de Ctrl+Z; papéis `rowgroup`/`aria` ambíguos; foco cai no `body` depois de "Descartar" no Pular; a pergunta de descarte não some se o rascunho ficar limpo por recarga.
- **Interface**: Histórico mostra N "Desfazer" para um passo agrupado; Salvamentos recarrega duas vezes; a recusa de `backup.restaurar` depois da reabertura não traz `somenteLeitura`; `entradaInvalida` duplicada em `ipc.ts`.
- **Mensagens**: falha de escrita em `backups/*.parcial` aparece como "não foi possível acessar o banco"; a reclassificação larga da falha do `.parcial` ("confira o espaço livre").
- **Desfazer**: Ctrl+Z ainda age por trás de um diálogo se o foco cair no `body`; a descarga da Revisão rápida não tem guarda explícita contra gravação dupla (depende da ordem de microtarefas do React 19; hoje correta e testada).

### Destino na Etapa 4

Lista acima revista na Tarefa 15 da Etapa 4 (triagem do plano da etapa):

- **Feitos na Tarefa 15**: teste de conflito no segundo lote de um passo agrupado (o primeiro, já compensado na transação, volta também); a reabertura do ramo de corrida (trava de outra máquina gravada no meio da abertura) com o próprio `try`, classificada como as falhas da abertura; a recusa de `backup.restaurar` (e de `reconstruir.substituir`) depois da reabertura traz `reaberto`, e a interface segue o projeto reaberto (só leitura, motivo); `entradaInvalida` única em `ipc.ts`; falha ao gravar a cópia do banco fechado (cópia crua ou diário) diz "Não foi possível gravar a cópia de segurança. Confira o espaço livre no disco."; `relatorio-respostas` confere a saída também pelo caminho real (junções e links); o resultado de uma resposta de Verificar some depois de Ctrl+Z; "Descartar" no Pular da Revisão rápida deixa o foco na janela; o Histórico da Ficha mostra um passo agrupado (e o desfazer e o refazer dele) numa linha só.
- **Já resolvidos antes**: a corrida de pasta temporária entre testes (prefixo com o pid, Tarefa 6 da Etapa 4); Ctrl+Z por trás de um diálogo com o foco no corpo da página (`confirmacaoModalAberta`, com ponta a ponta no Renomear da Tarefa 13; o da confirmação da importação fica com a tela da Tarefa 11); a mensagem do `.parcial` antes de restaurar (onda de correções da Etapa 2).
- **Noutras tarefas da Etapa 4**: contrato (Tarefa 1); `will-quit`, trava e novas tentativas em `backupPara` e no `.restaurando`, e só leitura recusando `backup.criar`/`restaurar` (Tarefa 2); N "Desfazer" por passo agrupado e Salvamentos recarregando duas vezes no Histórico (Tarefa 12).
- **Ficam**: espelho (órfão sem `.json`, cópia síncrona); e2e de ponto em só leitura e em conflito, recusa de "Abrir ficha completa" e a parada do teste de morte; trava (outro dono só registra; trava apagada à mão); diário quente aberto só para leitura numa pasta de nuvem; índice `evento(lote)` (exigiria migração); `SEM` num `codigo.remover` guardado (rever na conferência das respostas, A13); carga dupla dos grupos, papéis ARIA e a pergunta de descarte da Revisão (acessibilidade fina na Etapa 5); a gravação dupla na descarga da Revisão rápida (correta e testada).
