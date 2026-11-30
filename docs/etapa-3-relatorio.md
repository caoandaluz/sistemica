# Relatório da Etapa 3 (Painel, Tabelas e gráficos, coluna lateral e Agrupar)

30/11/2026. A Etapa 3 entrega a parte de explorar os resultados: o **Painel**, com os números-chave e os quadros do desenho; a aba **Tabelas e gráficos**, com nove análises cruzadas que se exportam em xlsx, csv e PNG; as nove janelas da **coluna lateral** (Bolhas, Agrupar, L × E, Vídeo, Juntos, Atores, Origem, Posição e Datas); e os **esquemas de agrupamento**, que se montam, simulam, salvam e aplicam sem mexer nos códigos originais. O banco passa para a versão 2: um projeto instalado na Etapa 2 é atualizado sozinho na primeira abertura, com uma cópia de segurança antes. Ficam abertas as pendências do fim deste documento.

> **Mac ainda não provado em máquina real.** Como nas Etapas 1 e 2, os instaladores dos dois Macs são gerados e testados nos runners do GitHub, mas ninguém abriu o app num Mac de verdade (pendência S1).

> **Respostas em bloco continuam desligadas.** A conferência das ampliações R10-H4 e R13-H3 pelo pesquisador (pendência A13 da Etapa 2) ainda não aconteceu; os botões "Aprovar todos (sim)" e "Recusar todos (não)" seguem com o aviso "Aguardando conferência do pesquisador".

## Como testar

1. Pegar o instalador do Windows ("com projeto", em `D:\sistemica-tmp\release-etapa3`, ou o comum, artefato `Sistemica-windows-x64` da execução do CI indicada em Resultados) ou o do Mac (`Sistemica-0.3.0-mac-arm64.dmg`, para Apple Silicon como o M2; o de Intel é o artefato `Sistemica-mac-x64`). Quem tem a Etapa 2 instalada instala por cima: o projeto e o trabalho feito continuam.
2. Instalar. No Windows, sem certificado, o SmartScreen pede "Mais informações" e "Executar assim mesmo". No Mac, a primeira abertura pede para autorizar o app em Ajustes do Sistema, Privacidade e Segurança, "Abrir mesmo assim".
3. Abrir o projeto em Início. Um projeto da Etapa 2 é atualizado nessa abertura (alguns segundos a mais, uma vez só). Em Histórico, Salvamentos aparece a cópia "Antes de atualizar o banco", protegida.
4. **Painel** (primeira aba): os cartões e os quadros. A barra do recorte, no alto de cada tela de análise, escolhe o vídeo (os dois, Laje ou Eduardo) e liga ou desliga o R17. Clicar numa barra ou num trecho abre, embaixo, a lista dos comentários daquele pedaço; da lista se abre a Ficha, e "Próximo da fila" segue a lista. Cada quadro tem o botão "i", que explica a conta, e o botão de exportar.
5. **Tabelas e gráficos**: o índice à esquerda escolhe a análise (categoria × vídeo, × posição, × ironia, × camada, supercategoria × vídeo, coocorrência, atores por país, origem por vídeo e categorias por comentário). Cada uma exporta em xlsx ou csv (com o recorte no título e no rodapé), e as que têm gráfico exportam também o PNG.
6. **Coluna lateral** (ícones à direita): cada ícone abre uma janela por cima da tela; Voltar fecha. Em **Atores**, o botão "Editar" de cada ator corrige o país e o tipo; a correção entra no histórico e Ctrl+Z (no Mac, Cmd+Z) desfaz.
7. **Agrupar**: escolher categorias na lista (clique, Ctrl+clique, Shift+clique ou teclado), "Criar grupo", arrastar para dentro e para fora, escolher em cada grupo "Agrupar" ou "Fundir". O painel da direita mostra o impacto do grupo e sugestões de pares que aparecem juntos. "Simular" mostra o Painel e as outras telas como se o rascunho estivesse aplicado, com uma faixa amarela no alto; nada é gravado. "Salvar" guarda o esquema; "Aplicar" (com o modo administrador ligado em Configurações) faz ele valer, com uma cópia de segurança antes, e Ctrl+Z desfaz. A "Proposta do especialista" já vem salva em todo projeto.

