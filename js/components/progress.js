/**
 * Barra de progresso horizontal compacta. Usada nos Envelopes (saldo vs.
 * valor planeado/meta) e no progresso de metas. Recebe o estado já
 * calculado por envelopeService.calcularEstadoEnvelope — não recalcula
 * nada aqui, só traduz o estado em classe visual.
 */

const CLASSE_POR_ESTADO = {
  normal: 'progresso__barra--normal',
  alerta: 'progresso__barra--alerta',
  negativo: 'progresso__barra--negativo',
};

/**
 * @param {{
 *   valorAtual: number,
 *   valorReferencia: number|null,
 *   estado: 'normal'|'alerta'|'negativo',
 * }} opcoes
 * @returns {HTMLDivElement}
 */
export function criarBarraProgresso({ valorAtual, valorReferencia, estado }) {
  const container = document.createElement('div');
  container.className = 'progresso';

  const trilho = document.createElement('div');
  trilho.className = 'progresso__trilho';

  const barra = document.createElement('div');
  barra.className = `progresso__barra ${CLASSE_POR_ESTADO[estado] ?? CLASSE_POR_ESTADO.normal}`;

  const percentagem = calcularPercentagem(valorAtual, valorReferencia, estado);
  barra.style.width = `${percentagem}%`;

  trilho.append(barra);
  container.append(trilho);

  container.setAttribute('role', 'progressbar');
  container.setAttribute('aria-valuenow', String(Math.max(valorAtual, 0)));
  if (valorReferencia) container.setAttribute('aria-valuemax', String(valorReferencia));

  return container;
}

function calcularPercentagem(valorAtual, valorReferencia, estado) {
  if (estado === 'negativo') return 100;
  if (!valorReferencia || valorReferencia <= 0) return 0;

  const fracao = (valorAtual / valorReferencia) * 100;
  return Math.min(Math.max(fracao, 0), 100);
}
