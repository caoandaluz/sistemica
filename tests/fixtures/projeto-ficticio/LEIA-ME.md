# Projeto fictício de teste

Todo o conteúdo desta pasta foi inventado para teste: comentários, autores (`ficticio_01` a `ficticio_50`), transcrições e códigos. Nenhum dado real da pesquisa aparece aqui.

## Arquivos

- `corpus_comentarios.csv`: 50 linhas de comentário (28 do vídeo L e 22 do vídeo E), com BOM e aspas no mesmo estilo do corpus real. Dois comentários excluídos (um "sem palavras", outro "cumprimento sem conteudo"). O arquivo tem 53 linhas físicas, por causa de dois comentários com quebra de linha dentro do campo `texto`.
- `mestre.jsonl`: 48 registros (um por comentário não excluído), no formato do mestre real. Os registros da camada especialista têm `texto` e `rodada` e não têm `momento_video` nem `duvida`.
- `mestre.csv`: um registro por linha do `mestre.jsonl` (48 linhas, mais o cabeçalho), no formato exato do real (mesma lógica de `consolidar.py`): UTF-8 com BOM, separador `;`, todos os campos entre aspas, 23 colunas (`video` a `n_correcoes`), listas separadas por `|`. `regras_usadas` = regras distintas das aplicações e `regra_posicao` (sem `atores_por_regra`), em ordem alfabética. `tempo_escrito_no_comentario` = tempos m:ss ou h:mm:ss escritos no texto que cabem na duração do vídeo (vazia aqui: nenhum comentário fictício escreve um tempo).
- `livro-de-codigos.md`: 34 códigos no formato do livro real: uma tabela por supercategoria (`### N. Supercategoria`), uma linha por código `ID — Nome | Definição | Inclui | Não inclui`. Todos os códigos usados no projeto estão aqui, mais `SEM` e os códigos raros `ATAQUE-ID`, `BEMMAL`, `PRESO`, `PUNIR` e `SEG`. Os ids são fictícios (não são os do livro real), então `lerCodigos` mantém a ordem do livro. No fim, a seção `## Regras de aplicação` tem uma tabela fictícia com as regras R1 a R3 (`| Rn | Título | Como aplicar |`), lida por `lerRegras` (`livro.regras`); `lerCodigos` a ignora.
- `divergencias-concordancia.json`: lista de 3 objetos `{video, id}` que apontam para comentários não excluídos (L C0005, E C0005 e L C0017). É a lista do grupo `divergencias`.
- `transcricoes/L.md` e `transcricoes/E.md`: transcrições fictícias no formato real, com marcas `⟦recuperado⟧`, uma linha com etiqueta `[inglês]` (em L) e a seção `## Conferência 1` no fim.
- `mapa-dos-videos.json`: mapa com a mesma forma do real, só com os campos de formato.
- Vídeo de prova: `tests/fixtures/midia/teste-20s.mp4` (gerado por `scripts/gerar-video-teste.mjs`).

Mapeamento: no CSV, `video` usa os ids do YouTube `eQu9JgSWQkQ` (L) e `uZIhM5ARXNs` (E); no `mestre.jsonl`, o campo `video` usa `L` ou `E`.

## Casos cobertos

Cada caso indica o comentário que o cobre (vídeo L ou E e id).

