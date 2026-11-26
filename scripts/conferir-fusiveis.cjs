// Lê os fusíveis de um binário empacotado e falha (código 1) se algum diferir de scripts/fusiveis.cjs.
// Uso: node scripts/conferir-fusiveis.cjs <Sistemica.exe | Sistemica.app>
const { getCurrentFuseWire, FuseState, FuseV1Options } = require('@electron/fuses');
const { FUSIVEIS } = require('./fusiveis.cjs');

(async () => {
  const alvo = process.argv[2];
  if (!alvo) throw new Error('informe o binário');
  const lidos = await getCurrentFuseWire(alvo);
  const erros = [];
  for (const [opcao, esperado] of Object.entries(FUSIVEIS)) {
    const nome = FuseV1Options[opcao];
    const estado = lidos[opcao];
    const ligado = estado === FuseState.ENABLE;
    const ok = (estado === FuseState.ENABLE || estado === FuseState.DISABLE) && ligado === esperado;
    console.log(`${ok ? 'ok   ' : 'ERRO '} ${nome}: ${ligado ? 'ligado' : 'desligado'} (esperado ${esperado ? 'ligado' : 'desligado'})`);
    if (!ok) erros.push(nome);
  }
  if (erros.length) {
    console.error(`fusíveis divergentes: ${erros.join(', ')}`);
    process.exit(1);
  }
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
