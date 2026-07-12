/**
 * EveryMetical — crypto.js
 *
 * Utilitários de criptografia partilhados (Web Crypto API).
 * Usado por backupService.js (cifrar/decifrar backup) e por
 * configuracaoService.js (verificar PIN sem o guardar em texto simples).
 */

export function arrayBufferParaBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binario = '';
  for (let i = 0; i < bytes.byteLength; i += 1) binario += String.fromCharCode(bytes[i]);
  return btoa(binario);
}

export function base64ParaArrayBuffer(base64) {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes.buffer;
}

export function gerarSalt() {
  return crypto.getRandomValues(new Uint8Array(16));
}

export function gerarIV() {
  return crypto.getRandomValues(new Uint8Array(12));
}

const ITERACOES_PBKDF2 = 100000;

/**
 * Deriva uma chave AES-GCM de 256 bits a partir de uma senha/PIN + salt.
 * Usado para cifrar/decifrar o backup.
 */
export async function derivarChaveAES(segredo, salt) {
  const encoder = new TextEncoder();
  const chaveBase = await crypto.subtle.importKey('raw', encoder.encode(segredo), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERACOES_PBKDF2, hash: 'SHA-256' },
    chaveBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Deriva um hash de verificação (bits crus, não uma chave AES) a partir de
 * uma senha/PIN + salt. Usado para CONFERIR o PIN no desbloqueio, sem
 * nunca guardar o PIN em si nem precisar de decifrar nada.
 * @returns {Promise<string>} hash em base64
 */
export async function derivarHashVerificacao(segredo, salt) {
  const encoder = new TextEncoder();
  const chaveBase = await crypto.subtle.importKey('raw', encoder.encode(segredo), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: ITERACOES_PBKDF2, hash: 'SHA-256' },
    chaveBase,
    256
  );
  return arrayBufferParaBase64(bits);
}

export async function encriptarComChave(objetoDados, chave, iv) {
  const encoder = new TextEncoder();
  const textoPlano = encoder.encode(JSON.stringify(objetoDados));
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, textoPlano);
  return arrayBufferParaBase64(cifrado);
}

export async function decifrarComChave(cifradoBase64, chave, iv) {
  const cifradoBuffer = base64ParaArrayBuffer(cifradoBase64);
  const decifradoBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, chave, cifradoBuffer);
  return JSON.parse(new TextDecoder().decode(decifradoBuffer));
}
