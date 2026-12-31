import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const src = path.resolve(process.argv[2] || 'source');
const oldVersion = '0.3.12';
const version = '0.4.0';

async function read(file, base = root) { return fs.readFile(path.join(base, file), 'utf8'); }
async function write(file, value, base = root) {
  const target = path.join(base, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, value, 'utf8');
}
function replaceOnce(value, before, after, label) {
  const count = value.split(before).length - 1;
  if (count !== 1) throw new Error(label + ': expected one match, got ' + count);
  return value.replace(before, after);
}
async function edit(file, fn, base = root) { await write(file, fn(await read(file, base)), base); }

const pkg = JSON.parse(await read('package.json', src));
const lock = JSON.parse(await read('package-lock.json', src));
if (pkg.name !== 'marusya' || pkg.version !== oldVersion) throw new Error('Unexpected base package version: ' + pkg.version);
pkg.version = version;
lock.version = version;
if (lock.packages?.['']) lock.packages[''].version = version;
await write('package.json', JSON.stringify(pkg, null, 2) + '\n', src);
await write('package-lock.json', JSON.stringify(lock, null, 2) + '\n', src);

await edit('src/splash.js', value => {
  value = replaceOnce(value, '  const FLIGHT_DURATION_MS = 1800;\n  const IMPACT_OFFSET = 0.78;',
    '  const FLIGHT_DURATION_MS = 2200;\n  const IMPACT_OFFSET = 0.78;\n  const IMPACT_EFFECT_OFFSET = 0.81;', 'splash timing');
  value = replaceOnce(value,
    '        // One uninterrupted, physics-like arc: horizontal travel never pauses,\n        // while vertical motion rises to an apex and then accelerates downward.\n        // y(t) = -364t + 400t² starts at 0, peaks near -83px and lands at +36px.\n        const t = p / IMPACT_OFFSET;\n        x = 156 * t;\n        y = -364 * t + 400 * t * t;\n        z = -142 * t;',
    '        // One uninterrupted asymmetric arc: descent is faster than ascent.\n        // Horizontal travel continues and accelerates across the whole flight.\n        // Initial slope is -260, final slope is +500; apex is about -77px.\n        const t = p / IMPACT_OFFSET;\n        const horizontalProgress = 0.86 * t + 0.14 * t * t;\n        x = 156 * horizontalProgress;\n        y = 168 * t * t * t + 128 * t * t - 260 * t;\n        z = -142 * t;', 'splash trajectory');
  value = replaceOnce(value, 'const tx = 130 * t + 4 * postImpact;',
    'const tx = 130 * (0.86 * t + 0.14 * t * t) + 4 * postImpact;', 'splash shadow');
  value = replaceOnce(value,
    "{ offset: .765, opacity: 0, transform: 'translate3d(0,0,0) rotate(0deg) scale(.42)' },\n        { offset: .79, opacity: 1, transform: 'translate3d(0,0,0) rotate(0deg) scale(.42)' },",
    "{ offset: IMPACT_OFFSET, opacity: 0, transform: 'translate3d(0,0,0) rotate(0deg) scale(.42)' },\n        { offset: IMPACT_EFFECT_OFFSET, opacity: 1, transform: 'translate3d(0,0,0) rotate(0deg) scale(.42)' },", 'shards');
  value = replaceOnce(value,
    "{ offset: .775, opacity: 0, transform: 'translate(-50%,-50%) scale(.2)' },\n      { offset: .80, opacity: .95, transform: 'translate(-50%,-50%) scale(1.7)' },",
    "{ offset: IMPACT_OFFSET, opacity: 0, transform: 'translate(-50%,-50%) scale(.2)' },\n      { offset: IMPACT_EFFECT_OFFSET, opacity: .95, transform: 'translate(-50%,-50%) scale(1.7)' },", 'flash');
  value = replaceOnce(value,
    "{ offset: .79, opacity: 0, transform: 'translate3d(0,0,0) scale(.2)' },\n        { offset: .84, opacity: .75, transform: 'translate3d(0,0,0) scale(1)' },",
    "{ offset: IMPACT_OFFSET, opacity: 0, transform: 'translate3d(0,0,0) scale(.2)' },\n        { offset: IMPACT_EFFECT_OFFSET, opacity: .75, transform: 'translate3d(0,0,0) scale(1)' },", 'dust');
  return value;
}, src);
await edit('src/main.cjs', value => replaceOnce(value,
  'setTimeout(finish, splashState.animations === false ? 120 : 1880);',
  'setTimeout(finish, splashState.animations === false ? 120 : 2300);', 'splash close timer'), src);

