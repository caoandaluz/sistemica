# Handoff extracheck 1.1: desenho do Sistemica

## Objetivo e uso final
Revisar, antes de qualquer código, o documento de desenho de um aplicativo de computador (Electron, Windows e Mac) que um especialista em ciências sociais vai usar sozinho, offline, para revisar e analisar a codificação temática de 4.335 comentários de YouTube. O pesquisador pediu explicitamente: cobrir todas as questões de **segurança, estabilidade e qualidade**, e propor **como organizar a construção com agentes, modelos e níveis de esforço**, para não usar modelos caros em etapas simples.

## Mapa de risco (conferir integralmente)
1. **Integridade dos dados:** registro de eventos só de acréscimo, desfazer de 40 passos por evento compensatório, salvamento automático (SQLite WAL), pontos de salvamento, backups e restauração, reconstrução a partir da origem, importação com validação e tela de diferenças. Procure cenários de perda ou corrupção: queda de energia no meio de uma transação, pasta de projeto em nuvem sincronizada (Google Drive/OneDrive) mexendo nos arquivos do SQLite, disco cheio, dois processos abrindo a mesma pasta, desfazer depois de importar, restaurar backup depois de eventos, mudança de versão do formato.
2. **Segurança do Electron:** seção 5.6. Faltou algo (por exemplo, protocolo próprio de mídia, IPC, CSP, abertura de arquivos, xlsx/QDPX maliciosos, dependências nativas como better-sqlite3, empacotamento sem assinatura)?
3. **Estabilidade e desempenho:** tabela virtualizada de 4.335 linhas com edição na célula, vídeo de 47 min com busca por faixa, sincronização vídeo ↔ transcrição, gráficos (bolhas com d3-hierarchy), memória.
4. **Exportação e importação:** xlsx comum sem perda (acentos, emojis, quebras de linha, injeção de fórmula), csv, ods, QDPX (ATLAS.ti).
5. **Distribuição:** electron-builder, instaladores sem assinatura (Windows NSIS; Mac dmg para Apple Silicon e Intel, gerado no GitHub Actions), sem atualização automática.
6. **Organização da construção:** ver critério 9 abaixo.

Por amostra: textos das telas, seção de Verificar, coluna lateral.

## Decisões já tomadas pelo pesquisador (não reabrir sem motivo forte)
- Programa instalável comum, Windows e Mac, offline; um único usuário (o especialista); sem sincronização.
- Telas aprovadas por imagem (`C:\Users\alexa\Desktop\Pesquisa Rafa\app\telas-exemplo\*.png`, oito imagens): Painel, Tabela mestre estilo Excel com edição na célula e filtros por coluna, Ficha com 4 quadros (comentário, anotações, vídeo em cima à direita, transcrição embaixo à direita) e faixa de categorias, Revisão com janela rápida, Verificar com grupos pré-organizados, coluna lateral com bolhas e ferramenta de agrupar categorias com seleção múltipla.
- Ícones "i" em todas as partes importantes, inclusive gráficos.
- Desfazer de 40 passos, salvamento automático, botões salvar e atualizar, backups.
- Exportar a tabela mestre como xlsx comum.
- Modo administrador em Configurações.
- Sem assinatura digital paga.
- Nome: Sistemica. Código em repositório privado no GitHub; dados da pesquisa nunca no repositório.

## Fontes
- Desenho: `C:\Users\alexa\dev\sistemica\docs\superpowers\specs\2026-11-26-sistemica-design.md`
- Telas de exemplo: `C:\Users\alexa\Desktop\Pesquisa Rafa\app\telas-exemplo\` (PNG; leia as imagens)
- Dados de origem que o programa vai importar (não mude nada): `C:\Users\alexa\Desktop\Pesquisa Rafa\analise\corpus\` (mestre.jsonl, bruto/, manifesto.jsonl, LEIA-ME), `C:\Users\alexa\Desktop\Pesquisa Rafa\analise\corpus_comentarios.csv`, `C:\Users\alexa\Desktop\Pesquisa Rafa\transcricoes\`, `C:\Users\alexa\Desktop\Pesquisa Rafa\analise\mapa-dos-videos.json`
- xlsx de referência do formato de exportação: `C:\Users\alexa\Desktop\contexto rafael\Analise dos comentarios - Laje e Eduardo - v1.4.xlsx`
- Teste anterior da ponte QDPX com o ATLAS.ti: `C:\Users\alexa\Desktop\Pesquisa Rafa\testes-qdpx\Resultado do teste da ponte QDPX.md`

## Pré-checagem mecânica
Não se aplica (não há citações de fontes). Ambiente confirmado: Node 24.19, npm 11.17, Git 2.55, GitHub CLI logado com permissão de workflow; Windows 11 no computador de desenvolvimento; não há Mac local (Mac só via GitHub Actions).

## Critérios
1. Segurança (Electron, IPC, arquivos, importação, dependências, distribuição).
2. Integridade e recuperação de dados.
3. Estabilidade, desempenho, comportamento em falha.
4. Lacunas funcionais em relação ao que o pesquisador pediu (seção "Decisões").
5. Contradições internas do desenho.
6. Testabilidade (o plano de testes cobre os riscos?).
7. Acessibilidade e clareza para um usuário não técnico.
8. Excesso de complexidade: o que pode ser simplificado sem perder o que foi pedido.
9. **Organização da construção:** proponha, para cada etapa da seção 12 (e subtarefas que você julgar necessárias), qual modelo usar (Claude Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5), com qual esforço (low, medium, high, xhigh, max), o que pode rodar em paralelo em agentes separados, onde são necessários pontos de revisão (por quem e com que modelo), e o que fica com o agente principal (Opus 5.5). Justifique pelo risco e pela dificuldade de cada tarefa. O Fable é caro e o pesquisador quer usá-lo com parcimônia.

## Formato de devolução (fixo)
1. Achados, tabela: `ID | Local (seção) | Tipo | Problema | Evidência | Correção proposta | Gravidade`. Tipos: `seguranca`, `integridade`, `estabilidade`, `desempenho`, `lacuna`, `contradicao`, `testes`, `clareza`, `simplificacao`, `outro`. Gravidade: alta, média, baixa, duvida.
2. Organização da construção (critério 9): tabela `Etapa/tarefa | Modelo | Esforço | Paralelo? | Revisão | Justificativa`.
3. Cobertura: o que conferiu integralmente, por amostra e não conferiu.
4. O que está bom e não deve mudar.
5. Status: SATISFEITO ou PENDENTE.

## Proibições
Não editar arquivos. Não reescrever o desenho. Não inventar fatos sobre bibliotecas: quando não tiver certeza de um comportamento de uma biblioteca, marque como `duvida`. Prioridade: não cometer erros; melhor menos achados e todos certos. Escreva em português.
