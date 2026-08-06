/**
 * EveryMetical — configuracaoService.js
 *
 * Perfil (nome, tema), moeda fixa, e segurança por PIN.
 * O PIN NUNCA é guardado em texto simples: apenas um hash de verificação
 * (PBKDF2) + salt, na store `config`. Verificar o PIN = derivar o hash de
 * novo com o mesmo salt e comparar strings — nunca decifrar nada.
 */

import { obter, guardar } from '../database/db.js';
import { STORES } from '../database/schema.js';
import { MOEDA } from '../utils/constants.js';
import { arrayBufferParaBase64, base64ParaArrayBuffer, gerarSalt, derivarHashVerificacao } from '../utils/crypto.js';

const { CONFIG } = STORES;
const CHAVE_PERFIL = 'perfil';
const CHAVE_SEGURANCA = 'seguranca';
const CHAVE_APP = 'app';

function erroValidacao(mensagem) {
  const erro = new Error(mensagem);
  erro.tipo = 'ERRO_VALIDACAO_NEGOCIO';
  return erro;
}

// ── perfil (Doc 7, Secção 2 — Primeiro Acesso) ────────────────────────────

/**
 * @param {{nome?:string, tema:'claro'|'escuro'}} dados
 */
export async function definirPerfilInicial({ nome, tema }) {
  if (tema !== 'claro' && tema !== 'escuro') {
    throw erroValidacao(`Tema inválido: ${tema}`);
  }

  await guardar(CONFIG, {
    chave: CHAVE_PERFIL,
    nome: nome?.trim() || null,
    tema,
  });

  await guardar(CONFIG, {
    chave: CHAVE_APP,
    moeda: MOEDA,
    primeiraExecucaoConcluida: true,
    instaladoEm: new Date().toISOString(),
  });

  return obterPerfil();
}

export async function obterPerfil() {
  return (await obter(CONFIG, CHAVE_PERFIL)) ?? null;
}

export async function primeiraExecucaoConcluida() {
  const appConfig = await obter(CONFIG, CHAVE_APP);
  return appConfig?.primeiraExecucaoConcluida === true;
}

export async function atualizarNome(nome) {
  const perfil = await obter(CONFIG, CHAVE_PERFIL);
  if (!perfil) throw erroValidacao('Perfil ainda não configurado.');
  const atualizado = { ...perfil, nome: nome?.trim() || null };
  await guardar(CONFIG, atualizado);
  return atualizado;
}

export async function atualizarTema(tema) {
  if (tema !== 'claro' && tema !== 'escuro') {
    throw erroValidacao(`Tema inválido: ${tema}`);
  }
  const perfil = await obter(CONFIG, CHAVE_PERFIL);
  if (!perfil) throw erroValidacao('Perfil ainda não configurado.');
  const atualizado = { ...perfil, tema };
  await guardar(CONFIG, atualizado);
  return atualizado;
}

// ── segurança / PIN (Doc 7, Secção 16) ─────────────────────────────────────

export async function obterConfigSeguranca() {
  const seguranca = await obter(CONFIG, CHAVE_SEGURANCA);
  return seguranca ?? { pinAtivo: false, hash: null, salt: null };
}

export async function pinEstaAtivo() {
  const seguranca = await obterConfigSeguranca();
  return seguranca.pinAtivo === true;
}

/**
 * Ativa o PIN pela primeira vez, ou substitui um PIN existente (troca de PIN).
 * Nunca guarda o PIN em si — só o hash de verificação + salt.
 *
 * @param {string} novoPin - string de dígitos, ex: "1234"
 */
export async function definirPin(novoPin) {
  if (!novoPin || novoPin.length < 4) {
    throw erroValidacao('O PIN deve ter pelo menos 4 dígitos.');
  }

  const salt = gerarSalt();
  const hash = await derivarHashVerificacao(novoPin, salt);

  await guardar(CONFIG, {
    chave: CHAVE_SEGURANCA,
    pinAtivo: true,
    hash,
    salt: arrayBufferParaBase64(salt),
  });

  return { pinAtivo: true };
}

/**
 * Confere se o PIN introduzido está correto, sem nunca o guardar.
 * @param {string} pinTentativa
 * @returns {Promise<boolean>}
 */
