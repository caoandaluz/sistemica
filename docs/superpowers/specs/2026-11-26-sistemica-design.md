# Sistemica: documento de desenho

26/11/2026. Reúne o que o pesquisador (Alexandre Ribeiro) aprovou nas conversas de 25 e 26/11/2026, com as telas de exemplo em `Pesquisa Rafa\app\telas-exemplo` (1-painel, 2-tabela-mestre, 3-ficha-do-comentario, 4-revisao, 5-bolhas, 6-planilha, 7-agrupar, 8-agrupar-selecao). Itens marcados "(escolha do Claude)" não foram pedidos explicitamente e podem ser revistos.

## 1. Para que serve e por quê

A pesquisa codificou 4.335 comentários de YouTube de dois vídeos (Agustín Laje, em espanhol, e Eduardo Bolsonaro, em português) para saber se as duas audiências convergem nos temas. A codificação foi feita por modelos de IA, harmonizada e revisada por amostragem. Falta a revisão do especialista, Rafael Alberico, e a exploração analítica dos resultados.

O Sistemica é o programa em que o Rafael vai:

1. explorar os resultados (painel, gráficos, tabelas);
2. revisar o que ficou inseguro na análise, sem precisar revisar tudo;
3. corrigir códigos, posições e estados, com histórico completo e desfazer;
4. reorganizar categorias (renomear, agrupar, fundir) sem perder os códigos originais;
5. exportar tudo para xlsx comum e para o ATLAS.ti.

**Usuário:** só o Rafael, num computador dele (Windows ou Mac). O Alexandre ajuda a desenvolver e não edita os dados depois da entrega. Não há uso simultâneo nem sincronização entre pessoas.

## 2. Metas, não metas e antimetas

**Metas**
- Programa instalável comum, com instalador para Windows e para Mac, funcionando sem internet.
- Nenhuma edição apaga informação: todo estado anterior pode ser recuperado (histórico, desfazer, backups).
- Rastreabilidade: cada código mostra a citação literal, a fonte, a regra e de que camada veio; cada mudança registra quem, quando, o antes e o depois.
- Vídeo e transcrição integrados: abrir um comentário mostra o vídeo e a transcrição no minuto exato a que ele se refere.
- Exportar a tabela mestre como xlsx comum, que abre no Excel e no Google Planilhas sem perder acentos, emojis e quebras de linha.

**Não metas (fora da versão 1)**
- Sincronização ou colaboração em tempo real.
- Atualização automática do programa.
- Codificação automática por IA dentro do programa.
- Nuvem, contas de usuário, login.
- Tradução de comentários (o projeto proíbe traduzir).

**Antimetas (o que faria o programa fracassar mesmo funcionando)**
- Perder ou corromper dados por queda de energia, fechamento abrupto ou importação errada.
- Alterar a base sem deixar rastro.
- Empurrar o revisor a revisar tudo, em vez de concentrar a revisão no que é duvidoso.
- Interface que precise de manual: toda parte importante tem um ícone "i" com explicação curta.
- Enviar qualquer dado para fora do computador.

## 3. Restrições

- Sistemas: Windows 10/11 (x64) e macOS 12 ou mais novo (Apple Silicon e Intel).
- Sem assinatura digital paga: o instalador mostra o aviso de editor desconhecido na primeira vez (Windows: "Mais informações" → "Executar assim mesmo"; Mac: botão direito → "Abrir"). Explicado no guia de instalação.
- Interface em português do Brasil. Os textos dos comentários e das transcrições aparecem sempre na língua original.
- Volume: 4.335 comentários elegíveis (4.590 no total), cerca de 7.400 códigos aplicados, dois vídeos de 27 e 47 minutos (cerca de 290 MB em 720p), duas transcrições com marcação de tempo.
- O pacote de dados entregue ao Rafael tem cerca de 300 MB (por causa dos vídeos) e é transferido fora do programa (Google Drive, pendrive).
- O código vai para um repositório privado no GitHub; os dados da pesquisa nunca entram no repositório.

## 4. Abordagens consideradas

| Abordagem | Vantagens | Desvantagens |
|---|---|---|
| **Electron + React + TypeScript (escolhida)** | Navegador embutido idêntico nos dois sistemas: o vídeo H.264, a sincronização com a transcrição e os gráficos se comportam igual no Windows e no Mac; ecossistema maduro para tabelas grandes, xlsx e testes de ponta a ponta; electron-builder gera os dois instaladores | Instalador maior (cerca de 100 MB) e mais memória |
| Tauri + React | Instalador pequeno | Usa o navegador do sistema (WebView2 no Windows, WebKit no Mac), que difere em vídeo e em detalhes de layout; menos maduro para testes de ponta a ponta |
| Aplicativo web instalável (PWA) | Sem instalador | O pesquisador pediu um programa instalável comum; acesso a arquivos grandes e locais é limitado e varia por navegador |

