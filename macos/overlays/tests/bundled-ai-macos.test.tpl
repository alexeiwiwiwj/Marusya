'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createBundledAiRuntime, verifyBundledIntegrity } = require('../src/bundled-ai-runtime.cjs');

function fakeChild() {
  const child = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdout = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.killed = false;
  child.kill = () => { child.killed = true; child.exitCode = 0; child.emit('exit', 0); return true; };
  return child;
}

test('macOS Apple Silicon runtime starts native llama-server with Metal layers and isolated environment', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'marusya-macos-ai-'));
  try {
    await fs.mkdir(path.join(root, 'runtime'), { recursive: true });
    await fs.mkdir(path.join(root, 'models'), { recursive: true });
    const executable = path.join(root, 'runtime', 'llama-server');
    const model = path.join(root, 'models', 'qwen2.5-0.5b-instruct-q4_k_m.gguf');
    await fs.writeFile(executable, 'native-runtime');
    await fs.chmod(executable, 0o755);
    await fs.writeFile(model, 'model');

    const child = fakeChild();
    let spawnArgs;
    const runtime = createBundledAiRuntime({
      platform: 'darwin',
      arch: 'arm64',
      integrity: { serverExecutable: 'runtime/llama-server' },
      resolveFiles: () => ({ root, executable, model }),
      spawn: (exe, args, options) => {
        spawnArgs = { exe, args, options };
        queueMicrotask(() => child.stderr.emit('data', Buffer.from('main: server is listening on http://127.0.0.1:43220 - starting the main loop')));
        return child;
      },
      getPort: async () => 43220,
      getCpuCount: () => 8,
      fetch: async () => ({ ok: true })
    });

    const info = await runtime.start({ isPackaged: false }, '/project/src');
    assert.equal(info.endpoint, 'http://127.0.0.1:43220/v1/chat/completions');
    assert.equal(spawnArgs.exe, executable);
    assert.equal(spawnArgs.args[spawnArgs.args.indexOf('--n-gpu-layers') + 1], '99');
    assert.equal(spawnArgs.options.windowsHide, undefined);
    assert.equal(spawnArgs.options.env.LLAMA_API_KEY, info.apiKey);
    assert.ok(spawnArgs.options.env.DYLD_LIBRARY_PATH.includes(path.join(root, 'runtime')));
    assert.equal(spawnArgs.options.env.NODE_OPTIONS, undefined);
    assert.equal(spawnArgs.options.env.GH_TOKEN, undefined);
    assert.equal(spawnArgs.options.env.SystemRoot, undefined);
    assert.ok(spawnArgs.args.includes('--host') && spawnArgs.args.includes('127.0.0.1'));
    await runtime.stop();
    assert.equal(child.killed, true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('macOS runtime manifest verifies the native server and model paths', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'marusya-macos-integrity-'));
  try {
    await fs.mkdir(path.join(root, 'runtime'));
    await fs.mkdir(path.join(root, 'models'));
    const server = path.join(root, 'runtime/llama-server');
    const model = path.join(root, 'models/qwen2.5-0.5b-instruct-q4_k_m.gguf');
    const backgroundModel = path.join(root, 'models/u2netp.onnx');
    await fs.writeFile(server, 'server-binary');
    await fs.writeFile(model, 'gguf-model');
    await fs.writeFile(backgroundModel, 'onnx-model');
    const crypto = require('node:crypto');
    const entry = async (file, relative) => ({
      path: relative,
      bytes: (await fs.stat(file)).size,
      sha256: crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex')
    });
    const integrity = {
      schemaVersion: 1,
      serverExecutable: 'runtime/llama-server',
      runtimeFiles: [await entry(server, 'runtime/llama-server')],
      model: await entry(model, 'models/qwen2.5-0.5b-instruct-q4_k_m.gguf'),
      backgroundModel: await entry(backgroundModel, 'models/u2netp.onnx')
    };
    assert.equal(await verifyBundledIntegrity({ root }, integrity, 'darwin'), true);
    await fs.writeFile(server, 'tampered');
    await assert.rejects(() => verifyBundledIntegrity({ root }, integrity, 'darwin'), /повреждён|SHA-256/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('macOS Intel is rejected with a clear Apple Silicon requirement', async () => {
  const runtime = createBundledAiRuntime({ platform: 'darwin', arch: 'x64' });
  await assert.rejects(() => runtime.start({ isPackaged: false }, '/project/src'), /Apple Silicon/i);
});
