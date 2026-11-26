# Extracheck 1.1 do desenho do Sistemica: achados do Fable (26/11/2026)

Revisor: Claude Fable 5.2, esforço alto. Handoff: `2026-11-26-extracheck-desenho-handoff.md`. Status: PENDENTE (9 achados de gravidade alta). Todos os achados foram tratados na seção 14 do desenho; esta lista resume o problema de cada um.

## Achados

| ID | Tipo | Gravidade | Problema (resumo) | Tratamento |
|---|---|---|---|---|
| A1 | integridade | alta | Banco WAL em pasta sincronizada (OneDrive, Google Drive, iCloud) pode corromper; `synchronous` não fixado | aceito (seção 14) |
| A2 | integridade | alta | Backup e pacote copiando o banco aberto | aceito |
| A3 | contradição | alta | Restaurar backup/ponto descarta eventos, contra "nada se apaga" | aceito |
| A4 | integridade | alta | Modelo não comporta os dados reais (código repetido, SEM, campos opcionais, citações com reticências, anotações, GUIDs) | aceito |
| A5 | testes | alta | Sem paridade com os números já entregues ao especialista | aceito |
| A6 | integridade | média | Estado e registro como duas fontes de verdade | aceito |
| A7 | integridade | média | Semântica do desfazer global incompleta | aceito |
| A8 | estabilidade | média | Duas instâncias abrindo a mesma pasta | aceito |
| A9 | estabilidade | média | Verificação ao abrir rígida em vídeo, ausente em corrupção e disco | aceito |
| A10 | integridade | média | Sem regra de migração de formato | aceito |
| A11 | integridade | alta | Importação de planilha sem linha de base | aceito |
| A12 | lacuna | média | Código acrescentado sem citação | aceito |
| A13 | lacuna | alta | O que "aprovar/recusar" faz em cada pergunta e ampliação | aceito; pendência do pesquisador |
| A14 | lacuna | média | Semântica de esquema aplicado (fundir) | aceito |
| S1 | segurança | alta | Mac sem assinatura: macOS 15 mudou o caminho; Apple Silicon exige assinatura ad hoc; fusíveis invalidam a assinatura | aceito |
| S2 | segurança | dúvida | Controle Inteligente de Aplicativos do Windows pode bloquear sem exceção | aceito; pendência do pesquisador |
| S3 | contradição | média | "Servidor local" × protocolo próprio | aceito: só protocolo |
| S4 | segurança | média | Validação de caminhos contradiz diálogos livres; modo admin só na interface | aceito |
| S5 | segurança | média | "Nenhum dado sai" não imposto (corretor ortográfico, CDNs) | aceito |
| S6 | segurança | média | Texto de comentário não tratado como não confiável | aceito |
| S7 | segurança | baixa | Arquivos malformados (zip, XML) | aceito |
| S8 | segurança | baixa | Lista de fusíveis incompleta | aceito |
| S9 | segurança | média | `.gitignore` não barra dados; regras de dependência | aceito |
| S10 | integridade | média | Proteção de fórmula altera dados no CSV; separador ";" no Excel pt-BR | aceito |
| E1 | estabilidade | média | SQLite síncrono no principal congela a janela; binários nativos sem Mac | aceito |
| E2 | estabilidade | média | Linha some ao editar com filtro ativo | aceito |
| E3 | estabilidade | baixa | Laço na sincronia; fonte da transcrição indefinida (2 momentos não casam) | aceito |
| E4 | estabilidade | média | Sem registro local de erros | aceito |
| E5 | estabilidade | dúvida | Sistemas mínimos dependem da versão do Electron | aceito; pendência do pesquisador |
| Q1 | integridade | dúvida | Posições do QDPX com emojis (UTF-16 × pontos de código) | aceito |
| Q2 | lacuna | média | Mapeamento do QDPX não especificado; teste foi pequeno | aceito |
| T1 | contradição | média | Playwright precisa do fusível de inspeção | aceito |
| T2 | testes | média | Testes não cobrem vários riscos | aceito |
| C1 | contradição | média | Modo admin desligado trava a revisão de códigos | pendência do pesquisador (mantido como ele pediu) |
| C2 | clareza | média | Nomes e botões confusos | aceito |
| C3 | clareza | média | Primeiro uso com zip de 300 MB | aceito ("Abrir pacote") |
| C4 | clareza | baixa | Acessibilidade só como tamanho de fonte | aceito |
| X1 | simplificação | média | Formatos não pedidos | parcial: mantidos xlsx (ida e volta), csv e ods (só exportar) por pedido do pesquisador |
| X2 | outro | alta | Incerteza (instaladores, Mac, módulo nativo) deixada para o fim | aceito: etapa 0 de provas |

## Organização da construção proposta pelo Fable

Regras gerais: contratos primeiro (esquema do banco, tipos de evento, catálogo IPC); cada agente paralelo numa árvore de trabalho git própria, com arquivos próprios; no máximo 3 ou 4 ao mesmo tempo; só o agente principal mexe em `package.json`, esquema, catálogo IPC, `main/`, `preload/` e configuração do instalador; subagentes recebem só o projeto fictício (exceto a preparação da origem); escalar de modelo só quando uma tarefa falhar duas vezes no portão automático (tipos, lint, testes). O Fable entra mais três vezes, com escopo fechado. Nenhuma tarefa justifica esforço max.

