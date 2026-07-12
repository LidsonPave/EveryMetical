/**
 * Toast — notificação temporária e não-bloqueante. Singleton: existe um
 * único container fixo no DOM; múltiplos toasts empilham-se nele.
 */

const DURACAO_PADRAO_MS = 3000;

let container = null;

function garantirContainerCriado() {
  if (container) return;
  container = document.createElement('div');
  container.className = 'toast-container';
  document.body.append(container);
}

/**
 * @param {string} mensagem
 * @param {{tipo?: 'sucesso'|'erro'|'info', duracaoMs?: number}} opcoes
 */
export function mostrarToast(mensagem, { tipo = 'sucesso', duracaoMs = DURACAO_PADRAO_MS } = {}) {
  garantirContainerCriado();

  const toast = document.createElement('div');
  toast.className = `toast toast--${tipo}`;
  toast.textContent = mensagem;

  container.append(toast);
  requestAnimationFrame(() => toast.classList.add('toast--visivel'));

  setTimeout(() => {
    toast.classList.remove('toast--visivel');
    setTimeout(() => toast.remove(), 200);
  }, duracaoMs);
}
