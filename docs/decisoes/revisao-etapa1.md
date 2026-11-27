# Revisões e decisões da Etapa 1

27/11/2026. Cada tarefa da Etapa 1 passou por uma revisão independente de conformidade e qualidade, e o branch inteiro por uma revisão final. As revisões rodaram em contexto novo, sem acesso ao raciocínio de quem implementou. Este registro guarda o que elas encontraram de relevante, o que foi corrigido e as decisões tomadas sem consultar o pesquisador, com o custo de cada uma se estiver errada.

## Revisões por tarefa

| Tarefa | Revisor | Resultado | Corrigido antes do merge |
|---|---|---|---|
| 1 Contratos v1.3 | Sonnet | aprovada | — |
| 2 Tipos e dependências | Sonnet | aprovada | — |
| 3 Motor de eventos, desfazer, reconstrução | Opus | aprovada (paridade real 38/38; lote em 5 a 10 ms; reconstrução em 0,6 s) | dois menores resolvidos na Tarefa 5: erros do motor viram mensagem curta em português, e cópias temporárias da reconstrução são removidas na partida |
| 4 Pacote, instalação, preferências | Opus | aprovada (11 achados menores) | os três de prioridade ficaram para a revisão final |
| 5 Consultas e canais | Opus | aprovada (6 menores) | — |
| 6 Casca da interface | Sonnet | 1 importante, corrigido | a interface trata a recusa ou falha de cada chamada ao programa |
| 7 Tabela mestre: grade e filtros | Opus | 3 importantes, corrigidos | voltar à aba não refiltra mais; filtro de código guardado pelo id, não pelo nome; localizar só nas colunas visíveis |
| 8 Tabela mestre: edição | Opus | 1 importante de integração, corrigido | um só caminho de lote, com trava, para Tabela e Ficha; a regra de códigos num lugar só |
| 9 Ficha | Sonnet | aprovada (6 menores) | — |
| 9b Crédito e "Sobre" (pedido de 26/11) | Sonnet | aprovada | — |
| 10 Vídeo e transcrição | Opus | aprovada (9 menores) | — |
| 11 Ponta a ponta e dados reais | revisão final | — | — |

## Revisão final do branch

Opus, sobre os 22 commits da etapa: nenhum achado crítico e seis importantes, quase todos nas bordas entre tarefas feitas em paralelo. Uma rodada única de correção tratou todos, e uma re-revisão confirmou:

- o Início mostrava códigos de erro crus ("cancelado", "invalido") e perdia a explicação; um disco cheio aparecia como pacote ruim, com trechos em inglês;
- um erro passageiro de leitura das preferências (antivírus segurando o arquivo) as trocava pelo padrão, perdendo nome, modo administrador e filtros salvos;
- cada pausa de 800 ms ao digitar uma anotação virava um passo de desfazer e enchia a pilha de 40;
- fechar a janela gravava só as anotações, e o comentário rápido, a origem e os atores em edição se perdiam;
- uma transcrição ilegível aparecia como "sem transcrição";
- o "Sobre" aberto pelo Início herdava a letra pequena do rodapé, e o modo administrador tinha a explicação errada.

## Decisões tomadas durante a construção

| Decisão | Custo se estiver errada |
|---|---|
| Tarefas de dados e de canais com implementador Opus; tarefas de interface com Sonnet | um pouco mais de custo por tarefa |
| Tarefas paralelas só onde o plano manda e os arquivos não se cruzam, cada uma em árvore git própria | conflito de merge, resolvido na integração |
| Na inserção de `codigo.adicionar`, todos os campos vêm do `depois` do evento | nenhum |
| O lote de refazer pode ser desfeito como qualquer ação | só a ordem da pilha |
| O motor recusa anotação sem texto, ids e nomes vazios e números de aplicação menores que 1 | baixo |
| Desfazer e refazer devolvem o lote com um resumo, e `avisos` vazio | nenhum |
| Escolhas do motor: refazer de "criar" reativa a linha; `criado_por = 'evento:<n>'`; código já ativo com a mesma citação é pulado; conflito deixa a pilha como estava | ajuste local no motor |
| A regra do `SEM` só olha os comentários cujas aplicações o lote mudou; mudar estado ou posição não cria `SEM` (contrato v1.4, seção 2.2) | ajuste local no motor |
| Diferenças da reconstrução podem conter trecho de comentário e nunca vão para log ou arquivo | nenhum |
| A interface acessa o programa por grupos de canal (`preferencias.obter`, `projeto.listar`) e manda objetos, como o contrato 4 | nenhum |
| Desfazer e refazer são ações comuns mesmo para lotes de código: restauram o estado anterior e não prendem quem desligou o modo administrador | baixo |
| "Ações nos selecionados" agem só nas linhas selecionadas visíveis | quem esperasse agir também nas ocultas precisa limpar o filtro antes |
| O teste da casca confere que um subquadro não tem acesso ao programa e que a CSP recusa o `iframe` | baixo |
| No Windows, o teste de processo morto mata o processo principal do Electron pelo número, porque o processo devolvido pelo Playwright é só o lançador | nenhum, o contrato provado é o mesmo |
| Descarga ao fechar com orçamento que pode passar de 3 s no pior caso (gravação presa no instante do fechamento); fica para a Etapa 2, com um prazo único | perder a última anotação nesse caso raro |
| Erro de leitura permanente das preferências recusa as ações em vez de apagar o arquivo | suporte manual num caso muito raro |

## Ficaram para depois

Achados menores sem efeito para o pesquisador nesta etapa: detalhes da grade virtual (contador "mostrando" com uma linha a mais, localizar sem espera entre teclas), Enter e saída do campo gravando duas vezes, testes que poderiam ser mais precisos, nova tentativa de renomear pasta no Windows, desfazer fora de ordem (Etapas 2 e 4) e validações pequenas nos canais. Estão em `docs/decisoes/pendencias-etapa1.md` e serão revistos no plano da Etapa 2.
