declare module '*.sql?raw' {
  const conteudo: string;
  export default conteudo;
}

/** electron-vite: o módulo vira um arquivo próprio em out/main; o import dá o caminho dele (para um Worker). */
declare module '*?modulePath' {
  const caminho: string;
  export default caminho;
}
