// Datas mostradas ao pesquisador: sempre no fuso local, como a Ficha as mostra (o banco guarda ISO em UTC).

const dois = (n: number) => String(n).padStart(2, '0');

/**
 * `AAAA-MM-DD` do dia no fuso local. Recebe um `Date` ou um ISO (o `criada_em` de uma anotação). É a data da linha de
 * cada anotação na planilha exportada (contrato 2.8) e a do nome sugerido dos arquivos exportados.
 */
export function dataLocal(quando: Date | string): string {
  const d = typeof quando === 'string' ? new Date(quando) : quando;
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}
