import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const sourceRoot = path.resolve(process.argv[2] || 'source');
const manifestPath = path.join(sourceRoot, 'package.json');
const lockPath = path.join(sourceRoot, 'package-lock.json');

const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
if (manifest.name !== 'marusya' || manifest.version !== '0.3.12') {
  throw new Error(`Expected Marusya 0.3.12; received ${manifest.name} ${manifest.version}.`);
}
manifest.overrides ||= {};
manifest.overrides['tar@^7'] = '^8.2.3';
manifest.overrides['node-gyp@^12'] = '^13.2.0';
manifest.overrides['app-builder-lib@26.18.1'] = { minimatch: '^11.0.8' };
manifest.overrides['@electron/universal@2.0.3'] = { minimatch: '^11.0.8' };
manifest.overrides['semver@^7'] = '^7.8.6';
manifest.overrides['electron-updater@6.8.12'] = { semver: '^7.8.6' };
await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
await fs.rm(lockPath, { force: true });

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const install = spawnSync(npm, ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
  cwd: sourceRoot,
  stdio: 'inherit',
  env: { ...process.env, CI: 'true' }
});
if (install.error) throw install.error;
if (install.status !== 0) throw new Error(`npm dependency resolution failed (exit ${install.status}).`);

const resolvedManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const lock = JSON.parse(await fs.readFile(lockPath, 'utf8'));
const rootLock = lock.packages?.[''];
if (lock.name !== resolvedManifest.name || lock.version !== resolvedManifest.version ||
    rootLock?.name !== resolvedManifest.name || rootLock?.version !== resolvedManifest.version) {
  throw new Error('Generated package-lock.json does not match package.json.');
}
const updaterSemver = lock.packages?.['node_modules/electron-updater/node_modules/semver'] ||
  lock.packages?.['node_modules/semver'];
const [semverMajor, semverMinor, semverPatch] = String(updaterSemver?.version || '').split('.').map(Number);
if (!updaterSemver || !Number.isFinite(semverMajor) || !Number.isFinite(semverMinor) ||
    !Number.isFinite(semverPatch) || semverMajor < 7 ||
    (semverMajor === 7 && (semverMinor < 8 || (semverMinor === 8 && semverPatch < 6)))) {
  throw new Error('electron-updater still resolves a vulnerable semver version.');
}
const unsafeMinimatch = Object.entries(lock.packages || {}).filter(([key, value]) => {
  if (!key.endsWith('/node_modules/minimatch')) return false;
  const version = String(value?.version || '').split('.').map(Number);
  if (version.length < 2 || version.some(n => !Number.isFinite(n))) return true;
  return version[0] >= 7 && (version[0] < 11 || (version[0] === 11 && version[1] === 0 && (version[2] || 0) < 8));
});
if (unsafeMinimatch.length) {
  throw new Error(`A vulnerable minimatch version remains: ${unsafeMinimatch.map(([key, value]) => `${key}@${value.version}`).join(', ')}`);
}
console.log(`Resolved and verified the patched dependency tree for ${resolvedManifest.name} ${resolvedManifest.version}.`);