O pesquisador pediu "um software, com aplicativo de instalação, como um software comum", para Windows e Mac. A escolha do Electron é do Claude, pela uniformidade do vídeo e dos testes entre os dois sistemas.

## 5. Arquitetura

### 5.1 Processos

- **Processo principal (Node):** acesso a arquivos, banco de dados, backups, importação e exportação, servidor local de vídeo e transcrição. Só ele toca o disco.
- **Interface (renderizador, React):** sem acesso a Node. Fala com o principal só por um conjunto fechado de chamadas (IPC), cada uma com entrada validada (zod).
- **Ponte (preload):** expõe à interface apenas essas chamadas, com `contextIsolation` ligado.

### 5.2 Pasta de projeto

O Sistemica abre uma **pasta de projeto** escolhida pelo usuário ("Abrir projeto"). Ela contém:

```
Projeto Sistemica/
  projeto.sqlite          banco de trabalho (estado atual + registro de eventos)
  origem/                 dados de origem, somente leitura (corpus, camadas brutas da codificação, livro de códigos, mapa dos vídeos)
  midia/                  vídeos (mp4) e transcrições
  backups/                cópias automáticas do banco
  exportacoes/            o que o usuário exporta (padrão; pode escolher outro lugar)
  manifesto.json          versão do formato, impressões digitais (SHA-256) dos arquivos de origem
```

O programa verifica o manifesto ao abrir: se um arquivo de origem mudou ou falta, avisa e não abre em modo de escrita.

### 5.3 Modelo de dados (SQLite)

- **comentario:** vídeo, ID, tipo (comentário ou resposta), pai, autor anonimizado, data, curtidas, texto original, exclusão (motivo), marcação de possível ação coordenada, amostras.
- **codigo:** ID, nome, supercategoria, definição, exemplos, ativo.
- **aplicacao:** comentário, código, citação literal, fonte (comentário, vídeo, pai), regra, trecho do vídeo, camada (literal ou R17), origem (camada e arquivo de onde veio).
- **comentario_estado:** posição, ironia, atores, origem declarada, regra da posição, momentos do vídeo, dúvida, nota do codificador, estado de revisão (não revisado, analisar, não confiável, confiável, analisado), comentário rápido.
- **evento** (registro só de acréscimo): data e hora, autor, tipo (adicionar código, remover código, mudar posição, mudar estado, anotar, renomear categoria, aplicar esquema, importar…), alvo, valor antes, valor depois, motivo opcional, sessão. **Nada é editado sem gerar evento**; o estado atual é sempre o resultado de aplicar os eventos sobre a base de origem.
- **esquema_agrupamento:** nome, grupos, membros, modo (agrupar ou fundir), situação (rascunho ou aplicado).
- **grupo_verificar:** grupos de revisão pré-organizados (seção 7.5), com a regra que os define.

O banco roda em modo WAL, com cada ação do usuário numa transação. "Reconstruir a partir da origem" (no Histórico) recria o estado aplicando os eventos sobre os dados de origem; serve de prova de que nada se perdeu.

### 5.4 Desfazer, salvar e backups

- **Desfazer e refazer:** 40 passos por sessão, em qualquer tela (botões no topo e Ctrl+Z / Ctrl+Y). Desfazer gera um evento compensatório; o registro nunca encolhe.
- **Salvamento automático:** cada ação é gravada na hora (transação). O indicador "Salvo às hh:mm" fica no topo.
- **Botão salvar:** cria um **ponto de salvamento com nome** (por exemplo, "revisei as perguntas 1 a 3"), que pode ser restaurado depois.
- **Botão atualizar:** relê o banco e recalcula painéis e contagens.
- **Backups automáticos:** ao abrir o projeto, a cada 30 minutos de uso com mudanças, antes de qualquer importação e antes de aplicar um esquema de agrupamento. Mantém os últimos 20 e um por dia dos últimos 30 dias (escolha do Claude). Restaurar um backup é uma ação do Histórico, que antes faz um backup do estado atual.

### 5.5 Vídeo e transcrição

