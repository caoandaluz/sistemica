# Contratos do Sistemica (v1.10)

26/11/2026. Definem o que as etapas 0 a 4 seguem. Mudança aqui exige nova versão deste documento e, quando tocar o banco, uma migração (`user_version`). v1.1 incorpora a rodada 2 do extracheck do Fable (achados B1 a B21); v1.2, a rodada 3 (R3-1 a R3-6); v1.3: Etapa 1 — pacote, preferências, semântica dos eventos, refazer, canais. A v1.3 não muda o banco. v1.4 (fim da Etapa 1): registra decisões tomadas na implementação — alcance da regra do SEM, forma das respostas de `projeto.abrirPacote` e de desfazer/refazer, ganchos de teste do processo principal. A v1.4 não muda o banco. v1.5: instalador "com projeto" do Windows, feito só na máquina do desenvolvedor, com o pacote embutido instalado na partida pelo mesmo caminho de "Abrir pacote"; canal `projeto.embutido`; gancho `SISTEMICA_PROJETO_EMBUTIDO`; criação do banco numa thread à parte. A v1.5 não muda o banco. v1.6 (Etapa 2): `instalacao.json`, trava `projeto.trava` e ordem das checagens ao abrir (seções 1.6 a 1.8); grupos conferidos (`RESPOSTAS_CONFERIDAS`) e regra de `verificar.responder` com o lote da resposta vigente (seções 1.3, 2.3 e 3.2); restaurar ponto (3.4); formato, rotação, espelho e restauração de backups (3.5); preferência `pastaCopias` (2.4); canais novos ou mudados de abertura, restauração guiada, pontos, backups, Verificar e Revisão (4); gancho `SISTEMICA_CONFERIDAS` (4.1); tipos compartilhados novos. A v1.6 não muda o banco (`user_version` continua 1). v1.7 (fim da Etapa 2): alinha o texto ao que a Etapa 2 implementou — manifesto ruim vira `manifesto-invalido`, sem restauração guiada (1.8, a); sobra de restauração em só leitura e `SQLITE_READONLY_ROLLBACK` como `em-uso` (1.8); nuvem só pelo caminho (1); o aviso de vídeo desligado sai por `backup.aviso`; esperas pelo backup em andamento, ordem da restauração, diário posto de lado e backup `manual` protegido (3.5); `SemProjeto` nos canais de backup e a recusa de Verificar com todos os comentários em conflito (3.2 e 4). A v1.7 não muda o banco (`user_version` continua 1). v1.8 (Etapa 3): banco v2 com a tabela `ator_info` e a coluna `esquema_agrupamento.atualizado_em` (seção 2); migração do banco v1 na abertura para escrita, com o backup `antes-migracao` e o evento de registro `projeto.migrar`, e checagem (e) com `user_version > 2` (1.8, 2, 3.5); tipos `ator.classificar` e `esquema.ativar` com o `Esquema` completo, e `mudou` nos resultados (3.2); formato do esquema com modo por grupo (2.5); bases das porcentagens (2.6); sugestões embutidas de atores e o esquema proposto, criado uma vez por projeto com o evento de registro `esquema.propor` (2.7, 3.2); canais de esquemas, atores, `exportar.tabela` e `exportar.grafico` (4); ganchos `SISTEMICA_EXPORTAR_PARA` e `SISTEMICA_SUGESTAO_ATORES` (4.1); `estatisticas.consultar` e `esquema.simular` saem do contrato. **A v1.8 muda o banco para `user_version = 2`.** Esclarecimentos escritos dentro da v1.8 durante a Etapa 3, sem mudar a versão nem o banco: a conferência do esquema proposto com o livro, que tira em vez de recusar, e o nome dele com " (2)" quando já usado (2.5 e 2.7; Tarefa 2b); o csv com `;` e vírgula decimal, o saneamento do nome do arquivo e o da aba (4; Tarefa 2c); `comSugestao` em `AtorInfo` (4; Tarefa 8); o sufixo " (grupo)" cortado para caber em 80 e " (grupo 2)", " (grupo 3)"… quando colide (2.5; Tarefa 9a); a ordem dos códigos de cada grupo, gravada na ordem do livro e ignorada nas comparações (2.5 e 2.7), e a lista de atores sem pessoa sem país (2.7), da revisão final. **A v1.8 é a versão final da Etapa 3.** v1.9 (Etapa 4): pacote com o trabalho (`trabalho/`), que reabre montado a partir da origem (1.5); `qdpx_guid` só por eventos `qdpx.guid` e comparada pela reconstrução (2.1, 2.3); preferências `intervaloBackup` e `pastaExportacao` (2.4); decisões de harmonização embutidas, `HARMONIZACAO` (2.7); formato do xlsx exportado (2.8, nova); importação da planilha em três vias, com o normalizador único de célula e os tetos (2.9, nova); QDPX de ida e de volta (2.10, nova); lote com eventos de registro e de dados (3.1); `importacao.aplicar` passa a registro, `qdpx.guid`, validação de `categoria.renomear`, `mudou` com `'livro'` e `verificar.responder` com confirmação, que vale para o grupo inteiro na primeira resposta e na troca (D1 e D6; 1.3 e 3.2); motivo de backup `reconstrucao`, frequência do backup periódico e duas correções de texto (3.5); canais de exportar, importar, trabalhos, histórico, reconstruir e livro, e a tabela central de permissões (4, 4.2, nova); ganchos `SISTEMICA_IMPORTAR_DE`, `__sistemicaAtrasoLaco` e o canal de teste `teste.trabalhoLento` (4.1). **A v1.9 não muda o banco (`user_version` continua 2).** Correções da revisão da Tarefa 1 (Opus e Fable), escritas dentro da v1.9 sem mudar a versão nem o banco: definição única de conflito em `verificar.responder`, com a citação corrigida à mão, a confirmação presa ao último evento (`confirmar: <evento>`), os estados de revisão na troca e o texto do diálogo (1.3 e 3.2); `codigo.criar` que reativa um código inativo e o alcance da colisão de nomes (3.2); pacote com o trabalho: regra exata de `midia/`, vídeos sem compressão, conferências do banco trazido na thread e `trabalho/` apagado antes do rename (1.5); importação da planilha: escapes `_xHHHH_` uma vez só, linha desalinhada, anotação de várias linhas, lista de erros do item com a regra geral de `OperacaoZ`, 256 entradas no zip, linhas não vazias, até 500 erros, limites em unidades UTF-16 e `qdpx.guid` só com evento (2.8 e 2.9); QDPX: tabela de identidades com `NAMESPACE_SISTEMICA`, trecho e citação vazia, uma `Coding` por código, casamento de documentos e códigos, retirada e avisos da volta, validação de nomes e do usuário do ATLAS.ti e reaproveitamento de `ATLAS-<n>` (2.10); `HARMONIZACAO_CRITERIO` (2.7, `livro.regras`); prazo de inatividade dos trabalhos, progresso inicial e a ordem das recusas centrais (4, 4.2); canais `projeto.tamanhoPacote` e `historico.eventos`; `LoteResumo` com 200 eventos e `totalEventos`; limites zod do histórico e da vista; `.sqlite` entre as extensões forçadas; SHA-256 do banco montado reconferido em `reconstruir.substituir`; `SISTEMICA_SUGESTAO_ATORES` de volta à 4.1. Segunda rodada da mesma revisão, também sem mudar a versão nem o banco: linha desalinhada pelo `Texto original` e pelo `Código` da aplicação, célula fora do cabeçalho só como aviso, erros do item que faltavam (vídeo + ID repetido, `Retirar` em `SEM`, booleano e célula de erro, linha nova para comentário excluído ou inexistente) e a remoção de linhas repetidas de anotação com aviso (2.9); `codigo.criar` com `antes: null` também ao reaproveitar um código inativo (3.2); a citação corrigida à mão só varre aplicações acrescentadas depois da origem, e sem conflito a resposta grava mesmo com `confirmar` velho (3.2); a conferência da harmonização como ela é (2.7); a chave `usuario` de `qdpx_guid` com o nome limpo e cortado (2.10). Das Tarefas 4 e 5: reconstrução, `montarEstado`, banco trazido no pacote, `reconstruir.substituir` e `projeto.exportarPacote`, na seção 4.3. Da Tarefa 3, também sem mudar a versão nem o banco: o normalizador tira os caracteres de controle e o xlsx e o ods exportados levam LF no lugar de CR e CRLF; a decodificação única de `_xHHHH_` é a do leitor, com o escape `_x005F_` na ida do xlsx; surrogate solto vira U+FFFD (2.9). Das Tarefas 6, 7, 9, 11 e 15 (importação em três vias, leitura isolada do arquivo importado, QDPX de volta, tela Importar e exportar e menores), também sem mudar a versão nem o banco, os esclarecimentos da seção 4.3. **A v1.9 é a versão final da Etapa 4** (01/12/2026). v1.10 (Etapa 5, programa 1.0.0): `diagnostico.exportar` (4, 4.2); `link.abrirExterno` sai (nenhuma tela abre link; o S5 continua: `window.open` negado e nenhuma navegação externa). A v1.10 não muda o banco (`user_version` continua 2). **A v1.10 é a versão do programa 1.0.0.** **A v1.10 é a versão final do programa 1.0.0** (04/12/2026).

## 1. Pasta de projeto

O programa instala o projeto, a partir de um pacote `.zip` ("Abrir pacote"), numa pasta local que ele controla (fora de perfil móvel):
- Windows: `%LOCALAPPDATA%\Sistemica\projetos\<idProjeto>\`
- macOS: `~/Library/Application Support/Sistemica/projetos/<idProjeto>/`

Na primeira abertura de um projeto para escrita sem `pastaCopias` (seção 2.4), a interface oferece escolher uma **pasta visível de cópias de segurança** (pode ser sincronizada); o programa espelha nela cada backup que passou na conferência (B12; seção 3.5).

```
<idProjeto>/
  projeto.sqlite           banco de trabalho
  projeto.trava            trava de uso (ver 1.7)
  instalacao.json          tamanho e data dos vídeos instalados (ver 1.6)
  manifesto.json           ver 1.1
  origem/                  somente leitura depois de instalada
    corpus_comentarios.csv
    mestre.jsonl
    mestre.csv             colunas derivadas (tempo_escrito_no_comentario, regras_usadas, n_correcoes) já calculadas; no banco, tempo_escrito e n_correcoes_origem têm coluna e regras_usadas é derivada do estado (regras das aplicações ativas e `regra_posicao`, sem as dos atores, como em `consolidar.py`), com o mestre.csv como prova de paridade
    codigos.json           ver 1.4
    mapa-dos-videos.json
    transcricao-L.json     segmentos (ver 1.2)
    transcricao-E.json
    momentos-nao-casados.json
    grupos-verificar.json  ver 1.3
    livro-de-codigos.md
  midia/
    video-L.mp4
    video-E.mp4
  backups/                 ver 3.5
  diario/                  restauracoes.log (só acréscimo) e erros.log (rotativo, sem texto de comentário)
```

O pacote `.zip` tem a mesma estrutura sem `projeto.sqlite`, `projeto.trava`, `instalacao.json`, `backups/` e `diario/`. Ao instalar, o programa confere o manifesto (inclusive o SHA-256 dos vídeos, uma única vez), cria o banco a partir da origem (seção 2.1) e grava o evento 1 (`projeto.criar`). Ao fim da instalação, grava o tamanho e a data dos vídeos instalados em `instalacao.json` (seção 1.6), para a conferência rápida ao abrir.

Se a pasta do projeto estiver sob OneDrive, Google Drive, iCloud Drive ou Dropbox, o projeto abre só em leitura, com explicação (seção 1.8, b). (v1.7) A detecção é só pelo caminho: algum segmento com o nome da pasta de nuvem (`OneDrive`, `Google Drive`, `My Drive`, `iCloud Drive`, `Mobile Documents`, `Dropbox`, `CloudStorage` e afins, sem diferenciar maiúsculas, inclusive seguido de espaço, hífen ou parêntese, como `OneDrive - Empresa`). Limitação registrada: o atributo de arquivo de nuvem do Windows não é lido (não aparece em `fs.statSync` e exigiria dependência nativa), então uma pasta sincronizada com nome fora desses não é detectada.

### 1.1 manifesto.json

```ts
const Manifesto = z.object({
  formato: z.literal(1),
  idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/),
  criadoEm: z.string().datetime(),
  videos: z.object({ L: z.object({ idYoutube: z.literal('eQu9JgSWQkQ') }), E: z.object({ idYoutube: z.literal('uZIhM5ARXNs') }) }),
  origem: z.record(z.string(), z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().nonnegative() })),
  midia: z.record(z.enum(['L', 'E']), z.object({ arquivo: z.string(), bytes: z.number().int().positive(), sha256: z.string().regex(/^[0-9a-f]{64}$/) })),
  numeros: z.object({ comentarios: z.number().int(), aplicacoes: z.number().int(), paresDistintos: z.number().int(), segmentos: z.object({ L: z.number().int(), E: z.number().int() }) }),
}).strict();
```

Ao abrir: origem textual com SHA-256 diferente bloqueia a escrita; vídeo ausente ou com tamanho diferente abre sem aquele vídeo, com aviso; tamanho igual e data diferente da de `instalacao.json` leva à conferência em segundo plano (seção 1.8, h e i).

### 1.2 Transcrição

```ts
type Segmento = { id: number; inicio: number; fim: number; texto: string; marcas: Marca[] } // segundos
type Marca = 'recuperado' | 'so-legenda' | `lingua:${string}`   // vocabulário único (B11), ex.: 'lingua:inglês'
```

Números de paridade: L 184 segmentos, E 941.

### 1.3 grupos-verificar.json

Nasce na preparação do pacote (Etapa 0, Tarefa 7b). Regra de cada grupo, sobre `mestre.jsonl` (registro `r`, aplicações `r.codigos`) e `corpus_comentarios.csv`, com o número de paridade (R3-3):

| id | Membros | Paridade |
|---|---|---|
| `duvidas` | `r.duvida` não vazio | 472 |
| `r10-h4` | alguma aplicação com `regra == 'R10-H4'` (15) ou algum ator com `atores_por_regra[ator] == 'R10-H4'` (9) | 24 |
| `r13-h3` | alguma aplicação com `regra == 'R13-H3'` | 47 |
| `divergencias` | os comentários de `divergencias-concordancia.json` (lista) | 73 |
| `r17` | alguma aplicação com `regra == 'R17'` | 216 |
| `video-r8-r9-r16` | alguma aplicação com `fonte == 'vídeo'` e `regra != 'R17'`, ou `r.regra_posicao == 'R9'` | 222 |
| `ironia` | `r.ironia` não vazio | 128 |
| `contrario` | `r.posicao == 'C'` | 159 |
| `raros` | algum código entre `ATAQUE-ID`, `BEMMAL`, `PRESO`, `PUNIR`, `SEG` (os de concordância mais baixa no ICR) | 391 |
| `seis-ou-mais` | 6 ou mais códigos distintos, sem `SEM` | 118 |
| `coordenada` | `possivel_acao_coordenada == 'sim'` no corpus | 147 |

As 9 perguntas de regra (`pergunta-1` a `pergunta-9`, até 230 comentários no total) **não nascem na Etapa 0** e continuam fora: entram depois que o pesquisador conferir membros e respostas (A13). As duas ampliações (`r10-h4` e `r13-h3`) têm respostas guardadas, mas a resposta em bloco só fica ligada para o grupo conferido (`RESPOSTAS_CONFERIDAS`, abaixo; v1.6). Se uma regra escrita não der o número, o agente para e pergunta, sem ajustar a regra.

**Respostas** (R3-2; corrigido na v1.6): a composição do lote de `verificar.responder` (inversos das operações da resposta vigente, um só evento `verificar.responder` e as operações da resposta nova) está na seção 3.2. (v1.9, D1 e D6, substitui o pulo da v1.6 e a recusa da v1.7) Um comentário do grupo em **conflito** (um evento forçado da resposta sobrescreveria um valor que não é nem o que a resposta pressupõe nem o alvo: mexido à mão, ou por outra resposta ou importação; por exemplo, atores diferentes da lista de atores de origem da seção 2.3 e da lista guardada) não é mais pulado nem recusa a resposta: o programa pede confirmação e, confirmada, a resposta vale para o grupo inteiro, na primeira resposta e na troca. A definição única de conflito está na seção 3.2. As respostas guardadas só têm `codigo.remover` e `atores.mudar` (mais o `estado.mudar` composto pelo `sim`); `codigo.remover` de aplicação já inativa é contado ("já estava como a resposta pede"), salvo a citação corrigida à mão (seção 3.2); aplicação inexistente ou de outro comentário continua pulada com aviso, como na v1.6. Os ids de aplicação usados nas respostas saem da mesma função que numera as aplicações no banco (`numerarAplicacoes`, Tarefa 4b), e um teste cruza os ids de `grupos-verificar.json` com os do banco.

**Grupos conferidos** (v1.6): `RESPOSTAS_CONFERIDAS` (`src/main/db/conferidas.ts`) é a lista de pares grupo → SHA-256 do JSON de `respostas` como guardado em `grupo_verificar.respostas`; começa vazia e não tem dado da pesquisa. Responder só é aceito para grupo cujo SHA-256 está na lista (seção 3.2). O script `scripts/relatorio-respostas.ts` gera, com o projeto instalado, a planilha que o pesquisador confere (operações de cada grupo e o SHA-256 de cada um); a planilha fica fora do repositório.

```ts
type GrupoVerificar = {
  id: string; titulo: string; explicacao: string;
  membros: { video: 'L' | 'E'; id: string }[];         // congelados
  respostas?: { sim: Operacao[]; nao: Operacao[] }       // só perguntas e ampliações; conferidas pelo pesquisador (A13); o `sim` das ampliações é composto na hora (seção 3.2)
}
```

`Operacao` é a mesma união da seção 4 (B6). Aplicações de origem são referidas pelo id fixo da seção 2.1.

### 1.4 codigos.json

```ts
type CodigoOrigem = { id: string; nome: string; supercategoria: string; ordem: number; definicao: string; inclui: string; naoInclui: string }
```
34 códigos (inclui `SEM`), na ordem da planilha v1.4, dada por uma lista fixa de ids em `src/origem/codigos.ts` (não é dado sensível); nomes e definições vêm do `livro-de-codigos.md` (R3-6).

### 1.5 Pacote

O pacote é um `.zip`. Lista fechada de entradas aceitas; qualquer outra recusa o pacote inteiro:
- `manifesto.json`;
- em `origem/`: `corpus_comentarios.csv`, `mestre.jsonl`, `mestre.csv`, `codigos.json`, `mapa-dos-videos.json`, `transcricao-L.json`, `transcricao-E.json`, `momentos-nao-casados.json`, `grupos-verificar.json`, `livro-de-codigos.md`;
- em `midia/`: `video-L.mp4`, `video-E.mp4`;
- (v1.9) em `trabalho/`, opcionais: `projeto.sqlite` e `info.json` (abaixo);
- entradas de pasta só para `origem/`, `midia/` e (v1.9) `trabalho/`.

Tetos, contados nos bytes descompactados de fato (não no tamanho declarado no zip):
- 64 entradas;
- 64 MiB por arquivo de `origem/`;
- 2 GiB por vídeo;
- (v1.9) 512 MiB para `trabalho/projeto.sqlite` e 1 MiB para `trabalho/info.json`;
- 3 GiB no total.

O SHA-256 de cada arquivo é conferido com o manifesto durante a extração (os de `trabalho/` não estão no manifesto e passam pela conferência abaixo). Arquivo que passa de um teto ou não confere interrompe a instalação.

Instalação: extrai para `<idProjeto>.instalando`, cria o banco lá (seção 2.1) e só então renomeia para `<idProjeto>`. `idProjeto` já instalado é recusado (`{ erro: 'ja-instalado' }`).

#### Pacote com o trabalho (v1.9; D4 = A)

`projeto.exportarPacote` (seção 4) gera um pacote que reabre noutro computador pelo mesmo "Abrir pacote". As entradas saem nesta ordem: `manifesto.json`, `origem/*`, `midia/*` (só com `comVideos`), `trabalho/info.json`, `trabalho/projeto.sqlite`. Os vídeos vão **sem compressão** (método *store* do zip; já são comprimidos); o resto, com *deflate*. Nome sugerido: `Sistemica - projeto - AAAA-MM-DD - e<n>[ - com vídeos].zip` (`n` = último evento). O banco vai como uma cópia instantânea (`VACUUM INTO`, seção 2), nunca lido como arquivo vivo; cópia acima de 512 MiB recusa a exportação (o mesmo teto da volta). O zip sai em fluxo da thread do trabalho (seção 4, trabalhos), por um `.parcial`, com o espaço livre conferido antes. `projeto.tamanhoPacote` (seção 4) estima o tamanho com e sem os vídeos.

```ts
// trabalho/info.json, zod estrito
{ formato: 1, versaoPrograma: string, exportadoEm: string /* ISO */, comVideos: boolean, idProjeto: string, ultimoEvento: number, hashUltimoEvento: string }
```

- **`midia/`** (regra exata). Pacote sem `trabalho/`: como na v1.8, cada vídeo é opcional (o que falta fica indisponível, com o aviso da seção 1.8, i). Pacote com `trabalho/`: as duas entradas de `trabalho/` vêm juntas (uma sem a outra recusa o pacote); com `comVideos: true`, os dois vídeos têm de vir; com `comVideos: false`, nenhuma entrada de `midia/` pode vir (uma que venha recusa o pacote), e o projeto abre sem os vídeos, com o aviso.
- **O banco trazido nunca é adotado** [I11]. A conferência e a montagem rodam na thread de trabalho (seção 4, trabalhos), sobre o arquivo extraído na `.instalando`. O banco trazido é aberto só para leitura, com `trusted_schema=OFF`, `cell_size_check=ON` e `mmap_size=0`, e é recusado se:
  - `integrity_check` não dá `ok`, ou `foreign_key_check` acusa alguma linha;
  - `user_version` não é 1 nem 2;
  - `sqlite_master` não é **exatamente** o de um banco vazio criado pelo programa com aquele `user_version`: as quádruplas (`type`, `name`, `tbl_name`, `sql`) comparadas uma a uma (nenhuma tabela, índice, gatilho ou visão a mais ou a menos; no banco v1, as tabelas da v2 ausentes valem como vazias);
  - o número de eventos passa de 1.000.000, ou alguma célula de texto de `lote`, `evento`, `ponto_salvamento` ou `esquema_agrupamento` passa de 1 MiB (as duas coisas conferidas por `count(*)` e `max(length(...))` **antes** de ler as linhas);
  - o evento 1 não é um `projeto.criar` com o `idProjeto` do manifesto, ou o `idProjeto`, o último evento e o hash dele diferem do `info.json`;
  - algum evento tem um par (`tipo`, `classe`) fora da tabela da seção 3.2;
  - a cadeia de hash (seção 3.1) não confere (cadeia quebrada recusa; não há restauração guiada de pacote);
  - há mais de 50 esquemas salvos, ou um deles não passa no esquema zod da seção 2.5.
- Passando, o programa cria o banco da origem (seção 2.1) dentro da `.instalando`, copia do trazido só o registro (`lote`, `evento` e `ponto_salvamento` como estão, substituindo as linhas `n = 1` de lote e evento criadas pela origem) e os esquemas salvos, reaplica de frente os eventos de dados e confere: um evento que não se aplica, ou tabelas de estado montadas diferentes das do banco trazido (tabela ausente no banco v1 vale como vazia), recusam o pacote. O banco trazido nunca vira o `projeto.sqlite`: a pasta `trabalho/` extraída é apagada da `.instalando` antes do rename final.
- Toda recusa desta seção é `{ erro: 'invalido'; detalhe }`, com o motivo em português, sem texto de comentário; entrada de `trabalho/` fora da lista também é `invalido`.
- No mesmo computador, com o projeto já instalado, o pacote dá `ja-instalado` e não restaura nada (restaurar é pelos backups, seção 3.5).

Raiz dos projetos (a mesma da seção 1):
- Windows: `%LOCALAPPDATA%\Sistemica\projetos`
- macOS: `app.getPath('appData')/Sistemica/projetos`

#### Pacote embutido (v1.5)

O instalador "com projeto" do Windows leva o pacote em `resources/projeto/Sistemica-projeto.zip` (vale qualquer `*.zip` dessa pasta; o primeiro em ordem de nome). Ele é feito só na máquina do desenvolvedor (`npm run instalador:projeto -- <pacote.zip>`); o CI e os instaladores de Mac nunca levam dados. Na partida (exceto `--fumaca`), se esse pacote ainda não foi tratado, o processo principal o instala com a mesma instalação desta seção (lista fechada, tetos, SHA-256, `.instalando` e então o nome final), começando logo depois que a janela aparece (ou em 10 s). O resultado fica em `<userData>/projeto-embutido.json`:

```ts
{ formato: 1, pacotes: Record<string /* "<nome>|<bytes>|<mtimeMs inteiro>" */, { resultado: 'instalado' | 'ja-instalado' | 'invalido'; idProjeto?: string; em: string /* ISO */ }> }
```

O mesmo pacote nunca é tentado de novo; erro de disco não é registrado e a próxima partida tenta outra vez. Depois de `instalado` ou `ja-instalado`, o programa apaga o `.zip` da pasta do programa; se um `.zip` cuja chave já está registrada como `instalado` ou `ja-instalado` reaparece (reinstalação: o NSIS devolve a data original), ele é apagado na partida, sem instalar nada. Pacote recusado (`invalido`) fica. No instalador, a caixa "Começar com o projeto da pesquisa (tabela mestre, transcrições e os dois vídeos)", marcada por padrão, decide se o `.zip` fica; em silêncio, `/SEMPROJETO` a desmarca. Desinstalar não apaga projetos nem o banco.

No processo principal, a criação do banco na instalação de um pacote (o embutido e "Abrir pacote") roda numa thread à parte (`worker_threads`), com o mesmo `code`/`errcode` no erro; se a thread não começa, cai no caminho síncrono; se ela cai no meio, a instalação falha como erro de disco (`ETRABALHADOR`), não como pacote recusado.

### 1.6 instalacao.json (v1.6)

```ts
{ formato: 1, videos: Record<'L' | 'E', { bytes: number; mtimeMs: number } | null> }
```

Gravado ao fim da instalação (arquivo provisório + rename), na pasta do projeto. Toda gravação posterior também é por provisória + rename. Projeto instalado antes da v1.6 (sem o arquivo): vale como se as duas entradas fossem `null` (seção 1.8, i); o vídeo cujo tamanho confere com o manifesto tem o SHA-256 conferido em segundo plano e, se confere, o programa grava o arquivo com o tamanho e a data atuais dele; os outros ficam `null`. Abertura só em leitura não grava o arquivo (seção 1.8).

### 1.7 Trava (v1.6)

`projeto.trava`:

```ts
{ formato: 1, pid: number, maquina: string, criadaEm: string /* ISO */, renovadaEm: string /* ISO */ }
```

`maquina` = `os.hostname()`.

- Renovada a cada 30 s e ao voltar de suspensão (`powerMonitor`, evento `resume`).
- Velha quando `renovadaEm` passou de 2 min, ou quando a máquina é esta e o `pid` não existe mais. Trava velha não impede a abertura.
- Trava viva de outra máquina: abre só em leitura, motivo "O projeto está aberto em outra janela do Sistemica ou em outro computador." Trava viva de outro processo desta máquina cai antes na seção 1.8, c (`em-uso`), que decide primeiro.
- Apagada ao fechar o projeto.

### 1.8 Checagens ao abrir (v1.6)

`projeto.abrir` passa por esta ordem; a primeira que decide encerra:

- (a) manifesto (seção 1.1), v1.7: ausente (`ENOENT`), JSON inválido, fora do esquema ou de outro projeto → `{ erro: 'manifesto-invalido' }`, mensagem "O arquivo de descrição deste projeto (manifesto.json) está ausente ou foi alterado. Reinstale o projeto pelo pacote." Sem backups e sem restauração guiada: restaurar o banco não conserta o manifesto. Qualquer outro erro ao ler o manifesto (antivírus, permissão) → `{ erro: 'sem-acesso' }`. (Até a v1.6, manifesto ruim dava `banco-danificado` com os backups.)
- (b) pasta em nuvem (seção 1) → só leitura.
- (c) trava (seção 1.7): trava **viva** desta máquina com pid vivo diferente do nosso → `{ erro: 'em-uso' }`, mensagem "O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos." O programa tem instância única, então esse pid é quase sempre o processo anterior morrendo; pid reutilizado deixa a mensagem por até 2 min (aceito). Trava viva de outra máquina → só leitura.
- (v1.7) depois de (b) e (c) e antes de qualquer conexão abrir o banco: a sobra de uma restauração de backup interrompida (`projeto.sqlite.restaurando` e/ou `projeto.sqlite-journal.restaurando`, seção 3.5) se resolve. Aberta só para leitura (nuvem ou trava de outra máquina), a sobra não pode ser resolvida (resolver grava) e a abertura recusa com `{ erro: 'sem-acesso' }`, sem mexer em nada. Uma sobra que não se resolve (arquivo preso, diário no lugar e outro de lado ao mesmo tempo) também dá `sem-acesso`.
- (d) antes de tentar abrir o banco: `projeto.sqlite` não existe → `{ erro: 'banco-ausente', backups }` (com backup restaurável na pasta, oferece a restauração guiada; sem nenhum, v1.7, mensagem "O banco deste projeto não foi encontrado e não há cópia de segurança. Reinstale o projeto pelo pacote."). Depois, banco que não abre: `SQLITE_BUSY`, `SQLITE_LOCKED` ou `database is locked` → `{ erro: 'em-uso' }`; (v1.7) `SQLITE_READONLY_ROLLBACK` (776: diário quente que a conexão só de leitura não desfaz, quase sempre de outro programa gravando agora) → `{ erro: 'em-uso' }`, nunca a restauração guiada; `SQLITE_CANTOPEN`, `SQLITE_IOERR`, `SQLITE_PERM`, `EACCES`, `EPERM`, `EBUSY` → `{ erro: 'sem-acesso' }`, mensagem "Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo."; o resto (disco cheio, erro sem código) também é `sem-acesso`; só `SQLITE_CORRUPT`, `SQLITE_NOTADB` e `quick_check` diferente de `ok` dão `banco-danificado`. (v1.7) Durante as checagens a conexão usa `busy_timeout=3000` (no Windows a espera real passa ~1,5× disso: `em-uso` em ~5 s); depois, volta aos 5000 da seção 2.
- (e) (v1.8) `user_version > 2` → `{ erro: 'versao-nova' }`. (Até a v1.7, maior que 1.) Banco com `user_version = 1` segue as checagens e é migrado ou aberto como está (abaixo).
- (f) `PRAGMA quick_check` diferente de `ok` → `{ erro: 'banco-danificado', backups }`.
- (g) cadeia de hash (seção 3.1: `n` contíguo, `hash_anterior` igual ao `hash` do anterior, `hash` recalculado igual) quebrada → só leitura, motivo "O registro de mudanças não confere.", com `backups`.
- (h) SHA-256 de algum arquivo de `origem/` diferente do manifesto → só leitura.
- (i) vídeos: tamanho diferente do manifesto → indisponível. Tamanho igual e data diferente da de `instalacao.json`, ou entrada `null`, ou `instalacao.json` ausente → disponível enquanto o SHA-256 é conferido em segundo plano contra o manifesto. Confere: grava `bytes` e `mtimeMs` atuais daquele vídeo em `instalacao.json`; não confere: desliga o vídeo e avisa pelo evento `backup.aviso` (seção 4; v1.7). Em só leitura a conferência roda igual, mas nada é gravado (o vídeo que confere fica disponível nesta sessão, e `instalacao.json` fica como estava).

**Migração do banco v1** (v1.8). Abrir para escrita um banco com `user_version = 1`: depois de decidida a escrita e a trava, e antes do backup de abertura (seção 3.5), o programa faz `await criarBackup('antes-migracao')` (motivo novo, protegido pelo nome; seção 3.5) e então, numa transação, roda o DDL da v2 (seção 2), `PRAGMA user_version = 2` e grava um lote (autor `'programa'`, descrição "Atualização do banco para a versão 2") com um evento de registro `projeto.migrar` (`antes` `{ de: 1 }`, `depois` `{ para: 2 }`; seção 3.2). Backup que falha: não migra, solta a trava e reabre só para leitura, com o motivo "Não foi possível fazer a cópia de segurança antes de atualizar o banco. Libere espaço e abra de novo." Erro dentro da transação da migração: a transação é desfeita e o banco fica v1; o backup `antes-migracao` fica guardado; o programa solta a trava e reabre só para leitura, com o motivo "Não foi possível atualizar o banco deste projeto. Ele foi aberto só para leitura; a cópia de segurança feita antes ficou guardada." Em só leitura (por qualquer motivo), o banco v1 abre como está, sem migrar: leituras de `ator_info` tratam a tabela ausente como vazia (`atores.listar` então mostra a sugestão embutida, seção 2.7, sem gravar nada), e a reconstrução (`reconstruir.conferir`) trata tabela ausente no banco vivo como vazia. Do mesmo jeito, a coluna ausente `esquema_agrupamento.atualizado_em` vale `''`, tanto em `esquema.listar` quanto na cópia de `esquema_agrupamento` feita por "Reconstruir" (seção 2.3).

**Gravações da abertura para escrita** (v1.8), nesta ordem: migração (acima, só banco v1) → lote da sugestão de atores (seção 2.7) → esquema proposto (seção 2.7) → backup de abertura (seção 3.5). Os lotes automáticos (migração, sugestão, esquema proposto) têm autor `'programa'`. Se o lote da sugestão ou a transação do esquema proposto falha, o programa registra a falha em `diario/erros.log` (só a classe e o código do erro), o projeto continua aberto para escrita, e a próxima abertura tenta de novo.

A restauração guiada é `projeto.restaurarGuiado` (seção 4). Só leitura nunca grava nada na pasta: nem trava, nem `instalacao.json`, nem backup de abertura, nem (v1.8) migração.

## 2. Banco v2 (`user_version = 2`; v1.8)

(v1.8) O banco v2 é o v1 mais a tabela `ator_info` e a coluna `esquema_agrupamento.atualizado_em` (o DDL da v2, no fim do bloco abaixo). Banco novo nasce v2 (o bloco inteiro, `user_version = 2`). Banco v1 aberto para escrita é migrado (seção 1.8); aberto só para leitura, fica v1. Desde a v1.8, a coluna `situacao` de `esquema_agrupamento` só vale `'rascunho'` (o CHECK antigo fica; o esquema ativo vive em `projeto_config`, por evento `esquema.ativar`, seção 3.2). A coluna `modo` de `esquema_agrupamento` também fica e não decide nada: o modo é de cada grupo, dentro de `conteudo` (seção 2.5); o programa grava nela `'agrupar'`.

Uma única conexão de escrita, no processo principal. Pragmas: `journal_mode=DELETE`, `synchronous=FULL`, `fullfsync=ON` (macOS), `foreign_keys=ON`, `trusted_schema=OFF`, `busy_timeout=5000`. Leituras pesadas (exportação, análise de importação, backup) leem de uma cópia instantânea feita com `VACUUM INTO ?` (parâmetro ligado) para arquivo temporário (B10).

```sql
CREATE TABLE comentario (
  video TEXT NOT NULL CHECK (video IN ('L','E')), id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('comentario','resposta')), pai TEXT,
  autor TEXT NOT NULL, data TEXT NOT NULL, curtidas INTEGER NOT NULL, texto TEXT NOT NULL,
  exclusao TEXT NOT NULL DEFAULT '', coordenada INTEGER NOT NULL DEFAULT 0, autores_mesmo_texto INTEGER NOT NULL DEFAULT 0,
  amostra TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id)
) WITHOUT ROWID;

