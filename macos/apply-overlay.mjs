import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sourceRoot = path.resolve(process.argv[2] || 'source');

async function replaceOnce(file, before, after, label) {
  const original = await fs.readFile(file, 'utf8');
  const count = original.split(before).length - 1;
  if (count !== 1) {
    throw new Error(`${label}: expected exactly one matching source fragment, found ${count}. Refusing an unsafe patch.`);
  }
  await fs.writeFile(file, original.replace(before, after), 'utf8');
}

for (const name of ['bundled-ai-runtime.cjs', 'secure-storage.cjs']) {
  await fs.copyFile(path.join(here, 'overlays', 'src', name), path.join(sourceRoot, 'src', name));
}

// The source archive deliberately excludes repository metadata used by a few
// release smoke tests. Mirror the Windows workflow's metadata injection.
const repositoryRoot = path.resolve(here, '..');
await fs.copyFile(path.join(repositoryRoot, '.gitattributes'), path.join(sourceRoot, '.gitattributes'));
const repositoryReleaseWorkflow = path.join(repositoryRoot, '.github', 'workflows', 'release.yml');
try {
  await fs.access(repositoryReleaseWorkflow);
  const sourceWorkflowDir = path.join(sourceRoot, '.github', 'workflows');
  await fs.mkdir(sourceWorkflowDir, { recursive: true });
  await fs.copyFile(repositoryReleaseWorkflow, path.join(sourceWorkflowDir, 'release.yml'));
} catch {
  // The repository workflow is optional in local source-only test runs.
}

const mainPath = path.join(sourceRoot, 'src', 'main.cjs');
await replaceOnce(
  mainPath,
  "    icon: path.join(__dirname, '../assets/marusya-dark.ico'),",
  "    icon: path.join(__dirname, '../assets', process.platform === 'darwin' ? 'marusya-dark.png' : 'marusya-dark.ico'),",
  'macOS window icon'
);
await replaceOnce(
  mainPath,
  "  const iconFile = theme === 'light' ? 'marusya-light.ico' : 'marusya-dark.ico';",
  "  const iconFile = process.platform === 'darwin'\n    ? (theme === 'light' ? 'marusya-light.png' : 'marusya-dark.png')\n    : (theme === 'light' ? 'marusya-light.ico' : 'marusya-dark.ico');",
  'macOS theme icon'
);
await replaceOnce(
  mainPath,
  "      ? 'Windows запретила доступ к папке данных. Проверь разрешения пользователя и состояние диска.'\n      : (error?.message || String(error));",
  "      ? (process.platform === 'darwin' ? 'macOS запретила доступ к папке данных. Проверь разрешения приложения и состояние диска.' : 'Windows запретила доступ к папке данных. Проверь разрешения пользователя и состояние диска.')\n      : (error?.message || String(error));",
  'platform-specific storage permission message'
);
await replaceOnce(
  mainPath,
  "const updateService = createUpdateService({\n  app,\n  resourcesPath:",
  "const updateService = createUpdateService({\n  app,\n  platform: process.platform,\n  resourcesPath:",
  'macOS manual updater mode'
);

const updaterPath = path.join(sourceRoot, 'src', 'update-service.cjs');
await replaceOnce(
  updaterPath,
  "  isPortable = false,\n  loadAutoUpdater,",
  "  isPortable = false,\n  platform = process.platform,\n  loadAutoUpdater,",
  'updater platform option'
);
await replaceOnce(
  updaterPath,
  "  let state = {\n    status: 'idle',",
  "  let state = {\n    status: platform === 'darwin' ? 'manual' : 'idle',",
  'initial macOS manual-update state'
);
await replaceOnce(
  updaterPath,
  "      if (!app.isPackaged) {\n        publish('unsupported');\n        return false;\n      }\n      if (isPortable) {",
  "      if (!app.isPackaged) {\n        publish('unsupported');\n        return false;\n      }\n      // Unsigned macOS builds cannot use electron-updater reliably. Keep the\n      // manual DMG installation path explicit until a Developer ID signature\n      // and notarization are available. Windows update behavior is unchanged.\n      if (platform === 'darwin') {\n        publish('manual');\n        return false;\n      }\n      if (isPortable) {",
  'disable unsigned macOS auto-updates'
);

