/**
 * EveryMetical — appConfig.js
 * Metadados da aplicação e mapa central de rotas.
 * O router.js consome ROTAS — nenhum outro ficheiro deve declarar nomes
 * de rota "à mão" como strings soltas.
 */

export const APP_NOME = 'EveryMetical';
export const APP_VERSAO = '1.0.0';

/**
 * Rotas de primeira classe (aparecem na barra de navegação inferior ou
 * são o ecrã inicial). O botão "+" NÃO é uma rota — é um estado de modal
 * separado, tratado por router.js via `activeModal`.
 */
export const ROTAS = Object.freeze({
  INICIO: 'inicio',
  ENVELOPES: 'envelopes',
  CONTAS: 'contas',
  MOVIMENTACOES: 'movimentacoes',
  XITIQUE: 'xitique',
  DIVIDAS: 'dividas',
  CONFIGURACOES: 'configuracoes',
  ONBOARDING: 'onboarding',
});

/** Rota mostrada por defeito após o onboarding. */
export const ROTA_INICIAL = ROTAS.INICIO;

/**
 * Rotas que aparecem na barra de navegação inferior, na ordem visual
 * correta (Doc 3: Início, Envelopes, [+], Movimentações).
 */
export const ROTAS_BARRA_NAVEGACAO = Object.freeze([
  ROTAS.INICIO,
  ROTAS.CONTAS,
  ROTAS.MOVIMENTACOES,
  ROTAS.CONFIGURACOES,
]);

/**
 * Ações do Bottom Sheet acionado pelo botão "+" (Doc 3).
 * Não são rotas — são valores possíveis de `activeModal`.
 */
export const ACOES_RAPIDAS = Object.freeze({
  NOVA_RECEITA: 'nova_receita',
  NOVA_DESPESA: 'nova_despesa',
  TRANSFERIR: 'transferir',
});
