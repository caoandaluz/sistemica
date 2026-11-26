# Relatório da Etapa 0 (provas)

26/11/2026. A Etapa 0 tirou do caminho o que tinha mais incerteza antes das telas: instaladores nos três alvos, vídeo com busca pelo esquema próprio, banco com as garantias de durabilidade, pasta de projeto com paridade exata com os dados reais e exportação igual à planilha v1.4. Tudo passou. Ficam abertas as pendências do fim deste documento, quase todas decisões do pesquisador.

> **Mac ainda não provado em máquina real.** Os dois dmg (Apple Silicon e Intel) passam na fumaça nos runners do GitHub, com assinatura ad hoc válida, mas ninguém abriu o app num Mac de verdade. Continua como pendência de saída da Etapa 0 (desenho, seção 14, S1).

## Decisões

| Tema | Decisão | Registro |
|---|---|---|
| Motor SQLite | `node:sqlite` do Electron 45.5.0 (Node 24.22.3, SQLite 3.54.1), sem módulo nativo | `docs/decisoes/sqlite.md` |
| Planilhas | ExcelJS 4.4.0 para xlsx; SheetJS 0.20.3 (CDN oficial) só para ods | `docs/decisoes/xlsx.md` |
| Assinatura | ad hoc no Mac (`identity: '-'`); Windows sem certificado | `docs/decisoes/instaladores.md` |
| Runners | `windows-latest`; `macos-latest` (arm64, macOS 26); `macos-15-intel` (x64 nativo) | idem |
| Gatilhos do CI | push em `main`: verificar e Windows; disparo manual e etiqueta `v*`: também os dois Macs | idem |
| Contratos | `docs/contratos.md` v1.2, depois de três rodadas do extracheck do Fable | `docs/superpowers/specs/2026-11-26-extracheck-desenho-achados.md` |

## O que foi construído

- **Casca segura:** sandbox, isolamento de contexto, CSP fixa, toda requisição fora de `sistemica:` cancelada, nomes de host que não resolvem, permissões negadas, navegação e janelas novas bloqueadas, instância única, canal IPC que confere remetente, quadro e origem.
- **Vídeo por faixa:** respostas 206 montadas à mão a partir do arquivo, 416 para faixa inválida, 404 fora do registro, fluxos fechados ao cancelar.
- **Banco:** pragmas de durabilidade, transação com ponto de salvamento, cópia instantânea por `VACUUM INTO ?`, backup conferido por `integrity_check` e SHA-256.
- **Pasta de projeto:** leitura do corpus, do mestre, das transcrições, dos momentos, do livro de códigos e dos grupos de Verificar; manifesto validado pelo esquema do contrato.
- **Banco v1 criado da origem:** esquema copiado do contrato (um teste confere que os dois continuam iguais), evento 1 com hash, criação atômica no disco.
- **Exportação:** xlsx, ods e csv a partir do banco.

## Resultados

- **Testes de unidade:** 192 passam (35 de paridade pulados sem os dados reais).
- **Paridade com os dados reais (local):** 35 de 35. Números conferidos, lidos do banco quando cabe:
  - 4.590 comentários no corpus, 255 excluídos, 4.335 elegíveis (L 2.227, E 2.108);
  - 7.937 aplicações, 7.916 pares distintos, fontes 7.425 / 492 / 20, 387 na camada R17, 559 SEM;
  - 216 comentários com R17, 472 com dúvida, 735 com momento, 1.066 momentos (2 sem segmento: E C2067 e E C2174), 118 com seis ou mais códigos;
  - citações de comentário: 6.281 exatas, 585 por partes, 559 vazias; segmentos L 184 e E 941;
  - grupos de Verificar: dúvidas 472, r10-h4 24, r13-h3 47, divergências 73, r17 216, vídeo-r8-r9-r16 222, ironia 128, contrário 159, raros 391, seis-ou-mais 118, coordenada 147;
  - exportação xlsx igual à v1.4 célula a célula (valor e tipo) em Comentários, Códigos, Livro de códigos e Excluídos, e as 168 fórmulas de Contagens.
- **Ponta a ponta (Playwright):** casca sem rede, vídeo de prova com busca, banco no app. Com o vídeo real de 47 min, 20 buscas espalhadas, a mais lenta em 218 ms, nenhum fluxo aberto no fim.
- **CI** (execução `45845180836`, todos os jobs verdes):
  - Windows: fumaça no binário desempacotado e no instalado; fusíveis comparados com o esperado; asar adulterado e depuração remota recusados; instalar, desinstalar, reinstalar e instalar por cima sem perder os projetos.
  - Mac arm64 e x64: assinatura `valid on disk` (`Signature=adhoc`), fusíveis comparados, fumaça com a arquitetura conferida.
  - Artefatos (7 dias): https://github.com/caoandaluz/sistemica/actions/runs/45845180836
- **Revisões:** a casca passou por uma revisão em contexto novo (Opus). 12 achados corrigidos, 1 aceito como contrato, 1 recusado com evidência (`docs/decisoes/revisao-casca-etapa0.md`).

## Limitações conhecidas

- No ods, a aba `_sistemica` fica visível (o SheetJS não oculta abas) e Contagens vai com números fixos. A "Leia primeiro" do ods diz isso.
- O xlsx guarda o resultado das fórmulas, mas o modo de fluxo do ExcelJS não permite marcar o recálculo forçado ao abrir.
- O ExcelJS omite a largura 9: essas colunas ficam com a largura padrão do Excel (8,43).
- Não há Excel nem LibreOffice nesta máquina; os arquivos foram conferidos por leitores independentes (SheetJS e openpyxl), não abertos nos programas.

## Pendências

| ID | O quê | Quem decide |
|---|---|---|
| S1 | Abrir o dmg num Mac real (Apple Silicon e, se houver, Intel) | pesquisador (acesso a um Mac) |
| E5/S2 | Sistema e máquina do Rafael; no Windows, o Controle Inteligente de Aplicativos pode barrar um instalador sem certificado | pesquisador |
| C1 | Edição de códigos só com o modo administrador ligado (como pedido) ou também no modo comum, por comentário | pesquisador |
| A13 | Conferir as operações de "sim" e "não" de cada pergunta e ampliação; as 9 perguntas de regra só entram no pacote depois disso | pesquisador |
| 8.4b | Ida e volta do xlsx pelo Google Planilhas, com o projeto fictício | pesquisador (conta Google e autorização) |

A próxima etapa (Etapa 1: camada de dados, casca da interface, Tabela mestre e Ficha) começa por um plano próprio, como esta começou.
