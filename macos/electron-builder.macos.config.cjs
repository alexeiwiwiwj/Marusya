'use strict';

const base = require('./electron-builder.config.cjs');

// Keep the app identity and common assets identical to the Windows product.
// This build intentionally remains unsigned: no Apple Developer membership or
// signing certificate is required for generating a manually-installed DMG.
base.mac = {
  target: ['dmg'],
  artifactName: 'Marusya-${version}-macOS-arm64.${ext}',
  icon: 'assets/marusya-dark.icns',
  category: 'public.app-category.education',
  minimumSystemVersion: '13.0.0',
  identity: null,
  hardenedRuntime: false,
  gatekeeperAssess: false,
  notarize: false
};
base.dmg = {
  sign: false,
  title: 'Marusya ${version}',
  contents: [
    { x: 130, y: 190, type: 'file' },
    { x: 410, y: 190, type: 'link', path: '/Applications' }
  ]
};
base.extraResources = [
  { from: 'vendor/bundled-ai', to: 'bundled-ai' }
];
delete base.publish;
delete base.win;
delete base.nsis;

module.exports = base;