export async function verificarPin(pinTentativa) {
  const seguranca = await obterConfigSeguranca();
  if (!seguranca.pinAtivo || !seguranca.hash || !seguranca.salt) {
    throw erroValidacao('Nenhum PIN está ativo para verificar.');
  }

  const salt = base64ParaArrayBuffer(seguranca.salt);
  const hashTentativa = await derivarHashVerificacao(pinTentativa, salt);

  return hashTentativa === seguranca.hash;
}

/**
 * Desativa o PIN. Exige o PIN atual para confirmar que é o utilizador
 * legítimo a desativar a proteção, não uma ação acidental.
 * @param {string} pinAtual
 */
export async function desativarPin(pinAtual) {
  const correto = await verificarPin(pinAtual);
  if (!correto) throw erroValidacao('PIN incorreto.');

  await guardar(CONFIG, {
    chave: CHAVE_SEGURANCA,
    pinAtivo: false,
    hash: null,
    salt: null,
  });

  return { pinAtivo: false };
}

/**
 * Troca o PIN, exigindo o PIN antigo como confirmação.
 * @param {string} pinAtual
 * @param {string} novoPin
 */
export async function trocarPin(pinAtual, novoPin) {
  const correto = await verificarPin(pinAtual);
  if (!correto) throw erroValidacao('PIN atual incorreto.');
  return definirPin(novoPin);
}

// ── biometria (WebAuthn) ────────────────────────────────────────────────

const CHAVE_BIOMETRIA = 'biometria';

function base64urlParaBuffer(base64url) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binario = atob(padded);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes.buffer;
}

function bufferParaBase64url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binario = '';
  for (let i = 0; i < bytes.byteLength; i += 1) binario += String.fromCharCode(bytes[i]);
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Verifica se este dispositivo/navegador tem suporte real a autenticação
 * biométrica de plataforma (impressão digital, reconhecimento facial).
 * @returns {Promise<boolean>}
 */
export async function biometriaEstaDisponivel() {
  if (!window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (_) {
    return false;
  }
}

export async function biometriaEstaAtiva() {
  const registo = await obter(CONFIG, CHAVE_BIOMETRIA);
  return registo?.ativa === true;
}

/**
 * Regista a biometria do dispositivo para desbloquear o EveryMetical.
 * Exige que o PIN já esteja ativo — biometria é sempre um atalho sobre
 * o PIN, nunca o substitui.
 */
export async function registrarBiometria() {
  const pinAtivo = await pinEstaAtivo();
  if (!pinAtivo) {
    throw erroValidacao('Ativa primeiro o PIN antes de configurares a biometria.');
  }

  const disponivel = await biometriaEstaDisponivel();
  if (!disponivel) {
    throw erroValidacao('Este dispositivo não suporta biometria, ou nenhuma foi configurada no telemóvel.');
  }

  const desafio = crypto.getRandomValues(new Uint8Array(32));
  const idUtilizador = crypto.getRandomValues(new Uint8Array(16));

  const credencial = await navigator.credentials.create({
    publicKey: {
      challenge: desafio,
      rp: { name: 'EveryMetical' },
      user: { id: idUtilizador, name: 'utilizador-everymetical', displayName: 'EveryMetical' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60000,
    },
  });

  if (!credencial) {
    throw erroValidacao('Não foi possível registar a biometria.');
  }

  await guardar(CONFIG, {
    chave: CHAVE_BIOMETRIA,
    ativa: true,
    credencialId: bufferParaBase64url(credencial.rawId),
  });

  return { ativa: true };
}

export async function desativarBiometria() {
  await guardar(CONFIG, { chave: CHAVE_BIOMETRIA, ativa: false, credencialId: null });
  return { ativa: false };
}

/**
 * Pede ao dispositivo para autenticar com a biometria já registada.
 * Nunca lança erro em caso de falha/cancelamento — devolve false, para
 * o ecrã de bloqueio poder cair de volta no PIN sem travar o utilizador.
 * @returns {Promise<boolean>}
 */
export async function autenticarComBiometria() {
  const registo = await obter(CONFIG, CHAVE_BIOMETRIA);
  if (!registo?.ativa || !registo.credencialId) return false;

  try {
    const desafio = crypto.getRandomValues(new Uint8Array(32));
    const resultado = await navigator.credentials.get({
      publicKey: {
        challenge: desafio,
        allowCredentials: [{ id: base64urlParaBuffer(registo.credencialId), type: 'public-key' }],
        userVerification: 'required',
        timeout: 30000,
      },
    });
    return Boolean(resultado);
  } catch (_) {
    return false;
  }
}
