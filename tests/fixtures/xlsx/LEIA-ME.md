# Fixtures da importação da planilha (Tarefa 7)

Planilhas do **projeto fictício** (nenhum dado da pesquisa), para conferir que a importação (contrato 2.9) não acusa
mudança falsa depois que um programa de verdade abre e salva a planilha exportada (Review Focus 1, [C3]). O teste é
`tests/unit/main/importar-fixtures.test.ts`; cada fixture que falta é pulado.

O projeto fictício é montado sempre igual (id `ficticio-xlsx-tarefa7`, datas e relógio fixos, os textos difíceis de
`tests/apoio/textos-dificeis.ts` nos campos importáveis, uma anotação de duas linhas em Laje C0003 e a Posição de Laje
C0004 em "alinhado"). Por isso a marca da planilha (`_sistemica` e Leia primeiro) confere com ele a cada rodada.

## Arquivos

| Arquivo | Como foi feito | O teste espera |
|---|---|---|
| `exportado.xlsx` | Exportado pelo Sistemica (`SISTEMICA_GERAR_FIXTURE_XLSX=1 npx vitest run tests/unit/main/importar-fixtures.test.ts`) | zero itens, zero avisos, zero erros |
| `excel-sem-mudanca.xlsx` | (a) `exportado.xlsx` aberto e salvo como xlsx, sem mudança, pelo Excel deste computador | zero itens e zero erros |
| `excel-tres-mudancas.xlsx` | (b) o mesmo, com as três mudanças abaixo, salvo pelo Excel | exatamente os três itens |
| `libreoffice-sem-mudanca.xlsx` | (c) `exportado.xlsx` convertido para xlsx pelo LibreOffice (F1 = A) | zero itens e zero erros |
| `google-sem-mudanca.xlsx` | (d) `exportado.xlsx` aberto no Google Planilhas e baixado como xlsx (F2) | zero itens e zero erros |

Os avisos de (a), (c) e (d) vão para a saída do teste (só as frases e as contagens): uma coluna só conferida que o
programa transformou (por exemplo, `Data` virando data) aparece ali como aviso, sem item.

**Se algum fixture der item ou erro a mais, corrige-se o normalizador (e o contrato 2.9), nunca o teste.**

## As três mudanças de (b)

1. Aba **Comentários**, linha de `Laje` / `C0004`, coluna **Posição**: `contrário` (era `alinhado`).
2. Aba **Códigos**, linha cujo **ID da aplicação** é `3` (Laje C0003, `APOIO-OBRA`), coluna **Retirar**: `x`.
3. Aba **Códigos**, uma linha nova no fim: **Vídeo** `Laje`, **ID** `C0001`, **Código** `APOIO-OBRA`, **Citação
   literal** `trecho novo de teste` (as outras células vazias).

## Como refazer

Quando o projeto fictício ou a exportação mudarem, o teste "exportado.xlsx confere com o projeto" falha (a marca não
confere): grave `exportado.xlsx` de novo com o comando da tabela e refaça (a) a (d) a partir dele.

### (a) e (b): Excel, por automação COM (PowerShell)

