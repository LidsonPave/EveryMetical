/**
 * EveryMetical — app.js
 * Ponto de entrada. Regista o Service Worker, inicializa o router,
 * monta a barra superior/inferior e delega o conteúdo de cada rota
 * aos módulos de js/ui/*.js.
 */

import { iniciarRouter, aoMudarRota, obterRotaAtual, navegarPara, abrirModal } from './router.js';
import { ROTAS, ROTAS_BARRA_NAVEGACAO, ACOES_RAPIDAS } from './config/appConfig.js';
import {
  primeiraExecucaoConcluida,
  definirPerfilInicial,
  obterPerfil,
  pinEstaAtivo,
  verificarPin,
  biometriaEstaAtiva,
  autenticarComBiometria,
} from './services/configuracaoService.js';
import { renderOnboarding as renderNovoOnboarding } from './ui/onboarding.js';
import { renderOrcamento, abrirFormularioNovoEnvelope } from './ui/orcamento.js';
import { renderContas, abrirFormularioNovaConta } from './ui/contas.js';
import { renderMovimentacoes } from './ui/movimentacoes.js';
import { criarBarraNavegacao } from './components/navbar.js';
import { criarAppBar, criarAppBarSecundaria, criarAppBarTitulo } from './components/appbar.js';
import { criarBotao } from './components/button.js';
import { abrirBottomSheet, fecharBottomSheet } from './components/bottomSheet.js';
import { mostrarToast } from './components/toast.js';
import { abrirFormularioReceita, abrirFormularioDespesa } from './ui/acoesRapidas.js';
import { renderPerfil } from './ui/perfil.js';

const raiz = document.getElementById('app');

function registrarServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./service-worker.js')
        .then((registo) => {
          // MODO DESENVOLVIMENTO: assume controlo assim que uma nova versão
          // for encontrada, para nunca servirmos JS/CSS desatualizados.
          // Reverter este comportamento para produção.
          registo.addEventListener('updatefound', () => {
            const novoWorker = registo.installing;
            novoWorker?.addEventListener('statechange', () => {
              if (novoWorker.state === 'installed' && navigator.serviceWorker.controller) {
                novoWorker.postMessage('SKIP_WAITING');
                window.location.reload();
              }
            });
          });
        })
        .catch((erro) => {
          console.error('Falha ao registar o Service Worker:', erro);
        });
    });
  }
}

async function renderOnboardingWrapper(container) {
  renderNovoOnboarding(container, async ({ tema }) => {
    aplicarTema(tema);
    navegarPara(ROTAS.INICIO);
  });
}

async function renderRotaSimples(container, texto) {
  const titulo = document.createElement('h1');
  titulo.className = 'titulo-ecra';
  titulo.textContent = texto;

  const aviso = document.createElement('p');
  aviso.className = 'texto-secundario';
  aviso.textContent = 'Ecrã ainda por construir.';

  container.replaceChildren(titulo, aviso);
}

const RENDERIZADORES = {
  [ROTAS.ONBOARDING]: renderOnboardingWrapper,
  [ROTAS.INICIO]: renderOrcamento,
  [ROTAS.CONTAS]: renderContas,
  [ROTAS.MOVIMENTACOES]: renderMovimentacoes,
  [ROTAS.XITIQUE]: (c) => renderRotaSimples(c, 'Xitique'),
  [ROTAS.DIVIDAS]: (c) => renderRotaSimples(c, 'Dívidas'),
  [ROTAS.CONFIGURACOES]: renderPerfil,
};

function abrirAcaoRapida() {
  abrirModal(ACOES_RAPIDAS.NOVA_RECEITA); // estado de router; qualquer uma das 3 serve de placeholder

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'O que queres fazer?';

  const botaoReceita = criarBotao({
    texto: '💰 Nova Receita',
    larguraTotal: true,
    aoClicar: () => {
      abrirFormularioReceita(renderizar);
    },
  });

  const botaoDespesa = criarBotao({
    texto: '💸 Nova Despesa',
    tipo: 'secundario',
    larguraTotal: true,
    aoClicar: () => {
      abrirFormularioDespesa(renderizar);
    },
  });

  abrirBottomSheet([titulo, botaoReceita, botaoDespesa], { compacto: true });
}