| Etapa/tarefa | Modelo | Esforço | Paralelo? | Revisão |
|---|---|---|---|---|
| 0.1 Plano e contratos | Opus 5.5 (principal) | high | não | Fable, high, uma rodada |
| 0.2 Casca Electron segura + CI com instaladores | Opus 5.5 | high | com 0.3–0.5 | Opus em contexto novo, medium; Mac real |
| 0.3 Preparação da pasta de projeto + paridade com dados reais | Sonnet 5.5 | high | sim | principal confere os números |
| 0.4 Projeto fictício | Haiku 5.5 | medium | sim | principal confere os casos |
| 0.5 Prova da biblioteca xlsx contra a v1.4 | Sonnet 5.5 | medium | sim | principal decide |
| 1.1 Camada de dados (esquema, migrações, eventos, lotes, reconstrução) | Opus 5.5 | xhigh | não | Opus em contexto novo, high; entra no Fable da 2.1 |
| 1.2 Casca da interface | Sonnet 5.5 | medium | com 1.1 | portão automático |
| 1.3a Tabela mestre (grade, filtros) | Sonnet 5.5 | medium | sim | Opus, medium |
| 1.3b Edição na célula, seleção, ações | Sonnet 5.5 | high | depois de 1.1 e 1.3a | Opus, medium + e2e |
| 1.4a Ficha (quadros e faixa) | Sonnet 5.5 | medium | sim | portão automático |
| 1.4b Vídeo e transcrição sincronizados; destaques | Sonnet 5.5 | high | sim | Opus, medium |
| 2.1 Desfazer, pontos, backup, restauração, travas, nuvem, checagem | Opus 5.5 | xhigh | não | **Fable, high** (código de 1.1 + 2.1) |
| 2.2 Revisão | Sonnet 5.5 | medium | sim | Opus, medium |
| 2.3 Verificar | Sonnet 5.5 | high | depois de 2.2 | Opus, medium |
| 2.4 Testes de falha e por propriedades | Sonnet 5.5 | high | sim | Opus, medium |
| 3.1 Consultas e contagens | Sonnet 5.5 | high | não | Opus, medium + paridade |
| 3.2 Painel e janelas simples | Sonnet 5.5 | medium | 3–4 agentes | principal olha capturas |
| 3.3 Agrupar: modelo (Opus, high) e interface (Sonnet, high) | Opus/Sonnet | high | interface depois | Opus, medium |
| 3.4 Textos dos "i" e mensagens | Sonnet 5.5 | medium | sim | pesquisador; Haiku low confere cobertura |
| 4.1 Exportar xlsx/csv | Sonnet 5.5 | high | sim | Opus, medium |
| 4.2 Importar (três vias) | Opus 5.5 | xhigh | não | Opus em contexto novo, high |
| 4.3 QDPX | Opus 5.5 | high | com 4.1 | principal |
| 4.4 Histórico, Livro, Configurações, admin | Sonnet 5.5 | medium | sim | Opus, medium |
| 5.1 Instaladores finais | Sonnet 5.5 | medium | sim | principal |
| 5.2 Guia | Sonnet 5.5 | medium | sim | pesquisador; máquinas reais |
| 5.3 Passada de segurança | Opus 5.5 | high | não | — |
| 5.4 Revisão final | **Fable 5.2** | high | não | escopo: main, preload, protocolo, fusíveis, CSP, instalador, importação, núcleo de dados |
| Contínuo: rodar testes, resumir falhas | Haiku 5.5 | low | sim | — |

## Rodada 3 (diff das correções da rodada 2)

Status do Fable: SATISFEITO, com condições sem nova rodada. B1–B21 todos tratados; ajustes aplicados em `contratos.md` v1.2 e no plano:

| ID | Gravidade | Problema | Tratamento |
|---|---|---|---|
| R3-1 | média | Regra do SEM só na camada literal criava estado que a origem não tem | SEM volta só quando não resta aplicação ativa em nenhuma camada (contrato 2.2) |
| R3-2 | média | Trocar resposta de Verificar sem regra; operações guardadas podiam sobrescrever edições | Inversos da resposta anterior no mesmo lote; operação só se o alvo está como na origem; `numerarAplicacoes` única (contrato 1.3) |
| R3-3 | média | Grupos 222 e 391 sem definição escrita | Regras de todos os grupos no contrato 1.3, conferidas nos dados reais (222 e 391 batem); parar e perguntar se não bater |
| R3-4 | média | Projeto fictício sem os casos das Tarefas 4b e 7b | Nova Tarefa 6b |
| R3-5 | baixa | Sobras: `Marca`, paridade da Tarefa 8, CI do Mac, prazo da trava, `regras_usadas`, nulo no hash | Corrigidas |
| R3-6 | baixa | Testes que não rodariam (MIME com hash, vídeo da fumaça, `lerCodigos` com xlsx) | Raiz injetável, clipe nos recursos ou `--fumaca-video`, ordem fixa no código |
