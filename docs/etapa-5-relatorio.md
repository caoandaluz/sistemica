# Relatório da Etapa 5 (Sistemica 1.0.0: versão final, guia e pacote de entrega)

02/12/2026. A Etapa 5 fecha o programa. A versão passa a 1.0.0, o contrato chega à v1.10 e a revisão final do Fable sobre as Etapas 4 e 5 foi feita e corrigida. As respostas em bloco do Verificar ligaram nos dois grupos conferidos pelo pesquisador. Os instaladores saem do CI, com um guia de instalação e primeiro uso em PDF e HTML, o zip do projeto e as somas SHA-256, numa pasta pronta para o Drive. O banco continua na versão 2, e o trabalho feito na 0.3.0 e na 0.4.0 continua lá.

> **Mac ainda não provado em máquina real** (pendência S1), como nas etapas anteriores. Os dois instaladores de Mac são gerados e testados nos runners do GitHub (fumaça, assinatura ad hoc, fusíveis e os 136 testes de ponta a ponta); a prova num Mac de verdade vem com a lista da primeira abertura.

> **Nada foi enviado.** A pasta, o texto do e-mail e a junção na `main` esperam o "sim" do Alexandre.

## Como testar

1. Abrir `Sistemica 1.0.0` (pasta de entrega em `D:\sistemica-tmp\entrega-1.0.0`) e ler o `Guia do Sistemica 1.0.0.pdf`, que leva da escolha do arquivo ao primeiro uso.
2. Quem já usa o Sistemica no Mac só troca o programa (`Sistemica-1.0.0-Mac.dmg`, em "Mac com chip Apple"); o projeto e o trabalho feito continuam, sem atualização do banco. Quem instala pela primeira vez baixa o programa do seu computador e o `.zip` do projeto.
3. Primeira abertura. No Mac, o aviso de bloqueio pede "Ajustes do Sistema", "Privacidade e Segurança", "Abrir Mesmo Assim". No Windows, o SmartScreen pede "Mais informações" e "Executar assim mesmo".
4. Preencher a lista da primeira abertura, no fim do guia (a versão para o Alexandre, com o que cada resposta errada significa, está em `docs/roteiro-primeira-abertura-mac.md`).
5. Se algo der errado, **Exportar diagnóstico** (Configurações, parte Ajuda, ou o rodapé da tela de início, que funciona sem projeto aberto) gera um zip só com números e o registro de erros.

## O que mudou

- **Versão 1.0.0** em todo o programa e na fumaça do instalador (`OK 1.0.0`).
- **Contrato v1.10.** `diagnostico.exportar` entra (E4) e `link.abrirExterno` sai, porque nenhuma tela abre link; o S5 continua valendo, com `window.open` negado e nenhuma navegação externa. A v1.10 não muda o banco (`user_version` continua 2).
- **Diagnóstico** (Tarefa 1). O zip leva `diagnostico.json` (versões, sistema, memória, contagens, cadeia de eventos, `quick_check`, backups, espaço livre e, sem projeto aberto, a última abertura que falhou), os `erros.log` do projeto e o `restauracoes.log` com o autor trocado por `-`. Nunca leva texto de comentário, caminho de arquivo, nome do usuário nem nome de código. O Opus achou duas falhas (cópia temporária esquecida quando a leitura falha e nada do projeto que não abre), corrigidas.
- **Menu próprio e sem DevTools** (Fable I1). O Electron padrão sairia com Recarregar e Ferramentas do desenvolvedor, e um ⌘R no meio do trabalho recarregaria a tela sem a descarga ao fechar. Agora o Windows não tem menu, o Mac tem um menu em português (Sobre, Editar, Visualizar, Janela) sem Recarregar nem DevTools, e a versão empacotada nasce com `devTools: false`. A fumaça do instalador confere o menu e que o DevTools não abre.
- **Thread presa** (Fable I2, correção mínima). Um pacote montado de propósito podia prender a thread de trabalho numa chamada nativa do SQLite, travando a fila e a saída. Agora, depois de um `terminate()`, a fila espera 1 s pela saída da thread e segue; ao sair do programa, com thread ainda presa, o processo termina à força.
- **Auditoria das bibliotecas empacotadas** (Fable I4). O `npm audit --omit=dev` não auditava nada, porque o `package.json` só tem `devDependencies`. Um script novo percorre o `package-lock.json` e barra alerta alto que alcance uma das dez bibliotecas que vão dentro do programa, e dá código 2 quando o formato do relatório do npm muda.
- **QDPX no Windows do CI.** A parada do processo principal ao exportar o QDPX (até 2,4 s) vinha de 4.336 compressões do yazl disparadas de uma vez. Agora é uma por vez, com o arquivo igual byte a byte; no CI, 37 a 63 ms.
- **Agrupar.** A corrida de foco do primeiro teste da rodada foi corrigida no próprio teste e em `Agrupar.tsx` e `BarraEsquema.tsx` (50 de 50 aqui).
- **A13.** As respostas em bloco ligaram em **r10-h4** e **r13-h3**, os dois grupos que estavam na planilha de conferência, depois do "aprovado" do Alexandre e do pesquisador (todos os grupos). Os hashes casam com as respostas do pacote real. Nos outros nove grupos, os botões continuam desligados, com "Aguardando conferência do pesquisador".
- **Q-ATLAS.** A ida e volta pelo ATLAS.ti 26.2 foi feita em 01/12 com o projeto fictício; 12 das 13 mudanças do roteiro voltaram exatas, e o único defeito (a retirada de uma codificação com a supercategoria fora do arquivo) foi corrigido na Etapa 4.

