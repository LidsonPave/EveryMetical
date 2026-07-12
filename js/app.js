/**
 * EveryMetical — app.js
 *
 * Ponto de entrada. Regista o Service Worker, inicializa o router e faz
 * um render mínimo por rota — só para provar que router + services +
 * IndexedDB comunicam corretamente. Os ecrãs completos (Doc 5) substituem
 * este render na próxima fase.
 */

import { iniciarRouter, aoMudarRota, obterRotaAtual, navegarPara } from './router.js';
import { ROTAS, ROTAS_BARRA_NAVEGACAO, APP_NOME } from './config/appConfig.js';
import { primeiraExecucaoConcluida, definirPerfilInicial } from './services/configuracaoService.js';
import { calcularSaldoTotal, obterDinheiroSemFuncao } from './services/financeiroService.js';
import { listarEnvelopes } from './services/envelopeService.js';
import { obterTodos } from './database/db.js';
import { STORES } from './database/schema.js';

const raiz = document.getElementById('app');

function registrarServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./service-worker.js')
        .then((registo) => {
          // MODO DESENVOLVIMENTO: assume controlo assim que uma nova versão
          // for encontrada, para nunca servirmos JS/CSS desatualizados
          // enquanto trabalhamos. Reverter este comportamento para produção.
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

async function renderInicio() {
  const saldoTotal = await calcularSaldoTotal();
  const semFuncao = await obterDinheiroSemFuncao();
  const envelopes = await listarEnvelopes();
  const planeado = envelopes.reduce((soma, e) => soma + e.saldo, 0);

  return `
    <div class="tela">
      <h1 class="titulo-ecra">${APP_NOME}</h1>
      <p class="valor-principal">${saldoTotal} MT</p>
      <p class="texto-secundario">Planeado: ${planeado} MT · Sem função: ${semFuncao} MT</p>
      <p class="texto-secundario">${envelopes.length} envelope(s) criado(s)</p>
    </div>
  `;
}

async function renderEnvelopes() {
  const envelopes = await listarEnvelopes();
  const itens = envelopes
    .map((e) => `<li>${e.emoji} ${e.nome} — ${e.saldo} MT (${e.estado})</li>`)
    .join('');
  return `
    <div class="tela">
      <h1 class="titulo-ecra">Envelopes</h1>
      <ul>${itens || '<li class="texto-secundario">Nenhum envelope ainda.</li>'}</ul>
    </div>
  `;
}

async function renderMovimentacoes() {
  const movimentacoes = await obterTodos(STORES.MOVIMENTACOES);
  const itens = movimentacoes
    .slice()
    .sort((a, b) => new Date(b.data) - new Date(a.data))
    .map((m) => `<li>${m.tipo} — ${m.valor} MT — ${m.data}</li>`)
    .join('');
  return `
    <div class="tela">
      <h1 class="titulo-ecra">Movimentações</h1>
      <ul>${itens || '<li class="texto-secundario">Nenhuma movimentação ainda.</li>'}</ul>
    </div>
  `;
}

async function renderRotaSimples(titulo) {
  return `
    <div class="tela">
      <h1 class="titulo-ecra">${titulo}</h1>
      <p class="texto-secundario">Ecrã ainda por construir.</p>
    </div>
  `;
}

async function renderOnboarding() {
  return `
    <div class="tela">
      <h1 class="titulo-ecra">Bem-vindo ao ${APP_NOME}</h1>
      <p class="texto-secundario">
        Os envelopes ajudam-te a decidir o destino do teu dinheiro antes de o gastares.
      </p>
      <form id="form-onboarding">
        <label>
          Nome (opcional)
          <input type="text" name="nome" placeholder="O teu nome" />
        </label>
        <fieldset>
          <legend>Tema</legend>
          <label><input type="radio" name="tema" value="claro" checked /> Claro</label>
          <label><input type="radio" name="tema" value="escuro" /> Escuro</label>
        </fieldset>
        <button type="submit">Começar</button>
      </form>
    </div>
  `;
}

const RENDERIZADORES = {
  [ROTAS.ONBOARDING]: renderOnboarding,
  [ROTAS.INICIO]: renderInicio,
  [ROTAS.ENVELOPES]: renderEnvelopes,
  [ROTAS.MOVIMENTACOES]: renderMovimentacoes,
  [ROTAS.XITIQUE]: () => renderRotaSimples('Xitique'),
  [ROTAS.DIVIDAS]: () => renderRotaSimples('Dívidas'),
  [ROTAS.CONFIGURACOES]: () => renderRotaSimples('Configurações'),
};

function renderBarraNavegacao() {
  if (obterRotaAtual() === ROTAS.ONBOARDING) return '';

  const botoes = ROTAS_BARRA_NAVEGACAO.map((rota) => {
    const ativo = rota === obterRotaAtual() ? 'ativo' : '';
    return `<button data-rota="${rota}" class="${ativo}">${rota}</button>`;
  }).join('');

  return `
    <nav class="barra-navegacao">
      ${botoes}
      <button data-acao-rapida="abrir">+</button>
    </nav>
  `;
}

async function renderizar() {
  const rota = obterRotaAtual();
  const renderizador = RENDERIZADORES[rota] ?? (() => renderRotaSimples('Rota desconhecida'));
  const conteudo = await renderizador();

  raiz.innerHTML = `
    <main class="conteudo-principal">${conteudo}</main>
    ${renderBarraNavegacao()}
  `;

  raiz.querySelectorAll('[data-rota]').forEach((botao) => {
    botao.addEventListener('click', () => navegarPara(botao.dataset.rota));
  });

  const formOnboarding = raiz.querySelector('#form-onboarding');
  if (formOnboarding) {
    formOnboarding.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const dadosForm = new FormData(formOnboarding);
      await definirPerfilInicial({
        nome: dadosForm.get('nome'),
        tema: dadosForm.get('tema'),
      });
      navegarPara(ROTAS.INICIO);
    });
  }
}

async function iniciar() {
  registrarServiceWorker();

  const onboardingConcluido = await primeiraExecucaoConcluida();
  if (!onboardingConcluido) {
    navegarPara(ROTAS.ONBOARDING);
  }

  iniciarRouter();
  aoMudarRota(renderizar);
  await renderizar();
}

iniciar().catch((erro) => {
  console.error('Falha ao iniciar o EveryMetical:', erro);
  raiz.innerHTML = `<p class="cor-negativo">Erro ao iniciar a aplicação. Verifica a consola.</p>`;
});