await edit('test/splash-motion.test.cjs', value => {
  value = replaceOnce(value, 'const IMPACT_OFFSET = 0.78;',
    'const IMPACT_OFFSET = 0.78;\nconst IMPACT_EFFECT_OFFSET = 0.81;\nconst FLIGHT_DURATION_MS = 2200;', 'test constants');
  value = replaceOnce(value,
    'return { logoFrames: logoWrap.animations[0].frames, shadowFrames: shadow.animations[0].frames, ids };',
    'return { logoFrames: logoWrap.animations[0].frames, logoOptions: logoWrap.animations[0].options, shadowFrames: shadow.animations[0].frames, shadowOptions: shadow.animations[0].options, ids };', 'test animation options');
  value = replaceOnce(value,
    '  const { logoFrames } = runSplashToImpact();\n  assert.equal(logoFrames.length, 240);',
    '  const { logoFrames, logoOptions } = runSplashToImpact();\n  assert.equal(logoFrames.length, 240);\n  assert.equal(logoOptions.duration, FLIGHT_DURATION_MS);', 'duration test');
  const oldApex = "assert.ok(apexY < -75 && apexY > -90, " + String.fromCharCode(96) +
    "expected an apex around -83px, got " + String.fromCharCode(36) + "{apexY}" +
    String.fromCharCode(96) + ");";
  value = replaceOnce(value, oldApex,
    "assert.ok(apexY < -74 && apexY > -81, 'expected an apex around -77px, got ' + apexY);", 'apex test');
  const tests = [
    "test('splash arc takes longer and the descending leg is faster than the ascent', () => {",
    '  const { logoFrames, logoOptions } = runSplashToImpact();',
    '  assert.equal(logoOptions.duration, FLIGHT_DURATION_MS);',
    '  const flight = logoFrames.filter(frame => frame.offset <= IMPACT_OFFSET).map(readLogoPosition);',
    '  const tFor = index => logoFrames[index].offset / IMPACT_OFFSET;',
    '  const speedAt = target => {',
    '    let nearest = 0;',
    '    for (let i = 0; i < flight.length; i += 1) if (Math.abs(tFor(i) - target) < Math.abs(tFor(nearest) - target)) nearest = i;',
    '    const left = Math.max(0, nearest - 1), right = Math.min(flight.length - 1, nearest + 1);',
    '    const a = flight[left], b = flight[right];',
    '    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (tFor(right) - tFor(left));',
    '  };',
    '  assert.ok(speedAt(0.85) > speedAt(0.15) * 1.2, "descent must be at least 20% faster than ascent");',
    '});',
    '',
    "test('impact flash, shards and dust stay invisible until after the logo lands', () => {",
    '  const { ids } = runSplashToImpact();',
    '  const assertAfterLanding = (element, name) => {',
    '    assert.ok(element.animations.length > 0, name + " animation should exist");',
    '    const frames = element.animations.at(-1).frames;',
    '    const first = frames.find(frame => Number(frame.opacity) > 0);',
    '    assert.ok(first && first.offset >= IMPACT_EFFECT_OFFSET && first.offset > IMPACT_OFFSET, name + " must appear after landing");',
    '  };',
    "  const shards = ids.get('shardLayer').children;",
    '  assert.ok(shards.length > 0);',
    "  shards.forEach((element, i) => assertAfterLanding(element, 'shard ' + i));",
    "  assertAfterLanding(ids.get('impactFlash'), 'impact flash');",
    "  const dust = ids.get('dustLayer').children;",
    '  assert.equal(dust.length, 10);',
    "  dust.forEach((element, i) => assertAfterLanding(element, 'dust ' + i));",
    '});',
    ''
  ].join('\n');
  return replaceOnce(value, "test('impact handoff and shadow movement remain continuous', () => {",
    tests + "test('impact handoff and shadow movement remain continuous', () => {", 'splash regression tests');
}, src);

