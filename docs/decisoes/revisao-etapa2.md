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