CREATE TABLE codigo (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, supercategoria TEXT NOT NULL, ordem INTEGER NOT NULL,
  definicao TEXT NOT NULL DEFAULT '', inclui TEXT NOT NULL DEFAULT '', nao_inclui TEXT NOT NULL DEFAULT '',
  criado_por TEXT NOT NULL DEFAULT 'origem', ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE aplicacao (
  id INTEGER PRIMARY KEY,                      -- origem: 1..7937 na ordem do mestre.jsonl (linha, depois posição em "codigos"); novas: >= 1_000_000
  video TEXT NOT NULL, comentario TEXT NOT NULL, codigo TEXT NOT NULL REFERENCES codigo(id),
  citacao TEXT NOT NULL DEFAULT '', fonte TEXT NOT NULL CHECK (fonte IN ('comentario','video','pai','especialista','programa')),
  regra TEXT NOT NULL DEFAULT '', trecho_video TEXT NOT NULL DEFAULT '',
  camada TEXT NOT NULL CHECK (camada IN ('literal','r17')),
  proveniencia TEXT NOT NULL,                  -- 'origem:<origem_registro>' ou 'evento:<n>'
  ativa INTEGER NOT NULL DEFAULT 1,            -- 0 = desativada por evento (nunca apagada)
  FOREIGN KEY (video, comentario) REFERENCES comentario(video, id)
);
CREATE INDEX aplicacao_comentario ON aplicacao (video, comentario) WHERE ativa = 1;
CREATE INDEX aplicacao_codigo ON aplicacao (codigo) WHERE ativa = 1;

CREATE TABLE comentario_estado (
  video TEXT NOT NULL, id TEXT NOT NULL,
  posicao TEXT NOT NULL CHECK (posicao IN ('A','C','I')), ironia TEXT NOT NULL DEFAULT '' CHECK (ironia IN ('','a favor','contra')),
  origem_declarada TEXT NOT NULL DEFAULT '', regra_posicao TEXT NOT NULL DEFAULT '', trecho_video_posicao TEXT NOT NULL DEFAULT '',
  duvida TEXT NOT NULL DEFAULT '', nota_codificador TEXT NOT NULL DEFAULT '',
  origem_registro TEXT NOT NULL DEFAULT '', n_correcoes_origem INTEGER NOT NULL DEFAULT 0, tempo_escrito TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'nao_revisado' CHECK (estado IN ('nao_revisado','analisar','nao_confiavel','confiavel','analisado')),
  comentario_rapido TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id), FOREIGN KEY (video, id) REFERENCES comentario(video, id)
) WITHOUT ROWID;

CREATE TABLE ator_comentario (video TEXT NOT NULL, id TEXT NOT NULL, ordem INTEGER NOT NULL, ator TEXT NOT NULL, regra TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video, id, ordem), FOREIGN KEY (video, id) REFERENCES comentario(video, id)) WITHOUT ROWID;
CREATE TABLE momento (video TEXT NOT NULL, id TEXT NOT NULL, ordem INTEGER NOT NULL, inicio REAL NOT NULL, fim REAL NOT NULL, texto TEXT NOT NULL, base TEXT NOT NULL, segmentos TEXT NOT NULL,
  PRIMARY KEY (video, id, ordem), FOREIGN KEY (video, id) REFERENCES comentario(video, id)) WITHOUT ROWID;
CREATE TABLE anotacao (id INTEGER PRIMARY KEY, video TEXT NOT NULL, comentario TEXT NOT NULL, autor TEXT NOT NULL, criada_em TEXT NOT NULL, texto TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (video, comentario) REFERENCES comentario(video, id));

CREATE TABLE lote (
  n INTEGER PRIMARY KEY, autor TEXT NOT NULL, criado_em TEXT NOT NULL, descricao TEXT NOT NULL,
  desfazivel INTEGER NOT NULL,                 -- 0 para lotes só com eventos de registro (B3)
  desfaz_lote INTEGER REFERENCES lote(n)
);
CREATE TABLE evento (
  n INTEGER PRIMARY KEY, lote INTEGER NOT NULL REFERENCES lote(n),
  classe TEXT NOT NULL CHECK (classe IN ('dados','registro')),
  tipo TEXT NOT NULL, versao INTEGER NOT NULL DEFAULT 1,
  alvo TEXT NOT NULL, antes TEXT NOT NULL, depois TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '',
  hash_anterior TEXT NOT NULL, hash TEXT NOT NULL
);
CREATE INDEX evento_alvo ON evento (alvo);
CREATE TABLE ponto_salvamento (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, evento INTEGER NOT NULL REFERENCES evento(n), autor TEXT NOT NULL, criado_em TEXT NOT NULL, automatico INTEGER NOT NULL DEFAULT 0);
CREATE TABLE esquema_agrupamento (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, modo TEXT NOT NULL CHECK (modo IN ('agrupar','fundir')), conteudo TEXT NOT NULL, situacao TEXT NOT NULL CHECK (situacao IN ('rascunho','aplicado')));
  -- v1.8: os esquemas salvos (até 50), todos 'rascunho'; nome = conteudo.nome; conteudo = JSON do Esquema (seção 2.5)
CREATE TABLE projeto_config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);  -- só o esquema ativo (por evento): chave 'esquema_ativo', valor = JSON do Esquema
CREATE TABLE grupo_verificar (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, explicacao TEXT NOT NULL, respostas TEXT, resposta_atual TEXT);
CREATE TABLE grupo_membro (grupo TEXT NOT NULL REFERENCES grupo_verificar(id), video TEXT NOT NULL, id TEXT NOT NULL,
  PRIMARY KEY (grupo, video, id), FOREIGN KEY (video, id) REFERENCES comentario(video, id)) WITHOUT ROWID;
CREATE TABLE qdpx_guid (tipo TEXT NOT NULL CHECK (tipo IN ('documento','codigo','selecao','usuario')), chave TEXT NOT NULL, guid TEXT NOT NULL, PRIMARY KEY (tipo, chave)) WITHOUT ROWID;

