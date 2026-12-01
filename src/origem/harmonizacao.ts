// Decisões de harmonização H1 a H9 do livro de códigos v1.4 (contrato 2.7, v1.9), que o Livro de códigos mostra.
// Reescritas pelo Claude em 30/11/2026 a pedido do Alexandre (decisão D3 da Etapa 4): paráfrase própria, sem citação
// nem trecho de comentário, sem rótulo de comentário. `scripts/conferir-harmonizacao.ts` prova, contra o arquivo
// original (que fica fora do repositório), que nenhuma sequência de 4 palavras de um trecho entre aspas aparece aqui.
// Os apelidos da H4 são parte da regra (a lista que identifica figuras públicas), não trechos de comentário; o
// Alexandre aprovou mantê-los em 30/11/2026. O verificador só barra trechos de 4 palavras ou mais; os de 1 a 3 palavras
// presentes aqui são contados à parte, como informação.

export interface DecisaoHarmonizacao {
  id: 'H1' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6' | 'H7' | 'H8' | 'H9';
  titulo: string;
  texto: string;
}

export const HARMONIZACAO_CRITERIO =
  'As decisões H1 a H9 completam a versão 1.3 do livro e formam a 1.4. Foram tomadas pelo Claude a pedido do ' +
  'pesquisador e ficam marcadas para o especialista revisar. Na dúvida, valeu a leitura mais próxima do que o ' +
  'especialista já tinha decidido; sem decisão dele, a mais conservadora, que exige a palavra escrita. Os comentários ' +
  'afetados foram recodificados numa camada própria, e a codificação anterior continua na base bruta.';

