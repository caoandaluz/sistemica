# Decisão: bibliotecas de planilha (Etapa 0, Tarefa 8)

26/11/2026. **xlsx: ExcelJS 4.4.0. ods: SheetJS Community Edition 0.20.3**, da CDN oficial (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, com integridade sha512 no `package-lock.json`).

## Motivos

- A planilha v1.4 tem estilos (Arial, cabeçalho, congelar painéis, filtro automático) e fórmulas `COUNTIFS`. O ExcelJS grava tudo isso; a edição comunitária do SheetJS não grava estilos.
- O ExcelJS não grava ods. O SheetJS grava, e só ele é usado para isso (exportação ods sem estilos, só valores e fórmulas).
- O pacote `xlsx` do registro npm parou na 0.18.5, com falhas conhecidas (CVE-2023-30533, CVE-2024-22363). A 0.20.3 da CDN oficial já tem as duas correções e não tem dependências.
- `npm audit`: o ExcelJS traz 2 avisos moderados (dependência `uuid` antiga, na função com buffer, que o ExcelJS não usa para dados de fora). Nenhum aviso alto, e o CI barra só a partir de alto.

## A conferir na Tarefa 8

Texto que começa com `=`, `@`, `+`, `-` sai como célula de texto idêntica; emoji, bandeira e quebra de linha sobrevivem; fórmulas com nome de aba acentuado; fluxo por partes para cerca de 250 mil células; ida e volta pelo Google Planilhas. Se algum desses falhar no ExcelJS, esta decisão é revista.