## O guia e a entrega

O guia tem 17 páginas (o plano previa de 8 a 10; ficou assim porque cada passo do Mac e do Windows leva sua imagem) e diz 1.0.0 no título e no texto, sem nenhuma outra versão. As 14 telas vêm de um ponta a ponta com o pacote fictício, nunca de dados da pesquisa. Os passos do Mac e do Windows são ilustrações HTML. O texto cobre "Já usa", "Primeira vez" no Mac e no Windows, o primeiro uso, as telas principais, os limites e o que fazer quando algo dá errado, e termina com a lista da primeira abertura (18 itens, entre eles o pedido de acesso à pasta Documentos e o das Chaves). A revisão do Opus (1 Crítico, 9 Importantes, 15 Menores) foi corrigida, menos o tamanho do PDF.

A pasta `Sistemica 1.0.0` tem `LEIA-ME.txt`, o guia em PDF e HTML, `Mac com chip Apple (M1, M2, M3, M4)`, `Mac com Intel`, `Windows`, `Projeto da pesquisa` e `SHA256SUMS.txt`.

## Decisões do Alexandre

| # | Decisão | Onde |
|---|---|---|
| P1 | A planilha A13 foi conferida antes da build final: todos os grupos aprovados (02/12) | A13 |
| P2 | Decisões de harmonização H1 a H9 aprovadas como estão (02/12) | texto embutido |
| P3 | A ida e volta real do ATLAS.ti foi feita em 01/12 | Q-ATLAS |
| P4 | Sem o instalador "com projeto" do Windows; o Windows recebe o `.exe` comum e o zip | entrega |
| P5 | Um commit só na `main`, "Versão 1.0.0", com a etiqueta `v1.0.0` (ainda não feito) | Tarefa 6 |
| P6 | Subir a pasta e mandar o e-mail só com o "sim" explícito | Tarefa 6 |
| R1 | Revisão final da Etapa 4 por dois Opus em paralelo; o Fable faz uma revisão única, das Etapas 4 e 5; as correções do Fable são reconferidas por Opus de esforço médio | revisões |
| R2 | `cross-spawn` 7.1.2 aprovado | Etapa 4 |
| R3 | O `npm audit` barra só o que vai dentro do programa; o alerta do `tar` 7 do `electron-builder` só tem correção no 8 e fica informativo | CI |
| R4 | Pacote hostil que trava a thread (Fable I2) tem correção mínima na 1.0.0; a conferência do banco trazido num processo isolado fica para a 1.0.1 | Fable |
| R5 | O limite de atraso do laço no Windows do CI fica como está, e o job se repete até passar | CI |
| R6 | O repositório `caoandaluz/sistemica` virou **público** em 02/12, porque a cobrança do Actions bloqueou o CI. A varredura do histórico não achou dados, segredos nem e-mail particular; ficam visíveis o primeiro nome Rafael, o desenho da pesquisa, o nome e o e-mail dos créditos e caminhos de pastas | pendência abaixo |

