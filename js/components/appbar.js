/**
 * Barra superior compacta. Só existe no ecrã Início: saudação de uma
 * linha + ícone de perfil no canto superior direito, que abre
 * Configurações. Não é um cabeçalho gigante.
 */

/**
 * @param {{
 *   nome: string|null,
 *   aoAbrirPerfil: () => void,
 * }} opcoes
 * @returns {HTMLElement}
 */
export function criarAppBar({ nome, aoAbrirPerfil }) {
  const header = document.createElement('header');
  header.className = 'app-bar';

  const saudacao = document.createElement('p');
  saudacao.className = 'app-bar__saudacao';
  saudacao.textContent = montarSaudacao(nome);

  const botaoPerfil = document.createElement('button');
  botaoPerfil.type = 'button';
  botaoPerfil.className = 'app-bar__perfil';
  botaoPerfil.setAttribute('aria-label', 'Abrir configurações');
  botaoPerfil.textContent = '👤';
  botaoPerfil.addEventListener('click', aoAbrirPerfil);

  header.append(saudacao, botaoPerfil);
  return header;
}

function montarSaudacao(nome) {
  const hora = new Date().getHours();
  const periodo = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  return nome ? `${periodo}, ${nome} 👋` : `${periodo} 👋`;
}
