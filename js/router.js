/**
 * EveryMetical — router.js
 *
 * Dois estados independentes:
 *  - rotaAtual: a tela de fundo (Início, Envelopes, Movimentações, etc.),
 *    refletida na URL via hash (permite recarregar/deep-link).
 *  - modalAtivo: o Bottom Sheet do botão "+" (Doc 3: "não abre uma nova
 *    página"). Nunca toca no hash nem no histórico do navegador.
 *
 * app.js e os componentes de UI só interagem com este ficheiro através
 * das funções expostas aqui — nunca leem/escrevem window.location.hash
 * diretamente.
 */

import { ROTAS, ROTA_INICIAL } from './config/appConfig.js';

const ROTAS_VALIDAS = new Set(Object.values(ROTAS));

let rotaAtual = ROTA_INICIAL;
let modalAtivo = null;

const ouvintesRota = new Set();
const ouvintesModal = new Set();

function notificarRota() {
  for (const ouvinte of ouvintesRota) ouvinte(rotaAtual);
}

function notificarModal() {
  for (const ouvinte of ouvintesModal) ouvinte(modalAtivo);
}

function lerRotaDoHash() {
  const hash = window.location.hash.replace('#/', '').trim();
  return ROTAS_VALIDAS.has(hash) ? hash : null;
}

/**
 * Navega para uma rota de tela. Atualiza o hash da URL.
 * @param {string} rota - um dos valores de ROTAS
 */
export function navegarPara(rota) {
  if (!ROTAS_VALIDAS.has(rota)) {
    throw new Error(`Rota desconhecida: ${rota}`);
  }
  rotaAtual = rota;
  const novoHash = `#/${rota}`;
  if (window.location.hash !== novoHash) {
    window.location.hash = novoHash;
  }
  notificarRota();
}

export function obterRotaAtual() {
  return rotaAtual;
}

/**
 * Regista um callback chamado sempre que a rota muda.
 * @param {(rota:string) => void} callback
 * @returns {() => void} função para cancelar a subscrição
 */
export function aoMudarRota(callback) {
  ouvintesRota.add(callback);
  return () => ouvintesRota.delete(callback);
}

/**
 * Abre o Bottom Sheet de ação rápida. NÃO altera o hash/URL.
 * @param {string} nomeAcao - um dos valores de ACOES_RAPIDAS
 */
export function abrirModal(nomeAcao) {
  modalAtivo = nomeAcao;
  notificarModal();
}

export function fecharModal() {
  modalAtivo = null;
  notificarModal();
}

export function obterModalAtivo() {
  return modalAtivo;
}

/**
 * @param {(modal:string|null) => void} callback
 * @returns {() => void}
 */
export function aoMudarModal(callback) {
  ouvintesModal.add(callback);
  return () => ouvintesModal.delete(callback);
}

/**
 * Inicializa o router: lê a rota do hash atual (deep-link/recarregamento)
 * ou usa a rota inicial por defeito, e passa a ouvir mudanças de hash
 * (ex: botão "voltar" do Android).
 */
export function iniciarRouter() {
  const rotaInicialDoHash = lerRotaDoHash();
  rotaAtual = rotaInicialDoHash ?? ROTA_INICIAL;

  if (!rotaInicialDoHash) {
    window.location.hash = `#/${rotaAtual}`;
  }

  window.addEventListener('hashchange', () => {
    const rotaDoHash = lerRotaDoHash();
    if (rotaDoHash && rotaDoHash !== rotaAtual) {
      rotaAtual = rotaDoHash;
      notificarRota();
    }
  });

  notificarRota();
}