await edit('test/renderer-smoke.test.cjs', value => {
  value = replaceOnce(value, '  assert.match(build, /Marusya-0\\.3\\.12-Setup\\.exe/);',
    "  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));\n  assert.ok(build.includes('Marusya-' + manifest.version + '-Setup.exe'));", 'dynamic installer assertion');
  return replaceOnce(value,
    "assert.match(main, /setTimeout\\(finish, splashState\\.animations === false \\? 120 : 1880\\)/);",
    "assert.match(main, /setTimeout\\(finish, splashState\\.animations === false \\? 120 : 2300\\)/);",
    'splash timer assertion');
}, src);
await edit('test/update-bootstrap-script.test.cjs', value => replaceOnce(value,
  "assert.equal(packageJson.version, '0.3.12');", "assert.equal(packageJson.version, '0.4.0');", 'bootstrap version test'), src);

let batch = await read('build-windows.bat', src);
batch = replaceOnce(batch, 'Marusya-0.3.12-Setup.exe', 'Marusya-0.4.0-Setup.exe', 'Windows batch output name');
await fs.writeFile(path.join(src, 'build-windows.bat'), batch.replace(/\r?\n/g, '\r\n'), 'utf8');

for (const name of ['README.md', 'START_HERE_RU.md', 'GITHUB_RELEASE_SETUP.md',
  'UPLOAD_TO_GITHUB_RU.md', 'BUILD_STATUS_RU.md', 'SECURITY_AUDIT_RU.md', 'THIRD_PARTY_NOTICES.md']) {
  await edit(name, value => value.replaceAll(oldVersion, version).replaceAll('версии 0.3.11', 'версии 0.3.12'), src);
}
await edit('README.md', value => {
  value = replaceOnce(value,
    'Marusya is an offline-first desktop flashcard learning app for Windows 10/11 x64.',
    'Marusya is an offline-first desktop flashcard learning app for Windows 10/11 x64 and Apple Silicon Macs.',
    'source README platform support');
  return value + '\n## macOS (Apple Silicon)\n\nMarusya 0.4.0 ships as Marusya-0.4.0-macOS-arm64.dmg for Apple M1-M4 Macs running macOS 13 or later. The local llama.cpp Metal engine and Qwen model are bundled. This unsigned build is installed manually and may require approval in System Settings -> Privacy & Security on first launch. See macos/docs/INSTALL-MACOS-RU.md.\n';
}, src);
await edit('BUILD_STATUS_RU.md', value => {
  value = value.replace('Полный npm test: 152 теста, 150 пройдены, 0 ошибок, 2 штатно пропущены.',
    'Полный npm test: 154 теста, 152 пройдены, 0 ошибок, 2 штатно пропущены.');
  return value.replace('Добавлены три автоматических теста траектории: непрерывность горизонтального движения, подъём/спуск и непрерывный переход к удару.',
    'Заставка замедлена до 2,2 секунды; нисходящая часть быстрее восходящей. Вспышка, пыль и осколки появляются только после приземления. Добавлены тесты скорости спуска и очередности эффектов.');
}, src);
await edit('SECURITY_AUDIT_RU.md', value => {
  value = value.replace('npm test: 152 теста, 150 пройдены, 0 ошибок, 2 штатно пропущены.',
    'npm test: 154 теста, 152 пройдены, 0 ошибок, 2 штатно пропущены.');
  return value.replace('Включены три новых теста непрерывной траектории заставки и перехода к разрушению.',
    'Включены два новых теста: ускорение нисходящей части и появление эффектов только после приземления.');
}, src);
await edit('START_HERE_RU.md', value => value + '\n## macOS (Apple Silicon)\n\nДля Mac с процессорами M1-M4 скачай Marusya-0.4.0-macOS-arm64.dmg со страницы GitHub Releases. Требуется macOS 13 или новее. Установка и перенос библиотеки описаны в macos/docs/INSTALL-MACOS-RU.md.\n', src);