| Caso | Comentário |
|---|---|
| emoji simples | L C0001 (também E C0001) |
| bandeira | L C0002 (origem AR), E C0002 (origem BR) |
| emoji com tom de pele | L C0003, E C0003 |
| seletor de variação | L C0004 (`❤️`), E C0004 |
| texto começando com `=` | L C0005 |
| texto começando com `@` | L C0005.R01 |
| texto começando com `+` | L C0006, E C0006 |
| texto começando com `-` | L C0007, E C0007 |
| quebra de linha | L C0008, E C0008 |
| texto de 9.700 caracteres | L C0009 |
| HTML (`<img ... onerror>`) | L C0010 |
| `javascript:` | L C0011 |
| URL | L C0012, E C0012 |
| resposta com pai | L C0005.R01 (pai: L C0005); E C0005.R01 (pai: E C0005) |
| excluído "sem palavras" | L C0019 |
| excluído "cumprimento sem conteudo" | E C0019 |
| código "SEM" | L C0016 |
| mesmo código duas vezes (literal e R17) | L C0017 |
| citação com " ... " | L C0018, E C0018 |
| citação que aparece duas vezes no texto | L C0018 |
| 16 momentos num só comentário | L C0013 |
| momento que não casa com segmento | L C0014, E C0014 |
| registro sem `momento_video` nem `duvida` (camada especialista) | L C0004, L C0015, E C0004, E C0015 |
| `atores_por_regra` | L C0018, E C0017 |
| ironia a favor | L C0018 |
| ironia contra | L C0007, L C0015, E C0007, E C0015 |
| posição A | L C0001, E C0001 |
| posição I | L C0002, E C0002 |
| posição C | L C0014, E C0014 |
| `harmonizacao` preenchido | L C0001, L C0005, E C0001 |
| `extracheck` preenchido | L C0005, E C0005 |
| código com fonte "vídeo" (`trecho_video` literal na transcrição) | L C0006, E C0006 |
| momento casado com segmento | E C0009 |
| `trecho_video_posicao` preenchido | E C0003 |
| sem código e sem SEM (aplicações vazias) | L C0020 |
| só aplicações R17 (sem aplicação literal, sem SEM) | L C0021 |
| 13 códigos distintos num comentário | L C0022 |
| atores fora da ordem alfabética, com `atores_por_regra` R10-H4 | L C0023 |
| aplicação com `regra` R10-H4 e outra com `regra` R13-H3 | L C0024 |
| aplicação com fonte "vídeo" fora da R17 (`regra` R8) | L C0025 |
| `regra_posicao` R9 | E C0020 |
| código raro (`SEG`) | L C0026 |
| `possivel_acao_coordenada` = "sim" (no CSV) | L C0027 |
| `duvida` preenchida | L C0027 |
| texto com apóstrofo (`D'Ávila`) | E C0021 |
| citação com " ... " com as partes em ordem inversa à do texto | E C0021 |

## Grupos de Verificar esperados

Contagem de membros de cada grupo do contrato 1.3, calculada sobre o projeto inteiro (registros antigos e novos). Os membros são comentários (vídeo e id). Os números não são a paridade do contrato, que vale para os dados reais.

| Grupo | Regra | Membros | Ids |
|---|---|---|---|
| `duvidas` | `duvida` não vazia | 3 | L C0014, L C0027, E C0014 |
| `r10-h4` | aplicação com `regra` R10-H4, ou ator com `atores_por_regra` R10-H4 | 4 | L C0018, L C0023, L C0024, E C0017 |
| `r13-h3` | aplicação com `regra` R13-H3 | 1 | L C0024 |
| `divergencias` | comentários de `divergencias-concordancia.json` | 3 | L C0005, E C0005, L C0017 |
| `r17` | aplicação com `regra` R17 | 2 | L C0017, L C0021 |
| `video-r8-r9-r16` | aplicação com fonte "vídeo" e `regra` diferente de R17, ou `regra_posicao` R9 | 8 | L C0001, L C0003, L C0006, L C0025, E C0001, E C0003, E C0006, E C0020 |
| `ironia` | `ironia` não vazia | 5 | L C0007, L C0015, L C0018, E C0007, E C0015 |
| `contrario` | `posicao` C | 18 | L C0005, L C0005.R01, L C0006, L C0007, L C0014, L C0015, L C0022, L C0023, L C0024, L C0026, E C0004, E C0005.R01, E C0007, E C0009, E C0014, E C0015, E C0018, E C0021 |
| `raros` | código entre ATAQUE-ID, BEMMAL, PRESO, PUNIR e SEG | 1 | L C0026 |
| `seis-ou-mais` | 6 ou mais códigos distintos, sem SEM | 1 | L C0022 |
| `coordenada` | `possivel_acao_coordenada` = "sim" no corpus | 1 | L C0027 |

As perguntas `pergunta-1` a `pergunta-9` não têm grupo aqui, porque entram só depois da conferência do pesquisador.

## Totais para o teste de estatísticas

- Comentários (registros do `mestre.jsonl`, sem excluídos): 48 (antes 38).
- Linhas de comentário no CSV: 50 (48 não excluídos e 2 excluídos).

## Verificação

- Toda `citacao` de fonte "comentário" aparece literalmente no texto do comentário (trechos separados por " ... " aparecem cada um).
- Todo `trecho_video` de fonte "vídeo" aparece literalmente na transcrição.
- Os dois momentos que não casam (L C0014 e E C0014) são intencionais: caem numa pausa sem segmento e fora do fim do vídeo.
- Nenhum autor segue o padrão `autor_` seguido de quatro dígitos; todos são `ficticio_NN`.