async function renderizar() {
  const rota = obterRotaAtual();

  if (rota === ROTAS.ONBOARDING) {
    const conteudoOnboarding = document.createElement('main');
    conteudoOnboarding.className = 'tela onboarding-tela';
    raiz.replaceChildren(conteudoOnboarding);
    await renderOnboardingWrapper(conteudoOnboarding);
    return;
  }

  const TITULOS_ROTA_SECUNDARIA = {
    [ROTAS.XITIQUE]: 'Xitique',
    [ROTAS.DIVIDAS]: 'Dívidas',
  };

  const conteudo = document.createElement('main');
  conteudo.className = 'tela';

  let appBar;
  if (rota === ROTAS.INICIO) {
    const perfil = await obterPerfil();
    appBar = criarAppBar({
      nome: perfil?.nome ?? null,
      acaoExtra: { texto: '+', rotulo: 'Novo envelope', aoClicar: () => abrirFormularioNovoEnvelope(conteudo) },
    });
  } else if (rota === ROTAS.CONTAS) {
    appBar = criarAppBarTitulo({
      titulo: 'Contas',
      acaoExtra: { texto: '+', rotulo: 'Nova conta', aoClicar: () => abrirFormularioNovaConta(conteudo) },
    });
  } else if (rota === ROTAS.MOVIMENTACOES) {
    appBar = criarAppBarTitulo({ titulo: 'Histórico' });
  } else if (rota === ROTAS.CONFIGURACOES) {
    appBar = criarAppBarTitulo({ titulo: 'Perfil' });
  } else {
    appBar = criarAppBarSecundaria({
      titulo: TITULOS_ROTA_SECUNDARIA[rota] ?? '',
      aoVoltar: () => navegarPara(ROTAS.INICIO),
    });
  }

  const renderizador = RENDERIZADORES[rota] ?? ((c) => renderRotaSimples(c, 'Rota desconhecida'));
  await renderizador(conteudo);

  const barraNavegacao = criarBarraNavegacao({
    rotas: ROTAS_BARRA_NAVEGACAO,
    rotaAtiva: rota,
    aoNavegar: navegarPara,
    aoAbrirAcaoRapida: abrirAcaoRapida,
  });

  raiz.replaceChildren(appBar, conteudo, barraNavegacao);
}

function aplicarTema(tema) {
  document.body.dataset.tema = tema === 'escuro' ? 'escuro' : 'claro';
}

function renderEcraBloqueio(aoDesbloquear, comBiometria) {
  const wrapper = document.createElement('div');
  wrapper.className = 'bloqueio-tela';

  const emoji = document.createElement('p');
  emoji.className = 'bloqueio-tela__emoji';
  emoji.textContent = '🔒';

  const titulo = document.createElement('h1');
  titulo.className = 'bloqueio-tela__titulo';
  titulo.textContent = 'EveryMetical Bloqueado';

  const subtitulo = document.createElement('p');
  subtitulo.className = 'bloqueio-tela__subtitulo';
  subtitulo.textContent = comBiometria ? 'A aguardar autenticação…' : 'Introduz o teu PIN para continuar';

  const areaFormularioPin = document.createElement('div');
  areaFormularioPin.className = 'bloqueio-tela__form-pin';
  areaFormularioPin.hidden = comBiometria;

  const input = document.createElement('input');
  input.type = 'password';
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.className = 'bloqueio-tela__input';
  input.maxLength = 8;

  const erro = document.createElement('p');
  erro.className = 'bloqueio-tela__erro cor-negativo';
  erro.textContent = 'PIN incorreto. Tenta novamente.';

  const botaoDesbloquear = criarBotao({
    texto: 'Desbloquear',
    larguraTotal: true,
    aoClicar: async () => {
      const correto = await verificarPin(input.value);
      if (correto) {
        aoDesbloquear();
      } else {
        erro.classList.add('bloqueio-tela__erro--visivel');
        wrapper.classList.add('bloqueio-tela--tremer');
        input.value = '';
        input.focus();
        setTimeout(() => wrapper.classList.remove('bloqueio-tela--tremer'), 400);
      }
    },
  });

  input.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') botaoDesbloquear.click();
  });

  areaFormularioPin.append(input, erro, botaoDesbloquear);

  const linkUsarPin = document.createElement('button');
  linkUsarPin.type = 'button';
  linkUsarPin.className = 'bloqueio-tela__link-pin';
  linkUsarPin.textContent = 'Usar PIN';
  linkUsarPin.hidden = !comBiometria;
  linkUsarPin.addEventListener('click', () => {
    areaFormularioPin.hidden = false;
    linkUsarPin.hidden = true;
    subtitulo.textContent = 'Introduz o teu PIN para continuar';
    input.focus();
  });

  wrapper.append(emoji, titulo, subtitulo, areaFormularioPin, linkUsarPin);
  raiz.replaceChildren(wrapper);

  if (comBiometria) {
    autenticarComBiometria().then((ok) => {
      if (ok) aoDesbloquear();
      // Se falhar/for cancelada, o "Usar PIN" já está visível para o
      // utilizador escolher o caminho alternativo — nunca fica preso.
    });
  } else {
    input.focus();
  }
}

async function iniciar() {
  registrarServiceWorker();

  const onboardingConcluido = await primeiraExecucaoConcluida();
  iniciarRouter();

  if (!onboardingConcluido) {
    navegarPara(ROTAS.ONBOARDING);
    aoMudarRota(renderizar);
    await renderizar();
    return;
  }

  const perfil = await obterPerfil();
  aplicarTema(perfil?.tema);

  const pinAtivo = await pinEstaAtivo();
  if (pinAtivo) {
    const comBiometria = await biometriaEstaAtiva();
    await new Promise((resolve) => renderEcraBloqueio(resolve, comBiometria));
  }

  aoMudarRota(renderizar);
  await renderizar();
}

iniciar().catch((erro) => {
  console.error('Falha ao iniciar o EveryMetical:', erro);
  raiz.innerHTML = `<p class="cor-negativo">Erro ao iniciar a aplicação. Verifica a consola.</p>`;
});
