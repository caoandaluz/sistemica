# Pendências deixadas pela Etapa 1

27/11/2026. Achados das revisões que não entraram na Etapa 1, copiados do registro de trabalho antes de apagá-lo. Os marcados como prioridade foram corrigidos na rodada da revisão final, salvo indicação no próprio item; o plano da Etapa 2 decide o resto. Texto em notação de trabalho, como foi registrado.

28/11/2026 (Etapa 2, Tarefa 9): os itens que se confirmaram fechados no código ganharam a marca **fechado**, com a etapa e o commit; os sem marca seguem abertos. Na Tarefa 10, a conferência final marcou mais dois.

- **Tarefa 6**, menor: alvoEstaNaTela só considera a Ficha (rever com a Tabela, T7)
- **Tarefa 6**, menor: teste de alvoEhCampoDeTexto usa closest falso (coberto pelo e2e após T5)
- **Tarefa 6**, menor: balão do "i" perto da borda pode cortar
- **Tarefa 6**, menor: Voltar usa podeVoltar() em vez do seletor do estado
- **Tarefa 6**, aviso: formato de window.sistemica por prefixo e contraste 4,5:1 (e2e)
- **Tarefa 6**, menor: no Início, falha ao gravar o nome usa mostrarAviso, mas Aviso só é desenhado na Casca
- **Tarefa 6**, menor: clique em Desfazer durante outro passo é ignorado sem retorno
- **Tarefa 6**, menor: Versao.tsx e main.tsx com promessas sem .catch
- **Tarefa 3**, menor: teste aleatório conta operações geradas, não eventos; assertar erros === 0 e cobertura pela tabela evento
- **Tarefa 3**, menor: falta teste de desfazer/refazer de anotacao.editar — **fechado na Etapa 2** (Tarefa 9: testes de desfazer e refazer de gravações de anotação em `tests/unit/main/pilha.test.ts`).
- **Tarefa 3**, menor: cópia temporária da reconstrução fica em %TEMP% se o processo cair — varrer sistemica-reconstruir-* ao iniciar (T5) — **fechado na Etapa 1** (`limparSobrasDeReconstrucao` na partida, `src/main/index.ts`, commit 4f8118d).
- **Tarefa 3**, menor: erros de aplicarEvento saem como Error, não ErroOperacao (mapear no IPC, T5)
- **Tarefa 3**, menor: teste de 200 ações + reconstrução perto do timeout de 5 s — dar timeout explícito
- **Tarefa 3**, menor: desfazer fora de ordem pode quebrar invariantes quando houver importação/restauração (Etapa 2/4) — **restauração: fechado na Etapa 2** (Tarefas 3 e 4: restaurar ponto ou backup zera a pilha, `src/main/ipc.ts`, e o lote dos inversos do ponto não entra nela, contrato 3.4). A importação segue para a Etapa 4.
- **Tarefa 7**, menor: testes deixam pastas temporárias para trás (centenas de sis-*/sistemica-* em %TEMP%) — limpar em afterAll — **fechado** (Etapa 1: pasta por rodada, `tests/rodada-temporaria.ts`, 864845d; Etapa 2, Tarefa 9: `afterAll` com `tests/temporarias.ts` nos 13 arquivos que não limpavam).
- **Tarefa 7**, menor: RED não observado (testes escritos depois)
- **Tarefa 7**, aviso: liberar e ajustar após T5 (pacote fictício, total 48 elegíveis)
- **Tarefa 7**, menor: cabeçalho fixo e virtualizador (contador fora por 1); localizar sem debounce; EditorCodigos reseta rascunho com Set novo; Esc fecha funil e detalhes juntos; reiniciarTabela não chamado ao abrir outro projeto; seleção mantém linhas ocultas (decidir na T8)
- **Tarefa 4**, menor: scripts/ fora do tsconfig.node (import dinâmico no teste) — incluir scripts/**/* (T5/T11)
- **Tarefa 4**, menor: manifesto sem título; lista mostra "Laje e Eduardo (preparado em ...)"
- **Tarefa 7**, menor: deps do useMemo em FiltroColuna; carregarTabela sem trava contra chamada dupla
- **Tarefa 4**, menor (prioridade): erro de disco/permissão ao criar o banco vira "pacote inválido" — repassar erros de E/S
- **Tarefa 4**, menor (prioridade): mensagens do yauzl em inglês no detalhe — traduzir
- **Tarefa 4**, menor (prioridade): preferências — erro transitório de leitura trata como corrompido e zera modo admin/filtros; só parse/esquema conta como ilegível; .invalido não sobrescrever
- **Tarefa 4**, menor: limpeza/rename no Windows sem retry; fila só no processo; teste do caminho absoluto; testes não fixam a camada que conta bytes; checagem "dentro do repositório" do script; scripts/ fora do tsconfig; teste redundante — **limpeza/rename sem retry: fechado na Etapa 2** (Tarefa 2: os backups renomeiam e apagam com `comTentativas`, `src/main/backup/backups.ts`; Tarefa 9: o rename do `.instalando` em `src/main/projeto/pacote.ts` usa `renomearComTentativas`, e a limpeza dele já usava `maxRetries`). Os outros pontos do item seguem abertos.
- **Tarefa 4**, aviso: fechar o banco do projeto anterior antes de abrirProjeto; passar dadosAppDeTeste a raizProjetos; tamanho/data dos vídeos ao abrir fica para a Etapa 2 — **fechado** (tamanho e data dos vídeos: Etapa 2, Tarefa 3, 8c7daf7, contrato 1.8 i; `abrirEPreparar` fecha o projeto anterior antes de abrir e `raizProjetos` recebe `dadosAppTeste`, conferidos no código na Tarefa 10).
- **Tarefa 5**, menor: Início mostra código de erro cru (cancelado, ja-instalado) — traduzir (T6/T11)
- **Tarefa 5**, menor: gancho __sistemicaRemetenteValido fora do contrato 4.1 — registrar no contrato v1.4 (T11)
- **Tarefa 7**, menor: rolagem da tabela real a frio com 133 ms entre quadros (teto 100) — medir de novo na T11 e otimizar se repetir
- **Tarefa 5**, menor: preferencias.mudar reetiqueta erro de fs como ErroOperacao (mensagem em inglês com caminho)
- **Tarefa 5**, menor: desfazer/refazer validam entrada à mão; log de zod duplicado; preferências lidas antes de validar entrada
- **Tarefa 5**, menor: somenteLeitura sem teste; e2e sem try/finally no 1º lancar; pastas temporárias e2e/paridade fora da varredura
- **Tarefa 5**, menor (prioridade): fixar testTimeout/hookTimeout no vitest.config em vez de depender de flags
- **Tarefa 9**, menor (prioridade): cada pausa de 800 ms numa anotação vira um passo de desfazer — agrupar a edição de uma anotação num passo só (ou gravar só ao sair do campo e no fechar) — **fechado na Etapa 2** (Tarefa 9: gravações seguidas da mesma anotação, do mesmo autor, a menos de 2 min e sem outro lote no meio, são um passo só da pilha; contrato 3.3). Já na Etapa 1 (78016fa) a gravação automática passou para 15 s sem tecla, além de ao sair do campo.
- **Tarefa 9**, menor: Enter + blur no CampoTexto gravam duas vezes; setNovo('') apaga o que foi digitado durante a gravação; anotar depois de desfazer a criação mira anotação removida; cartão SEM mostra "sem citação"; operacoesDeCodigos/operacaoDeAtores sem teste de unidade; e2e depende de testid 'salvo' da barra
- **Tarefa 8**, menor: passo() ignora Desfazer em silêncio com trava ocupada; e2e abrir() sem timeout explícito; comentário errado no e2e; caixa de letra nas descrições
- **Tarefa 8**, menor: aviso "Aguarde..." aparece mesmo no salvamento silencioso; sem testes para os minors da rodada (desmontagem do EditorTexto, guarda 5000, 'erro' no substituir); avisarAlvosMudados com Promise.all
- **Tarefa 8/9**, menor (prioridade): e2e instável na partida do app sob carga (timeout de 5 s em abrir) — dar folga/esperar o app pronto
- **Tarefa 9b**, menor (prioridade): diálogo Sobre aberto pelo Início fica dentro do rodapé e herda fonte menor e cor suave — renderizar como irmão do rodapé
- **Tarefa 9b**, menor: .inicio declarado duas vezes no CSS; teste da armadilha de foco fraco
- **Tarefa 10**, menor (prioridade): erro ao ler transcrição aparece como "sem transcrição" — **fechado na Etapa 1** ("Não foi possível ler a transcrição deste vídeo.", 78016fa, com teste).
- **Tarefa 10**, menor (prioridade): fim de linha CRLF reescreveu Ficha.tsx e ficha.css inteiros — criar .gitattributes (eol=lf) e normalizar — **fechado na Etapa 1** (`.gitattributes` com `* text=auto eol=lf` e renormalização, f872bd9; na Etapa 2, `git add --renormalize .` não muda nada).
- **Tarefa 10**, menor: teste do posicionamento inicial fraco; corrida no listener seeked dos e2e; um e2e sem muted; rolagem automática x usuário sem e2e; detecção de rolagem dispara demais; definirSegmentos sem uso; formatarTempo no componente errado; rótulo do momento x início do segmento
- **Tarefa 11**, aviso: 2 de 3 primeiras rodadas falharam (1ª ficha 1,9-2,1 s; rolagem 167 ms); 7 rodadas seguintes ok (102-190 ms; 50 ms). Atribuído a carga/antivírus pós-instalação, não provado. Sem mudança de código.
- **Final**, pendência: "database is locked" ao abrir aparece como "banco danificado" — mensagem errada para trava; e busy_timeout definido depois de journal_mode em abrirBanco. — **fechado na Etapa 2** (Tarefa 3, 8c7daf7: `busy_timeout` antes de `journal_mode` em `abrirBanco`; trava vira `em-uso`, não banco danificado, em `classificarErroAbertura`).
- **Instalador "com projeto"**, menor: se o projeto instalado for apagado à mão e o mesmo instalador for rodado de novo, o pacote embutido é apagado na partida sem reinstalar (a chave já está registrada); conferir se a pasta do projeto ainda existe antes de apagar. — **fechado na Etapa 2** (Tarefa 9: com a pasta do projeto ausente, o pacote volta a ser pendente e é instalado de novo; teste em `tests/unit/main/embutido.test.ts`).
- **Instalador "com projeto"**, menor: erros refeitos a partir da thread de criação do banco perdem a classe original (`SyntaxError`); hoje inofensivo, porque só erros com código passam.
- **Instalador normal**, menor: o electron-builder deixa uma cópia do instalador (108 MiB, sem dados) em `%LOCALAPPDATA%\sistemica-updater` mesmo depois de desinstalar.
