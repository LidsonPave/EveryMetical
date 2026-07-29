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
  [ROTAS.CONFIGURACOES]: (c) => renderRotaSimples(c, 'Configurações'),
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
    conteudoOnboarding.className = 'tela';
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

async function iniciar() {
  registrarServiceWorker();

  const onboardingConcluido = await primeiraExecucaoConcluida();
  iniciarRouter();

  if (!onboardingConcluido) {
    navegarPara(ROTAS.ONBOARDING);
  } else {
    const perfil = await obterPerfil();
    aplicarTema(perfil?.tema);
  }

  aoMudarRota(renderizar);
  await renderizar();
}

iniciar().catch((erro) => {
  console.error('Falha ao iniciar o EveryMetical:', erro);
  raiz.innerHTML = `<p class="cor-negativo">Erro ao iniciar a aplicação. Verifica a consola.</p>`;
});
