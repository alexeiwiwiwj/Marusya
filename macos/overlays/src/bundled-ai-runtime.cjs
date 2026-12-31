'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const buildIntegrity = require('./bundled-ai-integrity.cjs');

const MODEL_RELATIVE_PATH = 'models/qwen2.5-0.5b-instruct-q4_k_m.gguf';
const BACKGROUND_MODEL_RELATIVE_PATH = 'models/u2netp.onnx';
const WINDOWS_SERVER_FILES = ['llama-server.exe', 'llama-server-impl.dll'];

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address?.port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fsSync.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.once('error', reject);
    stream.once('end', resolve);
  });
  return hash.digest('hex');
}

function safeRelativePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\0')) return false;
  const normalized = value.replace(/\\/g, '/');
  return !normalized.startsWith('/') && !/^[a-zA-Z]:/.test(normalized) &&
    !normalized.split('/').some(part => !part || part === '.' || part === '..');
}

function requiredRuntimePaths(integrity, platform) {
  if (platform === 'win32') return WINDOWS_SERVER_FILES;
  if (platform === 'darwin') return [integrity?.serverExecutable];
  return [];
}

async function verifyBundledIntegrity(files, integrity = buildIntegrity, platform = process.platform) {
  if (!integrity || integrity.schemaVersion !== 1 || !integrity.model || !Array.isArray(integrity.runtimeFiles) || integrity.runtimeFiles.length === 0) {
    throw new Error('Встроенный ИИ не содержит проверенного манифеста целостности. Используй официальный полный установщик Marusya.');
  }
  const root = path.resolve(files.root);
  const entries = [...integrity.runtimeFiles, integrity.model, ...(integrity.backgroundModel ? [integrity.backgroundModel] : [])];
  const checked = new Set();
  for (const entry of entries) {
    if (!entry || !safeRelativePath(entry.path) || !/^[a-f0-9]{64}$/i.test(entry.sha256) ||
        !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0) {
      throw new Error('Манифест локального ИИ повреждён или имеет неверный формат.');
    }
    const normalized = entry.path.replace(/\\/g, '/');
    const absolute = path.resolve(root, ...normalized.split('/'));
    const relative = path.relative(root, absolute);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || checked.has(relative.toLowerCase())) {
      throw new Error('Манифест локального ИИ содержит повторяющийся или выходящий за каталог путь.');
    }
    checked.add(relative.toLowerCase());
    const stat = await fs.stat(absolute);
    if (!stat.isFile() || stat.size !== entry.bytes) {
      throw new Error(`Файл локального ИИ повреждён или заменён: ${path.basename(absolute)}.`);
    }
    const digest = await sha256File(absolute);
    if (digest !== entry.sha256.toLowerCase()) {
      throw new Error(`Проверка SHA-256 не пройдена: ${path.basename(absolute)}. Файл не будет запущен.`);
    }
  }

  const required = requiredRuntimePaths(integrity, platform);
  if (required.some(value => !safeRelativePath(value) || !checked.has(value.replace(/\\/g, '/').toLowerCase()))) {
    throw new Error('Манифест не защищает обязательный исполняемый файл локального ИИ.');
  }
  if (!checked.has(MODEL_RELATIVE_PATH.toLowerCase())) throw new Error('Манифест не защищает файл модели Qwen.');
  return true;
}

