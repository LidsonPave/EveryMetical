/**
 * EveryMetical — service-worker.js
 *
 * Estratégia: Cache First para todos os assets estáticos da aplicação.
 * Não existe nenhuma API remota — o EveryMetical é 100% local-first, então
 * não há risco de servir dados "desatualizados" vindos de uma rede.
 *
 * Versionamento do cache: mudar CACHE_VERSION força a substituição de
 * todos os ficheiros no próximo deploy (nunca esquecer de incrementar
 * quando uma alteração de CSS/JS/HTML for lançada).
 */

const CACHE_VERSION = 'everymetical-v16';

const ARQUIVOS_ESSENCIAIS = [
  './',
  './index.html',
  './manifest.json',
  './css/variables.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/utilities.css',
  './css/responsive.css',
  './css/animations.css',
  './js/app.js',
  './js/router.js',
  './js/config/appConfig.js',
  './js/database/db.js',
  './js/database/schema.js',
  './js/utils/constants.js',
  './js/utils/crypto.js',
  './js/utils/format.js',
  './js/services/financeiroService.js',
  './js/services/envelopeService.js',
  './js/services/contaService.js',
  './js/services/dividaService.js',
  './js/services/xitiqueService.js',
  './js/services/backupService.js',
  './js/services/configuracaoService.js',
  './js/services/notificacaoService.js',
  './js/components/button.js',
  './js/components/card.js',
  './js/components/input.js',
  './js/components/bottomSheet.js',
  './js/components/navbar.js',
  './js/components/progress.js',
  './js/components/emptyState.js',
  './js/components/toast.js',
  './js/components/appbar.js',
  './js/components/modal.js',
  './js/ui/orcamento.js',
  './js/ui/contas.js',
  './js/ui/movimentacoes.js',
  './js/ui/onboarding.js',
  './js/ui/perfil.js',
  './js/ui/acoesRapidas.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(ARQUIVOS_ESSENCIAIS))
      .then(() => {
        // Não chama skipWaiting() de propósito: o novo SW fica "esperando"
        // até o utilizador fechar todas as abas/instâncias e reabrir,
        // evitando trocar ficheiros a meio de uma sessão ativa.
      })
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys().then((nomes) =>
      Promise.all(
        nomes
          .filter((nome) => nome !== CACHE_VERSION)
          .map((nomeAntigo) => caches.delete(nomeAntigo))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (evento) => {
  // Só intercetamos GET — nunca cachear/interferir em outros métodos.
  if (evento.request.method !== 'GET') return;

  evento.respondWith(
    caches.match(evento.request).then((respostaCache) => {
      if (respostaCache) return respostaCache;

      return fetch(evento.request)
        .then((respostaRede) => {
          // Guarda em cache oportunisticamente ficheiros novos não previstos
          // na lista inicial (ex: uma fonte carregada dinamicamente).
          const copia = respostaRede.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(evento.request, copia));
          return respostaRede;
        })
        .catch(() => {
          // Sem rede e sem cache: não há muito a fazer para um asset
          // desconhecido. A navegação principal (index.html) já está
          // garantida no cache pelos ARQUIVOS_ESSENCIAIS.
          return new Response('Recurso indisponível offline.', {
            status: 503,
            statusText: 'Offline',
          });
        });
    })
  );
});

/**
 * Permite à UI (app.js) pedir explicitamente que este SW assuma controlo
 * imediatamente, tipicamente após o utilizador confirmar um prompt de
 * "nova versão disponível".
 */
self.addEventListener('message', (evento) => {
  if (evento.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