## As revisões e o que se corrigiu

| Revisão | Veredito | O que se corrigiu |
|---|---|---|
| Opus, Etapa 4 (dois revisores, processo principal e tela) | pronto com correções | "Marcar todos os sem conflito" marcava itens que vieram desmarcados; `backup.exportar` copiava no principal sem destino escolhido nem `.parcial`; o flush do `VACUUM INTO` e o fim síncrono do backup, causa provável da parada do laço no Windows |
| Opus, Tarefa 1 (diagnóstico) | aprovado com correções | cópia temporária esquecida, nada do projeto que não abre, gancho na seção 4.1, títulos do `etapa4-real`, dois testes a mais |
| Opus, Tarefa 3 (guia) | aprovado com correções | remissão aos passos errados (Crítico), a Ficha pela Tabela, o Windows que instala sem abrir, "Sistemica 2", a migração, a lista da primeira abertura, "já instalado", o que baixar do Drive, "Aguardando conferência", o tempo da primeira abertura |
| Fable, Etapas 4 e 5 | pronto com correções; nenhum Crítico, nenhum caminho de uso normal que perca ou corrompa dado, nenhum texto de comentário em log, diagnóstico ou nome de arquivo, nenhum canal fora da tabela 4.2 | I1 menu e DevTools, I2 thread presa (mínima), I3 pedidos do macOS (no guia e no roteiro; código na 1.0.1 se a lista mostrar o problema), I4 auditoria |
| Opus (esforço médio), reconferência das correções do Fable | aprovado com correções | a auditoria dava verde com o relatório do npm num formato que mudou; agora confere o formato e cruza a contagem do `metadata` |

## Resultados

| Prova | Resultado |
|---|---|
| Testes de unidade | 2.062 passaram, 63 pulados (os que exigem os dados reais), 154 arquivos |
| Testes de ponta a ponta | 136 passaram, 9 pulados, em 18,5 min (a rodada coincidiu com um processo pesado alheio ao programa; a Etapa 4 levou 8 min) |
| Paridade com os dados reais | 64 de 65; falha só o teto de 50 ms de "aplicarLote de 1 operação" no disco USB `D:` (534,9 ms; ambiente, como nas Etapas 2 a 4). Os hashes de r10-h4 e r13-h3 casam com o pacote real, e os outros nove grupos ficam não conferidos |
| Projeto real | o SHA-256 do `projeto.sqlite` real (`9bc0b2d0…766126`) é igual no início, no meio e no fim; o programa nunca rodou sobre `%LOCALAPPDATA%\Sistemica` |
| Ponta a ponta com os dados reais | `etapa2-real`, `ficha-real`, `video-real`, `tabela-real`, `etapa3-real` (telas, recortes e a migração de uma cópia v1) e `etapa4-real` passaram com a build 1.0.0. A 0.3.0 abre pela 1.0.0 em 1,2 a 1,9 s, sem migração (banco v2, 3 lotes, 472 eventos); exportar e reimportar dão 0 itens, 0 erros, 0 avisos |
| Medidas na máquina quieta | xlsx 2,8 s, csv 1,4 s, ods 2,1 s (32,7 MiB), QDPX 1,5 s, pacote 0,8 s (2,3 MiB); analisar o xlsx 4,3 s; reconstruir 2,1 s, igual; Histórico 167 ms; Livro 200 ms; abrir o pacote exportado 4,1 s; atraso do laço fora da cópia, 6 a 14 ms |
| Ruído da máquina | um processo Python alheio ocupou cerca de 6 núcleos durante parte da verificação e fez falhar, em rodadas diferentes, limites de tempo (atraso do laço, Histórico, Agrupar, quadros da Tabela), sem nenhuma falha de conteúdo. Passou tudo depois que ele terminou; os números acima são os dessa rodada quieta |
| CI | Árvore final `78e608bd` (com o A13). Rodada **46932504851**: verificação, Windows e Mac Apple Silicon verdes (136 testes de ponta a ponta em cada, fumaça `OK 1.0.0 … isolado menu`, assinatura ad hoc nos Macs); o Mac Intel caiu num teste que mata o processo de propósito (erro do próprio Playwright) e a nova tentativa ficou presa na queda do GitHub. Rodada **46949865001**, mesma árvore: verificação, Windows e Mac Intel verdes (136 testes, `OK 1.0.0 … darwin-x64 … isolado menu`, assinatura ad hoc, fusíveis); o Mac Apple Silicon não ganhou máquina do GitHub ("capacity constraints"). Os instaladores entregues: Mac Apple Silicon e Windows da 46932504851, Mac Intel da 46949865001, todos da mesma árvore. |