-- DDL da v2 (v1.8; user_version = 2)
CREATE TABLE ator_info (ator TEXT PRIMARY KEY, pais TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL DEFAULT '' CHECK (tipo IN ('','pessoa','partido','governo','instituicao','outro')), fonte TEXT NOT NULL CHECK (fonte IN ('sugestao','pesquisador')));  -- por evento (ator.classificar)
ALTER TABLE esquema_agrupamento ADD COLUMN atualizado_em TEXT NOT NULL DEFAULT '';
```

**Preferências do aplicativo, fora do banco** (B9): nome de quem usa, modo administrador, pasta de cópias de segurança, tamanho da fonte, tema. Ficam no arquivo de preferências do usuário do sistema (formato na seção 2.4). O nome é copiado em cada lote.

### 2.1 Criação do banco a partir da origem

- Copia `comentario` do CSV (todos, inclusive excluídos, com o motivo), `codigo` de `codigos.json`, `comentario_estado`, `ator_comentario` (na ordem original), `momento` e `aplicacao` de `mestre.jsonl` e `mestre.csv`.
- Aplicações de origem recebem ids 1..N na ordem do `mestre.jsonl` (linha a linha; dentro da linha, na ordem de `codigos`), por uma função única `numerarAplicacoes(registros)`, usada também pela Tarefa 7b. N = 7.937 nos dados reais.
- `fonte` da origem é gravada sem acento: `comentário` → `comentario`, `vídeo` → `video`, `pai` → `pai` (7.425 / 492 / 20). `camada = 'r17'` quando `fonte == 'vídeo'` e `regra == 'R17'` (387 aplicações; como em `consolidar.py`), senão `'literal'`. A regra de cada ator vem de `atores_por_regra` (vazia se ausente).
- A origem **não é normalizada**: aplicações `SEM` ficam como vieram (559), e comentários sem tema nem `SEM` (15 nos dados reais) também.
- `qdpx_guid`: GUIDs determinísticos (UUID v5 de `idProjeto` + tipo + chave; seção 2.10); só os vindos do ATLAS.ti são gravados, por evento `qdpx.guid` (v1.9). O banco nasce com a tabela vazia.
- (v1.8) O banco nasce v2 (seção 2), com `ator_info`, `esquema_agrupamento` e `projeto_config` vazias; a sugestão de atores e o esquema proposto entram na abertura para escrita (seção 2.7).

### 2.2 Regra do "SEM" (B2)

- Age só ao **compor** um lote a partir de operações do usuário. Desfazer, refazer, restaurar e reconstruir aplicam os eventos como estão.
- Ao compor, em qualquer camada (R3-1; na origem o `SEM` está sempre sozinho, e os 12 comentários só com R17 não têm `SEM`): se o lote acrescenta ou reativa uma aplicação diferente de `SEM` num comentário que tem `SEM` ativo, acrescenta `codigo.remover` desse `SEM`; se, ao fim do lote, o comentário não tem nenhuma aplicação ativa (nenhuma camada), acrescenta `codigo.adicionar` de `SEM` reativando a aplicação `SEM` antiga daquele comentário, se existir, ou criando uma nova com `fonte='programa'`.
- Alcance (v1.4): a regra só olha os comentários cujas aplicações o lote mudou (acrescentou, removeu ou reativou). Mudar posição, ironia, estado, origem, comentário rápido, atores ou anotações não cria nem remove `SEM`, porque a origem não é normalizada (seção 2.1) e um comentário sem tema não deve ganhar `SEM` por outra edição.
- `lote.aplicar` recusa operação direta sobre `SEM`.
- Contagens contam códigos distintos ativos por comentário, sem `SEM`, separando `literal` e `r17`.

### 2.3 Tabelas fora do registro (B16)

`esquema_agrupamento` (os esquemas salvos, todos rascunho desde a v1.8; seção 2.5), `grupo_verificar` e `grupo_membro` (vêm da origem) não nascem de eventos. "Reconstruir" copia essas tabelas do banco atual (v1.8: de banco v1 sem `esquema_agrupamento.atualizado_em`, a coluna vale `''`).

(v1.9, corrige a v1.8) `qdpx_guid` vem só de eventos `qdpx.guid` (seção 3.2) [I5]: "Reconstruir" e a montagem do estado num evento (`montarEstado`, usada pela importação e pelo pacote com o trabalho) **não a copiam**; refazem a tabela aplicando os eventos, e "Reconstruir" a compara com o banco atual, como `ator_info` e `projeto_config` (abaixo).

(v1.8) `ator_info` (eventos `ator.classificar`) e `projeto_config` (evento `esquema.ativar`) vêm de eventos: "Reconstruir" as refaz aplicando os eventos e compara as duas com o banco atual (seção 3.2). Tabela ausente no banco atual (banco v1 aberto só para leitura, seção 1.8) vale como vazia.

Exceção (v1.6, corrige a v1.5): `grupo_verificar.resposta_atual` vem de eventos (`verificar.responder`, seção 3.2). "Reconstruir" copia `grupo_verificar` com `resposta_atual = NULL` e compara a coluna depois de aplicar os eventos.

**Lista de atores de origem** de um alvo (v1.6; desde a v1.9, para achar o conflito (ii) de `verificar.responder`, seção 3.2, quando o comentário foi mexido à mão): o `antes` do primeiro evento `atores.mudar` daquele alvo (índice `evento_alvo`), ou a lista atual se não houver nenhum.

### 2.4 Preferências

Arquivo `<userData>/preferencias.json`, gravado por arquivo provisório + rename.

```ts
type Preferencias = {
  formato: 1;
  nome: string;
  modoAdministrador: boolean;
  tamanhoFonte: 'normal' | 'grande';
  tema: 'claro' | 'escuro';
  ultimoProjeto: string | null;
  abertoEm: Record<idProjeto, string>;
  filtrosSalvos: Record<idProjeto, { nome: string; filtro: FiltroTabela }[]>;
  pastaCopias: string | null;   // v1.6; padrão null
  intervaloBackup: 15 | 30 | 60;    // v1.9; minutos do backup periódico (seção 3.5); padrão 30
  pastaExportacao: string | null;   // v1.9; padrão null
}
```

Validado por zod. Arquivo ilegível (JSON quebrado ou fora do esquema) vira o padrão, e o original é guardado como `preferencias.json.invalido`; se esse já existe, como `preferencias.json.invalido-<data e hora>`, sem apagar o anterior (v1.4). Erro de leitura do disco (arquivo em uso, sem permissão) não conta como ilegível: o programa tenta de novo e, se falhar, recusa a ação sem mexer no arquivo (v1.4). `pastaCopias` (v1.6) é a pasta de cópias de segurança (seções 1 e 3.5): escolhida só pelo diálogo do principal (`backup.escolherPasta`), nunca aceita por `preferencias.mudar`; arquivo sem o campo continua válido e vale `null`. Na primeira abertura de um projeto para escrita sem `pastaCopias`, a interface oferece escolher a pasta ("Escolher pasta" / "Agora não"; "Agora não" não pergunta de novo nesta sessão). `FiltroTabela` está em `src/compartilhado/tipos.ts` (seção 4).

(v1.9) Arquivo sem `intervaloBackup` ou sem `pastaExportacao` continua válido e vale o padrão. `intervaloBackup` só aceita 15, 30 ou 60 (não há "desligado"); mudá-lo por `preferencias.mudar` reprograma a agenda do backup periódico na hora. `pastaExportacao` é a pasta inicial dos diálogos de salvar das exportações; sem ela, a pasta inicial é `Documentos/Sistemica`. Como `pastaCopias`, só o principal a grava, pelo canal `exportar.escolherPasta` (diálogo, ou `{ padrao: true }` para voltar a `null`); `preferencias.mudar` a recusa.

### 2.5 Esquema (v1.8)

```ts
type Esquema = {
  formato: 1;
  nome: string;                      // 1 a 80 grafemas depois de trim; único entre os esquemas salvos
  grupos: {                          // até 60; [] vale (esquema vazio)
    id: string;                      // ^[a-z0-9-]{1,40}$, único no esquema
    nome: string;                    // 1 a 80 grafemas depois de trim; único no esquema e diferente dos nomes de supercategoria
    modo: 'agrupar' | 'fundir';
    codigos: string[];               // pelo menos 1; cada código em no máximo um grupo; nunca SEM
  }[];
}
```

- **Nomes** (v1.8): o programa faz `trim` e conta de 1 a 80 grafemas (`Intl.Segmenter`). A unicidade dos nomes de grupo dentro de um esquema e a dos nomes de esquema entre os esquemas salvos ignoram maiúsculas e acentos. Essa mesma comparação vale para "diferente dos nomes de supercategoria".
- **Conferência com o livro** (v1.8). Acontece em `esquema.salvar`, em `esquema.ativar` e na criação do esquema proposto (seção 2.7). Cada código tem de existir no livro, estar ativo (`codigo.ativo = 1`) e não ser `SEM`. Nenhum nome de grupo pode ser igual ao nome de uma supercategoria atual. Um esquema que não passa é recusado com `Recusa`, exceto o proposto (abaixo). Um esquema salvo ou ativo que ficou velho, porque o livro mudou depois, nunca é recusado ao ser lido. Nas contas, os códigos que não estão mais ativos são ignorados, e um grupo que fica sem códigos some. Um grupo cujo nome agora coincide com o de uma supercategoria aparece com o sufixo " (grupo)". (Esclarecimento da v1.8, Tarefa 9a, sem mudar a versão: a base do nome é cortada a 72 grafemas, para o nome com o sufixo caber em 80; se o nome com o sufixo já existe no esquema, ou é outra supercategoria, o sufixo vira " (grupo 2)", " (grupo 3)"…, com a base cortada para caber em 80. Vale também para o esquema proposto abaixo e na seção 2.7.) No esquema proposto (seção 2.7; decidido na Tarefa 2b), a conferência não recusa: os códigos que faltam no livro, os desativados e o `SEM` são tirados; um grupo que fica sem códigos é tirado; um nome de grupo igual ao de uma supercategoria atual ganha o sufixo " (grupo)"; o resultado pode ficar sem nenhum grupo (esquema vazio, que vale). A descrição do lote registra os ids tirados, dos códigos e dos grupos (só os ids).

- O modo é de cada grupo. `agrupar`: o grupo vira uma supercategoria que contém as suas categorias. `fundir`: as categorias do grupo viram uma categoria só, com o nome do grupo, na supercategoria da categoria de menor `ordem` do livro (a fusão pode cruzar supercategorias). Categorias fora de grupo ficam como estão.
- Com esquema, as contagens seguem a seção 2.2: um comentário conta uma vez por categoria, por supercategoria e por grupo (união, nunca soma). Ids nas contas com prefixo: `grupo:<id>`, `super:<nome>`, `cat:<codigo>`.
- A edição continua nos códigos originais; nenhuma conta com esquema altera dados.
- Aplicar é evento: `esquema.ativar` (admin; backup `antes-esquema` antes, e falha do backup recusa; seções 3.2 e 3.5). Simular usa o mesmo cálculo sem gravar nada e não tem canal.
- `esquema_agrupamento` guarda os esquemas salvos (até 50), fora do registro (seção 2.3); salvar grava `atualizado_em`.
- **Ordem dos códigos de um grupo** (esclarecimento da v1.8, revisão final da Etapa 3, sem mudar a versão): a ordem não muda nenhuma conta. `esquema.salvar` e a criação do esquema proposto (seção 2.7) gravam os códigos de cada grupo na ordem do livro (`codigo.ordem`, empate pelo id). Um esquema salvo antes, com outra ordem, é lido como está e continua valendo (`esquema.ativar` o aplica como está gravado); quem compara dois esquemas ignora a ordem dos códigos dentro de cada grupo.

### 2.6 Bases das porcentagens (v1.8)

| Número | Base |
|---|---|
| Laje, Eduardo | os elegíveis (comentários não excluídos) do próprio vídeo |
| Os dois vídeos | o total de elegíveis dos dois vídeos |
| Posição e ironia por categoria | os comentários da categoria |
| Base 0 (recorte vazio) | mostra "sem dados", nunca `NaN` |

- **Temas presentes nas duas audiências**: as categorias (do recorte, com o esquema) com `>= 2%` dos elegíveis em cada um dos dois vídeos; o cálculo usa sempre os dois vídeos e segue o R17 do recorte. O quadro mostra "N de M", em que M é o número de categorias do recorte depois do esquema.
- **Com pelo menos um tema**: os comentários com ao menos uma categoria do recorte.
- As contagens seguem a seção 2.2 (sem `SEM`; `literal` e `r17` separados; "sem R17" tira a camada `r17`). Os excluídos ficam fora de tudo.

### 2.7 Sugestões embutidas (v1.8)

- `SUGESTAO_ATORES` (`src/origem/atores-sugestao.ts`): `Record<string, { pais: string; tipo: TipoAtor }>` (nome do ator → país e tipo), com os limites de `atores.classificar` (seção 4: nome de 1 a 200 caracteres, `pais` de 0 a 80, `tipo` do enum), sem texto de comentário nem contagem. (Esclarecimento da v1.8, revisão final da Etapa 3: a lista não tem entrada de pessoa sem país, que não sugeriria nada; esses atores aparecem com `fonte: 'nenhuma'`.) Na abertura para escrita (depois da migração e antes do esquema proposto, seção 1.8), um lote de eventos `ator.classificar` (seção 3.2), com autor `'programa'`, descrição "Sugestão de atores (versão <programa>)" (a versão do programa), `desfazivel = 0` e fora da pilha de desfazer, grava a sugestão (`fonte: 'sugestao'`) de cada ator que aparece em `ator_comentario`, tem entrada em `SUGESTAO_ATORES`, não tem linha de `ator_info` com `fonte = 'pesquisador'` e cuja linha de sugestão gravada falta ou difere da embutida. Nenhum ator nessas condições: nenhum lote. Como em `ponto.restaurar` (seção 3.4), é exceção à nota de `lote.desfazivel` da seção 2.
- Exibição em `atores.listar`: todos os atores de `ator_comentario` mais os que têm linha em `ator_info`. No banco v2, a linha de `ator_info` vale; a sugestão embutida só aparece (`fonte: 'sugestao'`) para ator sem linha; sem linha e sem sugestão, `fonte: 'nenhuma'`. No banco v1 aberto só para leitura (sem `ator_info`, seção 1.8), cada ator de `ator_comentario` leva o país e o tipo de `SUGESTAO_ATORES` com `fonte: 'sugestao'`, ou `fonte: 'nenhuma'` se a lista não o tem; nada é gravado.
- `ESQUEMA_PROPOSTO` (`src/origem/esquema-proposta.ts`): o esquema "proposta do especialista", só ids de código e nomes de grupo. É criado uma única vez por projeto: na abertura para escrita, se o registro não tem nenhum evento `esquema.propor`, o programa confere o esquema com o livro (seção 2.5: códigos que faltam no livro ou estão desativados são tirados, grupos que ficam vazios são tirados, nome igual ao de uma supercategoria ganha " (grupo)", e zero grupos vale), insere o esquema como rascunho em `esquema_agrupamento` (fora do registro, seção 2.3; os códigos de cada grupo na ordem do livro, seção 2.5) e, na mesma transação, grava um lote (autor `'programa'`, descrição "Esquema proposto criado", mais os ids tirados quando houver, entre parênteses: "códigos tirados por não estarem ativos no livro: …; grupos tirados por ficarem vazios: …") com o evento de registro `esquema.propor` (alvo idProjeto, `antes` `{}`, `depois` `{ nome }`; seção 3.2). Só a existência do evento decide: se o pesquisador apagar o esquema, ele não volta. Se um esquema salvo já tem o mesmo nome (sem maiúsculas nem acentos), o proposto recebe " (2)" (ou o primeiro número livre). Outros esquemas salvos não impedem a criação. Se já há 50 esquemas salvos, o esquema não é criado, mas o evento é gravado mesmo assim e o fato vai para `diario/erros.log`. Falha da transação: seção 1.8 (nada é gravado; tenta de novo na próxima abertura).
- (v1.9, D3) `HARMONIZACAO` (`src/origem/harmonizacao.ts`): `{ id: 'H1' | 'H2' | … | 'H9'; titulo: string; texto: string }[]`, as nove decisões de harmonização (v1.4) reescritas em paráfrase própria, **sem nenhum trecho de comentário**, sem aspas, sem exemplos de comentário e sem nome de pessoa que não seja figura pública já citada no livro. Não é dado da pesquisa e não vem do pacote (não há arquivo opcional novo). A conferência mecânica `scripts/conferir-harmonizacao.ts <original.md>` extrai do original todo trecho citado: entre `"…"`, `“…”`, `«…»`, `‘…’`, `„…“` e `'…'` (podendo atravessar linhas, até 600 caracteres), entre crases, em itálico (`*…*`, `_…_`) e as linhas de citação em bloco (`> …`). Normaliza (minúsculas, sem acentos, só letras e números, espaços únicos) e imprime só três contagens, nunca um trecho: os trechos de 4 palavras ou mais; quantas sequências de 4 palavras de algum deles aparecem no texto embutido (títulos e textos de `HARMONIZACAO` e `HARMONIZACAO_CRITERIO`), que tem de ser 0 (senão sai com erro); e, só para informação, quantos trechos de 1 a 3 palavras aparecem inteiros no texto embutido. Os apelidos da H4 ficam no texto como parte da regra (figuras públicas), aprovados pelo Alexandre. Roda só localmente contra o arquivo real (`tests/paridade/harmonizacao.test.ts`, com `SISTEMICA_DADOS_REAIS`; pula sem ele). O mesmo arquivo exporta `HARMONIZACAO_CRITERIO: string`, um parágrafo com o critério geral das nove decisões (também em paráfrase, sem trechos). `livro.regras` (seção 4) devolve os dois.

### 2.8 Planilha exportada (v1.9)

`exportar.planilha` (seção 4) gera xlsx, csv ou ods a partir do mesmo modelo (`lerModelo`), lido de uma cópia instantânea (seção 2), com os códigos originais e o grupo do esquema ativo (A14), nunca a simulação.

- **Abas do xlsx e do ods**, nesta ordem (as da seção 9 do desenho, no formato da v1.4): `Leia primeiro`, `Comentários`, `Códigos`, `Contagens`, `Livro de códigos`, `Excluídos` e a aba oculta `_sistemica` (só no xlsx). As colunas da v1.4 ficam iguais, na mesma ordem; as novas vêm no fim:
  - **Comentários**: depois das colunas 0/1 de código, `Estado de revisão` (rótulo de `ROTULO_ESTADO`), `Comentário rápido`, `Anotações` e `Grupos do esquema ativo`. `Anotações` traz as anotações ativas do comentário, por id, uma depois da outra, cada uma como `<autor> (<AAAA-MM-DD>): <texto>` (o texto pode ter várias linhas), separadas por LF. `Grupos do esquema ativo` traz os nomes dos grupos do esquema ativo (como ele vale com o livro atual, seção 2.5) que contêm algum código ativo da camada literal do comentário (a mesma camada das colunas 0/1), na ordem do esquema, separados por ` | `; vazio sem esquema ativo.
  - **Códigos**: depois de `ID da aplicação`, `Grupo do esquema ativo` (o nome do grupo do código, vazio se nenhum ou sem esquema ativo) e `Retirar` (sempre vazia na exportação; seção 2.9).
  - **Leia primeiro**: além das linhas da v1.4, as linhas `Projeto`, `Último evento`, `Hash do último evento` (a marca de reserva), `Esquema ativo` (o nome, ou "nenhum") e, na vista filtrada, `Vista filtrada` ("N de M comentários" e a descrição do filtro).
  - **`_sistemica`** (oculta): linhas chave/valor `formato` (2), `idProjeto`, `ultimoEvento`, `hashUltimoEvento` e `vista` (`sim` ou `nao`).
- **Códigos inativos** (`codigo.ativo = 0`, por exemplo um `codigo.criar` desfeito) não são exportados: não têm coluna 0/1 nem linha no Livro de códigos ou nas Contagens.
- **Célula longa** [C3]: nenhuma célula passa de 32.767 unidades UTF-16 (o limite do Excel). Texto maior é cortado por grafema e termina com a marca "… (cortado: veja na ficha)", contada dentro do limite; na prática só `Anotações` chega lá. Célula cortada nunca é importada (seção 2.9).
- **Vista filtrada**: Comentários e Códigos só com os comentários da vista, na ordem da vista; Contagens com as mesmas fórmulas, sobre as linhas da vista; Excluídos só com o cabeçalho e a nota "Vista filtrada: os excluídos não entram"; a linha `Vista filtrada` da Leia primeiro; `vista` = `sim`. Alvo da vista que não existe recusa a exportação sem criar arquivo.
- **csv**: só a aba Comentários, com as mesmas colunas, UTF-8 com BOM, linhas em CRLF, separador `;` (padrão) ou `,`, número não inteiro com a vírgula decimal quando o separador é `;`, e o apóstrofo de `PERIGOSO` (seção 4, `exportar.tabela`). **xlsx e ods**: texto intacto, sempre célula de texto ou de número, nunca fórmula vinda de dado (as fórmulas de Contagens são do programa; no ods, Contagens tem números fixos, como na Etapa 3).
- **Nome sugerido**: `Sistemica - tabela mestre - AAAA-MM-DD - e<n>[ - vista filtrada].<xlsx|csv|ods>` (`n` = último evento), saneado pela regra de nome de arquivo da seção 4.

### 2.9 Importação da planilha (v1.9; A11)

Só o xlsx exportado pelo Sistemica é importado (csv e ods ficam fora, X1). A análise roda numa thread (seção 4, trabalhos) e não grava nada; aplicar é um lote só (abaixo).

**Marca obrigatória.** Lida da `_sistemica` e, sem ela, das linhas `Projeto`, `Último evento` e `Hash do último evento` da Leia primeiro; sem as duas, `Recusa`. Também é `Recusa`: `idProjeto` diferente do projeto aberto, ou evento `ultimoEvento` que não existe no banco ou cujo hash difere de `hashUltimoEvento`. O `formato` não decide a leitura: as colunas de cada aba são achadas pelo cabeçalho (a marca de reserva não tem formato); coluna importável ausente só deixa de importar aquele campo, com um aviso; cabeçalho repetido numa aba vale a primeira coluna com aquele nome, com um aviso.

**Normalizador único de célula** [C3], aplicado igual à base, ao arquivo e ao atual antes de comparar, e ao valor gravado:
- `richText` vira o texto concatenado; hiperlink vira o texto mostrado;
- escapes `_xHHHH_` são decodificados **uma vez só**, da esquerda para a direita, sem reler o resultado; `_x005F_` vira `_`, então `_x005F_x000D_` dá o texto literal `_x000D_`. (Tarefa 3) Essa decodificação única é a do leitor do ExcelJS, que já a faz; o normalizador não decodifica de novo. Na ida, o xlsx escreve todo `_` que começa um `_xHHHH_` literal como `_x005F_`; o ods não tem esse mecanismo e leva o texto como está;
- (Tarefa 3) surrogate solto vira U+FFFD (o `node:sqlite` já grava assim, e o exportador também);
- CRLF e CR viram LF;
- (Tarefa 3) os caracteres de controle U+0000 a U+001F, salvo tabulação e LF, e U+007F são tirados (o ExcelJS os apaga ao gravar; sem isso, a volta acusaria mudança falsa); na exportação do xlsx e do ods, CR e CRLF já saem como LF (o csv sai byte a byte);
- número vira texto (`String(n)`, sem notação científica até 15 dígitos);
- **data, fórmula, booleano e erro** (`TRUE`/`FALSE`, `#N/A` e afins): numa coluna importada são erro do item ("fórmula não é importada"; o resultado guardado de uma fórmula nunca é lido); numa coluna só conferida são aviso;
- `trim` do início e do fim da célula inteira (espaços internos e a forma Unicode ficam como estão; nada de NFC);
- vazio e célula ausente valem `''`;
- `Posição` e `Estado de revisão` são comparados sem maiúsculas nem acentos contra os rótulos de `ROTULO_POSICAO` e `ROTULO_ESTADO`; rótulo desconhecido é erro do item [menor].

O valor gravado é o normalizado, então reexportar depois de importar mostra a célula normalizada (sem espaços nas pontas, quebras em LF): diferença conhecida, não é perda.

**Correspondência**: Comentários por vídeo + ID; Códigos por `ID da aplicação`. **Três vias por campo**: base = estado no evento `ultimoEvento` da marca (montado pela origem com os eventos até ele, seção 2.3; o atual quando é o último), arquivo e atual. `base = arquivo` → nada; `base ≠ arquivo` e `atual = arquivo` → nada; `base ≠ arquivo` e `atual = base` → **muda** (marcado); `atual ≠ base` e `atual ≠ arquivo` → **conflito** (desmarcado). Linha ausente nunca significa remoção: linha apagada em Códigos não muda nada e vira um aviso com a contagem.

**Linha desalinhada** [C3] não importa nada (nem `Retirar`) e é um erro do item, com aba e linha:
- `Vídeo` que não é Laje nem Eduardo, ou `ID` vazio;
- em Comentários, `Texto original` (normalizado) diferente do texto da base para aquele vídeo + ID;
- em Códigos, `ID da aplicação` que não é um inteiro; ou, numa linha com `ID da aplicação`, `Vídeo` + `ID` diferentes do comentário daquela aplicação, ou `Código` diferente do código daquela aplicação.

Célula preenchida à direita da última coluna com cabeçalho não desalinha a linha (é comum anotar ao lado): é ignorada, com um aviso com a contagem.

**O que se importa**:
- aba **Códigos**: linha sem `ID da aplicação` → `codigo.adicionar` (`codigo` = coluna `Código`, `citacao` = `Citação literal`, `fonte: 'especialista'`, `camada: 'literal'`); igual (mesmo comentário, código e citação) a uma aplicação ativa no atual → nada; citação que não está no texto do comentário → aceita, com aviso; comentário que não está na aba Comentários do arquivo: com `vista = sim` e o comentário existente e elegível, aceito com o aviso "fora da vista exportada" [menor]; com `vista = nao` e o comentário existente e elegível (a linha dele foi apagada), aceito com o aviso "sem linha na aba Comentários"; comentário excluído ou que não existe no projeto → erro do item. `Retirar` = `x` ou `X` (depois de `trim`) numa linha com `ID da aplicação` → `codigo.remover` daquela aplicação; já inativa no atual → nada, com aviso; vazio não faz nada (D5);
- aba **Comentários**: `Posição`, `Estado de revisão` e `Comentário rápido`, em três vias; `Anotações`: só texto **acrescentado ao fim** da célula [I6]. Se o arquivo não começa com a base, nada, com aviso. Senão, o resto (sem as quebras das pontas) é o acréscimo, e dele sai o que já existe nas anotações ativas atuais, nesta ordem: (1) o acréscimo inteiro igual ao texto de uma anotação ativa, ou à forma exportada dela (`<autor> (<data>): <texto>`) → nada; (2) senão, linha por linha, sai cada linha igual a uma linha de anotação ativa ou à primeira linha da forma exportada, com um aviso com a contagem de linhas tiradas por já existirem. O que sobra, sem as quebras das pontas e se não vazio, vira **uma** `anotacao.criar` (importar o mesmo arquivo duas vezes não duplica, nem com anotação de várias linhas). Qualquer outra mudança na célula de Anotações vira aviso. Célula cortada com a marca da seção 2.8 → aviso, nada [C3].

**Só se confere** (diferença vira aviso, com aba, linha e coluna) [I6]: os metadados (fora o `Texto original`, que desalinha a linha), as colunas 0/1 de código, `Citação literal` mudada numa linha com `ID da aplicação`, e `Grupos do esquema ativo` / `Grupo do esquema ativo`.

**Erros do item** (o item não entra; os outros seguem) [I6]:
- `ID da aplicação` repetido (linha copiada), inexistente ou de outro comentário;
- vídeo + ID repetido em Comentários: as duas linhas são ignoradas;
- `Retirar` com outro valor que não `x`, `X` ou vazio, ou `Retirar` numa aplicação de `SEM`;
- código desconhecido, inativo ou `SEM`;
- linha nova em Códigos para comentário excluído ou que não existe no projeto;
- citação com mais de 10.000 caracteres [I4];
- data, fórmula, booleano ou célula de erro numa coluna importada;
- rótulo de Posição ou de Estado desconhecido;
- `Comentário rápido` ou anotação acima do limite de `OperacaoZ`;
- linha desalinhada (acima);
- **regra geral**: a análise valida cada operação montada com `OperacaoZ` (seção 4); a que não passa é erro do item, com aba, linha e coluna.

Avisos e erros citam só aba, linha, coluna, rótulo do comentário (`Laje C0001`) e id de código, nunca texto; avisos do mesmo tipo são agregados (contagem mais os 20 primeiros rótulos, "e mais N"); `erros` guarda no máximo 500 entradas, e a última diz "e mais N erros".