function createBundledAiRuntime(options = {}) {
  const spawnProcess = options.spawn || spawn;
  const fetchImpl = options.fetch || globalThis.fetch;
  const platform = options.platform || process.platform;
  const arch = options.arch || process.arch;
  const getPort = options.getPort || findFreePort;
  const getCpuCount = options.getCpuCount || (() => os.cpus()?.length || 2);
  const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const integrity = options.integrity || buildIntegrity;
  let child = null;
  let endpoint = null;
  let apiKey = null;
  let startPromise = null;
  let lastLog = '';
  let startupError = null;

  function resolveFiles(app, dirName) {
    if (typeof options.resolveFiles === 'function') return options.resolveFiles(app, dirName);
    const resourcesPath = options.resourcesPath || process.resourcesPath || path.resolve(dirName, '..');
    const root = app.isPackaged
      ? path.join(resourcesPath, 'bundled-ai')
      : path.join(dirName, '..', 'vendor', 'bundled-ai');
    const executableRelative = platform === 'darwin'
      ? (integrity?.serverExecutable || 'llama-server')
      : 'llama-server.exe';
    if (!safeRelativePath(executableRelative)) throw new Error('Путь к локальному ИИ в манифесте некорректен.');
    return {
      root,
      executable: path.resolve(root, ...executableRelative.replace(/\\/g, '/').split('/')),
      model: path.join(root, MODEL_RELATIVE_PATH)
    };
  }

  async function waitUntilReady(baseUrl, processRef, port, isListening, timeoutMs = 180000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (startupError) throw startupError;
      if (processRef.exitCode !== null || processRef.signalCode != null || processRef.killed) {
        throw new Error(`Локальный ИИ завершился во время запуска. ${lastLog.slice(-600)}`.trim());
      }
      if (isListening()) {
        try {
          const response = await fetchImpl(`${baseUrl}/health`, { signal: AbortSignal.timeout(2500) });
          if (response.ok) return;
        } catch {}
      }
      await sleep(350);
    }
    throw new Error(`Локальный ИИ не подтвердил запуск на 127.0.0.1:${port} за 3 минуты. ${lastLog.slice(-600)}`.trim());
  }

  async function start(app, dirName) {
    const supported = (platform === 'win32' && arch === 'x64') || (platform === 'darwin' && arch === 'arm64');
    if (!supported) {
      if (platform === 'darwin') throw new Error('Встроенный ИИ Marusya для macOS доступен на Apple Silicon (M1–M4).');
      if (platform === 'win32') throw new Error('Встроенный ИИ этой сборки предназначен для Windows 10/11 x64.');
      throw new Error('Встроенный ИИ этой сборки предназначен для Windows 10/11 x64 или macOS Apple Silicon.');
    }
    if (startPromise) return startPromise;

    startPromise = (async () => {
      if (child && endpoint) {
        try {
          const response = await fetchImpl(`${endpoint.replace(/\/v1\/chat\/completions$/, '')}/health`, { signal: AbortSignal.timeout(1000) });
          if (response.ok) return { endpoint, apiKey };
        } catch {}
        await stop();
      }

      const files = resolveFiles(app, dirName);
      try {
        await fs.access(files.executable, platform === 'darwin' ? fsSync.constants.X_OK : undefined);
        await fs.access(files.model);
      } catch {
        throw new Error('В этой сборке отсутствуют встроенные файлы локального ИИ. Скачай полный установщик Marusya, а не архив исходников.');
      }

      if (app.isPackaged) await verifyBundledIntegrity(files, integrity, platform);

      const port = await getPort();
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Не удалось выделить безопасный локальный порт для ИИ.');
      const baseUrl = `http://127.0.0.1:${port}`;
      const runApiKey = crypto.randomBytes(32).toString('hex');
      const cpuCount = Math.max(1, Math.min(4, getCpuCount() - 1));
      lastLog = '';
      startupError = null;
      let serverListening = false;
      const listeningMarker = `server is listening on http://127.0.0.1:${port}`.toLowerCase();
      const recordLog = chunk => {
        const text = chunk.toString();
        lastLog = `${lastLog}${text}`.slice(-4000);
        if (lastLog.toLowerCase().includes(listeningMarker)) serverListening = true;
      };

      let childEnv;
      if (platform === 'win32') {
        const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
        const safePath = [files.root, path.join(systemRoot, 'System32'), systemRoot].join(path.delimiter);
        childEnv = {
          SystemRoot: systemRoot,
          WINDIR: systemRoot,
          PATH: safePath,
          TEMP: process.env.TEMP || os.tmpdir(),
          TMP: process.env.TMP || os.tmpdir(),
          LLAMA_API_KEY: runApiKey
        };
      } else {
        const runtimeDirectories = new Set([files.root, path.dirname(files.executable)]);
        try {
          const walk = async directory => {
            for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
              if (entry.isDirectory()) {
                runtimeDirectories.add(path.join(directory, entry.name));
                await walk(path.join(directory, entry.name));
              }
            }
          };
          await walk(files.root);
        } catch {}
        childEnv = {
          PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
          HOME: process.env.HOME || os.homedir(),
          TMPDIR: os.tmpdir(),
          LANG: 'en_US.UTF-8',
          DYLD_LIBRARY_PATH: [...runtimeDirectories].join(path.delimiter),
          LLAMA_API_KEY: runApiKey
        };
      }

      const args = [
        '--model', files.model,
        '--host', '127.0.0.1',
        '--port', String(port),
        '--ctx-size', '4096',
        '--threads', String(cpuCount),
        '--n-gpu-layers', platform === 'darwin' ? '99' : '0',
        '--parallel', '1',
        '--no-webui'
      ];
      const spawnOptions = {
        cwd: files.root,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: childEnv
      };
      if (platform === 'win32') spawnOptions.windowsHide = true;

      const processRef = spawnProcess(files.executable, args, spawnOptions);
      child = processRef;
      apiKey = runApiKey;
      processRef.stderr?.on('data', recordLog);
      processRef.stdout?.on('data', recordLog);
      processRef.once('error', error => { startupError = error; });
      processRef.once('exit', code => {
        if (child === processRef) {
          if (code && code !== 0) startupError = new Error(`llama-server завершился с кодом ${code}. ${lastLog.slice(-500)}`);
          child = null;
          endpoint = null;
          apiKey = null;
        }
      });
      try {
        await waitUntilReady(baseUrl, processRef, port, () => serverListening);
        if (child !== processRef || processRef.exitCode !== null || processRef.signalCode != null) {
          throw new Error('Запуск локального ИИ был прерван. Повтори запрос.');
        }
        endpoint = `${baseUrl}/v1/chat/completions`;
        return { endpoint, apiKey: runApiKey };
      } catch (error) {
        if (child === processRef) await stop();
        throw error;
      }
    })();

    try { return await startPromise; }
    finally { startPromise = null; }
  }

  async function stop() {
    const processRef = child;
    child = null;
    endpoint = null;
    apiKey = null;
    if (!processRef) return;
    await new Promise(resolve => {
      let timer = null;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        processRef.removeListener?.('exit', finish);
        resolve();
      };
      if (processRef.exitCode != null || processRef.signalCode != null) {
        finish();
        return;
      }
      processRef.once?.('exit', finish);
      timer = setTimeout(() => {
        try { if (processRef.exitCode == null && processRef.signalCode == null) processRef.kill(); } catch {}
        finish();
      }, 2500);
      try {
        const accepted = processRef.kill();
        if (accepted === false && (processRef.exitCode != null || processRef.signalCode != null)) finish();
      } catch { finish(); }
    });
  }

  return { start, stop, resolveFiles };
}

module.exports = { createBundledAiRuntime, findFreePort, sha256File, verifyBundledIntegrity, MODEL_RELATIVE_PATH };
