/**
 * Barra superior compacta. Só existe no ecrã Início: saudação de uma
 * linha + ícone de perfil no canto superior direito, que abre
 * Configurações. Não é um cabeçalho gigante.
 */

/**
 * @param {{
 *   nome: string|null,
 *   aoAbrirPerfil: () => void,
 *   acaoExtra?: {texto: string, aoClicar: () => void, rotulo: string},
 * }} opcoes
 * @returns {HTMLElement}
 */
export function criarAppBar({ nome, aoAbrirPerfil = null, acaoExtra = null }) {
  const header = document.createElement('header');
  header.className = 'app-bar';

  const saudacao = document.createElement('p');
  saudacao.className = 'app-bar__saudacao';
  saudacao.textContent = montarSaudacao(nome);

  const ladoDireito = document.createElement('div');
  ladoDireito.className = 'app-bar__lado-direito';

  if (acaoExtra) {
    const botaoAcao = document.createElement('button');
    botaoAcao.type = 'button';
    botaoAcao.className = 'app-bar__acao';
    botaoAcao.setAttribute('aria-label', acaoExtra.rotulo);
    botaoAcao.title = acaoExtra.rotulo;
    botaoAcao.textContent = acaoExtra.texto;
    botaoAcao.addEventListener('click', acaoExtra.aoClicar);
    ladoDireito.append(botaoAcao);
  }

  // O avatar/perfil só aparece se aoAbrirPerfil for fornecido — evita
  // duplicar o acesso quando "Perfil" já tem lugar próprio na barra
  // de navegação (ver criarBarraNavegacao).
  if (aoAbrirPerfil) {
    const botaoPerfil = document.createElement('button');
    botaoPerfil.type = 'button';
    botaoPerfil.className = 'app-bar__perfil';
    botaoPerfil.setAttribute('aria-label', 'Abrir configurações');
    botaoPerfil.textContent = '👤';
    botaoPerfil.addEventListener('click', aoAbrirPerfil);
    ladoDireito.append(botaoPerfil);
  }

  header.append(saudacao, ladoDireito);
  return header;
}

/**
 * AppBar para ecrãs secundários (Xitique, Dívidas, Configurações, Envelopes)
 * que não fazem parte da barra de navegação inferior. Mostra uma seta de
 * voltar à esquerda e, opcionalmente, uma ação discreta à direita
 * (ex: "+" para adicionar um novo item, em vez de um botão grande no corpo).
 *
 * @param {{titulo: string, aoVoltar: () => void, acaoDireita?: {texto: string, aoClicar: () => void, rotulo: string}}} opcoes
 * @returns {HTMLElement}
 */
export function criarAppBarSecundaria({ titulo, aoVoltar, acaoDireita = null }) {
  const header = document.createElement('header');
  header.className = 'app-bar';

  const botaoVoltar = document.createElement('button');
  botaoVoltar.type = 'button';
  botaoVoltar.className = 'app-bar__voltar';
  botaoVoltar.setAttribute('aria-label', 'Voltar');
  botaoVoltar.textContent = '←';
  botaoVoltar.addEventListener('click', aoVoltar);

  const tituloEl = document.createElement('p');
  tituloEl.className = 'app-bar__saudacao';
  tituloEl.textContent = titulo;

  header.append(botaoVoltar, tituloEl);

  if (acaoDireita) {
    const botaoAcao = document.createElement('button');
    botaoAcao.type = 'button';
    botaoAcao.className = 'app-bar__acao';
    botaoAcao.setAttribute('aria-label', acaoDireita.rotulo);
    botaoAcao.textContent = acaoDireita.texto;
    botaoAcao.addEventListener('click', acaoDireita.aoClicar);
    header.append(botaoAcao);
  }

  return header;
}

function montarSaudacao(nome) {
  const hora = new Date().getHours();
  const periodo = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  return nome ? `${periodo}, ${nome} 👋` : `${periodo} 👋`;
}

/**
 * AppBar minimalista para separadores principais que não precisam de
 * saudacao/avatar (Contas, Historico, Perfil) nem de seta de voltar
 * (nao sao ecras secundarios, sao abas da barra de navegacao).
 *
 * @param {{titulo: string, acaoExtra?: {texto: string, aoClicar: () => void, rotulo: string}}} opcoes
 * @returns {HTMLElement}
 */
export function criarAppBarTitulo({ titulo, acaoExtra = null }) {
  const header = document.createElement('header');
  header.className = 'app-bar';

  const tituloEl = document.createElement('p');
  tituloEl.className = 'app-bar__saudacao';
  tituloEl.textContent = titulo;

  header.append(tituloEl);

  if (acaoExtra) {
    const botaoAcao = document.createElement('button');
    botaoAcao.type = 'button';
    botaoAcao.className = 'app-bar__acao';
    botaoAcao.setAttribute('aria-label', acaoExtra.rotulo);
    botaoAcao.title = acaoExtra.rotulo;
    botaoAcao.textContent = acaoExtra.texto;
    botaoAcao.addEventListener('click', acaoExtra.aoClicar);
    header.append(botaoAcao);
  }

  return header;
}