### Instaladores

Os arquivos da entrega são cópias dos artefatos do CI, renomeadas; o conteúdo é o mesmo, e o SHA-256 vale para os dois nomes.

| Arquivo da entrega (nome no CI) | Tamanho | SHA-256 |
|---|---|---|
| `Sistemica-1.0.0-Mac.dmg` (`Sistemica-1.0.0-mac-arm64.dmg`) | 114,5 MiB (120.029.178 bytes) | `1e0588088539059d4d513d935c324539d3e8b3e38fa0272c61078cf55e8d0d6c` |
| `Sistemica-1.0.0-Windows.exe` (`Sistemica-1.0.0-win-x64.exe`) | 110,0 MiB (115.338.618 bytes) | `b32d0e081a453aad2a3a864d84d1aad3aeca48868f30449ce149511df813c893` |
| `Sistemica-1.0.0-Mac-Intel.dmg` (`Sistemica-1.0.0-mac-x64.dmg`) | 121,4 MiB (127.317.462 bytes) | `e520a4304224e99ed66736d63bc6faaa7fe228c1ac0e54fd305a0516e8454995` |

O zip do projeto é o de 26/11 (`Sistemica-projeto-Laje-e-Eduardo.zip`, 277,0 MiB, 290.454.533 bytes, SHA-256 `b18ba7ac87f53b4c197b50dfece0a20bc6c0097e3cd2afa0619f89e0a32ab602`), o mesmo com que a Tarefa 17 da Etapa 4 provou a 0.4.0.

## Limitações conhecidas

As que valem para o Rafael, tiradas deste relatório, de `docs/decisoes/revisao-etapa5.md` e do relatório da Etapa 4.

