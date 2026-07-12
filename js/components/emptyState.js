/**
 * Estado vazio compacto. Usado sempre que uma lista não tem itens ainda
 * (envelopes, movimentações, dívidas, grupos de xitique).
 */

/**
 * @param {{
 *   icone?: string,
 *   titulo: string,
 *   descricao?: string,
 *   acao?: {texto: string, aoClicar: () => void},
 * }} opcoes
 * @returns {HTMLDivElement}
 */
export function criarEstadoVazio({ icone = '📭', titulo, descricao = '', acao = null }) {
  const container = document.createElement('div');
  container.className = 'estado-vazio';

  const iconeEl = document.createElement('div');
  iconeEl.className = 'estado-vazio__icone';
  iconeEl.textContent = icone;

  const tituloEl = document.createElement('p');
  tituloEl.className = 'estado-vazio__titulo';
  tituloEl.textContent = titulo;

  container.append(iconeEl, tituloEl);

  if (descricao) {
    const descricaoEl = document.createElement('p');
    descricaoEl.className = 'texto-secundario';
    descricaoEl.textContent = descricao;
    container.append(descricaoEl);
  }

  if (acao) {
    const botaoAcao = document.createElement('button');
    botaoAcao.type = 'button';
    botaoAcao.className = 'botao botao--texto';
    botaoAcao.textContent = acao.texto;
    botaoAcao.addEventListener('click', acao.aoClicar);
    container.append(botaoAcao);
  }

  return container;
}