- Os vídeos são servidos à interface por um protocolo local próprio (`sistemica://midia/...`) com suporte a busca por posição (requisições por faixa), sem expor o sistema de arquivos.
- Ao abrir um comentário com momento do vídeo, o vídeo carrega parado no início do trecho; se houver vários momentos, aparecem como botões de pular.
- **Sincronização nos dois sentidos:** quando o vídeo avança ou volta, a transcrição rola até a fala do instante e a destaca; clicar numa fala da transcrição leva o vídeo àquele instante.
- O áudio só toca quando o usuário aperta o play.

### 5.6 Segurança

- `contextIsolation` ligado, `nodeIntegration` desligado, `sandbox` ligado na interface, política de conteúdo (CSP) restrita, nenhuma página remota carregada, navegação para fora bloqueada, abertura de links externos só no navegador do sistema e com confirmação.
- Fusíveis do Electron (fuses) endurecidos: sem `RunAsNode`, sem argumentos de inspeção.
- Todo caminho de arquivo recebido da interface é validado contra a pasta do projeto.
- Exportações para planilha protegem contra injeção de fórmula (texto que começa com `=`, `+`, `-`, `@` é gravado como texto).
- Importações são validadas antes de tocar no banco (estrutura, IDs existentes, códigos conhecidos) e mostram a lista do que vai mudar para confirmação.
- Nenhum dado sai do computador: sem telemetria, sem relatórios de erro enviados.

## 6. Layout geral

- **Coluna lateral esquerda (ícones):** atalhos para janelas de visualização (seção 8) e, embaixo, Configurações.
- **Abas no topo:** Painel, Tabela mestre, Ficha do comentário, Revisão, Tabelas e gráficos, Importar e exportar, Histórico, Livro de códigos.
- **À direita no topo:** indicador de salvamento, desfazer, refazer, atualizar, salvar (ponto com nome), nome de quem está usando.
- **Ícones "i" de informação** em todas as partes importantes, inclusive em cada gráfico do painel: explicação curta do que é e de como usar.
- **Botão voltar** em todas as janelas e em cada passo de navegação.
- **Seleção múltipla** (Ctrl/Shift + clique e caixas de marcar) em listas, tabelas e categorias, com barra de ações para os selecionados.

## 7. Telas

### 7.1 Painel (tela 1-painel)

Visão geral da análise: números-chave (comentários analisados, % com tema, temas presentes nas duas audiências, comentários com momento do vídeo, andamento da revisão); supercategorias e categorias mais frequentes comparando Laje e Eduardo; posição em relação ao vídeo; estado da revisão; atores mais citados; e o quadro **"Verificar"** (antes "Para o especialista"), com os grupos da seção 7.5. Cada quadro tem "i".

### 7.2 Tabela mestre (tela 6-planilha)

A tabela inteira, como uma planilha do Excel:
- filtro por coluna (funil no cabeçalho: classificar, limpar filtro, procurar, lista de valores com contagem e caixas de marcar);
- filtros combinados (e/ou) mostrados como etiquetas; filtros salvos;
- localizar em toda a tabela; localizar e substituir (só em comentário rápido e anotações; códigos se mudam pela edição de códigos) (escolha do Claude);
- classificar, escolher colunas, congelar colunas;
- edição na célula: códigos (lista para marcar, com "Abrir na ficha"), posição, estado, comentário rápido; Enter confirma, Esc cancela, Ctrl+Z desfaz;
- seleção múltipla e "Ações nos selecionados" (mudar estado, adicionar ou remover código, anotar);
- em cada linha, olho (detalhes rápidos) e ficha completa;
- **exportar como xlsx comum**: a tabela inteira ou a vista filtrada, no formato da seção 9.
Precisa rolar com fluidez os 4.335 comentários (tabela virtualizada).

### 7.3 Ficha do comentário (tela 3-ficha-do-comentario)

Quatro quadros e uma faixa:
- **em cima à esquerda, Comentário:** texto original com as citações dos códigos destacadas, comentário-pai nas respostas, autor anonimizado, data, curtidas;
- **embaixo à esquerda, Anotações:** notas de quem usa (com nome e data), nota e dúvida do codificador, estado;
- **em cima à direita, Vídeo:** parado no minuto exato, botões dos momentos, controles;
- **embaixo à direita, Transcrição:** rolada e destacada no trecho, sincronizada com o vídeo nos dois sentidos;
- **faixa de largura inteira embaixo, Categorias:** cada código com fonte e regra; temas do vídeo (R17) separados; posição, ironia, atores, origem; estados de revisão; botões desfazer, refazer, atualizar, editar, histórico da ficha, ver no livro de códigos, salvar; anterior e próximo da fila.

### 7.4 Revisão (tela 4-revisao)

