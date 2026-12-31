'use strict';

const STORAGE_FORMAT = 'marusya-protected-library';
const STORAGE_VERSION = 1;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function encryptionAvailable(safeStorage) {
  if (!safeStorage || typeof safeStorage.isAsyncEncryptionAvailable !== 'function') return false;
  try { return await safeStorage.isAsyncEncryptionAvailable(); }
  catch { return false; }
}

/**
 * Protect the local library using the current operating system account's
 * secure-storage provider (DPAPI on Windows or Keychain on macOS).
 */
async function encodeStoredLibrary(data, safeStorage, { allowPlaintext = false } = {}) {
  if (!await encryptionAvailable(safeStorage)) {
    if (allowPlaintext) return data;
    throw new Error('Не удалось включить системное шифрование библиотеки. Данные не сохранены в открытом виде.');
  }
  if (typeof safeStorage.encryptStringAsync !== 'function') {
    throw new Error('Эта версия Electron не поддерживает безопасное шифрование библиотеки.');
  }
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(data));
  if (!Buffer.isBuffer(encrypted) || encrypted.length === 0) {
    throw new Error('Системное шифрование вернуло пустой результат.');
  }
  return {
    format: STORAGE_FORMAT,
    version: STORAGE_VERSION,
    payload: encrypted.toString('base64')
  };
}

async function decodeStoredLibrary(rawText, safeStorage, parseLibraryText, defaultData) {
  let parsed;
  try { parsed = JSON.parse(String(rawText)); }
  catch { return { ...parseLibraryText(rawText, defaultData), encrypted: false, needsEncryption: false }; }

  const hasEnvelopeFields = isRecord(parsed) && Object.hasOwn(parsed, 'payload') && Object.hasOwn(parsed, 'version');
  if (!isRecord(parsed) || (parsed.format !== STORAGE_FORMAT && !hasEnvelopeFields)) {
    return { ...parseLibraryText(rawText, defaultData), encrypted: false, needsEncryption: true };
  }

  if (parsed.format !== STORAGE_FORMAT || parsed.version !== STORAGE_VERSION || typeof parsed.payload !== 'string' || !parsed.payload) {
    throw new Error('Формат зашифрованной библиотеки Marusya не поддерживается. Исходный файл сохранён без изменений.');
  }
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(parsed.payload)) {
    throw new Error('Зашифрованная библиотека повреждена. Исходный файл сохранён без изменений.');
  }
  if (!await encryptionAvailable(safeStorage) || typeof safeStorage.decryptStringAsync !== 'function') {
    throw new Error('Системное хранилище не смогло открыть зашифрованную библиотеку. Используй ту же учётную запись и устройство либо восстанови парольную резервную копию .marusya.');
  }

  let decrypted;
  try { decrypted = await safeStorage.decryptStringAsync(Buffer.from(parsed.payload, 'base64')); }
  catch {
    throw new Error('Не удалось расшифровать библиотеку. Системное шифрование привязано к ОС и учётной записи, где созданы данные. Для переноса между Windows и macOS используй парольную резервную копию .marusya.');
  }
  const plaintext = typeof decrypted === 'string' ? decrypted : decrypted?.result;
  const shouldReEncrypt = typeof decrypted === 'object' && decrypted?.shouldReEncrypt === true;
  if (typeof plaintext !== 'string') {
    throw new Error('Системное шифрование вернуло некорректные данные. Исходный файл сохранён.');
  }
  const result = parseLibraryText(plaintext, defaultData);
  if (result.corrupted) {
    throw new Error('Расшифрованная библиотека не прошла проверку JSON. Исходный файл сохранён без изменений.');
  }
  return { ...result, encrypted: true, needsEncryption: shouldReEncrypt };
}

module.exports = { STORAGE_FORMAT, STORAGE_VERSION, encodeStoredLibrary, decodeStoredLibrary, encryptionAvailable };
