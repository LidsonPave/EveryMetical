/**
 * EveryMetical — app.js
 * Ponto de entrada. Regista o Service Worker, inicializa o router,
 * monta a barra superior/inferior e delega o conteúdo de cada rota
 * aos módulos de js/ui/*.js.
 */

import { iniciarRouter, aoMudarRota, obterRotaAtual, navegarPara, abrirModal } from './router.js';
import { ROTAS, ROTAS_BARRA_NAVEGACAO, APP_NOME, ACOES_RAPIDAS } from './config/appConfig.js';
import {
  primeiraExecucaoConcluida,
  definirPerfilInicial,
  obterPerfil,
} from './services/configuracaoService.js';
import { renderEnvelopes, abrirFormularioNovoEnvelope } from './ui/envelopes.js';
import { renderInicio } from './ui/dashboard.js';
import { criarBarraNavegacao } from './components/navbar.js';
import { criarAppBar, criarAppBarSecundaria } from './components/appbar.js';
import { criarCampoTexto, criarGrupoOpcoes } from './components/input.js';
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

async function renderOnboarding(container) {
  const titulo = document.createElement('h1');
  titulo.className = 'titulo-ecra';
  titulo.textContent = `Bem-vindo ao ${APP_NOME}`;

  const descricao = document.createElement('p');
  descricao.className = 'texto-secundario';
  descricao.textContent = 'Os envelopes ajudam-te a decidir o destino do teu dinheiro antes de o gastares.';

  const campoNome = criarCampoTexto({ nome: 'nome', rotulo: 'Nome', opcional: true });
  const grupoTema = criarGrupoOpcoes({
    nome: 'tema',
    rotulo: 'Tema',
    opcoes: [
      { valor: 'claro', texto: 'Claro' },
      { valor: 'escuro', texto: 'Escuro' },
    ],
    valorSelecionado: 'claro',
  });

  const botaoComecar = criarBotao({
    texto: 'Começar',
    larguraTotal: true,
    aoClicar: async () => {
      await definirPerfilInicial({
        nome: campoNome.input.value,
        tema: grupoTema.obterValor(),
      });
      navegarPara(ROTAS.INICIO);
    },
  });

  container.replaceChildren(titulo, descricao, campoNome.elemento, grupoTema.elemento, botaoComecar);
}

async function renderMovimentacoes(container) {
  const titulo = document.createElement('h1');
  titulo.className = 'titulo-ecra';
  titulo.textContent = 'Movimentações';

  const aviso = document.createElement('p');
  aviso.className = 'texto-secundario';
  aviso.textContent = 'Ecrã completo ainda por construir.';

  container.replaceChildren(titulo, aviso);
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
  [ROTAS.ONBOARDING]: renderOnboarding,
  [ROTAS.INICIO]: renderInicio,
  [ROTAS.ENVELOPES]: renderEnvelopes,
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
    await renderOnboarding(conteudoOnboarding);
    return;
  }

  const ehRotaPrincipal = ROTAS_BARRA_NAVEGACAO.includes(rota);

  const TITULOS_ROTA_SECUNDARIA = {
    [ROTAS.XITIQUE]: 'Xitique',
    [ROTAS.DIVIDAS]: 'Dívidas',
    [ROTAS.CONFIGURACOES]: 'Configurações',
  };

  let appBar;
  if (ehRotaPrincipal) {
    const perfil = await obterPerfil();
    const acaoExtra =
      rota === ROTAS.ENVELOPES
        ? { texto: '+', rotulo: 'Novo envelope', aoClicar: () => abrirFormularioNovoEnvelope(conteudo) }
        : null;
    appBar = criarAppBar({
      nome: perfil?.nome ?? null,
      aoAbrirPerfil: () => navegarPara(ROTAS.CONFIGURACOES),
      acaoExtra,
    });
  } else {
    appBar = criarAppBarSecundaria({
      titulo: TITULOS_ROTA_SECUNDARIA[rota] ?? '',
      aoVoltar: () => navegarPara(ROTAS.INICIO),
    });
  }

  const conteudo = document.createElement('main');
  conteudo.className = 'tela';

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

async function iniciar() {
  registrarServiceWorker();

  const onboardingConcluido = await primeiraExecucaoConcluida();
  iniciarRouter();

  if (!onboardingConcluido) {
    navegarPara(ROTAS.ONBOARDING);
  }

  aoMudarRota(renderizar);
  await renderizar();
}

iniciar().catch((erro) => {
  console.error('Falha ao iniciar o EveryMetical:', erro);
  raiz.innerHTML = `<p class="cor-negativo">Erro ao iniciar a aplicação. Verifica a consola.</p>`;
});
