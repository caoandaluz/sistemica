# Fixtures do QDPX

Tudo aqui é fictício: vem do projeto fictício de teste (`tests/fixtures/projeto-ficticio`), inventado para os testes. Nenhum dado da pesquisa entra nesta pasta. O teste `tests/unit/exportar/fixture-qdpx.test.ts` confere os arquivos.

## `ida-ficticio.qdpx` (Tarefa 8, Step 3, refeito depois da revisão)

O `.qdpx` que o Sistemica exporta (contrato 2.10) para o **projeto fictício do QDPX**, mais uma seleção sem codificação acrescentada à mão. Serve para a ida e volta pelo ATLAS.ti real (Step 5) e para os testes da importação (Tarefa 9).

### Como foi feito

```
node --import tsx --import ./tests/unit/main/importar-raw.mjs tests/apoio/fazer-qdpx.ts tests/fixtures/qdpx/ida-ficticio.qdpx
```

`tests/apoio/fazer-qdpx.ts` faz tudo, sempre igual (o arquivo sai byte a byte igual, na mesma máquina):

1. **Origem**: a do projeto fictício, com três textos trocados por textos inventados:
   - **Eduardo C0010** (`TEXTO_DIFICIL_QDPX`): emoji, família com ZWJ, bandeira, CRLF, CR sozinho e LF;
   - **Eduardo C0013** (`TEXTO_ESTRANHO_1`): começa com U+FEFF e termina com LF; tem acento decomposto (NFD), espaço duro (U+00A0), tabulação e espaço de largura zero (U+200B);
   - **Eduardo C0016** (`TEXTO_ESTRANHO_2`): começa e termina com espaços; tem separador de linha (U+2028), seletor de variação, tom de pele, três quebras seguidas (duas linhas em branco) e reticências no próprio texto.
2. **Projeto**: `idProjeto` fixo `ficticio-qdpx-0001` e data fixa (`2026-11-30T12:00:00.000Z`) no manifesto e na criação do banco.
3. **Um lote de teste** (autor "Pessoa de teste", relógio fixo), com 18 operações:
   - Eduardo C0010: `DECRETO` e `ACOMPANHAR` com a mesma citação, que vem depois do emoji, do ZWJ, da bandeira e das quebras;
   - Eduardo C0010: uma segunda aplicação de `CUSTO-TRANSPORTE`, com citação vazia;
   - Laje C0001 vai para "Confiável" e Eduardo C0002 para "Analisar" (para os conjuntos por estado);
   - Eduardo C0013 e C0016: uma codificação logo depois de cada caractere estranho (`CASOS_ESTRANHOS_QDPX`, nove);
   - Eduardo C0013 e C0016: quatro citações com reticências (`CASOS_RETICENCIAS_QDPX`): uma achada pelas partes, uma com as partes fora de ordem (documento inteiro), uma que casa exata com as reticências do próprio texto e uma em que a janela mais curta não começa na primeira ocorrência da primeira parte.
4. **O montador do programa** (`montarQdpx`) gera o `project.qde` e os textos.
5. **A seleção sem codificação** é acrescentada à mão, em Laje C0003, do ponto 0 ao 6, com o GUID da tabela de identidades para esse trecho. O exportador nunca gera seleção sem codificação: ela está aqui para ver o que o ATLAS.ti faz com uma.

A marca é a do último evento desse projeto (evento 19), com `"v": 1`. A Tarefa 9 refaz o mesmo projeto com `criarProjetoQdpx` e a marca confere.

### O que tem

- 48 documentos (os comentários elegíveis), com o texto em `sources/<GUID>.txt` (UTF-8 sem BOM, só LF). Não há entrada `.docx`.
- O `.txt` de Eduardo C0013 sai **sem** o U+FEFF do começo (seria lido como BOM); as posições contam do texto sem ele.
- 15 códigos-pai não codificáveis (14 supercategorias e "Temas do vídeo (R17)") e 35 códigos codificáveis (33 do livro, sem o `SEM`, e as variantes R17 de `CUSTO-OBRA` e `APOIO-OBRA`). Nenhum nome se repete.
- 79 seleções (uma sem codificação; 7 do documento inteiro) e 80 codificações. Das citações, 4 são achadas por partes, 5 não se acham (documento inteiro) e 4 são vazias.
- Um só usuário, "Sistemica". A marca vai na nota "Sistemica", na descrição do conjunto de códigos "Sistemica" e na `Description` do `Project`.
- Conjuntos de documentos por vídeo, posição e estado, o conjunto de códigos "Temas do vídeo (R17)" e o conjunto de códigos "Sistemica".

### Casos para a ida e volta