- **A primeira abertura depois de atualizar demora alguns segundos a mais**, uma vez só, por causa do backup e da migração. A tela fica parada, sem aviso (o guia avisa). Um projeto da 0.3.0 ou da 0.4.0 abre na 1.0.0 sem migração.
- **Respostas em bloco do Verificar só nos dois grupos conferidos** (r10-h4 e r13-h3). Nos outros nove os botões ficam desligados, com "Aguardando conferência do pesquisador". Ligar mais grupos exige um instalador 1.0.1, porque os hashes ficam dentro do programa.
- **O Mac pode fazer dois pedidos na primeira abertura** (Fable I3). Um é o acesso às pastas Documentos ou Downloads, na primeira exportação ou importação; se o Rafael negar, o macOS guarda a recusa e a mensagem do programa não diz onde liberar (o guia diz, em Ajustes do Sistema, Privacidade e Segurança, Arquivos e Pastas). O outro é a senha para "Sistemica Safe Storage", que dá no mesmo permitir ou negar. Só um Mac real confirma.
- **Não volte para uma versão mais antiga depois de importar um QDPX.** A 0.3.0 abre o banco, mas desfazer ou reconstruir com um evento `qdpx.guid` falha nela.
- **No mesmo computador, o zip do projeto não restaura nada**: o programa avisa "já instalado". Restaurar é por Histórico, Salvamentos.
- **ATLAS.ti**: das 592 aplicações cuja citação não está inteira no texto (todas com "…"), 586 se resolvem pelas partes; o especialista verá no ATLAS.ti um trecho maior que a citação em 149 delas, 4 caem no documento inteiro e 2 ficam fora do texto.
- **Volta do xlsx**: um número digitado numa célula de texto volta transformado ("10%" vira "0.1"); a comparação não normaliza NFC; ordenar uma coluna sozinha vira muitas mudanças marcadas. Tudo aparece na tela de diferenças e um Ctrl+Z (no Mac, ⌘ Command+Z) desfaz.
- **Fuso horário das anotações**: exportada num fuso e importada noutro, uma anotação feita perto da meia-noite pode virar aviso em vez de ser reconhecida; nada se perde.
- **O ods sai sem compressão** (32,7 MiB, contra 1,8 MiB do xlsx).
- **Fechar com um trabalho longo leva cerca de 10 s**; com um backup ou uma gravação lenta, até uns 13 s.
- **Pacote hostil** (Fable I2). A correção é mínima. No Windows, com a thread presa segurando o banco trazido aberto, a recusa do pacote aparece como erro de disco (`EBUSY`) e o mesmo pacote só reabre depois de reiniciar o programa; no Mac a recusa aparece normalmente. A thread presa ocupa um núcleo até a saída. Os pacotes que o Rafael abre vêm do Alexandre ou dele mesmo.
- **Mac, detalhes**: Ctrl+setas na Matriz (⌘ não serve, porque Ctrl+setas é do Mission Control); a trava usa o `hostname`, que muda com a rede; o programa sai com o ícone padrão do Electron; o menu do Mac não tem "Fechar janela" (⌘W); "Documentos\Sistemica" aparece com barra invertida em Configurações; o instalador de chip Apple só rodou no macOS do runner, nunca no 15.
- **A recusa de um manifesto inválido no pacote** mostra a frase do zod em inglês e as chaves do arquivo.
- **O Histórico mostra os nomes atuais dos códigos**, mesmo num evento anterior a uma renomeação.
- **A reconstrução mostra até 50 diferenças**; a substituição troca o banco inteiro mesmo assim.
- **Telas e testes**: o cartão "Importação aplicada" continua na tela depois do Ctrl+Z; depois de Confirmar no diálogo de resposta de grupo o foco cai no corpo da página; "As 1 mudança escolhida"; alguns ponta a ponta provam menos do que dizem.
- **CI no Windows.** O runner do GitHub (2 núcleos) ainda deixa o principal de 100 a 500 ms sem tique em trabalhos pesados, num teste diferente a cada rodada; o limite foi mantido (R5). O medidor do teste (`__sistemicaAtrasoLaco`) pode não ver uma parada lida logo depois de acontecer; trocar por um vigia próprio fica para a 1.0.1.
- As limitações das Etapas 2 e 3 continuam (pilha de desfazer por sessão, backup manual protegido, siglas de UF contam como Brasil, esquemas salvos fora do histórico).

## Pendências

| ID | O quê | Quem |
|---|---|---|
| S1 | Abrir o instalador num Mac real (MacBook Air M2 do Rafael, macOS 15.3.1). Fecha com a lista da primeira abertura | pesquisador |
| E5/S2 | No Windows, o Controle Inteligente de Aplicativos pode barrar um instalador sem certificado. Fecha com a lista da primeira abertura | pesquisador |
| Repositório público | Decidir se o `caoandaluz/sistemica` fica público (02/12), com o que a varredura achou visível | Alexandre |
| Entrega | O "sim" para subir a pasta no Drive, mandar o e-mail e juntar na `main` com a etiqueta `v1.0.0` (P5 = B) | Alexandre |
| 1.0.1 | Conferir o banco trazido num processo isolado (I2); copiar o arquivo importado no principal e dizer onde liberar a pasta no Mac (I3); vigia próprio do atraso do laço; ligar os grupos de resposta em bloco que faltarem | a decidir |

Os Menores das revisões estão em `docs/decisoes/revisao-etapa4.md` e `docs/decisoes/revisao-etapa5.md`. As decisões tomadas durante a construção, com o custo de cada uma, estão nos mesmos arquivos.

**A v1.10 é a versão final do programa 1.0.0 (02/12/2026).** A linha correspondente no fim de `docs/contratos.md` entra com o commit da versão.
