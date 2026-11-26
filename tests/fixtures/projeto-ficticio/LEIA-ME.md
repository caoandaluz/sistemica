# Projeto fictício de teste

Todo o conteúdo desta pasta foi inventado para teste: comentários, autores (`ficticio_01` a `ficticio_40`), transcrições e códigos. Nenhum dado real da pesquisa aparece aqui.

## Arquivos

- `corpus_comentarios.csv`: 40 linhas (20 por vídeo), com BOM e aspas no mesmo estilo do corpus real. Dois comentários excluídos (um "sem palavras", outro "cumprimento sem conteudo").
- `mestre.jsonl`: 38 registros (um por comentário não excluído), no formato do mestre real. Os registros da camada especialista têm `texto` e `rodada` e não têm `momento_video` nem `duvida`.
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

## Verificação

- Toda `citacao` de fonte "comentário" aparece literalmente no texto do comentário (trechos separados por " ... " aparecem cada um).
- Todo `trecho_video` de fonte "vídeo" aparece literalmente na transcrição.
- Os dois momentos que não casam (L C0014 e E C0014) são intencionais: caem numa pausa sem segmento e fora do fim do vídeo.
