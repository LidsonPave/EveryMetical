/**
 * Modal de confirmação — usado para decisões binárias com consequência
 * séria (eliminar movimentação, restaurar backup). Diferente do
 * Bottom Sheet: centrado no ecrã, não desliza de baixo, sempre com
 * duas ações claras (confirmar / cancelar).
 */

let elementoSobreposicao = null;

function garantirElementoCriado() {
  if (elementoSobreposicao) return;
  elementoSobreposicao = document.createElement('div');
  elementoSobreposicao.className = 'modal-sobreposicao';
  elementoSobreposicao.hidden = true;
  document.body.append(elementoSobreposicao);
}

/**
 * @param {{
 *   titulo: string,
 *   mensagem: string,
 *   textoConfirmar?: string,
 *   textoCancelar?: string,
 *   perigoso?: boolean,
 * }} opcoes
 * @returns {Promise<boolean>} true se confirmado, false se cancelado
 */
export function confirmarComModal({
  titulo,
  mensagem,
  textoConfirmar = 'Confirmar',
  textoCancelar = 'Cancelar',
  perigoso = false,
}) {
  garantirElementoCriado();

  return new Promise((resolve) => {
    const caixa = document.createElement('div');
    caixa.className = 'modal';
    caixa.setAttribute('role', 'alertdialog');
    caixa.setAttribute('aria-modal', 'true');

    const tituloEl = document.createElement('p');
    tituloEl.className = 'modal__titulo';
    tituloEl.textContent = titulo;

    const mensagemEl = document.createElement('p');
    mensagemEl.className = 'texto-secundario';
    mensagemEl.textContent = mensagem;

    const acoes = document.createElement('div');
    acoes.className = 'modal__acoes';

    const botaoCancelar = document.createElement('button');
    botaoCancelar.type = 'button';
    botaoCancelar.className = 'botao botao--secundario';
    botaoCancelar.textContent = textoCancelar;

    const botaoConfirmar = document.createElement('button');
    botaoConfirmar.type = 'button';
    botaoConfirmar.className = `botao botao--principal ${perigoso ? 'botao--perigo' : ''}`.trim();
    botaoConfirmar.textContent = textoConfirmar;

    function fechar(resultado) {
      elementoSobreposicao.hidden = true;
      elementoSobreposicao.replaceChildren();
      resolve(resultado);
    }

    botaoCancelar.addEventListener('click', () => fechar(false));
    botaoConfirmar.addEventListener('click', () => fechar(true));
    elementoSobreposicao.addEventListener('click', (evento) => {
      if (evento.target === elementoSobreposicao) fechar(false);
    });

    acoes.append(botaoCancelar, botaoConfirmar);
    caixa.append(tituloEl, mensagemEl, acoes);

    elementoSobreposicao.replaceChildren(caixa);
    elementoSobreposicao.hidden = false;
  });
}
