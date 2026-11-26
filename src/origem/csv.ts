/**
 * Leitor de CSV (RFC 4180 com tolerância): BOM inicial, campos entre aspas com "" como aspa
 * literal, quebras de linha (CRLF ou LF) dentro de campos entre aspas, separador configurável.
 * Devolve linhas de campos; ignora a linha vazia final.
 */
export function lerCsv(conteudo: string, separador = ','): string[][] {
  const texto = conteudo.charCodeAt(0) === 0xfeff ? conteudo.slice(1) : conteudo;
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let entreAspas = false;
  let campoAberto = false; // há algo na linha corrente (campo ou separador visto)

  const fecharCampo = () => {
    linha.push(campo);
    campo = '';
  };
  const fecharLinha = () => {
    fecharCampo();
    linhas.push(linha);
    linha = [];
    campoAberto = false;
  };

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (entreAspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          entreAspas = false;
        }
      } else {
        campo += c;
      }
      continue;
    }
    if (c === '"' && campo === '') {
      entreAspas = true;
      campoAberto = true;
    } else if (c === separador) {
      fecharCampo();
      campoAberto = true;
    } else if (c === '\r') {
      if (texto[i + 1] === '\n') i++;
      fecharLinha();
    } else if (c === '\n') {
      fecharLinha();
    } else {
      campo += c;
      campoAberto = true;
    }
  }
  if (campoAberto || campo !== '' || linha.length > 0) fecharLinha();
  return linhas;
}
