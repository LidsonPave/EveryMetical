/**
 * Bottom Sheet singleton — usado pelo botão "+" (nova receita, nova
 * despesa, transferência) e por ações rápidas dos Envelopes.
 *
 * Nunca é uma rota. Abre por cima do ecrã atual e devolve exatamente
 * ao mesmo estado ao fechar — nunca navega, nunca altera o histórico.
 */

import { fecharModal } from '../router.js';

let elementoSobreposicao = null;
let elementoFolha = null;
let elementoConteudo = null;

function garantirElementosCriados() {
  if (elementoSobreposicao) return;

  elementoSobreposicao = document.createElement('div');
  elementoSobreposicao.className = 'bottom-sheet-sobreposicao';
  elementoSobreposicao.hidden = true;

  elementoFolha = document.createElement('div');
  elementoFolha.className = 'bottom-sheet';
  elementoFolha.setAttribute('role', 'dialog');
  elementoFolha.setAttribute('aria-modal', 'true');

  const alca = document.createElement('div');
  alca.className = 'bottom-sheet__alca';

  elementoConteudo = document.createElement('div');
  elementoConteudo.className = 'bottom-sheet__conteudo';

  elementoFolha.append(alca, elementoConteudo);
  elementoSobreposicao.append(elementoFolha);
  document.body.append(elementoSobreposicao);

  elementoSobreposicao.addEventListener('click', (evento) => {
    if (evento.target === elementoSobreposicao) {
      fecharBottomSheet();
    }
  });
}

/**
 * Abre o Bottom Sheet com o conteúdo fornecido. Substitui qualquer
 * conteúdo anterior.
 * @param {HTMLElement|HTMLElement[]} conteudo
 * @param {{compacto?: boolean}} opcoes - compacto: usado para menus curtos
 *   (ex: escolha de Receita/Despesa), limita a altura a ~220px.
 */
export function abrirBottomSheet(conteudo, { compacto = false } = {}) {
  garantirElementosCriados();

  elementoConteudo.replaceChildren();
  const itens = Array.isArray(conteudo) ? conteudo : [conteudo];
  elementoConteudo.append(...itens);

  elementoFolha.classList.toggle('bottom-sheet--compacto', compacto);

  elementoSobreposicao.hidden = false;
  requestAnimationFrame(() => {
    elementoSobreposicao.classList.add('bottom-sheet-sobreposicao--visivel');
  });
}

/**
 * Fecha o Bottom Sheet e notifica o router (modalAtivo volta a null).
 * Chamado tanto pelo clique fora da folha, como pelo botão de confirmar
 * de cada formulário específico, como pelo próprio router se necessário.
 */
export function fecharBottomSheet() {
  if (!elementoSobreposicao) return;

  elementoSobreposicao.classList.remove('bottom-sheet-sobreposicao--visivel');
  setTimeout(() => {
    if (elementoSobreposicao) elementoSobreposicao.hidden = true;
  }, 200);

  fecharModal();
}