| Caso | Documento |
|---|---|
| Texto com emoji, ZWJ, bandeira, CRLF e CR sozinho (no `.txt`, só LF) | Eduardo C0010 |
| Duas codificações (`DECRETO` e `ACOMPANHAR`) na mesma seleção, num trecho depois do emoji e da bandeira | Eduardo C0010 |
| Duas aplicações do mesmo código no documento inteiro: a da origem, cuja citação não está mais no texto, e uma vazia. Sai uma só codificação, com o GUID da de menor id | Eduardo C0010 (`CUSTO-TRANSPORTE`) |
| Texto que começa com U+FEFF (codificação em "o primeiro alvo") e termina com LF | Eduardo C0013 |
| Acento decomposto, espaço duro, tabulação, U+200B, cada um seguido de uma codificação ("o segundo alvo" a "o quinto alvo") | Eduardo C0013 |
| Citação achada pelas partes, atravessando o acento decomposto | Eduardo C0013 (`MEMORIA-BARRIO`) |
| Citação com as partes fora de ordem: documento inteiro | Eduardo C0013 (`DUVIDA-DADOS`) |
| Citação por partes em que a janela mais curta ("e depois o quarto alvo") não começa na primeira ocorrência da primeira parte | Eduardo C0013 (`ELOGIO-DEBATE`) |
| Espaços no começo e no fim, U+2028, seletor de variação e tom de pele, linhas em branco, cada um seguido de uma codificação ("o sexto alvo" a "vem o nono alvo") | Eduardo C0016 |
| Reticências no próprio texto: a citação casa exata | Eduardo C0016 (`MEMORIA-BARRIO`) |
| Seleção sem codificação | Laje C0003 |
| Código literal e a variante R17 do mesmo código | Laje C0017 |
| Só aplicações R17 | Laje C0021 |
| Só `SEM` (documento sem seleção) | Laje C0016 |
| Sem nenhuma aplicação (documento sem seleção) | Laje C0020 |
| Citação de fonte "vídeo" vazia (documento inteiro) | Laje C0006, Eduardo C0006 |

### Se o montador mudar

O teste refaz o arquivo e compara o `project.qde` e os textos byte a byte. **Se ele falhar, não regere o fixture sem antes ler a regra de `VERSAO_MARCA_QDPX` (`src/exportar/qdpx.ts`)** (revisão da Tarefa 9): a importação refaz a ida com o plano do programa (`planejarQdpx`) no estado da marca, então uma mudança na saída do plano (a regra do trecho, as chaves, os GUIDs, o que entra no arquivo) muda o que as marcas antigas querem dizer. Uma mudança assim sobe o `v` da marca e, ou mantém o plano antigo para as marcas antigas, ou faz a importação recusá-las; só então o fixture é regerado (com o comando acima) e as voltas do ATLAS.ti (abaixo) são feitas de novo a partir dele.

## `volta-sem-mudanca.qdpx` e `volta-com-mudancas.qdpx` (a volta real do ATLAS.ti; ainda não existem)

O roteiro do Step 5 (`ROTEIRO.md` na pasta do teste com o Alexandre) produz dois arquivos a partir de `ida-ficticio.qdpx`:

- `volta-sem-mudanca.qdpx`: importado no ATLAS.ti e exportado de volta sem mexer (Parte 1);
- `volta-com-mudancas.qdpx`: as onze mudanças da Parte 3 (tirar ACOMPANHAR da citação dupla de Eduardo C0010, código novo "Teste reajuste" em "alguém pergunta pelo reajuste", tirar um código em Laje C0017, acrescentar um código existente, renomear um código e um código-pai, código novo dentro de um pai e outro na raiz, apagar um código inteiro, citação que atravessa uma quebra em Eduardo C0016 e outra até o fim de um documento, redimensionar uma citação, criar um memo).

Antes de entrarem aqui: tirar as entradas `.docx`, trocar o `name` de cada `User` do ATLAS.ti por "Pessoa de teste", **menos o "Sistemica"** (o usuário da ida, que fica como está: dois usuários com o mesmo nome colidiriam na chave `usuario` de `qdpx_guid`), e anotar o que foi feito nesta seção (com o `anotacoes.txt`: qual código foi renomeado, qual apagado etc.).

O gancho `tests/unit/main/importar-qdpx-real.test.ts` (Tarefa 9) pula enquanto cada arquivo não existe. Com eles: confere a limpeza (sem `.docx`; o usuário "Sistemica" da ida com esse nome e todo outro como "Pessoa de teste"), a volta sem mudança dá zero itens, zero erros e zero avisos, e a volta com mudanças dá cada item (ou aviso) do roteiro e nada mais; os pontos marcados "PREENCHER" no teste recebem os valores exatos das anotações. A lógica do gancho foi conferida uma vez com arquivos sintéticos no lugar dos reais (gerados por script e apagados).

## `volta-atlas-ficticio.qdpx` (Tarefa 8, Step 5, ainda não existe)

O que o ATLAS.ti 26.2 devolve depois de importar `ida-ficticio.qdpx` e fazer as mudanças do Step 5. Ao gravar o fixture:

- tirar as entradas `.docx`;
- trocar o `name` de cada `User` por "Pessoa de teste", menos o "Sistemica" da ida;
- anotar aqui o que foi feito no ATLAS.ti e o que foi mudado no arquivo.

O teste confere que todo `User` se chama "Pessoa de teste" (menos o "Sistemica" da ida), que não há `.docx` e que nenhum outro atributo traz nome de pessoa.