## O que foi construído

- **Banco v2 e migração** (contrato v1.8): a tabela `ator_info` (país e tipo de cada ator) e a data dos esquemas salvos. Um banco da Etapa 2 aberto para escrita ganha antes o backup `antes-migracao` (protegido) e é atualizado numa transação; se o backup ou a transação falham, o projeto abre só para leitura, com o motivo, e nada se perde. Aberto só para leitura, o banco v1 fica como está e tudo funciona (os atores aparecem pela sugestão embutida).
- **Sugestão de atores e esquema proposto embutidos** (decisões do pesquisador): na abertura para escrita, um lote do programa grava a sugestão de país e tipo dos atores que o pesquisador não corrigiu (470 atores na lista; uma correção do pesquisador nunca é sobrescrita), e a "Proposta do especialista" é criada uma vez por projeto como esquema salvo (apagada, não volta).
- **Núcleo de análise** (`src/renderer/analise/`): todas as contas numa passada sobre as linhas da Tabela mestre e o livro, pelo recorte (vídeo, R17, esquema ativo ou simulado). Um comentário conta uma vez por categoria, supercategoria e grupo (união, nunca soma); `SEM` e os excluídos ficam fora; base zero mostra "sem dados", nunca `NaN`. Origem normalizada (códigos ISO, nomes, siglas de UF como Brasil); linha do tempo por minuto do vídeo; datas por dia e por semana no fuso do computador.
- **Gráficos** (SVG desenhado pelo React; o d3-hierarchy só calcula o arranjo das bolhas): barras duplas Laje e Eduardo (`#2f6fb3` e `#b3562f`, sempre com rótulo), barra empilhada de posição, matriz com tabindex móvel e setas, linha do tempo e bolhas. Todo texto vindo dos dados é nó de texto, truncado por grafema. Cada quadro tem "i", exportação e um limite de erro próprio.
- **Painel**: comentários, com pelo menos um tema, temas nas duas audiências (12 de 33 com R17, 11 de 33 sem, nos dados reais), com momento no vídeo, revisão; quadros de supercategorias, posição, categorias com mais incidência, estado da revisão, atores mais citados e Verificar.
- **Tabelas e gráficos**: as nove análises, com tabela, gráfico (onde faz sentido), lista de comentários por célula e exportação em xlsx, csv e PNG. O arquivo leva o recorte no título e no rodapé (vídeo, R17, esquema ativo ou simulação, último evento e data).
- **Coluna lateral**: Bolhas (supercategorias e categorias, com a lista), L × E, Vídeo (minutos com comentário, o vídeo parado no minuto), Juntos (matriz de coocorrência), Atores (por país, com correção e desfazer), Origem, Posição e Datas.
- **Agrupar**: rascunho de esquema com grupos por modo (agrupar ou fundir), seleção por mouse e teclado, arrastar, juntar e apagar grupos, desfazer no rascunho, impacto do grupo, sugestões de pares, simulação em todas as telas, salvar, aplicar (evento `esquema.ativar`, admin, backup `antes-esquema` antes), tirar o esquema ativo e comparar esquemas. A Tabela mestre e a Ficha seguem nos códigos originais.
- **Exportar** (canais `exportar.tabela` e `exportar.grafico`): os dados chegam prontos e validados da interface, o arquivo vai sempre pelo diálogo do principal, com nome de arquivo e de aba saneados.

## Resultados