**Tetos** [I7], contados nos bytes reais: arquivo até 64 MiB; até 256 entradas no zip; cada entrada descompactada até 128 MiB; total descompactado até 256 MiB; Comentários até 5.000 linhas não vazias, Códigos até 30.000 (linhas vazias não contam e são ignoradas); cada aba até 200 colunas e 1.000 mesclagens; célula até 32.767 unidades UTF-16. A leitura é em fluxo e para ao passar de um teto (`Recusa`); o ExcelJS recebe um zip remontado só com as entradas conferidas. Zip com entrada repetida, cifrada, igual a outra sem diferenciar maiúsculas, com `..`, absoluta ou com `\`, e XML com `<!DOCTYPE`/`<!ENTITY`, declarado em outra codificação que não UTF-8 ou com BOM UTF-16 → `Recusa`. Falha de leitura vai para `diario/erros.log` só com a classe e o código do erro [I14].

**Análise** (`AnaliseImportacao`, seção 4): fica na memória do principal, **uma por projeto** (uma nova substitui a anterior), e é apagada ao fechar o projeto, por `importar.descartar` e depois de aplicar. `eventoAtual` e `hashAtual` são os do último evento **da cópia instantânea** de que a análise partiu (a interface descarrega as edições pendentes antes de pedir a análise, como antes de restaurar). Os itens que dependem de outro (a aplicação de um código criado pelo arquivo, no QDPX) levam o id dele em `dependeDe` [I2].

**Aplicar** (`importar.aplicar`): os itens escolhidos viram **um** lote do motor, desfazível num passo (seção 3.3): primeiro o evento de registro `importacao.aplicar` (seção 3.2), depois `codigo.criar`, `categoria.renomear` e o resto, com a regra do SEM (seção 2.2) e os `qdpx.guid`. Um `qdpx.guid` só é gravado se a operação a que ele pertence gerou evento (a operação pulada por já estar no estado final não grava o GUID), e os `qdpx.guid` não contam para "nenhum evento de dados". O principal valida de novo cada operação vinda da thread (zod) [I4]; recusa (`Recusa`, nada gravado) se um escolhido depende de um não escolhido (com os rótulos) [I2] e se as operações passam de **5.000** ("Escolha no máximo 5.000 mudanças por vez") [I4]. Faz o backup `antes-importacao` (falha recusa; seção 3.5), recusa se o projeto fechou durante o backup e, **dentro da transação, reconfere o número e o hash do último evento** contra `eventoAtual` e `hashAtual` (mudou → `Recusa`) [I4]. Se nenhum evento de dados resulta (tudo já no estado final), nada é gravado (`lote: 0`), e o backup fica [I3].

### 2.10 QDPX (v1.9; Q1, Q2)

`exportar.qdpx` (seção 4) gera um `.qdpx` (zip com `project.qde` e `sources/`) para o ATLAS.ti; `importar.analisar` com `formato: 'qdpx'` lê o que o ATLAS.ti devolve. Nome sugerido: `Sistemica - QDPX - AAAA-MM-DD - e<n>.qdpx`.

**Ida** [C2, I13]:
- Um documento por comentário elegível (não excluído), com o nome do rótulo (`Laje C0001`); o texto vai só no `.txt` de `sources/`, em UTF-8 **sem BOM** e **só com LF**. O **texto do documento** (revisão da Tarefa 8) é o do comentário sem um U+FEFF no começo (um leitor o tomaria por BOM) e com CRLF e CR trocados por LF (`paraLF`, `src/exportar/qdpx.ts`). As posições são calculadas no texto do documento, em **pontos de código**, `ini` inclusivo e `fim` exclusivo, com `fim` nunca além do total de pontos, e convertidas de volta para o texto original na volta (o mapa de `paraLF`). O `project.qde` não leva texto de comentário nem citação, e duas exportações do mesmo estado dão o mesmo `project.qde` (sem datas).
- **Trecho** de uma aplicação (revisão da Tarefa 8; uma função só, `trechoDaCitacao`, para a ida e a volta): a citação, com CRLF e CR trocados por LF, procurada no texto do documento:
  - (a) a primeira ocorrência exata dá `ini`–`fim`;
  - (b) senão, se a citação tem reticências (`…` ou três pontos ou mais), ela é partida nas reticências, que levam junto os espaços em volta e um `[ ]` ou `( )` que as envolva; cada parte é aparada, e as vazias saem; sem nenhuma parte, o documento inteiro;
  - (c) a janela mais curta: cada ocorrência da primeira parte, em ordem, é um começo; a partir dele, cada parte seguinte é a primeira ocorrência a partir do fim da anterior; das janelas completas (do começo da primeira parte ao fim da última; com uma parte só, é ela), fica a mais curta em pontos de código e, no empate, a mais à esquerda; sem nenhuma janela completa, o documento inteiro;
  - (d) uma parte com menos de 3 pontos de código, depois de aparada, dá o documento inteiro.
  Citação vazia, com metade de surrogate sem par, ou que não se acha dá o documento inteiro (`0`–número de pontos de código do texto do documento). Uma ocorrência que começaria ou terminaria no meio de um par substituto não conta.
- **Texto vazio** (revisão da Tarefa 8): o documento vai sem seleção; as aplicações dele ficam fora do arquivo (o ATLAS.ti não tem seleção vazia).
- **Uma `PlainTextSelection` por (documento, trecho)** e, dentro dela, **uma `Coding` por código** (o código literal e a sua variante R17 são códigos diferentes). Quando duas aplicações ativas do mesmo código caem no mesmo trecho, a `Coding` leva o GUID da de menor `aplicacaoId`. `SEM` não vai. A seleção não leva `name`.
- Códigos: supercategorias como códigos-pai não codificáveis; cada código ativo da origem ou criado depois como filho da sua supercategoria; a camada R17 como códigos próprios (`<nome> (R17)`), filhos de "Temas do vídeo (R17)" e reunidos num conjunto de códigos com esse nome (só os códigos com alguma aplicação R17 exportada; sem nenhuma, não há o pai nem o conjunto). Conjuntos de documentos por vídeo, posição e estado, só os que têm membros (só na ida). Usuário "Sistemica".
- **Nomes únicos** (revisão da Tarefa 8): os nomes de todos os códigos do arquivo (pais de supercategoria, códigos, variantes R17 e "Temas do vídeo (R17)") têm de ser diferentes pela comparação de nomes do programa (`chaveNome`: sem espaços nas pontas, maiúsculas nem acentos). Dois iguais recusam a exportação.
- **Marca** na nota "Sistemica" e, de reserva, na descrição do conjunto de códigos "Sistemica" e na `Description` do `Project` (o último filho dele, como no esquema do REFI-QDA; revisão da Tarefa 8): o JSON da marca (`{ v, idProjeto, ultimoEvento, hashUltimoEvento }`, com `v` = 1, a versão do formato da ida) [I13]. Na volta, sem nenhuma das três, `Recusa`; marca sem `v` vale 1; `v` diferente de 1 → `Recusa`.
- **Recusas da exportação** (revisão da Tarefa 8): id de código reservado (abaixo), dois códigos com o mesmo nome e GUID calculado repetido. A thread devolve a recusa como dado, e o canal responde `{ erro: <mensagem> }`, sem arquivo e sem `.parcial`. A mensagem cita só chaves da tabela abaixo e ids de código, nunca texto de comentário.

**Identidades** [D1]. Todo GUID é UUID v5 com `NAMESPACE_SISTEMICA = 'd78f3964-ae58-4812-9af0-dff0e1f73bd6'` (fixo, em `src/exportar/guid.ts`) e o nome `<idProjeto>|<tipo>|<chave>`, com o par da tabela. Um GUID gravado em `qdpx_guid` vence o calculado **só nos pares marcados "sim"** abaixo (revisão da Tarefa 8). `<v>` é `L` ou `E`; `<id>` é o id do comentário ou do código; `ini` e `fim` como acima.

| Objeto | `tipo` | `chave` | Em `qdpx_guid`? |
|---|---|---|---|
| Documento (`TextSource`) de um comentário | `documento` | `<v>:<id>` | não (os nossos são sempre calculados) |
| `PlainTextSelection` | `selecao` | `trecho:<v>:<id>:<ini>-<fim>` | sim, quando o ATLAS.ti criou a seleção |
| `Coding` | `selecao` | `codificacao:<aplicacaoId>` | sim, quando o ATLAS.ti criou a codificação (a chave usa o `aplicacaoId` novo) |
| Código | `codigo` | `<id>` | sim, para código criado no ATLAS.ti (`ATLAS-<n>`) |
| Variante R17 de um código | `codigo` | `r17:<id>` | não |
| Código-pai de supercategoria | `codigo` | `super:<nome da supercategoria>` | não |
| Código-pai "Temas do vídeo (R17)" | `codigo` | `pai-r17` | não |
| Conjunto de documentos por vídeo, posição e estado | `conjunto` | `video:<v>`, `posicao:<A\|C\|I>`, `estado:<estado>` | não |
| Conjunto de códigos "Temas do vídeo (R17)" e "Sistemica" | `conjunto` | `codigos:r17`, `codigos:sistemica` | não |
| Nota "Sistemica" | `nota` | `sistemica` | não |
| Usuário | `usuario` | `<nome>` limpo e cortado como no `motivo` (abaixo; o nosso é `Sistemica`) | sim, para usuário vindo do ATLAS.ti |

- **Ids reservados** (revisão da Tarefa 8): um id de código não pode começar com `super:` nem com `r17:`, nem ser `pai-r17` (teria a chave de outro objeto). `codigo.criar` o recusa (`Recusa` em `lote.aplicar`; erro do item na importação), e a exportação também.
- **GUIDs únicos** (revisão da Tarefa 8): a exportação resolve os GUIDs de todos os objetos de uma vez. Dois objetos com o mesmo GUID calculado recusam a exportação. Um GUID gravado só vale se tem a forma de GUID (`8-4-4-4-12` em hexadecimal, com ou sem chaves, qualquer caixa) e não é o GUID calculado de outro objeto nem o gravado, já aceito, de outro par; senão vale o calculado. No arquivo, os GUIDs saem sem chaves e em maiúsculas; a volta os compara sem diferenciar maiúsculas nem chaves.
- A importação (Tarefa 9) **nunca grava** em `qdpx_guid` um GUID que já está em uso: nem o calculado de outro objeto, nem um gravado de outro par (revisão da Tarefa 8). O GUID é guardado canônico (minúsculas, sem chaves); um par (tipo, chave) que já tem outro GUID não é sobrescrito, e um GUID já guardado sob outro par também não é gravado de novo: nos dois casos, aviso agregado (revisão da Tarefa 6).

`qdpx_guid` guarda só GUIDs vindos do ATLAS.ti, pelos eventos `qdpx.guid` (seção 3.2) do lote da importação. Como o `CHECK` de `tipo` só aceita `documento`, `codigo`, `selecao` e `usuario` e não há migração, só esses quatro tipos vão para a tabela; `conjunto` e `nota` só nomeiam GUIDs da ida.

**Volta** [I1, I13]: só acréscimo e retirada de código, renomeação e código novo.
- **Documentos e códigos** casam primeiro pelo GUID e, sem casar, pelo nome (documento pelo rótulo `Laje C0001`; código pelo nome atual). Um `.txt` com BOM no começo tem o BOM ignorado. O texto confere quando é igual ao texto do documento (o do comentário por `paraLF`), ignorada a quebra final que o ATLAS.ti acrescenta (revisão da Tarefa 8).
- **Codificações**: casam primeiro pelo GUID da `Coding`, e o casamento por GUID exige o mesmo código; o que sobra casa por (documento, código, trecho). Só o que não casa vira acréscimo (`codigo.adicionar`, `fonte: 'especialista'`, `camada: 'literal'`, citação = o trecho exato no texto original) ou retirada (`codigo.remover`). `Coding` que casa pelo GUID com o trecho mudado (seleção redimensionada) → nada, aviso com a contagem.
- **Retirada** de uma aplicação nossa só quando nenhuma `Coding` do arquivo tem o mesmo (documento, código, trecho), e só em documento presente e com texto que confere (a quebra final que o ATLAS.ti acrescenta é ignorada na conferência). Nunca há retirada, só um aviso com a contagem, quando: o documento falta (entre os documentos dos comentários elegíveis); o texto difere; o código nosso não está no arquivo (apagado no ATLAS.ti); o conjunto R17 foi apagado. Com o pai de supercategoria fora do arquivo (e o código presente), a retirada vem desmarcada, com aviso (seção 4.3, volta real). Código R17 só se retira; codificação nova num código R17 é aviso. Codificação num código-pai de supercategoria (ou num pai renomeado) é aviso [menor]. (Revisão da Tarefa 8) Nunca se infere retirada num documento cujo texto é vazio: a ida não leva as aplicações dele.
- **Renomeação**: código nosso renomeado no ATLAS.ti → `categoria.renomear` (seção 3.2), com a mesma validação (1 a 80 grafemas depois de `trim`; diferente, sem maiúsculas nem acentos, do nome de qualquer outro código, ativo ou inativo); nome que termina em " (R17)" (sem diferenciar maiúsculas) é erro do item. Variante R17 renomeada, pai de supercategoria renomeado ou pai "Temas do vídeo (R17)" renomeado → aviso, nada.
- **Código novo** do ATLAS.ti → `codigo.criar` com `definicao: ''`, na supercategoria do pai quando ele é uma das nossas, senão em "Novos do ATLAS.ti", mais as aplicações dele, que dependem do item do `codigo.criar` (`dependeDe`). O id é `ATLAS-<n>`: um código inativo `ATLAS-<n>` que case pelo GUID ou pelo nome é reaproveitado (o `codigo.criar` o reativa, seção 3.2); senão, o primeiro `n` livre. O nome segue a validação da renomeação acima, e um código inativo conta como colisão, exceto o reaproveitado. Código novo filho de "Temas do vídeo (R17)" → aviso, não é criado.
- **Usuário**: o nome do usuário do ATLAS.ti de cada codificação vai no `motivo` do evento (`ATLAS.ti: <nome>`), sem caracteres de controle e cortado em 80 grafemas (vazio vira "sem nome"). A chave `usuario` + `<nome>` de `qdpx_guid` usa esse mesmo nome limpo e cortado. O `name` de uma `PlainTextSelection` (o ATLAS.ti põe ali o trecho) **nunca é guardado** nem citado [I14].
- `Selection` sem `Coding` é ignorada. Memos novos: um aviso. Caminhos no zip sem diferenciar maiúsculas; `internal://<arquivo>` resolvido pelo nome; entradas `.docx` ignoradas sem descompactar.
- Três vias, conflitos, erros do item (com a mesma regra geral de `OperacaoZ`), análise e aplicar como na seção 2.9.
- **Tetos**: 20.000 entradas; `project.qde` até 64 MiB; cada `.txt` até 1 MiB; 512 MiB descompactados no total; mais as regras de zip e de XML da seção 2.9. O XML é lido com `saxes`.

## 3. Eventos, lotes e desfazer

### 3.1 Princípios
- Toda mudança acontece por um lote, na **mesma transação** que muda as tabelas de estado. Se falha, nada muda.
- Eventos nunca são apagados nem editados; migrações nunca reescrevem eventos, e versões antigas de conteúdo são lidas para sempre.
- Cada evento é autossuficiente: `antes` e `depois` bastam para desfazer ou refazer.
- **Classes** (B3): eventos de **dados** (mudam o estado da análise; são desfazíveis e compensados na restauração) e de **registro** (`projeto.criar`, `ponto.criar`, `ponto.restaurar`, v1.8, `projeto.migrar` e `esquema.propor` e, v1.9, `importacao.aplicar`; nunca desfeitos nem compensados). A coluna da seção 3.2 diz a classe de cada tipo. A operação `codigo.reativar` da seção 4 gera um evento `codigo.adicionar` com o `aplicacaoId` existente.
- (v1.9, corrige a nota de `lote.desfazivel` da seção 2) [I3] `desfazivel = 0` vale para os lotes só com eventos de registro e para as exceções listadas (o lote da sugestão de atores, seção 2.7, e o dos inversos de restaurar ponto, seção 3.4). Um lote com eventos de registro **e** de dados (a importação, seção 2.9) é desfazível (`desfazivel = 1`): desfazer inverte só os eventos de dados, e os de registro ficam como estão (o lote de desfazer e o de refazer só têm eventos de dados). Restaurar ponto e "Reconstruir" também ignoram os eventos de registro.
- **Hash** (B7): `hash = sha256(hash_anterior ‖ campos)`, em que `campos` é a concatenação, sem nova serialização, dos bytes guardados de: n, lote, autor do lote, criado_em do lote, desfaz_lote do lote, classe, tipo, versao, alvo, antes, depois, motivo; cada campo precedido pelo seu tamanho em bytes (decimal) e `:`; campo nulo (como `desfaz_lote` vazio) entra como `0:`, sem bytes. O primeiro evento usa `hash_anterior = '0' × 64`. Falha da cadeia ao abrir leva a somente leitura com restauração guiada.
- (v1.6) Matar o processo no meio de um backup, de uma restauração de backup ou de uma restauração de ponto deixa o projeto abrível e igual ao de antes ou ao de depois.

### 3.2 Tipos

| Tipo | Classe | alvo | antes / depois |
|---|---|---|---|
| `projeto.criar` | registro | idProjeto | `{}` / `{ formato, numeros }` |
| `projeto.migrar` (v1.8) | registro | idProjeto | `{ de: 1 }` / `{ para: 2 }`; gravado na transação da migração (seção 1.8) |
| `esquema.propor` (v1.8) | registro | idProjeto | `{}` / `{ nome }`; gravado na transação que insere o esquema proposto como rascunho, uma vez por projeto (seção 2.7) |
| `codigo.adicionar` | dados | `L:C0001` | `null` / `{ aplicacaoId, codigo, citacao, fonte, regra, trecho_video, camada }`; com `aplicacaoId` existente reativa a linha; com id novo insere com aquele id |
| `codigo.remover` | dados | `L:C0001` | `{ aplicacaoId, ... }` / `null` (desativa) |
| `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `origem.mudar`, `comentario_rapido.mudar` | dados | `L:C0001` | valor anterior / novo |
| `atores.mudar` | dados | `L:C0001` | lista ordenada anterior (com regra) / nova |
| `anotacao.criar`, `anotacao.editar`, `anotacao.remover` | dados | `L:C0001` | `null` ou `{ anotacaoId, autor, criada_em, texto }` / idem |
| `codigo.criar` | dados | `codigo:<id>` | `null` / `{ id, nome, supercategoria, ordem, definicao }` (também quando reaproveita um código inativo, seção 2.10) |
| `categoria.renomear` | dados | `codigo:<id>` | nome anterior / novo |
| `esquema.ativar` | dados | `projeto:esquema_ativo` | (v1.8) `Esquema` completo (seção 2.5) ou `null` / idem: o ativo anterior / o novo (`null` = nenhum esquema ativo) |
| `ator.classificar` (v1.8) | dados | `ator:<nome>` | `{ pais, tipo, fonte }` ou `null` / idem (`null` = sem linha em `ator_info`) |
| `verificar.responder` | dados | `grupo:<id>` | resposta vigente / nova (`'sim'`, `'nao'`, `null`); um só por lote, depois dos inversos das operações da resposta vigente e antes das operações da nova (abaixo) |
| `qdpx.guid` | dados | `qdpx:<tipo>:<chave>` | guid anterior / novo (`null` = sem linha); `tipo` e `chave` como na seção 2.10 |
| `importacao.aplicar` (v1.9: registro) | registro | `arquivo:<sha256>` (do arquivo importado) | `{}` / `{ formato: 'xlsx' \| 'qdpx', arquivo /* só o nome, sem pasta */, linhaDeBase: { idProjeto, ultimoEvento, hashUltimoEvento }, resumo: { itens: number; operacoes: number } }`; o primeiro evento do lote da importação (seção 2.9) |
| `ponto.criar` | registro | `ponto:<id>` | `null` / `{ nome, evento, automatico }` |
| `ponto.restaurar` | registro | `ponto:<id>` | `{ eventoAtual }` / `{ eventoDoPonto }` |

Um lote de desfazer contém os eventos inversos (antes e depois trocados), em ordem inversa, e tem `desfaz_lote` preenchido.

**Aplicação de cada tipo** (frente = aplicar o evento; inverso = aplicar o evento com `antes` e `depois` trocados):
- `codigo.adicionar` frente: se `depois.aplicacaoId` existe, `ativa = 1` (confere que codigo e camada batem); senão insere com esse id e `proveniencia = 'evento:<n>'`. Inverso: `ativa = 0`.
- `codigo.remover` frente: `ativa = 0`; inverso: `ativa = 1`.
- `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `origem.mudar` (`origem_declarada`), `comentario_rapido.mudar`: coluna = `depois` (frente) ou `antes` (inverso).
- `atores.mudar`: apaga e regrava `ator_comentario` do alvo com a lista (frente `depois`, inverso `antes`).
- `anotacao.criar` frente: insere com `anotacaoId`; inverso: `ativa = 0`. `anotacao.editar`: texto. `anotacao.remover` frente `ativa = 0`, inverso `ativa = 1`.
- `codigo.criar` frente: insere; se o id já existe inativo e não é da origem (um `codigo.criar` desfeito, como no refazer), reativa a linha (`ativo = 1`) com o nome, a supercategoria, a ordem e a definição do `depois`; inverso `ativo = 0`. O `antes` é sempre `null`, porque um código inativo vale como ausente na conferência de conflito (seção 3.3); por isso o reaproveitamento de um `ATLAS-<n>` inativo pela importação do QDPX (seção 2.10) é um `codigo.criar` comum. `categoria.renomear`: nome.
- (v1.9) `categoria.renomear` ao compor: o nome novo, depois de `trim`, tem de 1 a 80 grafemas (`Intl.Segmenter`) e é diferente, sem maiúsculas nem acentos, do nome de qualquer **outro** código da tabela `codigo`, ativo ou inativo (o próprio código não conta; nomes de supercategoria e de grupos de esquema não entram na comparação); senão, `Recusa`. Nome igual ao atual é operação já no estado final (pulada); `SEM` não se renomeia (seção 2.2). Admin (seção 4). A mesma validação vale para o nome de um `codigo.criar`.
- (v1.9) `qdpx.guid`: frente grava a linha `qdpx_guid(tipo, chave)` com `depois` ou apaga a linha quando `depois` é `null`; inverso, o mesmo com `antes`. A conferência de conflito da seção 3.3 compara a coluna `guid` (linha ausente = `null`).
- (v1.9) `importacao.aplicar` é de registro e não muda estado; se, num lote de importação, nenhum evento de dados resulta, nada é gravado (`lote: 0`), nem o `importacao.aplicar` [I3].
- `verificar.responder` (v1.6): frente `grupo_verificar.resposta_atual = depois` (`'sim'`, `'nao'` ou `NULL`); inverso `= antes`.
- `esquema.ativar` (v1.8): frente grava `projeto_config('esquema_ativo')` com `depois` ou apaga a linha quando `depois` é `null`; inverso, o mesmo com `antes`. `valor` guarda os bytes do JSON de `depois` (ou de `antes`) exatamente como estão no evento, sem nova serialização, e a conferência de conflito da seção 3.3 compara as cadeias.
- `ator.classificar` (v1.8): frente grava a linha de `ator_info` do ator com `depois` ou apaga a linha quando `depois` é `null`; inverso, o mesmo com `antes`.
- Eventos de classe `registro` não mudam estado (a migração muda o esquema do banco na mesma transação do `projeto.migrar`, seção 1.8, mas não o estado da análise).

