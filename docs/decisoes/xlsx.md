# Decisão: bibliotecas de planilha (Etapa 0, Tarefa 8)

26/11/2026. **xlsx: ExcelJS 4.4.0. ods: SheetJS Community Edition 0.20.3**, da CDN oficial (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, com integridade sha512 no `package-lock.json`).

## Motivos

- A planilha v1.4 tem estilos (Arial, cabeçalho, congelar painéis, filtro automático) e fórmulas `COUNTIFS`. O ExcelJS grava tudo isso; a edição comunitária do SheetJS não grava estilos.
- O ExcelJS não grava ods. O SheetJS grava, e só ele é usado para isso (exportação ods sem estilos, só valores e fórmulas).
- O pacote `xlsx` do registro npm parou na 0.18.5, com falhas conhecidas (CVE-2023-30533, CVE-2024-22363). A 0.20.3 da CDN oficial já tem as duas correções e não tem dependências.
- `npm audit`: o ExcelJS traz 2 avisos moderados (dependência `uuid` antiga, na função com buffer, que o ExcelJS não usa para dados de fora). Nenhum aviso alto, e o CI barra só a partir de alto.

## A conferir na Tarefa 8

Texto que começa com `=`, `@`, `+`, `-` sai como célula de texto idêntica; emoji, bandeira e quebra de linha sobrevivem; fórmulas com nome de aba acentuado; fluxo por partes para cerca de 250 mil células; ida e volta pelo Google Planilhas. Se algum desses falhar no ExcelJS, esta decisão é revista.

## Conferido na Tarefa 8 (26/11/2026)

Medido com o banco real (4.335 comentários, 7.937 aplicações, 60 colunas em Comentários, cerca de 260 mil células) e com o projeto fictício. Leitor dos testes: SheetJS (independente do gravador); estilos conferidos também com openpyxl.

- **Texto que começa com `=`, `@`, `+`, `-`**: sai como célula de texto, conteúdo idêntico, sem apóstrofo (o ExcelJS só trata como fórmula um objeto `{ formula }`, nunca uma cadeia). Confirmado nos testes unitários (`=SOMA(A1)`, `@...`, `+55...`, `-1...` com quebra de linha e emoji) e na paridade célula a célula com a v1.4 (valor e tipo). Gravado com `useSharedStrings: true` (célula `t="s"`, a forma canônica; com `false` o ExcelJS grava `t="str"`, que é de resultado de fórmula).
- **Emoji, bandeira, emoji composto e quebra de linha**: sobrevivem no xlsx e no ods (testes unitários e paridade com os 4.335 comentários reais).
- **Fórmulas com nome de aba acentuado**: `COUNTIF`/`COUNTIFS` sobre `Comentários!$A$2:$A$4336` saem iguais às da v1.4 (168 fórmulas, comparadas uma a uma), com o resultado já calculado guardado (a v1.4 não guarda). O resultado guardado foi conferido contra uma recontagem feita sobre a aba Comentários gerada. Limitação: o modo de fluxo do ExcelJS fixa `calcProperties` vazio, então não dá para gravar `fullCalcOnLoad`; como o resultado vai gravado e o arquivo não traz `calcId` de recálculo forçado, o Excel recalcula ao abrir como faria com qualquer arquivo de outra origem. Não pôde ser conferido no Excel desta máquina (não há Excel nem LibreOffice instalados).
- **Estilos**: Arial 10, cabeçalho em negrito com fundo `E8E6DF`, congelar cabeçalho (duas linhas em Contagens), filtro automático cobrindo a tabela inteira (agora `A1:BH4336`), formato `0,0%`, notas de rodapé em itálico 9. Conferido com openpyxl contra a v1.4. Diferença pequena: o ExcelJS omite a largura 9 (a largura padrão dele), então as colunas de 9 ficam com a largura padrão do Excel (8,43).
- **Fluxo por partes (`stream.xlsx.WorkbookWriter`)**: funciona com estilos, congelar, filtro, aba oculta e fórmulas. Banco real: 8 a 15 s para o xlsx (1,1 s é leitura do banco; o resto é o ExcelJS), 1,8 MiB, memória do processo de teste em cerca de 360 MiB. Cabe na regra de rodar fora da janela (E1).
- **ods (SheetJS)**: grava as mesmas abas, com texto idêntico ao do xlsx (comparado célula a célula no banco real), em 6 a 8 s e 32 MiB. Duas limitações do gravador: (1) não oculta abas, então `_sistemica` sai visível no ods; (2) a conversão de fórmula para ODF não sabe referência a outra aba (grava `Comentários![.$A$2:...]`, inválido). Por isso, no ods, Contagens vai só com os números (iguais aos do xlsx); a "Leia primeiro" continua dizendo que são fórmulas, o que no ods não vale.
- **csv**: tabela mestre (aba Comentários), UTF-8 com BOM, fim de linha CRLF, separador `;` ou `,`, aspas dobradas e quebra de linha dentro de aspas. Segue a S10: texto que começa com `=`, `+`, `-`, `@`, tabulação ou retorno recebe um apóstrofo na frente (só no csv, que não é importado de volta); `protegerFormulas: false` grava o texto cru. 1 s.
- **Ida e volta pelo Google Planilhas (Passo 4b)**: PENDENTE. Precisa da conta Google de Alexandre e de autorização para subir o arquivo fictício: exportar o projeto fictício, subir, editar uma célula, baixar como xlsx e ver se a aba oculta `_sistemica` e as células que começam com "=" e "@" voltaram intactas.

Nenhum ponto exigiu rever a decisão (ExcelJS para xlsx, SheetJS para ods).

## Etapa 4, Tarefa 3 (30/11/2026): a tabela mestre fora da janela

- Os três gravadores (`gerarXlsx`, `gerarCsv`, `gerarOds`) devolvem bytes; rodam na thread do trabalho `exportar-planilha`, sobre a cópia instantânea, e o principal grava o arquivo pelo `.parcial` (contrato 2.8 e 4, v1.9). O xlsx continua em fluxo (`WorkbookWriter`), agora para a memória.
- O ods não leva mais a `_sistemica` (o contrato 2.8 a põe só no xlsx; o SheetJS não oculta abas). A marca de reserva fica na Leia primeiro.
- **Quebras de linha no xlsx e no ods**: CRLF e CR sozinho são gravados como LF. O ExcelJS escreve o CR cru no XML, e um CR cru não sobrevive à leitura (o SheetJS o apaga: `a\rb` voltava `ab`; um leitor XML conforme o troca por LF). A regra única de normalização da importação (contrato 2.9) trata CR e CRLF como LF, então gravar LF não cria diferença na volta. O csv fica byte a byte.
- Limitação do ExcelJS registrada para a importação (Tarefa 7): o `xmlEncode` dele **apaga** os caracteres de controle de U+0000 a U+001F, exceto tabulação, LF e CR (e U+007F). Um comentário rápido ou anotação com um desses caracteres volta sem ele.
