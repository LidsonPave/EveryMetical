/**
 * Formatação de valores para exibição. Nenhum ecrã deve formatar
 * moeda "à mão" — usar sempre estas funções.
 */

import { MOEDA } from './constants.js';

const FORMATADOR_NUMERO = new Intl.NumberFormat('pt-PT', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * @param {number} valor
 * @returns {string} ex: "2.800 MT", "-150 MT", "0 MT"
 */
export function formatarMoeda(valor) {
  return `${FORMATADOR_NUMERO.format(valor)} ${MOEDA}`;
}

/**
 * @param {number} valorAtual
 * @param {number} valorReferencia
 * @returns {string} ex: "30%"
 */
export function formatarPercentagem(valorAtual, valorReferencia) {
  if (!valorReferencia || valorReferencia <= 0) return '0%';
  const percentagem = Math.round((valorAtual / valorReferencia) * 100);
  return `${Math.max(percentagem, 0)}%`;
}

/**
 * @param {string} dataISO
 * @returns {string} ex: "11 jul", "Hoje", "Ontem"
 */
export function formatarDataRelativa(dataISO) {
  const data = new Date(dataISO);
  const hoje = new Date();
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);

  const mesmoDia = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  if (mesmoDia(data, hoje)) return 'Hoje';
  if (mesmoDia(data, ontem)) return 'Ontem';

  return data.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' });
}

/**
 * Descreve uma movimentação de forma legível para o utilizador.
 * @param {object} mov
 * @param {Map<string, object>} mapaEnvelopes
 * @returns {string}
 */
export function descreverMovimentacao(mov, mapaEnvelopes) {
  if (mov.tipo === 'receita') return mov.origemDescricao ?? 'Receita';

  if (mov.tipo === 'despesa') {
    const envelope = mapaEnvelopes.get(mov.envelopeId);
    return envelope ? `${envelope.emoji} ${envelope.nome}` : 'Despesa';
  }

  if (mov.tipo === 'transferencia') {
    const destino = mapaEnvelopes.get(mov.envelopeDestinoId)?.nome ?? '?';
    if (mov.envelopeOrigemId === null) {
      return `Planeamento: Sem função → ${destino}`;
    }
    const origem = mapaEnvelopes.get(mov.envelopeOrigemId)?.nome ?? '?';
    return `Transferência: ${origem} → ${destino}`;
  }

  return mov.tipo;
}