export const HARMONIZACAO: readonly DecisaoHarmonizacao[] = [
  {
    id: 'H1',
    titulo: 'R17 e Macron',
    texto:
      'Comentário que faz um juízo, uma comparação, uma ironia ou uma previsão sobre Macron recebe da R17 os dois ' +
      'temas Batalha cultural e Religião na disputa política, sempre juntos, haja ou não o mesmo código literal. A ' +
      'comparação conta, porque a decisão mais recente do especialista foi justamente sobre uma comparação. Ficam de ' +
      'fora o comentário que só cita ou só pergunta por Macron, a informação factual sem juízo e o uso de Macron ' +
      'apenas como medida para falar de outra pessoa. Uma decisão anterior do especialista que contraria esta regra ' +
      'não foi mudada e ficou registrada como conflito para ele resolver. Grafia errada evidente e diminutivo que ' +
      'contém o nome identificam Macron; apelido que não contém o nome não identifica.',
  },
  {
    id: 'H2',
    titulo: 'R18 e saudações',
    texto:
      'A R18 (posição alinhada) vale para a bênção dirigida ao produtor e para a saudação que escreve afeto, como ' +
      'abraço, beijo ou carinho, em qualquer língua. Saudação neutra, sem afeto escrito, não dá posição e fica ' +
      'indeterminada.',
  },
  {
    id: 'H3',
    titulo: 'R13 e Integridade eleitoral',
    texto:
      'A R13 exige que fraude, urna, contagem ou interferência estejam escritas, e exclui a insinuação. Contam essas ' +
      'palavras em qualquer língua, a afirmação de que a eleição foi ou será roubada (afirmar o roubo é nomear a ' +
      'fraude) e a defesa do voto impresso ou auditável. Contam também, com a etiqueta R13-H3, a tomada ou a ' +
      'permanência no poder fora do voto, quando o ato está escrito junto com a eleição, o governo ou quem o pratica, ' +
      'e a afirmação de um ato concreto que frauda, manipula ou sabota a eleição; a palavra golpe sozinha, sem objeto, ' +
      'não basta. Não contam a suspeita, a pergunta e a insinuação sem essas palavras, como a de que mudaram seções ou ' +
      'locais de votação, que fica fora até o especialista decidir. Quando a suspeita recai sobre o órgão eleitoral, o ' +
      'código é Instituições capturadas.',
  },
  {
    id: 'H4',
    titulo: 'R10, apelidos e descrições',
    texto:
      'A lista da R10 foi ampliada com apelidos de uso corrente que só podem designar uma pessoa da política ' +
      'brasileira ou latino-americana. Lula: Larápio, Ladrão, Luladrão, Luladrón, Mula, molusco (também o emoji de ' +
      'lula ao lado de uma crítica a ele), nove dedos e descondenado. Alexandre de Moraes: Xandão, Xandy e Alexandre ' +
      'do Mal. Eduardo Bolsonaro: Bananinha (os apelidos afetivos Dudu e Edu continuam fora, porque a R6 exclui ' +
      'apelidos). Emmanuel Macron: Lacron. Donald Trump: el naranja. Jair Bolsonaro: Mito, e capitão quando a palavra ' +
      'designa uma pessoa. Os demais apelidos não identificam ninguém e vão ao especialista. O cargo identifica quem o ' +
      'ocupava em outubro de 2026 quando a descrição só cabe a uma pessoa (o presidente do Brasil é Lula; os ' +
      'presidentes da França, do Panamá, do México e da Espanha, Macron, José Raúl Mulino, Claudia Sheinbaum e Pedro ' +
      'Sánchez); descrição sem cargo nem país não identifica. O governo atual registra o ator Governo Lula, e o ' +
      'apelido pejorativo dos kirchneristas registra o ator kirchnerismo, sem Esquerda como inimiga se a ideologia ' +
      'não estiver escrita. Tudo o que depende da lista ampliada leva a etiqueta R10-H4, para o especialista aprovar ' +
      'ou reverter por filtro.',
  },
  {
    id: 'H5',
    titulo: 'Livros do produtor',
    texto:
      'Mencionar ou elogiar um livro do produtor não é META; vale o livro de códigos, e não o mapa dos vídeos. O ' +
      'elogio ao livro é Apoio ao discurso.',
  },
  {
    id: 'H6',
    titulo: 'Respostas do próprio produtor',
    texto:
      'No vídeo do Laje, as seis respostas escritas pelo próprio Agustín Laje saíram do corpus com a exclusão ' +
      'de resposta do produtor, porque não são recepção; com isso, a amostra de concordância passou a 420 ' +
      'comentários. A menção ao perfil dele vale como vocativo ao produtor (R6), também dentro de uma resposta. No ' +
      'vídeo do Eduardo não há respostas do produtor.',
  },
  {
    id: 'H7',
    titulo: 'Temas sem código próprio',
    texto:
      'Forças Armadas tratadas como vendidas, a serviço do adversário ou sob suspeita vão para Instituições ' +
      'capturadas; o BRICS como ameaça, para Potências estrangeiras; a maçonaria como poder oculto, para Globalismo e ' +
      'elites; o voto impresso, para Integridade eleitoral (H3). O pedido de saída de Lula registra o ator Lula com ' +
      'posição alinhada, sem código temático; o mesmo pedido contra um ministro do STF continua Instituições ' +
      'capturadas. População armada e nostalgia das Forças Armadas ficam sem código (SEM), anotadas para o ' +
      'especialista avaliar um código novo.',
  },
  {
    id: 'H8',
    titulo: 'Bandeira comunista do vídeo',
    texto:
      'Apenas identificar a bandeira que aparece no vídeo não é Esquerda como inimiga: registra-se o momento do vídeo ' +
      'e o comentário fica sem tema. Quando o comentário trata o comunismo ou os comunistas como adversário, é Esquerda ' +
      'como inimiga.',
  },
  {
    id: 'H9',
    titulo: 'Texto idêntico com códigos diferentes',
    texto:
      'Dois comentários com o mesmo texto tinham recebido códigos diferentes. Os dois passaram a ter a mesma ' +
      'codificação, tirada do que o texto escreve: Ataque ao discurso, A direita em debate, Pobreza e economia e, ' +
      'conforme o texto, Estados Unidos e Europa. Ficou de fora Eleição › Previsão e resultado, porque nenhuma eleição ' +
      'é escrita nele.',
  },
];