Estatísticas úteis para revisar e a lista dos comentários a revisar (filtrável por grupo). Cada linha tem **Revisar** (janela rápida: o texto com as citações, os códigos como etiquetas removíveis, adicionar código, posição, estado, comentário da revisão, "Salvar e próximo", "Abrir ficha completa") e **Ficha completa**. O programa **não sugere revisar tudo**: a lista padrão contém só os grupos da seção 7.5.

### 7.5 Verificar: grupos pré-organizados

Cada grupo abre uma janela só com os comentários dele, onde se corrige linha a linha (como na Tabela mestre) ou se entra na ficha. Comentários já revisados aparecem marcados. Grupos (números de 26/11/2026):

| Grupo | Comentários |
|---|---|
| As 9 perguntas de regra ao especialista, uma janela por pergunta | até 230 |
| Dúvidas registradas pelos codificadores | 472 |
| Apelidos da lista ampliada (R10-H4), separados por apelido, com aprovar ou recusar em bloco | 24 |
| Integridade eleitoral pela regra ampliada (R13-H3), com aprovar ou recusar em bloco | 47 |
| Divergências entre os dois codificadores na amostra de concordância | 73 |
| Temas trazidos do vídeo (R17) | 216 |
| Outros códigos apoiados no vídeo (R8, R9, R16) | 222 |
| Ironia registrada | 128 |
| Posição contrária | 159 |
| Códigos raros com concordância mais baixa | 391 |
| Comentários com 6 ou mais códigos | 118 |
| Possível ação coordenada | 147 |

Recusar uma ampliação em bloco gera um evento por comentário afetado (desfazível em conjunto).

### 7.6 Tabelas e gráficos

Análises densas: tabelas cruzadas (código × vídeo, código × posição, supercategoria × vídeo), coocorrência de códigos, atores por país, origem declarada, com e sem a camada R17, contagem por comentário. Cada tabela e gráfico com "i" e exportação (xlsx, csv, png).

### 7.7 Importar e exportar

- **Exportar:** tabela mestre em xlsx (seção 9), csv (UTF-8 com BOM) e ods; QDPX para o ATLAS.ti; pacote de projeto (zip da pasta, sem os vídeos, opcional com eles).
- **Importar:** xlsx/csv/ods no formato exportado (com correspondência por vídeo + ID); QDPX vindo do ATLAS.ti (testado em 24/11/2026: preserva GUIDs, renomeações, posições parciais e autoria). Antes de importar: backup automático, validação e tela de diferenças (o que muda, comentário por comentário) com confirmação.

### 7.8 Histórico

Linha do tempo de eventos com filtro (por pessoa, tipo, comentário, data), pontos de salvamento com nome, backups, restaurar, "reconstruir a partir da origem" e exportação do registro de eventos.

### 7.9 Livro de códigos

Consulta das definições, inclusões, exclusões, exemplos e regras (R1 a R20, H1 a H9). Para cada código: quantos comentários tem e exemplos, com clique para abrir a lista. **Renomear categoria** (vale para todos os comentários e gera evento).

### 7.10 Configurações

- Nome de quem usa (perguntado na primeira abertura; vai em cada evento).
- **Modo administrador** (escolha do Claude sobre o que fica de cada lado):
  - desligado: mudar estado, posição e ironia; anotar e comentário rápido; aprovar ou recusar perguntas e ampliações da seção 7.5;
  - ligado: além disso, adicionar e remover códigos, renomear categorias, aplicar esquemas de agrupamento, importar.
- Frequência de backup, pasta de exportação, tamanho da fonte, tema claro/escuro.

## 8. Janelas da coluna lateral

Cada ícone abre uma janela de visualização, com "i", voltar e seleção que leva às listas de comentários:

1. **Bolhas** (tela 5-bolhas): supercategorias contendo categorias, tamanho = nº de comentários; clicar numa supercategoria entra nela; chave para ver só as categorias, sem supercategorias; filtro Laje, Eduardo ou os dois; clicar numa categoria abre a lista simplificada de comentários, cada um com olho (detalhes) e caminho para a edição.
2. **Agrupar** (telas 7-agrupar e 8-agrupar-selecao): ver seção 8.1.
3. **L × E:** barras espelhadas de cada categoria nas duas audiências.
4. **Vídeo:** linha do tempo de cada vídeo com a quantidade de comentários que se referem a cada minuto; clicar num minuto abre os comentários e o vídeo ali.
5. **Juntos:** coocorrência de categorias no mesmo comentário (rede ou matriz).
6. **Atores:** pessoas, partidos e governos agrupados por país, com os temas ligados.
7. **Origem:** países declarados pelos comentaristas, por vídeo.
8. **Posição:** alinhado, contrário e indeterminado em cada categoria, com ironia.
9. **Datas:** quando os comentários foram postados.

