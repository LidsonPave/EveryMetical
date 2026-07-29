/**
 * Barra de navegação inferior. Três rotas + um botão de ação central
 * (não é rota). Ícones simples em texto/emoji nesta fase — troca-se
 * depois por um sistema de ícones consistente sem alterar a API.
 */

const ICONES_ROTA = {
  inicio: '📅',
  contas: '🏦',
  movimentacoes: '📜',
  configuracoes: '👤',
};

const ROTULOS_ROTA = {
  inicio: 'Orçamento',
  contas: 'Contas',
  movimentacoes: 'Histórico',
  configuracoes: 'Perfil',
};

/**
 * @param {{
 *   rotas: string[],
 *   rotaAtiva: string,
 *   aoNavegar: (rota: string) => void,
 *   aoAbrirAcaoRapida: () => void,
 * }} opcoes
 * @returns {HTMLElement}
 */
export function criarBarraNavegacao({ rotas, rotaAtiva, aoNavegar, aoAbrirAcaoRapida }) {
  const nav = document.createElement('nav');
  nav.className = 'barra-navegacao';

  const metade = Math.ceil(rotas.length / 2);
  const primeiraMetade = rotas.slice(0, metade);
  const segundaMetade = rotas.slice(metade);

  primeiraMetade.forEach((rota) => nav.append(criarBotaoRota(rota, rotaAtiva, aoNavegar)));

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'barra-navegacao__fab';
  fab.textContent = '+';
  fab.setAttribute('aria-label', 'Ação rápida');
  fab.addEventListener('click', aoAbrirAcaoRapida);
  nav.append(fab);

  segundaMetade.forEach((rota) => nav.append(criarBotaoRota(rota, rotaAtiva, aoNavegar)));

  return nav;
}

function criarBotaoRota(rota, rotaAtiva, aoNavegar) {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = `barra-navegacao__item ${rota === rotaAtiva ? 'barra-navegacao__item--ativo' : ''}`.trim();

  const icone = document.createElement('span');
  icone.className = 'barra-navegacao__icone';
  icone.textContent = ICONES_ROTA[rota] ?? '•';

  const rotulo = document.createElement('span');
  rotulo.className = 'barra-navegacao__rotulo';
  rotulo.textContent = ROTULOS_ROTA[rota] ?? rota;

  botao.append(icone, rotulo);
  botao.addEventListener('click', () => aoNavegar(rota));

  return botao;
}
