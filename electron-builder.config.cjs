module.exports = {
  appId: 'com.ironforge.workbench',
  productName: 'ironforge-workbench',
  asar: true,
  directories: { output: process.env.RELEASE_OUTPUT_DIR || 'release' },
  files: ['dist/**/*', 'dist-electron/**/*', 'package.json'],
  extraResources: [
    { from: 'dist-runtime/git', to: 'git' },
    { from: 'dist-runtime/lark', to: 'lark' },
  ],
  win: {
    target: ['nsis'],
    icon: 'build/icon.png',
    artifactName: 'ironforge-workbench-Setup.${ext}',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    deleteAppDataOnUninstall: false,
    include: 'build/installer.nsh',
  },
}
