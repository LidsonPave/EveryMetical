/**
 * EveryMetical — button.js
 *
 * Componente de botão. Devolve um elemento <button> real, pronto para
 * ser inserido no DOM (appendChild/replaceChildren), já com evento
 * ligado — não uma string HTML.
 *
 * Tipos:
 *  - principal: ação mais importante do ecrã (Guardar, Confirmar, Criar Envelope)
 *  - secundario: ação alternativa (Editar, Transferir, Cancelar)
 *  - texto: ação discreta (Ver todas, Adicionar contacto, Editar meta)
 */

const CLASSE_BASE = 'botao';

const CLASSES_POR_TIPO = {
  principal: 'botao--principal',
  secundario: 'botao--secundario',
  texto: 'botao--texto',
};

/**
 * @param {{
 *   texto: string,
 *   tipo?: 'principal'|'secundario'|'texto',
 *   aoClicar?: (evento: MouseEvent) => void,
 *   desabilitado?: boolean,
 *   larguraTotal?: boolean,
 * }} opcoes
 * @returns {HTMLButtonElement}
 */
export function criarBotao({
  texto,
  tipo = 'principal',
  aoClicar = null,
  desabilitado = false,
  larguraTotal = false,
}) {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.textContent = texto;
  botao.className = `${CLASSE_BASE} ${CLASSES_POR_TIPO[tipo] ?? CLASSES_POR_TIPO.principal}`;
  botao.disabled = desabilitado;

  if (larguraTotal) {
    botao.classList.add('botao--largura-total');
  }

  if (aoClicar) {
    botao.addEventListener('click', aoClicar);
  }

  return botao;
}

/**
 * Atualiza o estado "desabilitado" de um botão já criado, sem recriá-lo.
 * Útil para desativar o botão de submit enquanto uma operação assíncrona
 * está em curso (ex: guardar no IndexedDB).
 *
 * @param {HTMLButtonElement} botao
 * @param {boolean} desabilitado
 */
export function definirDesabilitado(botao, desabilitado) {
  botao.disabled = desabilitado;
}