| Prova | Resultado |
|---|---|
| Testes de unidade | 1.158 passaram em duas rodadas completas (50 pulados, os que exigem os dados reais) |
| Testes de ponta a ponta | 94 passaram em três rodadas completas (6 pulados, os de dados reais): duas antes do achado do CI do Mac (três passos de teste que só valiam no Windows, abaixo) e uma depois do conserto. Três testes são novos nesta tarefa: a migração de um banco v1 criado como na Etapa 2 (entre os 94) e os dois de dados reais (entre os 6 pulados) |
| Ponta a ponta com os dados reais | os 6 passaram: `etapa3-real` (novo: telas, recortes e a migração de um projeto da Etapa 2) e os da Etapa 1 e 2 (`tabela-real`, `ficha-real`, `etapa2-real`, `video-real`) |
| Paridade com os dados reais | 49 de 50 (duas rodadas) e 48 de 50 (uma): falha sempre o teto de 50 ms de "aplicarLote de 1 operação" no disco USB `D:` (227 a 570 ms; ambiente, como na Etapa 2), e uma vez "ficha em menos de 50 ms" (77 ms; sozinho passou duas vezes). Temas nas duas audiências: **12 de 33 com R17, 11 de 33 sem** |
| Migração de um projeto da Etapa 2 | o projeto real instalado nesta máquina (cópia; o original não foi tocado): `user_version` 2, backup `antes-migracao` protegido, sugestão de 470 atores, "Proposta do especialista" (4 grupos) e backup de abertura, nessa ordem, em 6 de 6 aberturas |
| CI nos três alvos | todos os jobs verdes na execução [46374571167](https://github.com/caoandaluz/sistemica/actions/runs/46374571167), do ramo `etapa-3-ci` (a árvore do `etapa-3` sobre a `main`, num commit só): verificação, Windows (instalar, usar, desinstalar e reinstalar), Mac Apple Silicon e Mac Intel, com 94 testes de ponta a ponta passando em cada sistema; artefatos de 108,2, 112,9 e 119,8 MiB (compactados). As duas execuções antes dela falharam nos Macs por três passos de teste escritos para o Windows (abaixo) |
| Instalador "com projeto" (Windows) | `Sistemica-0.3.0-win-x64-com-projeto.exe`, 382,6 MiB, feito com o pacote real em 79 s, não instalado; conferido numa cópia do `win-unpacked`: fumaça `OK 0.3.0`, fusíveis, a primeira partida instalou o projeto embutido (8 s, banco v2 com 4.335 comentários e 7.937 aplicações) e com o projeto já instalado deu "já instalado" sem mudar um byte do banco |

Instaladores em `D:\sistemica-tmp\release-etapa3` (não instalados):

| Arquivo | Tamanho | SHA-256 |
|---|---|---|
| `Sistemica-0.3.0-win-x64-com-projeto.exe` | 382,6 MiB (401.168.114 bytes) | `ce781fc4c9b88183f2d980ee660fe2d719cfd13d308b24b5c8dbcd888825a1ba` |
| `Sistemica-0.3.0-mac-arm64.dmg` (artefato da execução 46374571167) | 113,1 MiB (118.568.058 bytes) | `120bd8c6fc4058530b8f1f073d39890ab020980d02a8d9fe5295bed91a525eb1` |

A versão 0.3.0 está no programa (fumaça e "Sobre") e nos nomes dos arquivos. Os da Etapa 2 se chamavam `0.0.1` porque o `package.json` ainda dizia isso; a versão passou a seguir a etapa na Tarefa 1 desta.

Tempos com os dados reais neste computador (Windows, disco `D:` lento, HD externo por USB), na build 0.3.0:

| Medida | Meta | Medido |
|---|---|---|
| Painel, primeira vez | 1 s | 60 ms |
| Tabelas e gráficos, cada uma das nove análises | 1 s | 37 a 147 ms |
| Janelas laterais (Bolhas, L × E, Posição, Origem, Datas, Vídeo, Juntos, Atores, Agrupar) | 1 s | 27 a 256 ms (Atores, com 507 atores, é a mais lenta) |
| Trocar o recorte (vídeo ou R17) no Painel, na coocorrência, nas Bolhas e no Agrupar | 300 ms | 14 a 132 ms |
| Primeira abertura de um projeto da Etapa 2 (com a migração), do clique à primeira linha da Tabela | uma vez por projeto | 2,5 a 2,9 s |
| Abrir de novo, do clique à primeira linha da Tabela | 2 s | 0,98 a 1,06 s |

Os detalhes das medidas, da migração e do CI estão em `docs/decisoes/revisao-etapa3.md` (Tarefa 10).

O CI do Mac achou três passos de teste escritos para o Windows: Ctrl+A num campo de texto do macOS vai ao começo da linha (é Cmd+A), Ctrl+clique é o clique secundário (é Cmd+clique), e um Ctrl+Z que chegava com o foco ainda num campo de texto (onde é o desfazer do próprio campo). O programa estava certo nos três (aceita Ctrl e Cmd); os testes foram consertados.

## Limitações conhecidas

- **Temas nas duas audiências mostra 12 de 33**, e não 11 como a tela de exemplo: o R17 vem ligado por padrão, e com ele BATCULT passa de 2% no Eduardo. Sem R17 o número é 11. O "i" do cartão explica.
- **Siglas de UF contam como Brasil** (MG, PR, SC…), menos na bandeira, que é sempre país. Nos dados reais, um comentário do Laje com "PR" é provavelmente Porto Rico e conta em Brasil.
- **A primeira abertura de um projeto da Etapa 2 é mais lenta** (2,5 a 2,9 s no disco USB), uma vez só: ela faz a cópia de segurança de antes, a atualização, a sugestão de atores, o esquema proposto e a cópia de abertura.
- **37 atores aparecem "sem classificação"**: pessoas sem país saíram da lista embutida (podiam ser pessoas sem vida pública). O pesquisador classifica na janela Atores.
- **Corrigir um ator e Ctrl+Z gravam no banco**: no disco lento, de 0,3 a 1,2 s até a janela mudar (a janela em si não trava).
- **Esquemas salvos ficam fora do histórico**: salvar, substituir e apagar não se desfazem com Ctrl+Z (substituir e apagar pedem confirmação; a "Proposta do especialista" apagada não volta). Aplicar e tirar um esquema, sim.
- **Aplicar pede o esquema salvo e o modo administrador**; o desfazer das edições do rascunho é o botão "Desfazer no rascunho" (Ctrl+Z continua sendo o desfazer do que foi gravado).
- **O modo agrupar ou fundir é de cada grupo**: não há uma chave para todos os grupos de uma vez.
- **Contas do Agrupar nos códigos originais**: a janela mostra os números do rascunho sem o esquema ativo; a simulação vale nas outras telas.
- As limitações da Etapa 2 continuam (troca de resposta de Verificar recusada quando há mudança manual, pilha de desfazer por sessão, backup manual protegido).

## Pendências

| ID | O quê | Quem decide |
|---|---|---|
| M1 | **Forma do merge na `main`.** O histórico do ramo `etapa-3` (só local, nunca empurrado) ainda tem, num commit antigo, as 37 entradas de pessoas sem país tiradas da sugestão de atores. Um merge com squash (um commit só, como o ramo `etapa-3-ci` do CI, de árvore igual) deixa esse histórico fora do GitHub | usuário |
| A13 | Conferir as respostas de R10-H4 e R13-H3 na planilha `conferencia-respostas.xlsx` (da Etapa 2); aprovadas, os botões de resposta em bloco ligam | pesquisador |
| V1 | Troca de resposta de um grupo com comentário revisado à mão: manter o bloqueio ou pular esses comentários (da Etapa 2) | pesquisador |
| S1 | Abrir o instalador num Mac real (o Rafael, MacBook M2 com macOS Sequoia 15.3.1) | pesquisador (acesso a um Mac) |
| E5/S2 | No Windows, o Controle Inteligente de Aplicativos pode barrar um instalador sem certificado | pesquisador |
| C1 | Edição de códigos só com o modo administrador (como está) ou também no modo comum | pesquisador |
| 8.4b | Ida e volta do xlsx pelo Google Planilhas, com o projeto fictício | pesquisador (conta Google e autorização) |

Os achados menores que ficaram para depois estão no fim de `docs/decisoes/revisao-etapa3.md` e seguem para o plano da Etapa 4. Ficam também para a Etapa 4 (fora desta etapa pelo plano): importar e exportar a tabela mestre e o QDPX, o Histórico completo, o Livro de códigos, as Configurações completas e a Ficha mostrando o grupo do esquema ativo.

As decisões tomadas durante a construção, com o custo de cada uma se estiver errada, estão em `docs/decisoes/revisao-etapa3.md`. Os contratos ficam na v1.8 (final da Etapa 3).
