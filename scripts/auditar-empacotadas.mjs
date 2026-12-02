// Auditoria das bibliotecas que vão dentro do programa (revisão final do Fable, I4). Todas as dependências do
// package.json são devDependencies (o electron-vite embute em out/ o que o programa importa, e o electron-builder não
// leva node_modules), e por isso `npm audit --omit=dev` não auditava nada. Este script roda `npm audit --json` (ou lê
// o relatório dado em `--arquivo`, para os testes), percorre pelo package-lock.json tudo o que as bibliotecas
// embutidas alcançam e falha (código 1) só se um alerta alto ou crítico cair num desses pacotes; erro do npm ou
// relatório ilegível dá código 2. Os alertas das ferramentas de build (electron-builder e cia.) ficam para o audit
// completo, só informativo no CI.
//
// Uso: node scripts/auditar-empacotadas.mjs [--arquivo audit.json] [--lock package-lock.json]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * As bibliotecas que o programa importa e que o electron-vite embute em out/ (conferido com os imports de src/ e com o
 * out/ da build, que só faz require dos módulos do Node e do electron).
 */
const EMPACOTADAS = ['exceljs', 'saxes', 'yauzl', 'yazl', 'zod', 'xlsx', 'react', 'react-dom', 'd3-hierarchy', '@tanstack/react-virtual'];

/** Severidades que barram. */
const BARRAM = new Set(['high', 'critical']);

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Onde o Node acha `dep` pedida pelo pacote em `de` (caminho do lockfile; '' é a raiz): sobe pelas node_modules. */
function resolverNoLock(pacotes, de, dep) {
  let base = de;
  for (;;) {
    const candidato = base ? `${base}/node_modules/${dep}` : `node_modules/${dep}`;
    if (pacotes[candidato]) return candidato;
    if (!base) return null;
    const i = base.lastIndexOf('/node_modules/');
    base = i < 0 ? '' : base.slice(0, i);
  }
}

/** Os caminhos do lockfile (`node_modules/...`) que as bibliotecas empacotadas alcançam, elas incluídas. */
function alcancadas(lock) {
  const pacotes = lock.packages ?? {};
  const vistos = new Set();
  const pendentes = EMPACOTADAS.map((r) => {
    const c = resolverNoLock(pacotes, '', r);
    if (!c) throw new Error(`a biblioteca empacotada ${r} não está no package-lock.json`);
    return c;
  });
  while (pendentes.length > 0) {
    const c = pendentes.pop();
    if (vistos.has(c)) continue;
    vistos.add(c);
    const p = pacotes[c] ?? {};
    for (const dep of Object.keys({ ...p.dependencies, ...p.optionalDependencies, ...p.peerDependencies })) {
      const d = resolverNoLock(pacotes, c, dep);
      if (d && !vistos.has(d)) pendentes.push(d);
    }
  }
  return vistos;
}

/** Severidades que o `npm audit --json` (auditReportVersion 2) usa; qualquer outra quer dizer formato novo. */
const CONHECIDAS = new Set(['info', 'low', 'moderate', 'high', 'critical']);

/**
 * Confere o formato do relatório antes de ler (revisão das correções, I4-a): um formato que mudou tem de dar código 2,
 * nunca verde. Cada alerta com severidade conhecida e `nodes` (se houver) como caminhos `node_modules/...`; com o
 * `metadata`, as contagens de alto e crítico batem com os alertas lidos.
 */
function conferirFormato(audit) {
  const vs = audit.vulnerabilities;
  if (typeof vs !== 'object' || vs === null || Array.isArray(vs)) throw new Error('relatório do npm audit sem "vulnerabilities" no formato esperado');
  const contagem = { high: 0, critical: 0 };
  for (const [chave, v] of Object.entries(vs)) {
    if (typeof v !== 'object' || v === null) throw new Error(`alerta ${chave} fora do formato esperado`);
    if (!CONHECIDAS.has(v.severity)) throw new Error(`alerta ${chave} com severidade desconhecida (${JSON.stringify(v.severity)})`);
    if (v.name !== undefined && typeof v.name !== 'string') throw new Error(`alerta ${chave} com nome fora do formato`);
    if (v.nodes !== undefined && (!Array.isArray(v.nodes) || v.nodes.some((n) => typeof n !== 'string' || !n.startsWith('node_modules/')))) {
      throw new Error(`alerta ${chave} com "nodes" fora do formato esperado`);
    }
    if (v.severity in contagem) contagem[v.severity]++;
  }
  const m = audit.metadata?.vulnerabilities;
  if (m !== undefined) {
    if (typeof m !== 'object' || m === null || typeof m.high !== 'number' || typeof m.critical !== 'number') throw new Error('"metadata.vulnerabilities" fora do formato esperado');
    if (m.high !== contagem.high || m.critical !== contagem.critical) {
      throw new Error(`o metadata conta ${m.high} alto(s) e ${m.critical} crítico(s), mas a lista tem ${contagem.high} e ${contagem.critical}`);
    }
  }
}

/** Os alertas altos ou críticos que caem nos pacotes alcançados: `[{ nome, severidade, caminhos }]`. */
function alertasEmpacotados(audit, alcance) {
  const achados = [];
  for (const [chave, v] of Object.entries(audit.vulnerabilities ?? {})) {
    if (!BARRAM.has(v.severity)) continue;
    const nome = v.name ?? chave;
    // sem `nodes` (formato antigo), vale o nome em qualquer lugar da árvore
    const nos = Array.isArray(v.nodes) && v.nodes.length > 0 ? v.nodes : [...alcance].filter((c) => c.endsWith(`node_modules/${nome}`));
    const caminhos = nos.filter((n) => alcance.has(n));
    if (caminhos.length > 0) achados.push({ nome, severidade: v.severity, caminhos });
  }
  return achados;
}

/** Roda `npm audit --json` na raiz (o código de saída dele não importa: o relatório vem no stdout). */
function rodarAudit() {
  const r = spawnSync('npm', ['audit', '--json'], { cwd: RAIZ, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 });
  if (!r.stdout) throw new Error(`npm audit não respondeu: ${r.stderr || r.error}`);
  return JSON.parse(r.stdout);
}

function argumento(nome) {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function principal() {
  const arquivo = argumento('--arquivo');
  const audit = arquivo ? JSON.parse(readFileSync(arquivo, 'utf8')) : rodarAudit();
  if (audit.error) throw new Error(`npm audit falhou: ${JSON.stringify(audit.error)}`);
  conferirFormato(audit);
  const lock = JSON.parse(readFileSync(argumento('--lock') ?? join(RAIZ, 'package-lock.json'), 'utf8'));
  const alcance = alcancadas(lock);
  const achados = alertasEmpacotados(audit, alcance);
  if (achados.length > 0) {
    console.error(`auditar-empacotadas: ${achados.length} alerta(s) alto(s) ou crítico(s) em bibliotecas que vão dentro do programa:`);
    for (const a of achados) console.error(`  ${a.nome} (${a.severidade}): ${a.caminhos.join(', ')}`);
    return 1;
  }
  console.log(`auditar-empacotadas: OK, nenhum alerta alto ou crítico nas ${EMPACOTADAS.length} bibliotecas empacotadas (${alcance.size} pacotes alcançados).`);
  return 0;
}

let codigo;
try {
  codigo = principal();
} catch (e) {
  console.error(`auditar-empacotadas: ${e instanceof Error ? e.message : String(e)}`);
  codigo = 2;
}
process.exit(codigo);