**Reconstruir** (v1.8) compara também `ator_info` e `projeto_config` e, v1.9, `qdpx_guid` (seção 2.3).

**`mudou`** (v1.8): `ResultadoLote` e os resultados de desfazer, refazer e restaurar ponto ganham `mudou: ('esquema' | 'atores' | 'livro')[]`: `'esquema'` quando o lote gravado tem algum evento `esquema.ativar`; `'atores'` quando tem algum `ator.classificar` ou `atores.mudar` (a lista de `atores.listar` sai de `ator_comentario` e de `ator_info`); (v1.9) `'livro'` quando tem algum `categoria.renomear` ou `codigo.criar`. Vazio quando nada disso mudou. Depois de um lote, desfazer, refazer ou restaurar ponto, a interface relê só o que `mudou` lista (`esquema.ativo` para `'esquema'`, `atores.listar` para `'atores'`, `livro.obter` para `'livro'`); depois de `recarregarTudo` (inclusive o da restauração de backup), relê sempre todos.

**`verificar.responder`** (v1.6, corrige a 1.3). A resposta nova grava num só lote, nesta ordem:
- (a) os inversos, em ordem inversa, dos eventos de dados que vêm **depois** do evento `verificar.responder` daquele grupo no **lote da resposta vigente**. Esses eventos são as operações da resposta vigente, inclusive os de `SEM` e os `estado.mudar` compostos com elas. O próprio `verificar.responder` e os eventos antes dele não entram: um lote de resposta também guarda os inversos da resposta anterior, e eles não podem ser invertidos de novo (senão, a partir da terceira resposta, uma resposta antiga voltaria). O **lote da resposta vigente** (corrigido na revisão da Tarefa 5) é o lote original de resposta que ainda está valendo; um lote desfeito ou revertido por restauração não conta. Acha-se reaplicando, na ordem de `n`, os lotes que têm um `verificar.responder` daquele grupo e os lotes com `ponto.restaurar`: um lote original (sem `desfaz_lote`) passa a ser o vigente; um lote que desfaz um lote que aplicou um original (o próprio original ou um refazer) devolve o vigente que havia antes daquele lote; um lote que refaz (desfaz um desfazer) torna vigente o original a que a cadeia de desfazer e refazer leva; um lote com `ponto.restaurar` devolve o vigente que havia no ponto, porque a restauração inverte todos os eventos de dados depois dele (é o resultado desta mesma reaplicação feita só com os lotes cujos eventos têm `n` até o `evento` do ponto, lido de `depois.eventoDoPonto` do `ponto.restaurar` ou de `ponto_salvamento.evento`). Uma restauração para um ponto depois da última resposta do grupo, portanto, não muda o vigente. Sem vigente (nada respondido, nenhuma resposta valendo no ponto restaurado, ou se o `verificar.responder` do vigente não leva à `resposta_atual`), (a) fica vazio;
- (b) um só evento `verificar.responder`, com `antes` = resposta vigente e `depois` = nova;
- (c) as operações da resposta nova (seção 1.3), inclusive os eventos de `SEM` compostos com elas (seção 2.2). O `sim` das ampliações é composto na hora: `estado.mudar` para `confiavel` dos membros com estado `nao_revisado` (os outros são pulados com aviso). (v1.9) O programa sempre compõe (a') e o (c) forçado, abaixo; sem conflito, eles dão exatamente os eventos de (a) e (c).

Responder só é aceito para grupo com `respostas` cujo SHA-256 está em `RESPOSTAS_CONFERIDAS` (seção 1.3); senão recusa com `'Este grupo aguarda a conferência do pesquisador.'`.

(v1.9, D1 = C e D6 = B; substitui a recusa da v1.7 e o pulo da v1.6) **Conflito, confirmação e o grupo inteiro.** Uma só definição e um só caminho, na primeira resposta e na troca:

1. **Composição forçada.** Dentro da transação, o programa sempre compõe (a') no lugar de (a) e (c) forçado (abaixo), aplicando cada evento na hora. A conferência da seção 3.3 não recusa nada aqui: cada evento forçado tem `antes` = valor atual do alvo, então Ctrl+Z devolve exatamente o que havia.
   - **(a')**: para cada evento de dados que (a) inverteria (em ordem inversa), um evento do mesmo tipo que leva o alvo ao valor de **antes daquele evento**. `posicao.mudar`, `ironia.mudar`, `estado.mudar`, `origem.mudar`, `comentario_rapido.mudar` e `atores.mudar` gravam esse valor; o inverso de `codigo.remover` reativa a aplicação X (uma aplicação do mesmo código acrescentada à mão fica); o inverso de `codigo.adicionar` desativa X. Sem nenhuma mudança por fora, (a') dá exatamente os eventos de (a).
   - **(c) forçado**: as operações da resposta nova sem o pulo de "mexido à mão": `atores.mudar` grava a lista guardada sobre o que estiver; `codigo.remover` desativa a aplicação; o `estado.mudar` do `sim` continua só para os membros `nao_revisado` (é a definição do "sim", decidida em 28/11; os outros membros ficam como estão, com o aviso de já revisado, e não são conflito).
2. **Valor pressuposto** de cada evento forçado: em (a'), o que a resposta vigente deixou (o `depois` do evento compensado); em (c), o da origem que a operação guardada supõe (a lista de atores de origem da seção 2.3, para `atores.mudar`, cujo alvo é a lista guardada; a aplicação ativa, para `codigo.remover`). Assim, um `atores.mudar` de (c) só é conflito quando a lista atual difere da lista de atores de origem **e** da lista guardada (seção 1.3).
3. **Conflito.** Um comentário está em conflito quando algum evento forçado dele sobrescreve um valor atual que **não é nem o pressuposto nem o alvo** (mexido à mão, ou por outra resposta ou importação). Os eventos de (c) são avaliados no estado depois de (a'). Valor atual igual ao alvo → o evento não é gravado e conta como "já estava como a resposta pede". Aplicações são binárias: reativar uma aplicação já ativa ou desativar uma já inativa é sempre "já estava", nunca conflito, com uma exceção:
   - **citação corrigida à mão** [I1 da revisão]: desativar (em (a') ou em (c)) uma aplicação X já inativa quando o comentário tem outra aplicação ativa do **mesmo código e da mesma camada acrescentada depois da origem** (`aplicacaoId >= 1.000.000` e `fonte = 'especialista'`): o pesquisador retirou X e acrescentou o código com outra citação. É conflito. Confirmado, essas aplicações acrescentadas também são desativadas (um `codigo.remover` para cada; Ctrl+Z as devolve), e o caso nunca conta como "já estava". Uma aplicação da origem (id abaixo de 1.000.000) nunca é varrida: se a origem já tinha duas aplicações do mesmo código e a resposta retira uma que o pesquisador já tinha retirado à mão, é "já estava", sem conflito, e a outra fica. `SEM` fica de fora (segue a regra do SEM).
4. **Sem confirmação válida e com conflito**: a transação é desfeita, nada é gravado e o canal devolve `PedidoConfirmacao` = `{ confirmar: true; evento: number; comentarios: string[]; total: number }`, em que `evento` é o número do último evento do banco agora, `comentarios` são os rótulos (`<Laje|Eduardo> <id>`, nunca texto) dos comentários em conflito, sem repetição, na ordem dos eventos forçados ((a') e depois (c)), até 20, e `total` é o número deles. "Sem confirmação válida" é: sem `confirmar`, ou com `confirmar` diferente do último evento atual (o projeto mudou depois do pedido mostrado; o pedido volta recalculado, e a interface pergunta de novo).
5. **Sem conflito agora**, com ou sem `confirmar` e qualquer que seja o número dele: o lote grava como sempre, sem pergunta (comportamento da Etapa 2). Um `PedidoConfirmacao` só volta quando há conflito.
6. **Com `confirmar` igual ao último evento atual**: grava o lote composto no passo 1, inclusive os eventos dos comentários em conflito, que ficam como a resposta nova pede.

A regra do SEM corre no fim, como em todo lote composto (seção 2.2). O resultado é um `ResultadoLote`, um passo de desfazer, com `avisos` que trazem "N mudanças já estavam como a resposta pede" e "Mudanças substituídas em: <rótulos>". Esse segundo conjunto é **exatamente** o dos comentários em conflito do `PedidoConfirmacao` confirmado (o mesmo `evento` garante o mesmo cálculo), agregado como os avisos (até 20 e "e mais N"). Trocar de novo depois inverte só o que o lote confirmado gravou depois do seu `verificar.responder`, como em (a).

**Estados de revisão.** Na troca **para** o "sim", nenhum estado posto à mão volta a Não revisado: o `sim` só leva a Confiável quem está em Não revisado, e os outros ficam como estão. Na troca **a partir** do "sim" (para "não" ou para sem resposta), (a') devolve a Não revisado os membros que o `sim` levou a Confiável: quem continua Confiável volta sem pergunta; quem teve o estado mudado depois (para Analisar, por exemplo) está em conflito e, confirmado, volta a Não revisado; quem já está em Não revisado conta como "já estava".

**Texto do diálogo** (interface), com Confirmar / Cancelar e o foco em Cancelar; "e mais N" quando `total` passa de 20:
- primeira resposta: "Estes comentários foram mexidos à mão, ou por uma importação, desde a preparação: <rótulos>. Responder vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.";
- troca: "Estes comentários foram mexidos à mão, ou por outra resposta ou importação: <rótulos>. Trocar a resposta vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.".

Ids novos, ao compor um lote:
- aplicação: `max(id)` acima de 999.999 mais 1 (a primeira é 1.000.000);
- `anotacaoId`: `max(id)` mais 1.

Operação cujo alvo já está no estado final é pulada e volta em `avisos`. Se todas as operações forem puladas, nenhum lote é gravado (`lote: 0`).

### 3.3 Desfazer e refazer (B8)
- Pilha de até 40 passos desfazíveis por sessão (desde a abertura do projeto). Importação e aplicação de esquema são um passo só. Gravações seguidas da mesma anotação (a criação ou uma edição e as edições de `anotacao.editar` que vêm logo depois, do mesmo autor, a menos de 2 min uma da outra e sem outro lote no meio) contam como um passo só: desfazer e refazer compensam esses lotes juntos, do último ao primeiro, numa transação só, e conflito em qualquer um recusa tudo.
- Uma ação nova esvazia a pilha de refazer.
- Ao aplicar cada evento inverso, o programa confere que o estado atual do alvo é igual ao `depois` do evento; se algum não for, o lote inteiro é recusado, com mensagem. (v1.8) Para `esquema.ativar`, a comparação é entre cadeias: `projeto_config('esquema_ativo').valor` contra o texto de `depois` guardado no evento (seção 3.2).
- Refazer grava um lote que inverte o lote de desfazer: os eventos do lote original, na ordem original, com `desfaz_lote` = número do lote de desfazer. Descrição "Refazer: …". Num passo agrupado (as gravações seguidas de uma anotação), desfazer e refazer gravam um lote para cada lote do passo, cada um com o seu `desfaz_lote`. Mesma conferência de conflito: o estado atual de cada alvo tem de ser igual ao `depois` do evento do lote de desfazer; senão, o lote inteiro é recusado.
- A pilha zera depois de restaurar ponto ou backup e depois de "reconstruir".

### 3.4 Pontos de salvamento (B3)
- Criar ponto grava `ponto_salvamento` (número do último evento) e o evento de registro `ponto.criar`.
- Restaurar ponto: o programa primeiro cria sozinho o ponto `antes de restaurar <nome>` (automático); depois grava um lote com os inversos de **todos os eventos de dados** com n maior que o do ponto, em ordem inversa, inclusive os de lotes de desfazer, mais o evento de registro `ponto.restaurar`. Pontos e preferências não são afetados.
- (v1.6) Antes de restaurar ponto ou backup, a interface descarrega as edições pendentes (o mesmo mecanismo de `app.antesDeFechar`, seção 4).
- (v1.6) O lote dos inversos tem `desfazivel = 0` (não entra na pilha), embora tenha eventos de dados (exceção à nota de `lote.desfazivel` da seção 2). Cada inverso passa pela conferência da seção 3.3; conflito recusa tudo, com a mensagem "Não foi possível restaurar: o registro não confere com o estado. Use Reconstruir."

### 3.5 Backups
- Arquivo (v1.6): `backups/<AAAAMMDD-HHMMSS>-e<n>-<motivo>.sqlite` (hora local; `n` = último evento), com `<mesmo nome>.json` ao lado:

  ```ts
  { formato: 1, id, criadoEm, evento: number, motivo, bytes, sha256, protegido: boolean }
  ```

  `id` = nome sem extensão, `^\d{8}-\d{6}-e\d+-[a-z-]+(-\d+)?$` (`-<k>` quando repete no mesmo segundo). `.json` cujo `id` difere do nome é ignorado. Motivos: `abertura`, `periodico`, `antes-importacao`, `antes-esquema`, `antes-restauracao`, `manual`, `danificado`, (v1.8) `antes-migracao` e (v1.9) `reconstrucao` (`MotivoBackup`, seção 4). `reconstrucao` é o banco montado pela reconstrução, guardado como backup por `reconstruir.substituir` antes de entrar no lugar do atual (seção 4).
- Cópia: sai da **conexão de escrita** com `VACUUM INTO ?` (seção 2; nenhum lote pode estar no meio, porque é a mesma thread), exceto o `antes-restauracao` da restauração de backup (abaixo); `PRAGMA integrity_check` e SHA-256 da cópia rodam numa thread à parte.
- Quando: periódico a cada `intervaloBackup` minutos (15, 30 ou 60; padrão 30; v1.9, seção 2.4), só se houve lote desde o último backup; abertura logo depois de abrir para escrita; `manual` por `backup.criar`; (v1.8) `antes-migracao` antes de migrar um banco v1, e antes do de abertura (seção 1.8); `antes-esquema` antes de gravar `esquema.ativar` (falha recusa a ativação); (v1.9) `antes-importacao` logo antes de gravar a importação, depois das conferências de `importar.aplicar` e antes da transação (falha recusa a importação; seção 2.9); `reconstrucao` em `reconstruir.substituir`, logo antes do `antes-restauracao` da troca.
- Espelho: depois de conferido, cópia do `.sqlite` e do `.json` para `<pastaCopias>/<idProjeto>/` (seção 2.4), com a mesma rotação. Falha no espelho não invalida o backup e vira aviso (`backup.aviso`).
- Rotação, depois de cada backup conferido: mantém os 20 mais recentes, o mais recente de cada dia dos últimos 30 dias e todo protegido; só apaga nomes que casam com a regex do `id`; `antes-restauracao`, `danificado`, (v1.7) `manual`, (v1.8) `antes-migracao` e (v1.9) `reconstrucao` são protegidos pelo nome (não só pelo `.json`); o `.json` do `manual` nasce com `protegido: true`, e um `manual` de antes da v1.7 com `protegido: false` no `.json` vale como protegido. Nada é apagado antes de o novo passar na conferência.
- Todo backup é gravado como `backups/<id>.sqlite.parcial` e só é renomeado para `<id>.sqlite` depois de conferido (`integrity_check` e SHA-256). (v1.9, corrige o texto) A cópia crua `danificado` também passa pelo `.parcial`, mas sem `integrity_check`: a única conferência dela é o SHA-256 da cópia igual ao do arquivo bruto (passo 2 da restauração, abaixo). `projeto.sqlite.restaurando` fica ao lado de `projeto.sqlite` (restauração, abaixo).
- Espaço livre exigido antes de cada backup: 2× o tamanho do banco. Com menos, o backup falha com o código `espaco` e um `backup.aviso`, e nada é apagado. (v1.9: a frase repetida no item da rotação saiu.)
- Ao abrir para escrita, o programa apaga `backups/*.parcial` que sobraram e recria o `.json` de um `.sqlite` órfão que passe na conferência. (v1.7) A sobra de uma restauração interrompida se resolve antes de qualquer conexão abrir o banco (seção 1.8): com `projeto.sqlite.restaurando` e o diário posto de lado (`projeto.sqlite-journal.restaurando`), o rename não aconteceu, então o diário volta para o lado do banco de antes (o SQLite desfaz a transação interrompida ao abrir) e o `.restaurando` sai; só o `.restaurando`, ele sai; só o diário de lado, ele é do banco antigo já trocado e sai sem ser aplicado.
- (v1.7) Sair do programa (inclusive fechar a janela, que é única e sai do programa) espera o backup em andamento por no máximo 10 s; fechar o projeto, restaurar e abrir outro projeto esperam sem prazo (`parar()` devolve promessa). Todo rename e remoção no Windows tem novas tentativas (5 vezes, 200 ms) em `EPERM`/`EBUSY`.
- Restaurar backup (v1.6; ordem corrigida na v1.7), com o projeto fechado e o backup em andamento terminado:
  1. confere o SHA-256 do backup escolhido (backup que não confere é recusado sem criar cópia nenhuma, porque uma cópia protegida nunca seria apagada) e resolve uma restauração anterior interrompida, como na abertura;
  2. backup `antes-restauracao` (protegido) do banco atual, por uma conexão aberta só para essa cópia (`VACUUM INTO ?`), porque o projeto está fechado; com `banco-ausente`, este passo é pulado. Se o banco atual não abre, copia o arquivo como `<data>-e0-danificado.sqlite` (protegido), sem conferência, com `.json` (`protegido: true`, `evento: 0`, `sha256` calculado do arquivo bruto); o `projeto.sqlite-journal` que existir vai junto com essa cópia (nunca fica ao lado do banco restaurado, senão o SQLite o aplicaria ao banco novo). A cópia `danificado` aparece em `backup.listar`, mas nunca é oferecida para restaurar nem tratada como órfã. (v1.7) Banco em uso recusa com a mensagem de em uso; falha ao gravar a cópia (o `.parcial`) depois de o banco já ter sido lido recusa com "Não foi possível gravar a cópia de segurança antes de restaurar. Confira o espaço livre no disco." (disco cheio: a mensagem de espaço); nos dois casos nada muda;
  3. copia para `projeto.sqlite.restaurando`, `fsync`, confere de novo o SHA-256 (é o arquivo que entra no lugar), põe de lado o diário do banco antigo como `projeto.sqlite-journal.restaurando` (a cópia dele já foi com a do passo 2), renomeia por cima de `projeto.sqlite` e então apaga o diário posto de lado;
  4. acrescenta uma linha em `diario/restauracoes.log`: `<ISO>\t<autor>\t<id do backup>\t<id do antes-restauracao>` (no lugar do `antes-restauracao`, o id da cópia `danificado` quando foi ela; vazio quando o passo 2 foi pulado);
  5. reabre pela sequência de checagens (seção 1.8);
  6. zera a pilha de desfazer.
- Restaurar backup exige modo administrador (`backup.restaurar`), exceto a restauração guiada de banco danificado, ausente ou com cadeia quebrada (`projeto.restaurarGuiado`, seção 4).

## 4. Catálogo IPC

Regras: a interface nunca envia caminhos; todo diálogo de arquivo é aberto pelo principal; cada canal valida a entrada com zod no principal e confere `event.senderFrame` (só a janela principal, origem `sistemica://app`); não há canal genérico. "Admin" = recusado no principal se o modo administrador (preferência do aplicativo) estiver desligado. (v1.9) A permissão de cada canal e se ele grava estão na tabela central da seção 4.2, que vale sobre a coluna "Permissão" abaixo.

```ts
type Alvo = { video: 'L' | 'E'; id: string }
type Operacao =
  | { tipo: 'codigo.adicionar'; alvo: Alvo; codigo: string; citacao: string; fonte: 'especialista'; camada: 'literal' }
  | { tipo: 'codigo.remover'; alvo: Alvo; aplicacaoId: number }
  | { tipo: 'codigo.reativar'; alvo: Alvo; aplicacaoId: number }
  | { tipo: 'posicao.mudar'; alvo: Alvo; valor: 'A' | 'C' | 'I' }
  | { tipo: 'ironia.mudar'; alvo: Alvo; valor: '' | 'a favor' | 'contra' }
  | { tipo: 'estado.mudar'; alvo: Alvo; valor: 'nao_revisado' | 'analisar' | 'nao_confiavel' | 'confiavel' | 'analisado' }
  | { tipo: 'origem.mudar'; alvo: Alvo; valor: string }
  | { tipo: 'comentario_rapido.mudar'; alvo: Alvo; valor: string }
  | { tipo: 'atores.mudar'; alvo: Alvo; valor: { ator: string; regra: string }[] }
  | { tipo: 'anotacao.criar'; alvo: Alvo; texto: string }
  | { tipo: 'anotacao.editar' | 'anotacao.remover'; alvo: Alvo; anotacaoId: number; texto?: string }
  | { tipo: 'codigo.criar'; id: string; nome: string; supercategoria: string }
  | { tipo: 'categoria.renomear'; codigo: string; nome: string }
```
O principal calcula `antes`. Operação cujo alvo já está no estado final é pulada e volta em `avisos`; se todas forem puladas, `lote: 0` (seção 3.2).

Os tipos compartilhados citados abaixo e na seção 2.4 (`LinhaTabela`, `Ficha`, `CodigoInfo`, `PilhaEstado`, `FiltroTabela`, `EventoResumo`) estão em `src/compartilhado/tipos.ts` (Tarefa 2 da Etapa 1); este contrato não os repete. `ResultadoLote` e `Recusa` também estão lá.

Tipos compartilhados novos (v1.6; a Tarefa 2 da Etapa 2 os cria em `src/compartilhado/tipos.ts`; `RespostaAbrirProjeto` sai de `src/preload/api.d.ts` para lá):

```ts
type MotivoBackup = 'abertura' | 'periodico' | 'antes-importacao' | 'antes-esquema' | 'antes-restauracao' | 'manual' | 'danificado' | 'antes-migracao' | 'reconstrucao'   // antes-migracao: v1.8; reconstrucao: v1.9
type BackupInfo = { id: string; criadoEm: string; evento: number; motivo: MotivoBackup; bytes: number; protegido: boolean }
type PontoInfo = { id: number; nome: string; evento: number; autor: string; criadoEm: string; automatico: boolean }
type GrupoResumo = { id: string; titulo: string; explicacao: string; membros: number; temResposta: boolean; conferido: boolean; respostaAtual: 'sim' | 'nao' | null; operacoesNao: number }
type RespostaAbrirProjeto =
  | { somenteLeitura: boolean; motivo?: string; videoDisponivel: Record<'L' | 'E', boolean>; backups?: BackupInfo[] }
  | { erro: 'banco-danificado' | 'banco-ausente'; backups: BackupInfo[] }
  | { erro: 'em-uso' | 'sem-acesso' | 'versao-nova' | 'manifesto-invalido' }   // manifesto-invalido: v1.7
```

Tipos compartilhados novos ou mudados (v1.8, em `src/compartilhado/tipos.ts`): `MotivoBackup` com `antes-migracao` (acima); `Esquema` (seção 2.5); `ResultadoLote` com `mudou: ('esquema' | 'atores')[]` (seção 3.2), que passa também a `ResultadoDesfazer`; e

```ts
type TipoAtor = '' | 'pessoa' | 'partido' | 'governo' | 'instituicao' | 'outro'
type AtorInfo = { ator: string; pais: string; tipo: TipoAtor; fonte: 'sugestao' | 'pesquisador' | 'nenhuma'; comSugestao?: boolean }
// comSugestao (acréscimo da Tarefa 8, v1.8): a lista embutida tem sugestão para o ator. Opcional no tipo; atores.listar sempre o preenche.
```

Tipos compartilhados novos ou mudados (v1.9, em `src/compartilhado/tipos.ts`): `MotivoBackup` com `reconstrucao` (acima); `Preferencias` com `intervaloBackup` e `pastaExportacao` (seção 2.4); `Mudou` com `'livro'` (seção 3.2); `Marca` (`{ idProjeto; ultimoEvento; hashUltimoEvento }`, a de `src/exportar/modelo.ts`); e

```ts
type Progresso = { id: string; rotulo: string; feito: number; total: number | null }   // tarefa.progresso
type VistaExportada = { alvos: Alvo[]; descricao: string }                             // zod estrito: alvos de 1 a 5.000, sem repetição, na ordem da vista; descricao até 1.000 caracteres
type ItemImportacao = {
  id: string;                              // único na análise
  alvo: Alvo | null;                       // null nos itens de código (codigo.criar, categoria.renomear)
  codigo: string | null;
  tipo: 'codigo.adicionar' | 'codigo.remover' | 'posicao.mudar' | 'estado.mudar' | 'comentario_rapido.mudar' | 'anotacao.criar' | 'codigo.criar' | 'categoria.renomear';
  situacao: 'muda' | 'conflito';
  base: string; arquivo: string; atual: string;   // valores normalizados (seção 2.9), para mostrar
  marcado: boolean;                        // muda → true; conflito → false
  dependeDe: string[];                     // ids de itens que têm de ser escolhidos junto [I2]
}
type AnaliseImportacao = {
  idAnalise: string; formato: 'xlsx' | 'qdpx'; arquivo: string /* só o nome */; sha256: string;
  marca: Marca; eventoAtual: number; hashAtual: string;   // último evento da cópia instantânea de que a análise partiu (reconferido ao aplicar; seção 2.9)
  itens: ItemImportacao[];
  avisos: string[]; erros: string[];       // com aba, linha e coluna (xlsx) ou rótulo (QDPX); nunca texto de comentário; avisos agregados; erros até 500 (seção 2.9)
}
type PedidoConfirmacao = { confirmar: true; evento: number /* último evento quando o pedido foi calculado */; comentarios: string[] /* rótulos, até 20 */; total: number }   // verificar.responder (seção 3.2)
type FiltroHistorico = { autor?: string; tipos?: string[]; alvo?: Alvo; de?: string; ate?: string }   // zod estrito: autor 1 a 200 caracteres; tipos até 30, cada um um tipo da seção 3.2; de/ate: AAAA-MM-DD, no fuso local, inclusivos
type LoteResumo = { n: number; autor: string; criadoEm: string; descricao: string; desfazivel: boolean; desfazLote: number | null; eventos: EventoResumo[] /* os 200 primeiros, por n */; totalEventos: number }
type RegraLivro = { id: string; titulo: string; texto: string }                          // R1… do livro do pacote; H1… de HARMONIZACAO
type ExemploCodigo = { alvo: Alvo; citacao: string; camada: 'literal' | 'r17' }
```

**Trabalhos fora da janela** (v1.9). Exportar a planilha, o QDPX e o registro, montar o pacote do projeto, analisar uma importação, conferir a reconstrução e conferir e montar o banco trazido num pacote (seção 1.5) rodam numa thread à parte (`worker_threads`, até 1.024 MiB de heap), uma de cada vez, sobre uma cópia instantânea feita pelo principal (`VACUUM INTO`, seção 2; funciona também em só leitura). **Prazo de inatividade**: 120 s sem progresso, contados a partir do momento em que o trabalho começa a rodar (não do pedido na fila); cada `tarefa.progresso` zera o relógio, então um trabalho longo que avança não é cortado. O principal manda o progresso pelo evento `tarefa.progresso` (`Progresso`, com o `id` do trabalho), sempre um primeiro com `feito: 0` assim que o trabalho começa, e grava os arquivos de saída por um `.parcial` com novas tentativas (seção 4, nome de arquivo); só o pacote sai em fluxo da thread. `tarefa.cancelar` pede o fim, espera 2 s e termina a thread. Um trabalho cancelado responde `{ erro: 'cancelado' }`, sem `.parcial` no destino e com a pasta temporária do trabalho apagada; falha, prazo ou thread que cai respondem `{ erro: string }` em português, sem texto de comentário, e a falha vai para `diario/erros.log` só com a classe e o código. Fechar o projeto cancela os trabalhos de leitura; sair do programa espera os trabalhos e as gravações em andamento por até 10 s e então os cancela. (v1.10) Uma thread presa numa chamada nativa (um banco trazido montado de propósito, por exemplo) não segura a fila: depois do `terminate()` (prazo ou cancelamento), a fila espera a saída dela por até 1 s e então responde e segue, com a thread marcada como presa; ao sair do programa, se ainda houver thread presa, o processo termina à força. A conferência do banco trazido num processo isolado fica para uma versão seguinte.

**Recusas centrais** (v1.9; seção 4.2). Todo canal `admin`, todo canal com `grava` e `backup.criar` podem devolver também `Recusa`, além das saídas da tabela abaixo. A ordem das conferências é sempre: modo administrador (canal `admin` com o modo desligado → `Recusa`) → projeto aberto (canal que precisa de projeto, sem projeto aberto → `SemProjeto`) → só leitura (canal com `grava` e projeto em só leitura → `Recusa`) → validação da entrada → diálogo → trabalho.

| Canal | Entrada | Saída | Permissão |
|---|---|---|---|
| `app.versao` | — | `string` | comum |
| `prova.banco` (Etapa 0 e `--fumaca`) | — | `{ motor, versaoSqlite, pragmas, ok }` | comum |
| `preferencias.obter` / `preferencias.mudar` | — / `{ chave, valor }` | — | comum (o modo administrador liga por aqui, sem senha); `preferencias.mudar` nunca aceita `pastaCopias` (v1.6) nem `pastaExportacao` (v1.9); `intervaloBackup` só 15, 30 ou 60 (v1.9) |
| `projeto.abrirPacote` | — (diálogo) | `{ idProjeto } \| { erro: 'cancelado' \| 'invalido' \| 'falha'; detalhe? } \| { erro: 'ja-instalado'; detalhe; idProjeto }` (o `idProjeto` permite à interface oferecer abrir o projeto já instalado) — `detalhe` em português, sem texto de comentário; `falha` = erro de disco ou permissão, não pacote ruim (v1.4) | comum |
| `projeto.embutido` | — ou `{ esperar: true }` | `{ estado: 'nenhum' } \| { estado: 'instalando' } \| { estado: 'pronto'; idProjeto } \| { estado: 'ja-instalado'; idProjeto } \| { estado: 'erro'; detalhe }` — sem entrada, o estado agora; com `esperar`, quando a instalação da partida terminar; `ja-instalado`: o projeto já estava instalado e o existente fica (a interface avisa uma vez); `detalhe` em português, sem texto de comentário (v1.5) | comum |
| `projeto.listar` | — | `{ idProjeto, titulo, ultimaAbertura }[]` | comum |
| `projeto.abrir` | `{ idProjeto }` | `RespostaAbrirProjeto` (v1.6): `{ somenteLeitura, motivo?, videoDisponivel, backups?: BackupInfo[] } \| { erro: 'banco-danificado' \| 'banco-ausente'; backups: BackupInfo[] } \| { erro: 'em-uso' \| 'sem-acesso' \| 'versao-nova' \| 'manifesto-invalido' }` (`manifesto-invalido`: v1.7, sem backups e sem restauração guiada); checagens na seção 1.8 | comum |
| `projeto.restaurarGuiado` (v1.6) | `{ idProjeto, idBackup }` | `RespostaAbrirProjeto \| { erro: 'recusado'; detalhe: string }` | comum; só aceito quando a última abertura daquele projeto nesta sessão deu `banco-danificado`, `banco-ausente` ou cadeia quebrada; fecha antes o projeto aberto em leitura |
| `projeto.mostrarPasta` | — | — | comum |
| `projeto.exportarPacote` | `{ comVideos: boolean }` (diálogo) | `{ ok: true } \| { erro: 'cancelado' } \| { erro: string }` | comum. (v1.9) Pacote com o trabalho (seção 1.5): trabalho fora da janela, com progresso e cancelamento; nome sugerido `Sistemica - projeto - AAAA-MM-DD - e<n>[ - com vídeos].zip`; espaço livre conferido antes; funciona em só leitura |
| `projeto.tamanhoPacote` (v1.9) | — | `{ semVideos: number; comVideos: number } \| SemProjeto` (bytes estimados: a soma de `manifesto.json`, `origem/*` e o tamanho atual do banco, e, em `comVideos`, mais os vídeos disponíveis; estimativa, sem compressão) | comum. Não lê o banco nem faz cópia: só `stat` dos arquivos |
| `tabela.obter` | — | todas as linhas leves (4.335) com as colunas da Tabela mestre (`LinhaTabela[]`); filtro, contagens de valores e localizar na interface (B17) | comum |
| `tabela.linhas` | `{ alvos: Alvo[] }` | `LinhaTabela[]` | comum |
| `comentario.obter` | `Alvo` | ficha completa (`Ficha`) | comum |
| `transcricao.obter` | `{ video }` | `Segmento[]` | comum |
| `livro.obter` | — | códigos, definições, regras, contagens; na Etapa 1, `CodigoInfo[]` com `comentarios` (nº de comentários com o código ativo) | comum |
| `lote.aplicar` | `{ descricao, operacoes: Operacao[] }` | `{ lote, avisos, alvos: Alvo[], pilha: PilhaEstado, mudou } \| Recusa` (`mudou`: v1.8, seção 3.2; `Recusa`: v1.9, seção 4.2) | comum para posição, ironia, estado, origem, comentário rápido, anotações e atores; admin para `codigo.*` e `categoria.renomear` |
| `desfazer` / `refazer` | — | `{ lote, avisos, resumo, alvos: Alvo[], pilha: PilhaEstado, mudou } \| { recusado, motivo, pilha: PilhaEstado }` (`avisos` sempre `[]`; v1.4; `mudou`: v1.8) | comum, também para lotes de código (desfazer restaura o estado anterior; v1.4) |
| `pilha.obter` | — | `PilhaEstado` | comum |
| `ponto.criar` / `ponto.listar` / `ponto.restaurar` | `{ nome }` (1 a 120 caracteres depois de `trim`) / — / `{ id }` | `{ id } \| Recusa` / `PontoInfo[]` / `ResultadoLote \| Recusa` (v1.6; seção 3.4) | comum / comum / admin |
| `historico.consultar` | `{ alvo?: Alvo; pagina: number }` (50 por página, mais recentes primeiro) | `EventoResumo[]` | comum; o histórico de um comentário na Ficha (fica como na v1.8) |
| `historico.buscar` (v1.9) | `{ filtro: FiltroHistorico; cursor: number \| null }` (zod estrito; limites em `FiltroHistorico`) | `{ lotes: LoteResumo[]; proximo: number \| null }` \| `SemProjeto` | comum. 50 lotes por página, mais recentes primeiro, paginação por faixa de número (`lote.n < cursor`, nunca `OFFSET`); um lote entra quando algum evento dele passa no filtro (`autor` do lote, `tipos` dos eventos, `alvo`, data do lote entre `de` e `ate`); `proximo = null` na última página. Cada lote traz os 200 primeiros eventos e `totalEventos`; o resto vem por `historico.eventos` ("ver mais") |
| `historico.eventos` (v1.9) | `{ lote: number; depois: number }` (`depois` = o `n` do último evento já mostrado) | `{ eventos: EventoResumo[]; proximo: number \| null } \| SemProjeto` | comum. Os próximos 200 eventos daquele lote, por `n`, com `n > depois`; `proximo` é o `n` do último devolvido, ou `null` no fim |
| `historico.autores` (v1.9) | — | `string[] \| SemProjeto` (os autores distintos dos lotes, em ordem alfabética) | comum |
| `historico.exportar` (v1.9) | `{ filtro: FiltroHistorico; formato: 'xlsx' \| 'csv' }` (diálogo) | `{ ok: true } \| { erro: 'cancelado' } \| { erro: string }` | comum. Trabalho fora da janela; colunas Nº, Lote, Data e hora, Pessoa, Tipo, Alvo, Antes, Depois, Motivo, Descrição do lote, Desfaz o lote, Hash; célula acima de 32.000 caracteres cortada; proteção contra fórmula como em `exportar.tabela` (apóstrofo no csv, célula de texto no xlsx); nome sugerido `Sistemica - registro - AAAA-MM-DD - e<n>.<xlsx\|csv>` |
| `reconstruir.conferir` / `reconstruir.substituir` | — / `{ idConferencia: string }` | `{ igual: boolean; diferencas: string[]; idConferencia?: string } \| { erro: 'cancelado' } \| { erro: string }` (no máximo 50 diferenças) / `RespostaAbrirProjeto \| Recusa \| SemProjeto` (a interface recarrega tudo) | comum / admin. (v1.9) `conferir` é trabalho fora da janela: monta o estado pela origem e pelos eventos (seção 2.3) e compara. `idConferencia` vem só quando houve diferença, **todos** os eventos se aplicaram, a cadeia do banco montado confere e o `integrity_check` dele dá `ok` [C1]; o banco montado fica guardado (um só; apagado ao fechar o projeto, ao sair, numa conferência nova e depois de 1 h). `substituir` recusa com o último evento mudado desde a conferência, com `idConferencia` vencido ou de outra conferência, ou quando o SHA-256 do banco montado guardado (anotado ao fim da conferência) não confere mais; passando, guarda o banco montado como backup `reconstrucao` (protegido) e o restaura pela restauração de backup da seção 3.5 (com o `antes-restauracao`, a linha em `diario/restauracoes.log` e a pilha zerada) |
| `app.antesDeFechar` (evento do principal) / `app.prontoParaFechar` | — / — | — | comum; descarga ao fechar: o principal manda `app.antesDeFechar`, espera `app.prontoParaFechar` por até 3 s e então fecha o projeto e a janela |
| `backup.criar` / `backup.listar` / `backup.restaurar` / `backup.exportar` / `backup.escolherPasta` | — / — / `{ id }` / `{ id }` (diálogo) / — (diálogo) | `{ ok: true; id } \| { erro: string } \| Recusa \| SemProjeto` (motivo `manual`, protegido; v1.9: `Recusa` em só leitura, seção 4.2) / `BackupInfo[] \| SemProjeto` / `RespostaAbrirProjeto \| Recusa \| SemProjeto` (a interface recarrega tudo) / `{ ok: true } \| { erro: string }` / `{ pasta: string } \| { erro: 'cancelado' }` (v1.6; seção 3.5). (v1.7) Sem projeto aberto, `backup.criar`, `backup.listar`, `backup.restaurar` e `backup.exportar` devolvem `SemProjeto` (`{ erro: 'sem-projeto' }`). Ids de backup validados pela regex da seção 3.5 e resolvidos contra `listarBackups`, nunca concatenados em caminho | comum / comum / admin (a restauração guiada é `projeto.restaurarGuiado`) / comum / comum |
| `backup.aviso` (evento do principal, v1.6) | — | `string`, uma vez por motivo e sessão, sem texto de comentário; (v1.7) leva também o aviso de vídeo desligado pela conferência do SHA-256 em segundo plano (seção 1.8, i), apesar do nome do canal | — |
| `verificar.grupos` / `verificar.membros` / `verificar.responder` | — / `{ grupo }` / `{ grupo, resposta: 'sim' \| 'nao' \| null, confirmar?: number }` (v1.9: `confirmar` = o `evento` do `PedidoConfirmacao` mostrado, inteiro positivo) | `GrupoResumo[]` / `Alvo[]` / `ResultadoLote \| Recusa \| PedidoConfirmacao` (v1.9) | comum (o principal lê as operações guardadas da resposta). `verificar.responder` grava um lote só, um passo de desfazer, com os inversos, o evento `verificar.responder` e as operações da resposta nova, inclusive os `estado.mudar` compostos pelo `sim` (seção 3.2); recusado para grupo não conferido (seção 1.3). (v1.9, D1 e D6; substitui a recusa da v1.7) Com comentário do grupo em conflito, na primeira resposta ou na troca, sem `confirmar` (ou com `confirmar` diferente do último evento atual) nada é gravado e volta `PedidoConfirmacao`; com `confirmar` igual ao último evento atual, grava o lote que vale para o grupo inteiro (seção 3.2) |
| `revisao.revisadosHoje` (v1.6) | — | `number`: comentários distintos cujo último `estado.mudar` de hoje, no fuso local, levou a um estado revisado (`confiavel`, `nao_confiavel` ou `analisado`) | comum |
| `esquema.listar` / `esquema.salvar` / `esquema.apagar` (v1.8) | — / `{ id?, conteudo: Esquema }` (zod estrito e conferido com o livro, seção 2.5; sem `id`, cria; até 50 esquemas salvos) / `{ id }` | `{ id, nome, atualizadoEm, conteudo: Esquema }[]` / `{ id } \| Recusa` / `{ ok } \| Recusa` | comum; `esquema.salvar` e `esquema.apagar` recusados em só leitura |
| `esquema.ativo` / `esquema.ativar` (v1.8) | — / `{ id: number \| null }` (`null` desativa) | `Esquema \| null` / `ResultadoLote \| Recusa` | comum / admin. `esquema.ativar` confere o esquema com o livro (seção 2.5; não passa, recusa), faz o backup `antes-esquema` (falha recusa) e grava um lote com um evento `esquema.ativar` (seção 3.2), um passo de desfazer, com o `Esquema` completo salvo naquele `id` como `depois` |
| `atores.listar` / `atores.classificar` (v1.8) | — / `{ ator, pais, tipo }` ou `{ ator, limpar: true }` | `AtorInfo[]` (todos os atores de `ator_comentario` mais os classificados em `ator_info`; a linha de `ator_info` vale, e sem linha vem a sugestão embutida com `fonte: 'sugestao'` ou `fonte: 'nenhuma'`; banco v1 em só leitura, só a sugestão; seção 2.7; cada `AtorInfo` traz também `comSugestao: boolean`, se a lista embutida tem sugestão para o ator, acréscimo da Tarefa 8) / `ResultadoLote \| Recusa` | comum. Entrada (zod estrito): `ator` de 1 a 200 caracteres depois de `trim`, que tem de existir em `ator_comentario` ou em `ator_info` (senão recusa com "Ator desconhecido."); `pais` texto livre de 0 a 80 caracteres depois de `trim`, o nome do país em português como escrito (`''` = sem país; "Internacional" vale); `tipo` do enum `TipoAtor`. `atores.classificar` grava um evento `ator.classificar` (seção 3.2), um passo de desfazer: `{ ator, pais, tipo }` grava com `fonte: 'pesquisador'`; `limpar` volta à sugestão embutida (seção 2.7), com `fonte: 'sugestao'`, ou apaga a linha se não há sugestão |
| `exportar.tabela` (v1.8) | `{ nome, formato: 'xlsx' \| 'csv', titulo, rodape, colunas: string[], linhas: (string \| number \| null)[][] }` (diálogo), zod estrito: `nome` até 1.000 caracteres (antes do saneamento); até 5.000 linhas e 100 colunas; cada linha com exatamente tantas células quantas colunas; célula `string`, `number` finito ou `null`, texto até 500 caracteres; cada cabeçalho de coluna até 200 caracteres; `titulo` e `rodape` até 300 caracteres cada | `{ ok } \| { erro }` | comum. `nome` saneado pelo principal e extensão forçada pelo `formato` (regra abaixo). Proteção contra fórmula por formato: **csv** em UTF-8 com BOM, separador `;`, número não inteiro com vírgula decimal (`4,5`; inteiro sai igual; vale também para o csv mestre de `src/exportar/csv.ts` com `;`), e o apóstrofo de `PERIGOSO` de `src/exportar/csv.ts` (texto que começa com `=`, `+`, `-`, `@`, tabulação ou retorno) nas células e nos cabeçalhos; **xlsx** com toda célula de texto ou de número, nunca `{ formula }`, e o texto intacto, sem apóstrofo (decisão da Etapa 0, `docs/decisoes/xlsx.md`). `titulo` e `rodape` levam o recorte (vídeo, com ou sem R17, "ativo: <nome>" ou "simulação: <nome>", número do último evento e data) |
| `exportar.grafico` (v1.8) | `{ nome, png }` (diálogo), zod estrito: `nome` até 1.000 caracteres; `png` em base64 cru (sem prefixo `data:`), alfabeto estrito, até 8.000.000 caracteres, conferido antes de decodificar | `{ ok } \| { erro }` | comum. Os bytes decodificados têm de começar com a assinatura PNG e o `IHDR`, com cada lado até 8.000 px já no `IHDR` (conferido antes de decodificar a imagem); decodificados por `nativeImage.createFromBuffer`, que não pode dar `isEmpty()`; cada lado até 8.000 px; regravado com `toPNG()`. `nome` saneado como em `exportar.tabela`. O PNG leva o recorte no título e no rodapé |
| `exportar.planilha` (v1.9; substitui `exportar.xlsx`, `exportar.csv` e `exportar.ods`) | `{ formato: 'xlsx' \| 'csv' \| 'ods'; separador?: ';' \| ','; vista?: VistaExportada }` (diálogo), zod estrito; `separador` só no csv (padrão `;`) | `{ ok: true } \| { erro: 'cancelado' } \| { erro: string }` | comum. Formato da seção 2.8; trabalho fora da janela; alvo da vista que não existe recusa sem arquivo; funciona em só leitura |
| `exportar.qdpx` (v1.9) | — (diálogo) | `{ ok: true } \| { erro: 'cancelado' } \| { erro: string }` | comum. Formato da seção 2.10; trabalho fora da janela |
| `exportar.escolherPasta` (v1.9) | — (diálogo) ou `{ padrao: true }` | `{ pasta: string \| null } \| { erro: 'cancelado' }` | comum. Grava `pastaExportacao` (seção 2.4): a pasta escolhida no diálogo do principal, ou `null` com `{ padrao: true }`, sem diálogo |
| `importar.analisar` (v1.9; substitui `importar.xlsx.analisar` e `importar.qdpx.analisar`) | `{ formato: 'xlsx' \| 'qdpx' }` (diálogo) | `AnaliseImportacao \| Recusa \| { erro: 'cancelado' }` | admin. O principal abre o diálogo e só passa o caminho à thread, que lê o arquivo (seções 2.9 e 2.10); recusas da análise (marca, tetos, zip ou XML hostil, thread sem memória) são `Recusa` sem texto de comentário; a análise nova substitui a anterior do projeto |
| `importar.aplicar` (v1.9) | `{ idAnalise: string; escolhidos: string[] }` (ids de `ItemImportacao`, sem repetição) | `ResultadoLote \| Recusa` | admin. Regras e recusas da seção 2.9 (dependência, 5.000 operações, backup `antes-importacao`, último evento reconferido na transação); `idAnalise` desconhecido ou descartado → `Recusa`; depois de gravar, a análise é apagada; um passo de desfazer |
| `importar.descartar` (v1.9) | `{ idAnalise: string }` | `{ ok: true }` | comum. Apaga a análise guardada (id desconhecido também dá `ok`) |
| `tarefa.progresso` (evento do principal, v1.9) | — | `Progresso` | — |
| `tarefa.cancelar` (v1.9) | `{ id: string }` | `{ ok: boolean }` (`false`: nenhum trabalho com esse id em andamento) | comum |
| `livro.regras` (v1.9) | — | `{ regras: RegraLivro[]; harmonizacao: RegraLivro[]; criterioHarmonizacao: string } \| SemProjeto` | comum. `regras`: as linhas `\| Rn \| … \|` da tabela "Regras de aplicação" do `livro-de-codigos.md` do projeto (vazia se a tabela não existe); `harmonizacao`: `HARMONIZACAO` (seção 2.7); `criterioHarmonizacao`: `HARMONIZACAO_CRITERIO` (seção 2.7) |
| `livro.exemplos` (v1.9) | `{ codigo: string }` | `ExemploCodigo[] \| SemProjeto` | comum. Até 3 citações de aplicações ativas do código, as literais antes, pela ordem do id da aplicação (não são exemplos escolhidos pelo livro) |
| `diagnostico.exportar` (v1.10) | — (diálogo do principal; com `SISTEMICA_EXPORTAR_PARA`, sem diálogo) | `{ ok: true } \| { erro: 'cancelado' } \| { erro: string }` | comum. Funciona com e sem projeto aberto e em só leitura (leitura numa cópia instantânea, como as exportações; gravação por `.parcial`). Nome sugerido `Sistemica - diagnostico - AAAA-MM-DD.zip` (regras de nome desta seção). O zip leva `diagnostico.json`: `{ formato: 1; geradoEm; programa /* app.getVersion() */; electron; sqlite; sistema /* process.platform */; arquitetura /* process.arch */; versaoSistema /* os.release() */; memoriaGiB; idioma /* app.getLocale() */; projeto: null \| { idProjeto; userVersion; somenteLeitura; motivoSomenteLeitura: string \| null; comentarios; aplicacoes; lotes; ultimoEvento; cadeia: 'ok' \| 'quebrada'; quickCheck: 'ok' \| 'falhou'; videos: { L: boolean; E: boolean }; backups: { motivo; evento; bytes }[]; espacoLivreMiB } }`; e, do projeto aberto, se existirem, `diario/erros.log` e `diario/erros.log.1`, copiados como estão (já só têm classe e código), e `diario/restauracoes.log` com o autor de cada linha trocado por `-` (`<ISO>	-	<id>	<id antes>`; linha fora do formato vira `(linha fora do formato)`). `idProjeto` é `null` sem manifesto legível, `userVersion` é `null` quando nem o cabeçalho do banco se lê e `espacoLivreMiB` é `null` quando o sistema não informa o espaço livre. O `quickCheck` roda na conexão do projeto; contagens e cadeia, na cópia instantânea, numa pasta temporária que a varredura da partida também apaga e que é apagada no fim em qualquer caso. Se ler os números falhar, o zip sai do mesmo jeito: `comentarios`, `aplicacoes`, `lotes`, `ultimoEvento`, `cadeia` e `quickCheck` vêm `null` e `leitura` vale `'falhou'` (senão `'ok'`). Na raiz, `ultimaFalhaAbertura: null | { idProjeto; erro }` guarda, só em memória e só na sessão, a última abertura de projeto que falhou (o código `erro` da resposta de abertura, nunca o `detalhe`); com ela e sem projeto aberto, o zip leva os arquivos do diário daquele projeto como acima, se existirem. **Nunca** leva texto de comentário, transcrição, citação, anotação, nome do usuário, preferências, caminho de arquivo nem nome de código |

**Nome de arquivo exportado** (v1.8; `exportar.tabela` e `exportar.grafico`; v1.9: também o nome sugerido de `exportar.planilha`, `exportar.qdpx`, `projeto.exportarPacote` e `historico.exportar`, que é a pasta inicial do diálogo, seção 2.4, mais o nome). O principal aplica ao `nome`, nesta ordem:
1. troca cada caractere de `[\\/:*?"<>|\x00-\x1f]` por `_`;
2. corta por grafema (`Intl.Segmenter`) em 80, sem passar de 240 unidades UTF-16 e sem partir grafema (o NTFS aceita até 255 unidades num nome, e um grafema pode ter muitas);
3. tira pontos e espaços do começo e do fim;
4. põe `_` na frente de um nome reservado do Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1` a `COM9`, `LPT1` a `LPT9`, e `COM¹`, `COM²`, `COM³`, `LPT¹`, `LPT²`, `LPT³`, sem diferenciar maiúsculas), sozinho ou antes do primeiro ponto (`NUL.dados` vale `NUL`);
5. se o resultado ficou vazio, usa `Sistemica-exportacao`;
6. força a extensão do formato (`.xlsx`, `.csv`, `.png` e, v1.9, `.ods`, `.qdpx`, `.zip` e `.sqlite`, este em `backup.exportar`): a mesma extensão já no fim, em qualquer caixa, não se repete; outra fica no nome (`a.csv` em xlsx vira `a.csv.xlsx`).

O corte vem antes de aparar as pontas e de pôr o `_`: assim ele nunca deixa ponto ou espaço no fim nem cria um nome reservado. No diálogo de salvar, o caminho escolhido que não termina com a extensão do formato a recebe; se o caminho com a extensão já existe, o principal pergunta "Já existe um arquivo com este nome. Substituir?" (Substituir / Cancelar, Cancelar por padrão; Cancelar devolve `{ erro: 'cancelado' }`). Com o gancho `SISTEMICA_EXPORTAR_PARA` não há pergunta. A gravação passa por um `.parcial` e um rename com novas tentativas em `EPERM`/`EBUSY` (seção 3.5; v1.9: tentativas assíncronas, sem segurar o laço do principal); numa falha ou num cancelamento, o `.parcial` é apagado, nada fica no destino e um arquivo anterior com o mesmo nome fica intacto.

O nome da aba do xlsx sai do mesmo `nome`: a mesma troca, mais `[` e `]`; corte em 31 grafemas, sem passar de 31 unidades UTF-16 (o limite do Excel) e sem partir grafema; tira pontos, espaços e apóstrofos do começo e do fim; `_` na frente de nome reservado (os do Windows, como no passo 4, e `History`, que o Excel reserva), e, se o `_` fizer passar de 31, corta de novo e apara o fim; nunca leva extensão; vazio vira `Dados`.

### 4.1 Ganchos de teste

Valem só fora do instalador e com `SISTEMICA_TESTE=1`:
- `SISTEMICA_DADOS_APP` troca `userData` e a raiz dos projetos (seção 1.5);
- `SISTEMICA_PACOTE` substitui o diálogo de `projeto.abrirPacote`;
- (v1.4) no processo principal, para os testes de ponta a ponta lerem com `app.evaluate`: `__sistemicaChamadas` (chamadas por canal), `__sistemicaRemetenteValido` (a conferência de remetente, para provar que um subquadro é recusado), `__sistemicaCanceladas`, `__sistemicaFaixas` e `__sistemicaFluxos` (pedidos de mídia). Nenhum existe no instalador.
- (v1.5) `SISTEMICA_PROJETO_EMBUTIDO` faz uma pasta valer como a `resources/projeto` do instalador "com projeto"; no instalador, a pasta é sempre `process.resourcesPath/projeto`.
- (v1.6) `SISTEMICA_CONFERIDAS` substitui `RESPOSTAS_CONFERIDAS` (seção 1.3): `grupo=sha256,grupo=sha256`, ou `*` para todos os grupos do pacote. No instalador vale sempre `RESPOSTAS_CONFERIDAS`.
- (v1.8) `SISTEMICA_EXPORTAR_PARA` (uma pasta) substitui o diálogo de `exportar.tabela` e `exportar.grafico`: o arquivo vai para essa pasta, com o `nome` saneado e a extensão forçada. (v1.9) Vale para todos os canais de exportar: também `exportar.planilha`, `exportar.qdpx`, `projeto.exportarPacote`, `historico.exportar` e `backup.exportar` (o nome é o sugerido, saneado). (v1.10) E `diagnostico.exportar`.
- (v1.8) `SISTEMICA_SUGESTAO_ATORES` (um JSON `{ "<ator>": { "pais", "tipo" } }`, com os limites da seção 2.7) substitui `SUGESTAO_ATORES`, para os testes de ponta a ponta usarem atores fictícios. Valor que não confere é ignorado. No instalador vale sempre `SUGESTAO_ATORES`.
- (v1.9) `SISTEMICA_IMPORTAR_DE` (um arquivo) substitui o diálogo de `importar.analisar`: o principal passa esse caminho à thread.
- (v1.9) `__sistemicaAtrasoLaco` (no processo principal, lido com `app.evaluate`): o atraso máximo do laço de eventos do principal, em ms (`monitorEventLoopDelay`), desde a última leitura; ler zera a medida.
- (v1.9) O canal de teste `teste.trabalhoLento` (`{ ms: number }`, até 600.000; um trabalho fora da janela que só espera, com progresso e cancelamento cooperativo) só é registrado com `SISTEMICA_TESTE=1` e fora do instalador [I9]; a fumaça do instalador confere que ele não existe.

### 4.2 Permissões (v1.9)

Todo canal registrado tem uma entrada em `PERMISSOES` (`src/main/permissoes.ts`): `{ acesso: 'comum' | 'admin' | 'por-operacao'; grava: boolean }`. O registro de canais (`canal()` em `ipc.ts`) recusa, na partida, um canal sem entrada, e aplica as duas regras num só lugar, antes de validar a entrada e de abrir qualquer diálogo: `admin` com o modo administrador desligado → `Recusa` (sem diálogo, sem gravar); `grava` com o projeto aberto só para leitura → `Recusa`. A ordem é sempre admin → `SemProjeto` (canal que precisa de projeto, sem projeto aberto) → só leitura → entrada → diálogo (seção 4, recusas centrais). `por-operacao` é `lote.aplicar`: `operacaoExigeAdmin(op)` (D2 = A) exige o modo administrador para `codigo.*` e `categoria.renomear`. Os eventos do principal (`backup.aviso`, `app.antesDeFechar`, `tarefa.progresso`) não são canais e não entram. As frases mostradas em Configurações (`DESCRICAO_ADMIN`, em `src/compartilhado/permissoes-texto.ts`) seguem o 7.10 do desenho, mais "Restaurar pontos e backups e substituir pela reconstrução também pedem o modo administrador"; cada canal ou operação `admin` aparece numa frase.

| Canal | Acesso | Grava |
|---|---|---|
| `app.versao`, `prova.banco`, `preferencias.obter`, `preferencias.mudar`, `app.prontoParaFechar` | comum | não |
| `projeto.abrirPacote`, `projeto.embutido`, `projeto.listar`, `projeto.abrir`, `projeto.restaurarGuiado`, `projeto.mostrarPasta`, `projeto.exportarPacote`, `projeto.tamanhoPacote` | comum | não |
| `tabela.obter`, `tabela.linhas`, `comentario.obter`, `transcricao.obter`, `livro.obter`, `livro.regras`, `livro.exemplos`, `pilha.obter` | comum | não |
| `lote.aplicar` | por-operacao | sim |
| `desfazer`, `refazer` | comum | sim |
| `ponto.criar` | comum | sim |
| `ponto.listar` | comum | não |
| `ponto.restaurar` | admin | sim |
| `historico.consultar`, `historico.buscar`, `historico.eventos`, `historico.autores`, `historico.exportar` | comum | não |
| `reconstruir.conferir` | comum | não |
| `reconstruir.substituir` | admin | sim |
| `backup.criar` | comum | sim |
| `backup.listar`, `backup.exportar`, `backup.escolherPasta` | comum | não |
| `backup.restaurar` | admin | sim |
| `verificar.grupos`, `verificar.membros`, `revisao.revisadosHoje` | comum | não |
| `verificar.responder` | comum | sim |
| `esquema.listar`, `esquema.ativo`, `atores.listar` | comum | não |
| `esquema.salvar`, `esquema.apagar`, `atores.classificar` | comum | sim |
| `esquema.ativar` | admin | sim |
| `exportar.tabela`, `exportar.grafico`, `exportar.planilha`, `exportar.qdpx`, `exportar.escolherPasta` | comum | não |
| `importar.analisar`, `importar.aplicar` | admin | sim |
| `importar.descartar`, `tarefa.cancelar` | comum | não |
| `teste.trabalhoLento` (só com o gancho, 4.1) | comum | não |
| `diagnostico.exportar` (v1.10) | comum | não |

Os canais `admin` são exatamente `esquema.ativar`, `ponto.restaurar`, `backup.restaurar`, `reconstruir.substituir`, `importar.analisar` e `importar.aplicar`. `projeto.restaurarGuiado` grava, mas existe justamente para o projeto aberto só para leitura por banco danificado, ausente ou com cadeia quebrada (seção 1.8), por isso fica com `grava: não` e as suas próprias condições (seção 4). `importar.analisar` não grava nada, mas fica com `grava: sim` porque só leva a `importar.aplicar`: em só leitura é recusado antes do diálogo.

### 4.3 Esclarecimentos da Tarefa 5 (v1.9)

Valem por cima do texto das seções citadas, sem mudar a versão nem o banco (revisão da Tarefa 5 pelo Opus e pelo Fable, 30/11/2026).

- **Seção 4, `reconstruir.conferir`:**
  - a resposta ganha `truncado?: true`, só quando havia mais de 50 diferenças;
  - a conferência confere a origem com o manifesto (SHA-256 e tamanho); se não confere, não há `idConferencia`, e a primeira diferença diz quais arquivos;
  - as diferenças mostram o valor só das colunas codificadas ou curtas (a lista fica em `src/main/db/reconstruir.ts`, `TABELAS`); as de texto dizem "coluna X difere";
  - a comparação cobre o `user_version`, as colunas, os índices, gatilhos e visões (sem o SQL) e todas as tabelas.
- **Seção 4, `reconstruir.substituir`:** recusa também quando, desde a conferência, a conexão do projeto mudou alguma linha sem evento (esquemas salvos). A conferência é pelo `total_changes()` anotado logo depois da cópia instantânea, e uma escrita desfeita também conta. A recusa pela conferência guardada vale também depois das esperas, antes de fechar o projeto.
- **Seção 2.3:**
  - "Reconstruir" copia `grupo_verificar` (com `resposta_atual = NULL`), `grupo_membro` e `esquema_agrupamento` do banco atual, no lugar dos da origem;
  - `montarEstado` recebe o evento final como `{ n, hash }` e recusa quando esse evento não está na cópia com esse hash;
  - o evento 1 da cópia tem de ser o `projeto.criar` desta origem.
- **Seção 1.5 (pacote com o trabalho), a ser usado na Tarefa 4:**
  - o banco trazido é montado sem confiança: os grupos de Verificar e os membros ficam os da origem e têm de ser iguais aos do banco trazido;
  - as colunas copiadas têm o tipo conferido;
  - o nome de cada esquema salvo é o do conteúdo.
- **Seção 3.5:** saída do programa no meio de `backup.restaurar` ou de `reconstruir.substituir` termina a restauração, mas não reabre o projeto.

Da Tarefa 4 (Steps 4 a 6), também sem mudar a versão nem o banco:


- **Pacote com o trabalho, conferência do banco trazido:**
  - o teto de 1 MiB vale para toda célula de toda tabela, em bytes do UTF-8;
  - a ordem das conferências está mais abaixo, na revisão da volta do pacote;
  - o `sqlite_master` de referência é o de um banco em memória levado à versão pelas migrações;
  - as mensagens não citam nomes vindos do banco trazido;
  - a thread que cai ou para de avançar recusa o pacote (`invalido`); cancelamento e disco são `falha`;
  - `projeto.abrirPacote` manda `tarefa.progresso` ("Conferindo o banco do pacote") durante a conferência e a montagem.
- **`midia/` com `comVideos: false`:** a entrada de pasta `midia/` também recusa.
- **`projeto.exportarPacote`:**
  - recusa também um banco fora da estrutura do programa (a mesma conferência barata da volta);
  - recusa um arquivo de origem acima de 64 MiB ou um vídeo acima de 2 GiB (pelo manifesto);
  - erro de leitura de um arquivo do projeto tem a mensagem própria "Não foi possível ler os arquivos do projeto…";
  - o progresso `(0, null)` sai depois de cada conferência lenta.
- **`reconstruir.conferir`:** a origem que não confere não é montada; a resposta traz só o motivo da origem.

Da revisão da volta do pacote (Tarefa 4), também sem mudar a versão nem o banco:

- **Seção 1.5, fora da cadeia (Opus M3).** O hash de cada evento cobre o número, o lote, o autor, a data e o `desfaz_lote` do lote, e os campos do evento. Ficam fora da cadeia e vêm do banco trazido só com o tipo conferido:
  - `lote.descricao` e `lote.desfazivel`;
  - as linhas de `ponto_salvamento`;
  - os esquemas salvos (também pelo `EsquemaZ` e pelo nome).

  Um pacote mexido nesses campos reabre com eles mexidos, e nada no estado da análise muda.
- **Seção 1.5, banco v1 trazido (Fable M6).** Um banco trazido com `user_version` 1 é montado direto na v2 (o banco montado nasce v2). O registro copiado não ganha o evento `projeto.migrar`, que só existe quando o próprio projeto é migrado. Um pacote de um projeto v1 reabre como v2, sem esse evento.
- **Seção 1.5, `sqlite_master` exato (Opus M7).** A referência é o DDL de `esquema.sql` e `esquema-v2.sql` como está no programa. Qualquer mudança no texto dos comandos de um `user_version` já publicado (até espaço ou comentário dentro do comando; comentário depois do `;` não conta) faz os pacotes antigos serem recusados. Mudança de esquema só com um `user_version` novo e uma migração. A referência v1 também tem de continuar a mesma.
- **Seção 1.5, outros pontos:**
  - a ordem das conferências é: `user_version`, `sqlite_master` exato, `integrity_check` e `foreign_key_check`, e só então as varreduras de tabela inteira;
  - `evento.versao` tem de ser 1;
  - a carga de cada evento de dados tem a forma que o motor grava (`carga-evento.ts`);
  - a origem que não cria o banco dá a mensagem da origem;
  - a thread que nem começa é falha, e a que cai ou para no meio é `invalido`, salvo no pacote embutido, em que é falha e a próxima partida tenta de novo.
- **Seção 1.5, sobras.** Na partida, o programa apaga as pastas `<idProjeto>.instalando` que sobraram de uma queda.
- **Seção 4, `projeto.abrirPacote`.** Ganha `{ erro: 'cancelado'; detalhe }` quando a conferência do banco trazido é cancelada.

Da Tarefa 6 (núcleo da importação), também sem mudar a versão nem o banco:

Seção 2.9 ("Aplicar"), acréscimos sem mudar a versão:
- O `resumo` de `importacao.aplicar` conta os itens escolhidos e as operações enviadas (antes de pular as que já estão no estado final). A descrição do lote é "Importação da planilha (<nome>)" ou "Importação do QDPX (<nome>)", com o nome cortado em 120 grafemas.
- O `motivo` de cada evento de uma operação é o do item; os `qdpx.guid` do item levam o mesmo; o `importacao.aplicar` e os eventos da regra do SEM vão sem motivo.
- A ordem das recusas de `importar.aplicar`: modo administrador; a análise conferida de novo (o cabeçalho e cada item escolhido: cada operação pelo `OperacaoZ`, do tipo e do alvo do item); escolhidos que existem e ao menos um; dependência; 5.000 operações; backup; projeto aberto; último evento na transação.
- Um escolhido com dependência não escolhida é recusado (o principal não a marca sozinho; a interface marca junto, Tarefa 11).
- Os itens cujas operações não geraram evento voltam num aviso agregado "Mudanças que já estavam como o arquivo pede".

Seção 2.9 ("O que se importa"/"Erros do item"), esclarecimentos:
- Anotações: o acréscimo é normalizado inteiro (sem quebras **e espaços** das pontas), porque o valor gravado é o normalizado; o caso (1) (acréscimo inteiro que já existe) não dá aviso; com anotações antes, o acréscimo tem de começar numa linha nova (texto grudado na última anotação é edição dela: aviso, nada).
- `Retirar` numa linha sem `ID da aplicação` é erro do item. Uma linha com `ID da aplicação` de uma aplicação que não estava ativa na exportação é erro ("não está na exportação"). Linha nova igual (normalizada) a uma aplicação ativa da base também não muda nada.
- Linha de Comentários de um comentário excluído é erro do item (como inexistente).
- Código desconhecido não é citado na mensagem (o que o arquivo trouxe pode ser qualquer texto).
- `Posição` e `Estado de revisão` aceitam só os rótulos (não a letra nem o valor interno).

Seção 2.10 ("Volta"), esclarecimentos:
- Código novo com o id ativo no atual e o mesmo nome → nada (aviso), e as aplicações dele não dependem de nada; ativo com outro nome → erro do item, e as aplicações dele também. Dois nomes propostos iguais (criar ou renomear) colidem entre si.
- O GUID da `Coding` criada no ATLAS.ti vai no item como "codificação nova" e só é gravado com a aplicação que o item criou.

Seção 1.5 / 4.3 (Tarefa 4), esclarecimento: na montagem sem confiança, o `antes` de cada evento de dados tem de ser o estado do alvo naquele ponto (como no desfazer); senão, "o evento N (tipo) não se aplica".

Seção 4 (tipos compartilhados): `Marca` (da exportação) fica como `MarcaExportacao` em `tipos.ts`, porque `Marca` já nomeia as marcas dos segmentos da transcrição.

Da revisão da Tarefa 6, também sem mudar a versão nem o banco (vale por cima do que vem antes nesta seção):

- **Ordem das recusas de `importar.aplicar`** (como o código faz): modo administrador; o cabeçalho da análise (zod); os escolhidos existem e há ao menos um; cada item escolhido conferido de novo (zod: cada operação pelo `OperacaoZ`, do tipo, do alvo e do código do item; acréscimo do especialista na camada literal); dependência não escolhida; mais de 5.000 operações; backup `antes-importacao`; projeto ainda aberto; último evento na transação.
- **Seção 2.9, Anotações**: o acréscimo começa numa linha nova, com no máximo espaços e tabulações antes da quebra; o acréscimo inteiro que já existe nas anotações ativas dá o aviso agregado "anotações que já existiam" (corrige o "não dá aviso" do texto anterior).
- **Seção 2.9, `Texto original`**: a célula que não dá um texto (fórmula, data, booleano, erro) desalinha a linha (erro do item, nada da linha). Sem a coluna, cada linha de Comentários dá um aviso agregado, os outros campos são comparados e as mudanças vêm desmarcadas.
- **Seção 2.9, valores para mostrar**: `base`, `arquivo` e `atual` de um `ItemImportacao` ficam até 10.000 unidades UTF-16, cortados por grafema e terminados em "…"; as operações levam o valor inteiro.
- **Seção 2.10, GUIDs**: o GUID é gravado em minúsculas e sem chaves. Um GUID que já está gravado para outro (tipo, chave) não é gravado de novo, e um (tipo, chave) que já tem outro GUID não é sobrescrito; os dois casos são pulados com aviso agregado, e o resto da importação segue.
- **Seção 2.10, código novo**: o mesmo id de código novo mais de uma vez no arquivo é erro do item em todas as ocorrências (e nas aplicações dele). Um código inativo com o mesmo id e outro nome (sem diferenciar maiúsculas nem acentos) só é reaproveitado se o leitor casou os dois pelo GUID (`reaproveita`); senão é erro do item. Os nomes são comparados depois do normalizador (seção 2.9).
- **Seção 2.10, retirada**: no QDPX, a citação da retirada não é conferida com a guardada (não há o aviso "Citação literal mudada").

Da Tarefa 7 (importar a planilha), também sem mudar a versão nem o banco:

- **Tetos de leitura** (novos): as abas lidas somam até 1.000.000 de células e 200.000 linhas (também as vazias); até
  500.000 textos compartilhados e 1.000.000 de elementos dentro deles; Leia primeiro e _sistemica até 1.000 linhas
  preenchidas. Passou → `Recusa`. (Motivo: a falta de memória com uma alocação grande na thread derruba o processo.)
- **Linhas preenchidas** não contam o cabeçalho (linha 1). **Mesclagem gigante**: uma mesclagem com mais de 200 colunas
  ou 10.000 células → `Recusa`. As mesclagens não se aplicam na leitura: vale o que cada célula guarda.
- **Célula acima de 32.767** (contada como o leitor a vê, depois dos `_xHHHH_`) → `Recusa` do arquivo; referência de
  célula fora da planilha (coluna além de XFD, linha além de 1.048.576) → `Recusa`.
- **Zip**: método de compressão que não é guardado nem deflate → `Recusa`; nome com caractere de controle ou letra de
  unidade é caminho recusado. Todo XML do zip é conferido (DTD e UTF-8), também o que a leitura não usa; os binários nem
  são descompactados. "Não é UTF-8" inclui bytes inválidos e cara de UTF-16/32 sem BOM; a declaração só aceita
  `UTF-8`/`UTF8`.
- **Leitura**: as abas são achadas pelo livro e pelas relações (qualquer parte); o ExcelJS só monta as células das quatro
  abas lidas (validação de dados, formatação condicional, colunas, hiperlinks e desenhos são ignorados).
- **Marca**: a `_sistemica` que não confere com a forma (id, número, hash) vale como ausente: a marca vem da Leia
  primeiro, com o aviso "A aba _sistemica não está no arquivo (ou não confere)…"; a `vista` da reserva é a linha
  `Vista filtrada`.
- **Colunas**: achadas na linha 1. Coluna da exportação ausente (importável ou só conferida) → aviso; cabeçalho que não
  é da exportação → aviso (só a letra); Comentários sem Vídeo e ID, ou Códigos sem Vídeo, ID, Código, Citação literal e
  ID da aplicação → aviso e nada daquela aba. `Vídeo` comparado sem maiúsculas nem acentos.
- **Citação literal** numa linha com ID só se confere: fórmula, data, booleano ou erro ali é aviso; numa linha nova, erro.
- **Linha apagada**: em Comentários também dá aviso (só na exportação inteira); em Códigos, na vista filtrada, só as dos
  comentários que estão no arquivo (na aba Comentários ou numa linha com ID). Linha com erro do item não é apagada.
- **Mensagens do xlsx**: os erros e avisos de linha citam aba, linha e coluna, também da chave (ID) e, em Códigos, do
  campo (ID da aplicação, Vídeo/ID, Código, Citação literal, Retirar).
- **Arquivo que não se lê** (zip, XML mal formado, a planilha) → `Recusa` "O arquivo não é uma planilha do Excel
  legível. Nada foi importado." e `diario/erros.log` com a classe e o código (`ErroZip (EZIP)`, `ErroLeituraXml (EXML)`,
  `ErroLeituraXlsx (EXLSX)`); arquivo que sumiu ou sem acesso → `Recusa` própria; a recusa da análise (marca, tetos, zip
  hostil) não vai para o erros.log.
- **Seção 4, `importar.analisar`**: `formato: 'qdpx'` → `Recusa` até a Tarefa 9; o rótulo do progresso é "Analisando a
  planilha"; o projeto fechado com o diálogo aberto → `SemProjeto`. `importar.descartar` vale sem projeto.

Da revisão da Tarefa 7, também sem mudar a versão nem o banco (vale por cima do que vem antes nesta seção; a frase "fica abaixo de ~0,8 GiB" está retirada):

- **Seção 4, Trabalhos fora da janela (acréscimo):** "A leitura de um arquivo que vem de fora (o xlsx de
  `importar.analisar`; na v1.10, o QDPX) roda num **processo isolado**: um `utilityProcess` do Electron por leitura,
  sem a saída do processo, com a tarefa numa thread dele de até 1.024 MiB de heap.
  - O `utilityProcess` não aceita `--max-old-space-size`.
  - O processo lê o arquivo, calcula o SHA-256 e lê a planilha, e grava as células normalizadas na pasta do trabalho.
    A comparação e todo acesso ao banco ficam na thread do trabalho.
  - A ordem é: primeiro a cópia instantânea, depois o processo isolado (com o progresso dele, que zera o prazo), depois
    a thread.
  - O prazo de inatividade é o mesmo: 120 s sem progresso. Cancelar termina o processo.
  - Se o processo cai (falta de memória, abort), não começa ou estoura o prazo, a resposta é a `Recusa` "O arquivo não
    pôde ser lido com segurança: a leitura parou no meio (arquivo grande ou malformado demais). Nada foi importado.". O
    `diario/erros.log` recebe `ErroIsolado (EISOLADO)`, e o programa segue."
- **Seção 4.1 (ganchos de teste):** "`SISTEMICA_ISOLADO_HEAP_MB` é o limite de memória do processo isolado da leitura:
  um inteiro de 32 a 4.096, aceito só com `SISTEMICA_TESTE=1` e fora do instalador."
- **Fumaça (seção 4.1 ou a seção do instalador):** "A fumaça confere também o processo isolado da leitura. Um arquivo
  que não é zip, lido nele, volta como `EZIP`, e a linha OK termina em ` isolado`."
- **Seção 2.9, tetos de leitura (substitui o item anterior):**
  - Cada parte usada pode ter até 48 MiB: as abas lidas, os textos compartilhados, os estilos, o livro e as relações.
  - As abas lidas somam até 1.000.000 de células, 200.000 linhas e 5.000.000 de elementos de XML (todos, também fora
    das células).
  - Os textos compartilhados vão até 500.000, com até 1.000.000 de elementos dentro deles. Um texto só, compartilhado
    ou em linha, vai até 2.000 elementos.
  - A fórmula vai até 8.192 caracteres.
  - Nos estilos, cada lista de formatos de célula vai até 64.000. Fontes, preenchimentos, bordas, formatos de número e
    formatos diferenciais vão até 4.000 cada. O total vai até 1.000.000 de elementos.
  - O livro vai até 1.000 abas e 10.000 relações.
  - Passou de um teto → `Recusa`. A recusa pelo teto de células sugere limpar a formatação de linhas e colunas vazias.
    A recusa pela célula ou pela fórmula cita a aba e o endereço.
  - Antes do ExcelJS, as abas lidas são reescritas só com as células, e os estilos só com os formatos de célula.
  - Motivo: defesa em profundidade. A garantia contra a falta de memória é o processo isolado.
- **Seção 2.9, XML:**
  - Elemento com prefixo de namespace (`x:row`) numa parte lida → `Recusa` própria ("usa nomes de XML com prefixo…").
  - O UTF-8 é conferido só nas partes lidas (as abas, os textos compartilhados, os estilos, o livro e as relações). O
    DTD é conferido em todo XML do zip.
  - Os textos compartilhados são achados pelas relações do livro. Se faltam e uma célula `t="s"` os usa → `Recusa`
    com a aba e o endereço.
- **Seção 2.9, células:**
  - O tamanho de um texto conta por `<t>`, depois dos `_xHHHH_`, sem a fonética (`<rPh>`).
  - `t="d"` → erro de item "data não é importada". Um `t` fora de s, str, inlineStr, b, e e n → erro de item "valor que
    não é texto…".
  - `t="str"` sem fórmula vale como texto, com as entidades decodificadas uma vez.
- **Seção 2.9, ID:**
  - Em Comentários e em Códigos, o ID só vale com a forma `C` + 4 dígitos (+ `.R` + 2 dígitos). Fora dela → erro de
    item "o ID não é de um comentário (linha desalinhada); nada da linha foi importado", sem repetir o valor.
  - Em Códigos, o ID da aplicação é lido antes da chave. A linha com uma aplicação válida está no arquivo, mesmo com
    erro adiante, e não é linha apagada.
- **Seção 2.9, mesclas (substitui "as mesclagens não se aplicam na leitura"):** "Numa coluna importada, só a primeira
  célula de cada mescla é lida; as outras células da mescla não mudam nada. Aviso agregado: 'Células mescladas nas
  colunas importadas; só a primeira célula de cada mescla é lida, as outras não mudam nada'."
- **Seção 2.9, arquivo aberto:** "Se ao lado do arquivo houver a trava do Excel (`~$<nome>`, ou `~$` no lugar dos dois
  primeiros caracteres) ou a do LibreOffice (`.~lock.<nome>#`), aviso 'O arquivo parece estar aberto em outro programa;
  mudanças ainda não salvas nele não entram'."

Da segunda rodada da revisão da Tarefa 7 (teto do resultado da leitura isolada):

- As células lidas das abas Comentários e Códigos somam até 64.000.000 de caracteres (unidades UTF-16; um texto compartilhado conta uma vez por célula que o usa). Passou → `Recusa` "A planilha tem texto demais para ser lida com segurança: as abas Comentários e Códigos somam mais de 64 milhões de caracteres."
- O resultado da leitura isolada que a thread da análise lê tem no máximo 256 MiB; acima disso, a mesma `Recusa`, sem ler o resultado.
- A marca é lida antes das abas de dados. A de outro projeto é recusada já na leitura isolada ("Este arquivo foi exportado de outro projeto."), antes de ler as abas de dados.

Da Tarefa 15 (menores), também sem mudar a versão nem o banco:

**Seção 4, linha `historico.consultar`** (troca a saída e o "(fica como na v1.8)" do fim da linha):
> `EventoDaFicha[]` (v1.9, acréscimo): `EventoResumo & { desfazLote: number | null; eventosDoLote: number }`. `desfazLote` é o `desfaz_lote` do lote do evento (`null` no que não desfaz nem refaz); `eventosDoLote`, quantos eventos o lote tem no todo, também os de outros comentários. Com os dois, a Ficha mostra um passo agrupado de anotação, e o desfazer e o refazer dele, numa linha só, pela regra da linha do tempo; um lote que também toca outro comentário nunca entra num passo agrupado.

**Seção 4, `Operacao`, `atores.mudar`** (seção 2 e tabela 3.1):
> (v1.9) `valor` tem no máximo 200 atores (`MAXIMO_ATORES`). Uma lista maior recusa o lote (`lote.aplicar`) e vira erro do item na importação. Numa resposta guardada de Verificar, é erro de formato ("respostas fora do formato"), não recusa. O mesmo teto vale para as cargas (`antes` e `depois`) de um evento `atores.mudar` conferidas na montagem sem confiança (banco trazido num pacote): carga com mais de 200 atores não confere, e a montagem recusa.

**Seção 4, `backup.restaurar` e `reconstruir.substituir`** (saídas):
> `RespostaAbrirProjeto | Recusa | RecusaReaberta | SemProjeto`, com `RecusaReaberta = Recusa & { reaberto: { somenteLeitura; motivo?; videoDisponivel; backups? } }` (v1.9, acréscimo). Quando a recusa vem depois de o projeto ter sido fechado e reaberto sem trocar o banco (falha da restauração, trava de outro computador), `reaberto` é o que a reabertura disse. A interface segue o projeto reaberto (só leitura e motivo) antes de mostrar a recusa.

**Seção 3.5, passo 2** (depois da frase do `antes-restauracao`):
> Falha ao gravar a cópia crua `danificado` ou o diário que vai com ela recusa com "Não foi possível gravar a cópia de segurança. Confira o espaço livre no disco." (disco cheio: a mensagem de espaço).

**Seção 4, "Trabalhos fora da janela"** (pastas temporárias):
> Na partida e na saída, as pastas `sistemica-trabalho-<pid>-*` e `sistemica-reconstruir-<pid>-*` deste processo ou de um processo que já saiu são apagadas. As de um processo vivo ficam, salvo com mais de 24 h, porque no Windows o pid de uma instância que caiu pode ser reusado. As de nome sem pid saem com mais de 1 h.

**Seção 1.5 ou 4.3** (opcional, só esclarece):
> Ao abrir um pacote, o banco trazido provisório (`trabalho/projeto.sqlite`, apagado antes do rename final) não leva fsync. As esperas de disco da instalação (fsync, remoção, rename) são assíncronas e não seguram o laço do principal.

Da Tarefa 9 (importar o QDPX), também sem mudar a versão nem o banco:


- **Seção 2.10, leitura (Tarefa 9):**
  - Só o `project.qde` e os `.txt` de `sources/` são descompactados; o resto (o `.docx` que o ATLAS.ti leva por documento e outros binários) é ignorado sem descompactar e fica fora dos tetos de tamanho declarado. O arquivo vai até 256 MiB.
  - Tetos de leitura (novos, defesa em profundidade junto com o processo isolado): 5.000.000 de elementos; 64 níveis de aninhamento; 20.000 documentos; 10.000 códigos; 200.000 seleções; 400.000 codificações; 10.000 usuários; 20.000 notas; 10.000 conjuntos; o `PlainTextContent` de um documento até 1.048.576 caracteres. Passou → `Recusa`.
  - O nome de um código vai até 1.000 unidades UTF-16 (acima: erro do item); os nomes de documento, conjunto e nota são cortados em 200 (só servem para casar).
  - O leitor roda no processo isolado (tarefa `ler-qdpx`), como o do xlsx; o resultado leva só o resumo SHA-256 do texto de cada documento (e o do texto sem a quebra final), nunca o texto. O rótulo do progresso é "Analisando o QDPX"; o QDPX que não se lê dá "O arquivo não é um projeto QDPX legível. Nada foi importado." (com `ErroZip`/`ErroLeituraXml` no `erros.log`).
  - A marca: o JSON do primeiro `{` ao último `}` do texto; vale o primeiro lugar com a forma, na ordem nota → conjunto → `Project`; a nota e o conjunto são achados pelo GUID da ida ou pelo nome "Sistemica". A de outro projeto é recusada já na leitura isolada.
  - `Coding` direto num `TextSource` vale o documento inteiro; a codificação sem `creatingUser` leva o da seleção.
- **Seção 2.10, Volta (Tarefa 9):**
  - A análise refaz a ida no estado da marca (`planejarQdpx` sobre o banco da base) e casa contra ela: os GUIDs, os trechos e as aplicações exportados.
  - Documento pelo rótulo: `^(Laje|Eduardo) C\d{4}(\.R\d{2})?$`, por uma tabela fixa da importação.
  - Código: GUID da ida; GUID guardado de um código ativo que não estava na ida; nome da ida; nome de um código ativo que não estava na ida. Renomear um código que não estava na ida → aviso, o nome não muda.
  - Codificação: o casamento pelo GUID vale só para a `Coding` de uma aplicação ativa na exportação (as da ida), com o mesmo documento e o mesmo código.
  - Posições limitadas ao total de pontos do texto do documento; seleção que fica vazia, invertida ou com posição que não é inteiro → erro do item.
  - Acréscimo igual (mesmo código literal ativo com o mesmo trecho) a uma aplicação do atual → nada.
  - Citação nova que não é a primeira ocorrência daquele texto no comentário → aviso agregado.
  - Código novo: a supercategoria do pai nosso mais próximo (pai de supercategoria → o nome; código nosso → a supercategoria dele; sem supercategoria → "Novos do ATLAS.ti"). Código-pai novo (`isCodable="false"`) → aviso, não criado; os de dentro dele seguem a regra.
  - GUIDs gravados: o da `Coding` nova, o da seleção nova (chave `trecho:` com o trecho da volta), o do usuário e o do código novo; nunca um GUID da ida (resolvido ou calculado).
  - `motivo`: o da codificação; o `codigo.criar` leva o usuário da primeira codificação com o código, ou nenhum; retirada e renomeação vão sem motivo. Codificação sem usuário → "ATLAS.ti: sem nome".
  - O aviso "citação fora do texto" é só do xlsx.
  - Avisos e erros citam a posição de um objeto no arquivo ("documento 3 do arquivo", "código novo 51 do arquivo", "memo 1 do arquivo"), nunca o nome que veio do arquivo.


Da revisão da Tarefa 9:


- **Seção 2.10, Volta, codificações descartadas.** Antes de descartar uma codificação da volta (posição que não é inteiro, seleção vazia ou invertida, ou além da folga; código que não se resolve; código-pai), a codificação da ida com o mesmo GUID no mesmo documento fica, se o código é o mesmo, não se resolve ou é um código-pai. Num documento com uma codificação de código que não se resolve ou de código-pai, nenhuma retirada é inferida (aviso).
- **Seção 2.10, "nunca há retirada", acréscimos à lista:** a codificação da volta descartada como acima (no mesmo documento, pelo GUID); qualquer codificação num documento com uma codificação de código que não se resolve ou de código-pai; a codificação passada para outra ocorrência do mesmo texto (abaixo).
- **Mesmo texto em outro lugar.** A codificação da volta que não casa pelo GUID nem pelo trecho casa com a retirada pendente do mesmo código no mesmo documento cujo texto (o trecho no texto do documento) é o mesmo: nada muda, aviso. Acréscimo cujo texto já é a citação de uma aplicação literal ativa do mesmo código no comentário (depois do normalizador) → nada, aviso "o código já está nesse texto neste comentário; nada muda". O aviso da primeira ocorrência fica só para a citação nova de verdade.
- **Tetos da saída.** Na volta do QDPX, mais de 50.000 acréscimos, ou citações que somam mais de 32 Mi caracteres, recusam a análise. Em toda comparação (xlsx e QDPX), mais de 50.000 itens, ou operações cujos textos somam mais de 32 Mi caracteres, recusam a análise.
- **Nomes de código e a exportação seguinte.** O nome de um código novo ou renomeado pela importação não pode ser igual (por `chaveNome`) ao de uma supercategoria de um código ativo, ao de uma supercategoria em que o mesmo arquivo cria códigos (por exemplo "Novos do ATLAS.ti") nem a "Temas do vídeo (R17)"; e a supercategoria de um código novo não pode ter o nome de um código ativo. Senão, erro do item. Nota: no programa, renomear ou criar à mão um código com o nome de uma supercategoria continua aceito pelo motor (seção 3.2), e a exportação do QDPX seguinte recusa ("Dois códigos teriam o mesmo nome no ATLAS.ti"); aceito como está.
- **Retiradas demais.** Quando as retiradas da volta (codificações da ida) passam de max(20, 10% das codificações exportadas nos documentos cujo texto confere), todas vêm desmarcadas (`situacao` `muda`, `marcado: false`), com aviso.
- **Marca e plano.** A volta refaz a ida com o plano do programa no estado da marca. Qualquer mudança na saída do plano (a regra do trecho, `paraLF`, as chaves, os GUIDs, o que entra no arquivo) sobe o `v` da marca e, ou mantém o plano antigo para as marcas antigas, ou faz a volta recusá-las.
- **Posições.** Além do total de pontos do texto do documento: nenhuma folga quando o texto é igual; até 2 quando ele só confere sem a quebra final; o resto é limitado ao texto; além da folga, erro do item.
- **Casamento de códigos (substitui o "pelo nome atual" do texto anterior):** pelo GUID da ida; pelo GUID guardado de um código ativo fora da ida; pelo nome **da ida**; pelo nome **atual** de um código ativo fora da ida. Pelo nome, o código codificável só casa com um código nosso ou uma variante R17, e o não codificável só com um pai de supercategoria ou "Temas do vídeo (R17)".
- **GUIDs (redação).** A importação nunca grava um GUID calculado de um objeto da ida, nem um já guardado em outro par (no lugar de "o calculado de outro objeto").
- **Usuário.** O nome sai sem os caracteres de controle e de formato (`\p{Cc}` e `\p{Cf}`, inclusive os de direção do texto).
- **Leitura.** As 20.000 entradas são as lidas (o `project.qde` e os `.txt` de `sources/`); o zip tem até 60.000 entradas no total. O leitor dá, por documento, só números e resumos: o resumo do texto, o sem a quebra final, o com CRLF/CR trocados por LF (sem a quebra final), o desse em NFC, os pontos de código e as unidades UTF-16. A análise conta por que um texto não confere (quebras, NFC, outro), só números.
- **Rótulos** de códigos da ida nos avisos: o id de um código nosso, "supercategoria <nome>", "variante <nome> (R17)", "Temas do vídeo (R17)".
- **Segunda volta do mesmo projeto do ATLAS.ti** (a marca da primeira ida, com coisas já importadas): os códigos criados antes casam pelo GUID guardado; os acréscimos já feitos são pulados (o trecho já está no atual); as retiradas já feitas dão "já retirada"; a `Coding` cujo GUID está guardado em `qdpx_guid` e não está na ida dá um aviso por comentário ("já vieram numa importação anterior").
- **Renomeação** de um código desativado no atual → erro do item.
- **Dois U+FEFF no começo do texto** (o corpus real não tem nenhum): a ida tira um (`paraLF`) e o `.txt` começa com o outro, que um leitor (e o ATLAS.ti) toma por BOM; na volta, o texto não confere (aviso, documento pulado, nenhuma retirada).


Da segunda rodada da revisão da Tarefa 9 (vale por cima do anterior):

- **Mesmo texto em outro trecho (substitui):** a codificação da volta que não casa pelo GUID nem pelo trecho casa com a retirada pendente do mesmo código no mesmo documento cujo texto do trecho, depois do normalizador (seção 2.9), é o mesmo: outra ocorrência, ou o trecho redimensionado só em espaços. Nada muda, aviso.
- **Aplicação que o arquivo retira:** não conta como "já está" (nem no casamento do QDPX, nem em "linha nova igual a uma aplicação ativa" da seção 2.9, nos dois formatos): a retirada e o acréscimo vão juntos.
- **Documento com uma codificação de código que não se resolve ou de código-pai (substitui o "nenhuma retirada é inferida"):** as retiradas dele vêm desmarcadas (`situacao` `muda`, `marcado: false`), com o aviso.
- **Codificação descartada (substitui):** a codificação da volta que é descartada (código que não se resolve, código-pai, código novo que não se cria ou dentro da camada R17, posição que não é inteiro, seleção vazia, invertida ou além da folga) mantém a codificação da ida com o mesmo GUID no mesmo documento, qualquer que seja o código.
- **Tetos da saída, nota:** o teto de 32 Mi caracteres somados nas operações vale também para o xlsx. Uma planilha legítima mas extrema (30.000 linhas de Códigos com citações de 10.000 caracteres) é recusada, com a mensagem; aceito como está.
- **Limpeza dos fixtures da volta real:** o usuário "Sistemica" da ida fica com esse nome; todo outro usuário do ATLAS.ti vira "Pessoa de teste" (dois com o mesmo nome colidiriam na chave `usuario` de `qdpx_guid`).

Da volta real do ATLAS.ti 26.2 (fixtures `volta-sem-mudanca.qdpx` e `volta-com-mudancas.qdpx`):

- **Pai de supercategoria fora do arquivo (substitui o "nunca há retirada" da seção 2.10 para esse caso):** o ATLAS.ti não exporta pasta de códigos vazia, e mover o único código de uma supercategoria para outra pasta a esvazia. Com o código presente no arquivo e o pai dele fora, a retirada de uma codificação desse código vem desmarcada (`situacao` `muda`, `marcado: false`), e o aviso diz que a supercategoria foi apagada ou esvaziada. Antes, a retirada sumia.
- **O que o ATLAS.ti faz sozinho** (sem item novo, só os avisos já previstos): tira os espaços das pontas do texto (o documento dá "texto diferente" e nada dele se importa); acrescenta a quebra final; conta posições por grafema; em texto NFD, desloca as citações depois de uma marca combinante (os GUIDs as seguram: "redimensionada"); guarda a mesclagem de dois códigos como o código que fica, com a nota na descrição (o que sumiu dá "código apagado", e as citações dele, acréscimos no que fica).