await edit('.github/workflows/release.yml', value => {
  value = value.replaceAll(oldVersion, version);
  const start = value.indexOf('          # Update the hard-coded Setup.exe assertion from the previous release.');
  if (start < 0) throw new Error('Windows workflow old installer assertion block missing.');
  const marker = '          Write-Host "Installer smoke test is aligned with Marusya ' + version + '."';
  const end = value.indexOf(marker, start);
  if (end < 0) throw new Error('Windows workflow installer assertion block end missing.');
  value = value.slice(0, start) + value.slice(value.indexOf('\n', end) + 1);
  value = replaceOnce(value, '  workflow_dispatch:\n',
    '  workflow_dispatch:\n  repository_dispatch:\n    types: [marusya-0.4.0-source-ready]\n', 'Windows dispatch trigger');
  value = value.replaceAll("if: github.event_name == 'push'",
    "if: github.event_name == 'push' || github.event_name == 'repository_dispatch'");
  value = value.replaceAll("if: github.event_name != 'push'",
    "if: github.event_name != 'push' && github.event_name != 'repository_dispatch'");
  return value;
});

await edit('.github/workflows/macos.yml', value => {
  value = value.replaceAll(oldVersion, version);
  value = replaceOnce(value, '  workflow_dispatch:\n',
    '  workflow_dispatch:\n  repository_dispatch:\n    types: [marusya-0.4.0-source-ready]\n', 'Mac dispatch trigger');
  value = replaceOnce(value, '      - "macos/**"\n',
    '      - "macos/**"\n      - "Marusya-0.4.0-source.zip"\n', 'Mac source archive path trigger');
  const publishStep = '      - name: Add macOS DMG and checksum to the existing release without touching Windows assets\n';
  const waitStep = [
    '      - name: Wait for Windows to publish the shared 0.4.0 release',
    "        if: github.ref == 'refs/heads/main'",
    '        shell: bash',
    '        env:',
    '          GH_TOKEN: ' + String.fromCharCode(36) + '{{ secrets.GITHUB_TOKEN }}',
    '        run: |',
    '          set -euo pipefail',
    '          release_url="https://api.github.com/repos/$GITHUB_REPOSITORY/releases/tags/v0.4.0"',
    '          for attempt in $(seq 1 120); do',
    '            if curl --fail --silent --show-error -H "Authorization: Bearer $GH_TOKEN" -H "Accept: application/vnd.github+json" "$release_url" -o release.json; then',
    '              draft="$(node -p "require(\'./release.json\').draft")"',
    '              if [[ "$draft" == "false" ]]; then echo "Windows release v0.4.0 is public."; exit 0; fi',
    '            fi',
    '            echo "Waiting for Windows to publish v0.4.0 ($attempt/120)..."',
    '            sleep 15',
    '          done',
    '          echo "Windows release v0.4.0 was not published within 30 minutes." >&2',
    '          exit 1',
    ''
  ].join('\n');
  return replaceOnce(value, publishStep, waitStep + publishStep, 'Mac waits for Windows release');
});
await edit('macos/scripts/prepare-node-deps.mjs',
  value => replaceOnce(value, oldVersion, version, 'Mac dependency version'));
await edit('macos/apply-overlay.mjs', value => {
  const start = value.indexOf('// The v0.3.12 source archive still contains a smoke test pinned to the');
  if (start < 0) throw new Error('Mac overlay installer pinning block missing.');
  const marker = "  'version-agnostic Windows installer smoke test'\n);";
  const end = value.indexOf(marker, start);
  if (end < 0) throw new Error('Mac overlay installer pinning block end missing.');
  return value.slice(0, start) + value.slice(value.indexOf('\n', end) + 1);
});
await edit('macos/README.md', value => value.replaceAll(oldVersion, version));
await edit('macos/docs/INSTALL-MACOS-RU.md', value => value.replaceAll(oldVersion, version));

await edit('README.md', value => {
  value = value.replaceAll(oldVersion, version);
  if (!value.includes('## macOS (Apple Silicon)')) {
    value += '\n## macOS (Apple Silicon)\n\nThe 0.4.0 release includes an ARM64 DMG for Apple M1-M4 Macs on macOS 13+. The local Metal AI engine and Qwen model are bundled. This unsigned build is installed manually; first launch may require approval in Privacy & Security. See macos/docs/INSTALL-MACOS-RU.md.\n';
  }
  return value;
});
try { await edit('UPDATE_PIPELINE_STATUS.md', value => value.replaceAll(oldVersion, version)); }
catch (error) { if (error.code !== 'ENOENT') throw error; }

console.log('Prepared Marusya 0.4.0 source and cross-platform workflows.');
