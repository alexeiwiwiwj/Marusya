'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createUpdateService } = require('../src/update-service.cjs');

test('unsigned macOS build reports manual updates and never loads electron-updater', async () => {
  let loadCalls = 0;
  const emitted = [];
  const service = createUpdateService({
    app: { isPackaged: true },
    platform: 'darwin',
    resourcesPath: '/Applications/Marusya.app/Contents/Resources',
    loadAutoUpdater: () => { loadCalls += 1; throw new Error('must not load'); },
    emit: state => emitted.push(state)
  });
  assert.equal(service.getState().status, 'manual');
  assert.equal(await service.initialize(), false);
  assert.equal(service.getState().status, 'manual');
  assert.equal((await service.check()).status, 'manual');
  assert.equal(loadCalls, 0);
  assert.ok(emitted.some(state => state.status === 'manual'));
  await assert.rejects(() => service.download(), /автообновление не настроено/i);
});
