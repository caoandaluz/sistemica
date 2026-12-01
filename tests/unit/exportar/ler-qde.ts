// Leitura do `project.qde` nos testes: o XML relido com o `saxes` (o leitor do contrato 2.10), numa árvore pequena de
// elementos (nome local, espaço de nomes, atributos e texto). Só para os testes; a leitura da volta (Tarefa 9) é outra.
import { SaxesParser } from 'saxes';

export type No = { nome: string; uri: string; atributos: Record<string, string>; filhos: No[]; texto: string };

/** Relê o XML inteiro; erro de XML lança. */
export function lerQde(xml: string): No {
  const p = new SaxesParser({ xmlns: true });
  const pilha: No[] = [];
  let raiz: No | null = null;
  let erro: Error | null = null;
  p.on('error', (e) => {
    erro ??= e;
  });
  p.on('opentag', (t) => {
    const atributos: Record<string, string> = {};
    for (const [nome, a] of Object.entries(t.attributes)) atributos[nome] = typeof a === 'string' ? a : a.value;
    const no: No = { nome: t.local ?? t.name, uri: t.uri ?? '', atributos, filhos: [], texto: '' };
    if (pilha.length) pilha[pilha.length - 1]!.filhos.push(no);
    else raiz = no;
    pilha.push(no);
  });
  p.on('text', (t) => {
    if (pilha.length) pilha[pilha.length - 1]!.texto += t;
  });
  p.on('closetag', () => {
    pilha.pop();
  });
  p.write(xml).close();
  if (erro) throw erro;
  if (!raiz) throw new Error('XML sem elemento');
  return raiz;
}

/** Os filhos diretos com o nome local `nome`. */
export const filhos = (no: No, nome: string): No[] => no.filhos.filter((f) => f.nome === nome);

/** O único filho direto com o nome `nome` (lança se não há exatamente um). */
export function filho(no: No, nome: string): No {
  const f = filhos(no, nome);
  if (f.length !== 1) throw new Error(`esperado um ${nome} em ${no.nome}, achados ${f.length}`);
  return f[0]!;
}

/** Todos os descendentes (em profundidade, na ordem do documento) com o nome `nome`. */
export function todos(no: No, nome: string): No[] {
  const saida: No[] = [];
  const visitar = (n: No) => {
    for (const f of n.filhos) {
      if (f.nome === nome) saida.push(f);
      visitar(f);
    }
  };
  visitar(no);
  return saida;
}

/** Todo valor de atributo e todo texto da árvore (já sem os escapes do XML). */
export function valores(no: No): string[] {
  const saida: string[] = [];
  const visitar = (n: No) => {
    saida.push(...Object.values(n.atributos));
    if (n.texto.trim()) saida.push(n.texto);
    n.filhos.forEach(visitar);
  };
  visitar(no);
  return saida;
}
