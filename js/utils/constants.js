/**
 * EveryMetical — constants.js
 *
 * Valores centrais usados por vários services e pela UI.
 * Nenhum ficheiro deve repetir estes valores "à mão" (magic numbers/strings).
 * Se um valor mudar, muda aqui e só aqui.
 */

// Doc 7, Secção 2: moeda fixa na V1.0, sem escolha do utilizador.
export const MOEDA = 'MT';

// Doc 4 Regra 13 / Doc 6: precisão dos cálculos financeiros.
// Trabalhamos sempre em números inteiros (cêntimos) internamente para evitar
// erros de ponto flutuante (ex: 0.1 + 0.2 !== 0.3 em JS).
export const CASAS_DECIMAIS_ARMAZENAMENTO = 2;

// Tipos de movimentação (store: movimentacoes).
export const TIPO_MOVIMENTACAO = Object.freeze({
  RECEITA: 'receita',
  DESPESA: 'despesa',
  TRANSFERENCIA: 'transferencia',           // entre Envelopes (inclui Planear: Sem Funcao -> Envelope)
  TRANSFERENCIA_CONTA: 'transferencia_conta', // entre Contas reais (ex: levantar do M-Pesa para a Carteira)
});

// Doc 7 Secção 14: as 4 frequências suportadas pelo Xitique.
export const FREQUENCIA_XITIQUE = Object.freeze({
  DIARIO: 'diario',
  SEMANAL: 'semanal',
  QUINZENAL: 'quinzenal',
  MENSAL: 'mensal',
});

// Doc 7 Secção 14: estado de uma quota/evento do Xitique.
export const ESTADO_XITIQUE_EVENTO = Object.freeze({
  PENDENTE: 'pendente',
  PAGO: 'pago',
});

export const TIPO_EVENTO_XITIQUE = Object.freeze({
  QUOTA: 'quota',
  RECEBIMENTO: 'recebimento',
});

// Doc 7 Secção 15: tipos de dívida.
export const TIPO_DIVIDA = Object.freeze({
  DEVO: 'devo',
  DEVEM_ME: 'devem_me',
});

export const ESTADO_DIVIDA = Object.freeze({
  ABERTA: 'aberta',
  PAGA: 'paga',
});

// Doc 4 movimentações: de onde veio a operação (para rastreio/auditoria).
export const ORIGEM_MODULO = Object.freeze({
  MANUAL: 'manual',
  XITIQUE: 'xitique',
  DIVIDA: 'divida',
});

// Doc 5, Secção 13 — Estados do Envelope.
export const ESTADO_ENVELOPE = Object.freeze({
  NORMAL: 'normal',
  ALERTA: 'alerta',
  NEGATIVO: 'negativo',
});

// Doc 5: limiar exato de 20% do valor planeado/meta que ativa o estado de Alerta.
export const LIMIAR_ALERTA_ENVELOPE = 0.2;

// Doc 5: breakpoint mínimo suportado pela interface.
export const LARGURA_MINIMA_SUPORTADA_PX = 320;
