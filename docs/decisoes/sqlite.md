# Decisão: motor SQLite (Etapa 0, Tarefa 4)

26/11/2026. **Escolha: `node:sqlite`** (módulo embutido no Node do Electron). better-sqlite3 fica como alternativa, sem uso.

## Verificação

Sonda rodada no Electron 45.5.0 (Windows 11), no processo principal e num processo utilitário (`utilityProcess.fork`), com resultado igual nos dois:

| Critério | Resultado |
|---|---|
| Node embutido | 24.22.3 |
| SQLite embutido | 3.54.1 |
| `require('node:sqlite')` sem flag | carrega, sem aviso de recurso experimental |
| Abrir em somente leitura (`readOnly: true`) | sim; `CREATE TABLE` e `INSERT` lançam |
| `journal_mode=DELETE`, `synchronous=FULL`, `foreign_keys=ON`, `trusted_schema=OFF`, `busy_timeout=5000` | aceitos e lidos de volta (`delete`, 2, 1, 0, 5000) |
| `fullfsync=ON` | aceito (lido 1); só tem efeito no macOS, e o código só liga lá |
| `VACUUM INTO ?` com parâmetro e apóstrofo/acento no caminho | funciona; a cópia abre e passa no `integrity_check` |
| API de backup (`sqlite.backup`) | existe (não usada: `VACUUM INTO` basta) |
| Processo utilitário | funciona |

## Motivos

- Sem módulo nativo: nada a recompilar para cada arquitetura (Windows x64, Mac arm64, Mac x64), nada de `@electron/rebuild` no CI, sem binário fora do asar.
- Os testes de unidade rodam no Node do sistema (24.19), que tem o mesmo módulo; o Vitest não precisa de Electron.
- Mesmos pragmas e mesma `VACUUM INTO` do contrato v1.2, seção 2.

## Confirmação na Tarefa 5

O `--fumaca` chamou `prova.banco` nos três binários empacotados (Windows x64, Mac arm64, Mac x64) na execução `45839671171` do CI, inclusive `fullfsync=1` nos dois Macs: decisão fechada (ver `instaladores.md`).
