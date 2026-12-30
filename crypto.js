/**
 * SmrutiCrypto — Local AES-256-GCM encryption using Web Crypto API.
 * Derives key from user password via PBKDF2-SHA256 (250,000 iterations).
 */
const SmrutiCrypto = (() => {
  const ITERATIONS = 250000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function bufToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToBuf(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  async function deriveKey(password, saltBuf, iterations = ITERATIONS) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBuf,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  function randomSalt() {
    return crypto.getRandomValues(new Uint8Array(16)).buffer;
  }

  async function encryptVault(dataObj, key, saltB64, hint = '', iterations = ITERATIONS) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = encoder.encode(JSON.stringify(dataObj));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintext
    );
    return {
      version: 1,
      iterations,
      salt: saltB64,
      iv: bufToBase64(iv.buffer),
      ciphertext: bufToBase64(ciphertext),
      hint: hint || '',
      updatedAt: new Date().toISOString(),
    };
  }

  async function createVault(dataObj, password, hint = '') {
    const saltBuf = randomSalt();
    const saltB64 = bufToBase64(saltBuf);
    const key = await deriveKey(password, saltBuf, ITERATIONS);
    const record = await encryptVault(dataObj, key, saltB64, hint, ITERATIONS);
    return { key, saltB64, record };
  }

  async function unlockVault(record, password) {
    const saltBuf = base64ToBuf(record.salt);
    const iterations = record.iterations || ITERATIONS;
    const key = await deriveKey(password, saltBuf, iterations);
    const ivBuf = base64ToBuf(record.iv);
    const cipherBuf = base64ToBuf(record.ciphertext);

    const decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(ivBuf) },
      key,
      cipherBuf
    );
    const data = JSON.parse(decoder.decode(decryptedBuf));
    return { key, saltB64: record.salt, data, iterations };
  }

  return {
    createVault,
    unlockVault,
    encryptVault,
    ITERATIONS,
  };
})();
