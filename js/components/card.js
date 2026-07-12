/**
 * Componente de cartão compacto. Devolve um elemento real (div),
 * sem altura fixa — cresce com o conteúdo, nunca ao contrário.
 */

/**
 * @param {{
 *   conteudo?: HTMLElement|HTMLElement[],
 *   aoClicar?: (evento: MouseEvent) => void,
 *   classeExtra?: string,
 * }} opcoes
 * @returns {HTMLDivElement}
 */
export function criarCard({ conteudo = [], aoClicar = null, classeExtra = '' }) {
  const card = document.createElement('div');
  card.className = `card ${classeExtra}`.trim();

  const itens = Array.isArray(conteudo) ? conteudo : [conteudo];
  card.append(...itens);

  if (aoClicar) {
    card.classList.add('card--clicavel');
    card.addEventListener('click', aoClicar);
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.addEventListener('keydown', (evento) => {
      if (evento.key === 'Enter' || evento.key === ' ') {
        evento.preventDefault();
        aoClicar(evento);
      }
    });
  }

  return card;
}

/**
 * Monta um cartão de resumo compacto (ex: "Planeado" / "Sem Função"),
 * pensado para ir em grelha de duas colunas que colapsa em ecrãs pequenos.
 *
 * @param {{titulo:string, valor:string, classeExtra?:string}} opcoes
 * @returns {HTMLDivElement}
 */
export function criarCardResumo({ titulo, valor, classeExtra = '' }) {
  const tituloEl = document.createElement('p');
  tituloEl.className = 'texto-secundario';
  tituloEl.textContent = titulo;

  const valorEl = document.createElement('p');
  valorEl.className = 'titulo-cartao';
  valorEl.textContent = valor;

  return criarCard({ conteudo: [tituloEl, valorEl], classeExtra: `card--resumo ${classeExtra}`.trim() });
}
