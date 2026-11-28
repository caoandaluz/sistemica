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
- **O diário do banco antigo é posto de lado (`projeto.sqlite-journal.restaurando`) logo antes do rename final**, depois de copiado para junto da cópia `danificado`/`antes-restauracao` (`backups/<id>.sqlite-journal`). Uma queda entre pôr o diário de lado e o rename deixa o `.restaurando` no lugar; `limparSobras` então devolve o diário ao banco de antes, que abre como estava. Uma queda depois do rename deixa só o diário de lado, que é apagado. Assim, nem com diário quente o banco fica misturado.
- **Banco com diário quente conta como "não abre".** Uma conexão só de leitura não consegue desfazer a transação interrompida (`SQLITE_READONLY_ROLLBACK`), então a cópia vira `danificado` (crua, com o diário ao lado: aberta para escrita, ela volta ao estado de antes da transação). Banco em uso por outro programa (`SQLITE_BUSY`/`LOCKED`) recusa a restauração em vez de copiar cru.
- **"Uma vez por motivo" = por código de falha** (`espaco`, `conferencia`, `disco`, ou falha genérica) na agenda, e por texto do aviso no `backup.aviso`, dentro da sessão do projeto (desde a abertura). Disco cheio a cada 30 min avisa uma vez só.
- **`listarBackups` exige o `.sqlite` ao lado do `.json`**, e o `evento` e o motivo do `.json` iguais aos do nome; senão, o `.json` é ignorado. Cópia sem `.json` que não passa na conferência fica como está (nunca é apagada); a `danificado` sem `.json` também.
- **Espelho**: a pasta escolhida tem de existir (pen drive removido ou pasta apagada dá aviso, e o programa não a recria); só a subpasta `<idProjeto>` é criada. A cópia no espelho é conferida pelo SHA-256 antes do nome final. As cópias `antes-restauracao`/`danificado` feitas com o projeto fechado não vão para o espelho.
- **`electron.vite.config.mts` não mudou**: como o trabalhador da criação do banco, o de backup sai em arquivo próprio pelo `?modulePath` (`out/main/chunks/trabalhador-backup-<hash>.js`).