const updaterTestsPath = path.join(sourceRoot, 'test', 'update-service.test.cjs');
await replaceOnce(
  updaterTestsPath,
  "  const service = createUpdateService({\n    app: { isPackaged: packaged },",
  "  const service = createUpdateService({\n    platform: 'win32',\n    app: { isPackaged: packaged },",
  'keep Windows updater tests platform-independent'
);

const appPath = path.join(sourceRoot, 'src', 'app.js');
await replaceOnce(
  appPath,
  "    updatesUnsupported:'Проверка обновлений доступна только в установленной версии Marusya.',",
  "    updatesUnsupported:'Проверка обновлений доступна только в установленной версии Marusya.',\n    updatesManual:'В этой неподписанной версии macOS автообновление отключено. Скачивай новые версии вручную с GitHub.',",
  'Russian manual update message'
);
await replaceOnce(
  appPath,
  "    updatesUnsupported:'Update checks are available only in the installed version of Marusya.',",
  "    updatesUnsupported:'Update checks are available only in the installed version of Marusya.',\n    updatesManual:'Automatic updates are disabled in this unsigned macOS build. Download new versions manually from GitHub.',",
  'English manual update message'
);
await replaceOnce(
  appPath,
  "  checkButton.disabled=['checking','downloading'].includes(status);",
  "  checkButton.disabled=['checking','downloading','manual'].includes(status);",
  'disable manual update check button'
);
await replaceOnce(
  appPath,
  "  else if(status==='unsupported')message=tr('updatesUnsupported');",
  "  else if(status==='unsupported')message=tr('updatesUnsupported');\n  else if(status==='manual')message=tr('updatesManual');",
  'render manual update state'
);

// The v0.3.12 source archive still contains a smoke test pinned to the
// previous v0.3.11 installer name. Keep the compatibility check version-aware
// in this isolated macOS test overlay without changing the Windows release files.
const rendererSmokeTestsPath = path.join(sourceRoot, 'test', 'renderer-smoke.test.cjs');
await replaceOnce(
  rendererSmokeTestsPath,
  String.raw\`Marusya-0\\.3\\.11-Setup\\.exe\`,
  String.raw\`Marusya-0\\.3\\.\\d+-Setup\\.exe\`,
  'version-agnostic Windows installer smoke test'
);

const packageJsonPath = path.join(sourceRoot, 'package.json');
const packageJson = JSON.parse(await fs.readFile(packageJsonPath, 'utf8'));
packageJson.scripts ||= {};
packageJson.scripts['dist:mac'] = 'electron-builder --config electron-builder.macos.config.cjs --mac dmg --arm64 --publish never';
await fs.writeFile(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`, 'utf8');

const legacyBundledRuntimeTestsPath = path.join(sourceRoot, 'test', 'bundled-ai-runtime.test.cjs');
const legacyBundledRuntimeTests = await fs.readFile(legacyBundledRuntimeTestsPath, 'utf8');
const windowsRuntimeTestPattern = /platform: 'win32'(?!\s*,\s*arch:)/g;
const windowsRuntimeTestMatches = legacyBundledRuntimeTests.match(windowsRuntimeTestPattern) || [];
if (windowsRuntimeTestMatches.length < 4) {
  throw new Error(`Expected at least four Windows runtime tests to pin x64, found ${windowsRuntimeTestMatches.length}.`);
}
await fs.writeFile(
  legacyBundledRuntimeTestsPath,
  legacyBundledRuntimeTests.replace(windowsRuntimeTestPattern, "platform: 'win32', arch: 'x64'"),
  'utf8'
);

await fs.copyFile(path.join(here, 'overlays', 'tests', 'bundled-ai-macos.test.tpl'), path.join(sourceRoot, 'test', 'bundled-ai-macos.test.cjs'));
await fs.copyFile(path.join(here, 'overlays', 'tests', 'update-service-macos.test.tpl'), path.join(sourceRoot, 'test', 'update-service-macos.test.cjs'));
await fs.copyFile(path.join(here, 'overlays', 'tests', 'app-platform-macos.test.tpl'), path.join(sourceRoot, 'test', 'app-platform-macos.test.cjs'));
await fs.copyFile(path.join(here, 'electron-builder.macos.config.cjs'), path.join(sourceRoot, 'electron-builder.macos.config.cjs'));

console.log('macOS overlay applied with exact-match guards.');