```powershell
$pasta = (Resolve-Path tests\fixtures\xlsx).Path
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false
# (a) sem mudança
$wb = $xl.Workbooks.Open("$pasta\exportado.xlsx")
$wb.SaveAs("$pasta\excel-sem-mudanca.xlsx", 51)   # 51 = xlOpenXMLWorkbook
$wb.Close($false)
# (b) as três mudanças
$wb = $xl.Workbooks.Open("$pasta\exportado.xlsx")
function Coluna($ws, $cab) { $c = $ws.Rows(1).Find($cab, [Type]::Missing, -4163, 1); $c.Column }   # xlValues, xlWhole
$com = $wb.Worksheets.Item('Comentários')
$pos = Coluna $com 'Posição'
for ($i = 2; $i -le $com.UsedRange.Rows.Count; $i++) {
  if ($com.Cells($i, 1).Value2 -eq 'Laje' -and $com.Cells($i, 2).Value2 -eq 'C0004') { $com.Cells($i, $pos).Value2 = 'contrário' }
}
$cod = $wb.Worksheets.Item('Códigos')
$apl = Coluna $cod 'ID da aplicação'; $ret = Coluna $cod 'Retirar'
$n = $cod.UsedRange.Rows.Count
for ($i = 2; $i -le $n; $i++) { if ($cod.Cells($i, $apl).Value2 -eq 3) { $cod.Cells($i, $ret).Value2 = 'x' } }
$novo = $n + 1
$cod.Cells($novo, (Coluna $cod 'Vídeo')).Value2 = 'Laje'
$cod.Cells($novo, (Coluna $cod 'ID')).Value2 = 'C0001'
$cod.Cells($novo, (Coluna $cod 'Código')).Value2 = 'APOIO-OBRA'
$cod.Cells($novo, (Coluna $cod 'Citação literal')).Value2 = 'trecho novo de teste'
$wb.SaveAs("$pasta\excel-tres-mudancas.xlsx", 51)
$wb.Close($false); $xl.Quit()
```

Se o Excel deste computador não estiver ativado, fazer à mão (abrir, mudar, Salvar como → Pasta de Trabalho do Excel)
e registrar aqui.

### (c) LibreOffice

```powershell
& "C:\Program Files\LibreOffice\program\soffice.exe" --headless --convert-to 'xlsx:Calc MS Excel 2007 XML' --outdir $env:TEMP\lo-xlsx tests\fixtures\xlsx\exportado.xlsx
Copy-Item $env:TEMP\lo-xlsx\exportado.xlsx tests\fixtures\xlsx\libreoffice-sem-mudanca.xlsx
```

### (d) Google Planilhas

Enviar `exportado.xlsx` ao Google Drive, abrir com o Google Planilhas (converte), Arquivo → Fazer download → Microsoft
Excel (.xlsx), salvar como `google-sem-mudanca.xlsx`.

## Registro

| Fixture | Programa e versão | Data | Quem |
|---|---|---|---|
| `exportado.xlsx` | Sistemica 0.4.0 (Tarefa 7) | 01/12/2026 | Tarefa 7 |
| (a) `excel-sem-mudanca.xlsx` e (b) `excel-tres-mudancas.xlsx` | Microsoft Excel 16.0, por automação COM (comandos acima) | 01/12/2026 | Step 5 (principal) |
| (c) `libreoffice-sem-mudanca.xlsx` | LibreOffice 26.8.3.1, `soffice --headless --convert-to` | 01/12/2026 | Step 5 (principal) |
| (d) `google-sem-mudanca.xlsx` | Google Planilhas: enviado ao Drive com conversão, baixado como xlsx e o arquivo do Drive mandado para a lixeira | 01/12/2026 | Step 5 (principal) |

Resultado em 01/12/2026: (a), (c) e (d) com zero itens, zero erros e zero avisos; (b) com exatamente os três itens e um aviso (a linha nova tem uma citação que não está no texto do comentário, aceita). Projeto real copiado (Step 4): exportar 2,1 s, analisar 2,1 s, zero itens, erros e avisos.

## Step 5b: edições comuns no Excel (01/12/2026, principal)

Feitas no Excel 16.0 por automação COM, a partir de `exportado.xlsx`:

| Arquivo | Edição | O teste espera |
|---|---|---|
| `excel-ordenado-coluna-movida.xlsx` | Comentários ordenados pela Posição (decrescente) e a coluna Comentário rápido movida para o começo | zero itens e zero erros |
| `excel-alt-enter-e-link.xlsx` | Laje C0003: Anotações + quebra de linha + "nova nota pelo Excel"; Laje C0005: Comentário rápido "ver https://exemplo.org/x" com hiperlink | `anotacao.criar` e `comentario_rapido.mudar`, zero erros |
| `excel-mesclado.xlsx` | Comentário rápido das linhas 2 a 4 mesclado | zero itens, zero erros e o aviso das mesclas |

Resultado: os três como esperado.