### 8.1 Agrupar categorias

- Lista das categorias à esquerda (arrastar para um grupo; seleção múltipla com Ctrl/Shift; as que já estão no esquema ficam apagadas).
- Grupos no centro, cada um com nome editável, nº de comentários **sem contar duas vezes** (união), peso no Laje e no Eduardo, nº de comentários com mais de uma categoria do grupo; "Novo grupo" para arrastar.
- Barra de seleção múltipla: criar grupo, adicionar a um grupo, fundir, ver comentários, limpar seleção.
- **Modos:** agrupar (nova supercategoria, mantém as categorias) ou fundir (várias viram uma).
- **Impacto** à direita: nº de comentários, peso de cada categoria, aviso quando uma domina o grupo, concentração por audiência, antes e depois no painel.
- **Sugestões inteligentes:** pares de categorias que mais aparecem juntas (coocorrência, com o % do menor), com "Ver" e "Criar grupo".
- **Esquemas** com nome (por exemplo, "proposta do especialista": Alinhamento transnacional da direita, Nacionalismo, Valores e pautas morais, Conspiração); comparar esquemas; simular no painel antes de aplicar; aplicar como nova versão (gera evento, backup antes, desfazível). Os códigos originais nunca se perdem: o agrupamento é uma camada.

## 9. Formato do xlsx exportado

Igual ao entregue ao especialista em 26/11/2026 (`contexto rafael\Analise dos comentarios - Laje e Eduardo - v1.4.xlsx`): abas Leia primeiro, Comentários (um por linha, com colunas 0/1 por código), Códigos (uma linha por código aplicado, com citação, fonte, regra, trecho do vídeo e camada), Contagens (fórmulas sobre Comentários), Livro de códigos, Excluídos. Fonte Arial, cabeçalho fixo, filtro automático. Acrescenta: estado de revisão, comentário rápido e anotações. A vista filtrada exporta só as linhas visíveis.

## 10. Pacote de entrega ao Rafael

1. Instalador do Sistemica (Windows .exe ou Mac .dmg).
2. Pasta de projeto pronta (gerada por um script a partir de `Pesquisa Rafa\analise\corpus`, das transcrições e dos vídeos), em zip.
3. Guia curto de instalação e de primeiro uso (incluindo o aviso de editor desconhecido).

## 11. Qualidade e testes

- **Testes de unidade (Vitest):** camada de dados, registro de eventos, desfazer, reconstrução a partir da origem, contagens (união sem duplicar), filtros, agrupamento, validação de importação, exportação xlsx/csv/ods (ida e volta sem perda: acentos, emojis, quebras de linha, textos que começam com "="), QDPX (ida e volta).
- **Testes de ponta a ponta (Playwright para Electron):** abrir projeto, editar na Tabela mestre, desfazer, ficha com vídeo e transcrição sincronizados, revisão rápida, exportar e reimportar, backup e restauração, fechar no meio de uma ação e reabrir sem perda.
- **Dados de teste:** um projeto de teste com comentários fictícios e um vídeo curto gerado, sem dados reais da pesquisa no repositório.
- **Desempenho:** tabela com 4.335 linhas rolando sem travar; abrir uma ficha em menos de 1 s; busca no vídeo em menos de 0,5 s.
- **Integração contínua (GitHub Actions):** testes e instaladores para Windows e Mac a cada versão marcada.
- **Revisão do Fable:** sobre este desenho e o plano, antes de construir; e sobre o código pronto, antes da entrega.

## 12. Etapas de construção

1. Base: projeto Electron seguro, pasta de projeto, importação dos dados atuais, banco e registro de eventos, Tabela mestre, Ficha com vídeo e transcrição.
2. Revisão, Verificar, desfazer em 40 passos, pontos de salvamento, backups.
3. Painel, gráficos com "i", coluna lateral (bolhas, agrupar e os demais).
4. Importar e exportar (xlsx, csv, ods, QDPX), Histórico completo, Livro de códigos, Configurações e modo administrador.
5. Instaladores Windows e Mac, guia, pacote de entrega, revisão final do Fable.

Cada etapa termina com algo que o pesquisador consegue abrir e testar.

## 13. Deixado para quem constrói

- Bibliotecas exatas de tabela virtualizada, gráficos e arrastar e soltar.
- Detalhes visuais finos (as telas de exemplo são a referência de layout e de tom).
- Esquema exato das tabelas e índices do SQLite.
- Mensagens de erro e textos dos "i" (curtos, em português, sem jargão).
