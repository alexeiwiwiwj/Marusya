'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('macOS build selects PNG window icons while retaining the Windows ICO branch', () => {
  const main = fs.readFileSync(path.join(root, 'src', 'main.cjs'), 'utf8');
  assert.match(main, /process\.platform === 'darwin' \? 'marusya-dark\.png' : 'marusya-dark\.ico'/);
  assert.match(main, /theme === 'light' \? 'marusya-light\.png' : 'marusya-dark\.png'/);
  assert.match(main, /theme === 'light' \? 'marusya-light\.ico' : 'marusya-dark\.ico'/);
});

test('macOS build advertises manual updates instead of calling unsigned electron-updater', () => {
  const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
  const updater = fs.readFileSync(path.join(root, 'src', 'update-service.cjs'), 'utf8');
  assert.match(app, /updatesManual/);
  assert.match(app, /status==='manual'/);
  assert.match(updater, /platform === 'darwin'[\s\S]{0,80}publish\('manual'\)/);
});

test('existing updater regression harness continues to model Windows on a macOS runner', () => {
  const updateTests = fs.readFileSync(path.join(root, 'test', 'update-service.test.cjs'), 'utf8');
  assert.match(updateTests, /createUpdateService\\(\\{\\s*platform: 'win32'/);
});

test('macOS build preserves the legacy bundle identifier and requests arm64 DMG only', () => {
  const builder = fs.readFileSync(path.join(root, 'electron-builder.macos.config.cjs'), 'utf8');
  assert.match(builder, /public\.app-category\.education/);
  assert.match(builder, /identity: null/);
  assert.match(builder, /target: \['dmg'\]/);
  assert.match(builder, /macOS-arm64/);
  const config = require(path.join(root, 'electron-builder.macos.config.cjs'));
  assert.equal(config.appId, 'com.mishkakala.desktop');
  assert.equal(config.mac.minimumSystemVersion, '12.0.0');
});
