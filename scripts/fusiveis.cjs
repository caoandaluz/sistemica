// afterPack do electron-builder: grava os fusíveis do Electron no binário empacotado,
// antes da assinatura (no Mac, a assinatura ad hoc vem depois e cobre o binário já alterado).
const { join } = require('node:path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

/** Fusíveis da build final (contrato do plano, Global Constraints). */
const FUSIVEIS = {
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
};

exports.FUSIVEIS = FUSIVEIS;

exports.default = async function fusiveis(context) {
  const nome = context.packager.appInfo.productFilename;
  const plataforma = context.electronPlatformName;
  const binario =
    plataforma === 'darwin' ? join(context.appOutDir, `${nome}.app`) : plataforma === 'win32' ? join(context.appOutDir, `${nome}.exe`) : join(context.appOutDir, nome);
  await flipFuses(binario, {
    version: FuseVersion.V1,
    // a assinatura ad hoc do electron-builder vem depois; refazê-la aqui deixa o binário válido mesmo sem ela
    resetAdHocDarwinSignature: plataforma === 'darwin',
    ...FUSIVEIS,
  });
  console.log(`fusíveis gravados em ${binario}`);
};
