/**
 * EveryMetical — financeiroService.js
 *
 * O MOTOR FINANCEIRO CENTRAL. Única porta de entrada para qualquer mutação
 * de saldo no sistema (Doc 6 — Regra da Fundação: "a interface não altera
 * saldos diretamente").
 *
 * Todas as demais services (xitiqueService, dividaService) DEVEM delegar
 * as suas mutações financeiras a este ficheiro, nunca escrever saldo
 * diretamente no envelope ou no estado_global.
 *
 * Invariante permanente (Doc 4 — Regra 13):
 *   Saldo Total = Σ(saldo de todos os Envelopes) + Dinheiro Sem Função
 */

import { executarTransacao, obter, obterTodos } from '../database/db.js';
import { STORES } from '../database/schema.js';
import { TIPO_MOVIMENTACAO, ORIGEM_MODULO } from '../utils/constants.js';

const { ENVELOPES, MOVIMENTACOES, ESTADO_GLOBAL } = STORES;
const ID_ESTADO_GLOBAL = 'global';

// ── utilitários internos ───────────────────────────────────────────────

function gerarId() {
  return crypto.randomUUID();
}

function agoraISO() {
  return new Date().toISOString();
}

/**
 * Arredonda a 2 casas decimais para evitar drift de vírgula flutuante
 * em somas/subtrações repetidas de valores monetários.
 */
function arredondar(valor) {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function erroValidacao(mensagem) {
  const erro = new Error(mensagem);
  erro.tipo = 'ERRO_VALIDACAO_NEGOCIO';
  return erro;
}

function erroIntegridade(mensagem) {
  const erro = new Error(mensagem);
  erro.tipo = 'ERRO_INTEGRIDADE_ESTRUTURAL';
  return erro;
}

// ── acesso ao estado_global (Dinheiro Sem Função) ──────────────────────

async function obterEstadoGlobal(getStore) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(ESTADO_GLOBAL).get(ID_ESTADO_GLOBAL);
    pedido.onsuccess = () => resolve(pedido.result ?? { id: ID_ESTADO_GLOBAL, saldoSemFuncao: 0 });
    pedido.onerror = () => reject(pedido.error);
  });
}

function salvarEstadoGlobal(getStore, estado) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(ESTADO_GLOBAL).put(estado);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function obterEnvelope(getStore, envelopeId) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(ENVELOPES).get(envelopeId);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function salvarEnvelope(getStore, envelope) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(ENVELOPES).put(envelope);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function salvarMovimentacao(getStore, movimentacao) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(MOVIMENTACOES).put(movimentacao);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function obterMovimentacao(getStore, id) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(MOVIMENTACOES).get(id);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function eliminarMovimentacaoDoStore(getStore, id) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(MOVIMENTACOES).delete(id);
    pedido.onsuccess = () => resolve();
    pedido.onerror = () => reject(pedido.error);
  });
}

// ── aplicação/reversão de efeitos (núcleo da Secção 13, Doc 7) ─────────

/**
 * Aplica o efeito de uma movimentação sobre os saldos.
 * `direcao` = +1 para aplicar normalmente, -1 para reverter (desfazer).
 *
 * Regras aplicadas aqui (Doc 4):
 * - Regra 1/9: receita aumenta Sem Função.
 * - Regra 5/6/10: despesa reduz o envelope e pode ficar negativo (permitido).
 * - Regra 4: transferência não altera o total, só move entre "baldes"
 *   (envelopeOrigemId === null representa o balde Dinheiro Sem Função).
 */
async function aplicarEfeito(getStore, movimentacao, direcao) {
  const valor = arredondar(movimentacao.valor) * direcao;

  if (movimentacao.tipo === TIPO_MOVIMENTACAO.RECEITA) {
    const estado = await obterEstadoGlobal(getStore);
    estado.saldoSemFuncao = arredondar(estado.saldoSemFuncao + valor);
    estado.atualizadoEm = agoraISO();
    await salvarEstadoGlobal(getStore, estado);
    return;
  }

  if (movimentacao.tipo === TIPO_MOVIMENTACAO.DESPESA) {
    const envelope = await obterEnvelope(getStore, movimentacao.envelopeId);
    if (!envelope) {
      throw erroIntegridade(
        `Envelope ${movimentacao.envelopeId} referenciado pela movimentação ${movimentacao.id} não existe.`
      );
    }
    envelope.saldo = arredondar(envelope.saldo - valor);
    envelope.atualizadoEm = agoraISO();
    await salvarEnvelope(getStore, envelope);
    return;
  }

  if (movimentacao.tipo === TIPO_MOVIMENTACAO.TRANSFERENCIA) {
    // Origem: null representa o balde "Dinheiro Sem Função".
    if (movimentacao.envelopeOrigemId === null) {
      const estado = await obterEstadoGlobal(getStore);
      estado.saldoSemFuncao = arredondar(estado.saldoSemFuncao - valor);
      estado.atualizadoEm = agoraISO();
      await salvarEstadoGlobal(getStore, estado);
    } else {
      const origem = await obterEnvelope(getStore, movimentacao.envelopeOrigemId);
      if (!origem) {
        throw erroIntegridade(
          `Envelope de origem ${movimentacao.envelopeOrigemId} não existe (movimentação ${movimentacao.id}).`
        );
      }
      origem.saldo = arredondar(origem.saldo - valor);
      origem.atualizadoEm = agoraISO();
      await salvarEnvelope(getStore, origem);
    }

    const destino = await obterEnvelope(getStore, movimentacao.envelopeDestinoId);
    if (!destino) {
      throw erroIntegridade(
        `Envelope de destino ${movimentacao.envelopeDestinoId} não existe (movimentação ${movimentacao.id}).`
      );
    }
    destino.saldo = arredondar(destino.saldo + valor);
    destino.atualizadoEm = agoraISO();
    await salvarEnvelope(getStore, destino);
    return;
  }

  throw erroIntegridade(`Tipo de movimentação desconhecido: ${movimentacao.tipo}`);
}

const STORES_ENVOLVIDOS = [ENVELOPES, MOVIMENTACOES, ESTADO_GLOBAL];

// ── API pública ─────────────────────────────────────────────────────────

/**
 * Registar uma Receita (Doc 4 Regra 1/9; Doc 7 Secção 7).
 * Aumenta sempre o Dinheiro Sem Função, nunca um envelope diretamente.
 *
 * @param {{valor:number, origemDescricao?:string, data:string, observacao?:string,
 *          origemModulo?:string, referenciaId?:string}} dados
 */
export async function processarMovimentacaoInterna(getStore, dados) {
  if (!(dados.valor > 0)) throw erroValidacao('O valor da movimentação deve ser positivo.');

  const movimentacao = {
    id: gerarId(),
    tipo: dados.tipo,
    valor: arredondar(dados.valor),
    data: dados.data,
    observacao: dados.observacao ?? null,
    origemDescricao: dados.origemDescricao ?? null,
    envelopeId: dados.envelopeId ?? null,
    envelopeOrigemId: dados.envelopeOrigemId ?? null,
    envelopeDestinoId: dados.envelopeDestinoId ?? null,
    origemModulo: dados.origemModulo ?? ORIGEM_MODULO.MANUAL,
    referenciaId: dados.referenciaId ?? null,
    criadoEm: agoraISO(),
    atualizadoEm: agoraISO(),
  };
  await aplicarEfeito(getStore, movimentacao, 1);
  await salvarMovimentacao(getStore, movimentacao);
  return movimentacao;
}

export async function registrarReceita(dados) {
  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', ({ getStore }) =>
    processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.RECEITA,
      valor: dados.valor,
      data: dados.data,
      observacao: dados.observacao,
      origemDescricao: dados.origemDescricao,
      origemModulo: dados.origemModulo,
      referenciaId: dados.referenciaId,
    })
  );
}

/**
 * Registar uma Despesa (Doc 4 Regra 5/6; Doc 7 Secção 10).
 * Permite envelope ficar negativo — nunca bloqueia (Regra 6).
 *
 * @param {{valor:number, envelopeId:string, data:string, observacao?:string,
 *          origemModulo?:string, referenciaId?:string}} dados
 */
export async function registrarDespesa(dados) {
  if (!dados.envelopeId) throw erroValidacao('A despesa precisa de um envelope associado.');

  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const envelope = await obterEnvelope(getStore, dados.envelopeId);
    if (!envelope) throw erroValidacao(`Envelope ${dados.envelopeId} não encontrado.`);

    // Nota: envelope pode ficar negativo aqui — comportamento esperado.
    return processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.DESPESA,
      valor: dados.valor,
      data: dados.data,
      observacao: dados.observacao,
      envelopeId: dados.envelopeId,
      origemModulo: dados.origemModulo,
      referenciaId: dados.referenciaId,
    });
  });
}

/**
 * Transferir dinheiro entre dois "baldes" (Doc 4 Regra 4; Doc 7 Secção 11).
 * `envelopeOrigemId === null` representa o Dinheiro Sem Função — é assim
 * que o Planeamento (Doc 7 Secção 9) é implementado por baixo dos panos.
 *
 * @param {{envelopeOrigemId:string|null, envelopeDestinoId:string, valor:number,
 *          data:string, observacao?:string}} dados
 */
export async function transferirEntreEnvelopes(dados) {
  if (!dados.envelopeDestinoId) throw erroValidacao('É necessário um envelope de destino.');
  if (dados.envelopeOrigemId === dados.envelopeDestinoId) {
    throw erroValidacao('Origem e destino não podem ser o mesmo envelope.');
  }

  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    if (dados.envelopeOrigemId !== null) {
      const origem = await obterEnvelope(getStore, dados.envelopeOrigemId);
      if (!origem) throw erroValidacao(`Envelope de origem ${dados.envelopeOrigemId} não encontrado.`);
    }
    const destino = await obterEnvelope(getStore, dados.envelopeDestinoId);
    if (!destino) throw erroValidacao(`Envelope de destino ${dados.envelopeDestinoId} não encontrado.`);

    return processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.TRANSFERENCIA,
      valor: dados.valor,
      data: dados.data,
      observacao: dados.observacao,
      envelopeOrigemId: dados.envelopeOrigemId,
      envelopeDestinoId: dados.envelopeDestinoId,
    });
  });
}

/**
 * Distribuir dinheiro do "Sem Função" para um Envelope (Doc 7 Secção 9).
 * Fina camada sobre transferirEntreEnvelopes — não é uma função nova de saldo.
 */
export async function planejarParaEnvelope({ envelopeId, valor, data, observacao }) {
  return transferirEntreEnvelopes({
    envelopeOrigemId: null,
    envelopeDestinoId: envelopeId,
    valor,
    data,
    observacao,
  });
}

/**
 * Editar uma Movimentação existente (Doc 7 Secção 13):
 * reverte o efeito antigo e aplica o efeito novo, na MESMA transação atómica.
 * Nunca faz update "diferencial" direto de saldo.
 *
 * @param {string} id
 * @param {object} novosDados - mesmos campos aceites por registrarReceita/Despesa/transferirEntreEnvelopes
 */
export async function editarMovimentacao(id, novosDados) {
  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const antiga = await obterMovimentacao(getStore, id);
    if (!antiga) throw erroValidacao(`Movimentação ${id} não encontrada.`);

    // 1. Desfaz o efeito da movimentação antiga.
    await aplicarEfeito(getStore, antiga, -1);

    // 2. Monta a movimentação corrigida (mantém tipo e metadados de origem).
    const corrigida = {
      ...antiga,
      valor: arredondar(novosDados.valor ?? antiga.valor),
      data: novosDados.data ?? antiga.data,
      observacao: novosDados.observacao ?? antiga.observacao,
      envelopeId: novosDados.envelopeId ?? antiga.envelopeId,
      envelopeOrigemId:
        novosDados.envelopeOrigemId !== undefined ? novosDados.envelopeOrigemId : antiga.envelopeOrigemId,
      envelopeDestinoId: novosDados.envelopeDestinoId ?? antiga.envelopeDestinoId,
      atualizadoEm: agoraISO(),
    };

    // 3. Aplica o efeito novo. Se o envelope referenciado não existir mais,
    //    aplicarEfeito lança erroIntegridade e a transação inteira é abortada
    //    — a movimentação antiga NUNCA fica "meio revertida" (Regra 16).
    await aplicarEfeito(getStore, corrigida, 1);
    await salvarMovimentacao(getStore, corrigida);
    return corrigida;
  });
}

/**
 * Eliminar uma Movimentação (Doc 7 Secção 13): reverte o efeito e remove o registo.
 * @param {string} id
 */
export async function eliminarMovimentacao(id) {
  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const movimentacao = await obterMovimentacao(getStore, id);
    if (!movimentacao) throw erroValidacao(`Movimentação ${id} não encontrada.`);

    await aplicarEfeito(getStore, movimentacao, -1);
    await eliminarMovimentacaoDoStore(getStore, id);
  });
}

/**
 * Calcula o Saldo Total (SEMPRE derivado, nunca armazenado — Doc 4 Regra 13).
 * @returns {Promise<number>}
 */
/**
 * Devolve apenas o valor de Dinheiro Sem Função (sem somar envelopes).
 */
export async function obterDinheiroSemFuncao() {
  const estado = await obter(ESTADO_GLOBAL, ID_ESTADO_GLOBAL);
  return estado?.saldoSemFuncao ?? 0;
}

export async function calcularSaldoTotal() {
  const envelopes = await obterTodos(ENVELOPES);
  const estado = await obter(ESTADO_GLOBAL, ID_ESTADO_GLOBAL);
  const somaEnvelopes = envelopes.reduce((soma, e) => arredondar(soma + e.saldo), 0);
  const semFuncao = estado?.saldoSemFuncao ?? 0;
  return arredondar(somaEnvelopes + semFuncao);
}

/**
 * Verifica a Regra 13 (equação de integridade) de forma independente,
 * recalculando o total a partir do livro-razão completo de movimentações
 * (receitas - despesas; transferências têm efeito líquido zero no total).
 *
 * Uso principal: testes Vitest (Doc 8) e verificações defensivas pontuais.
 * Lança erroIntegridade se a equação não bater.
 *
 * @returns {Promise<{ok:true, saldoTotal:number}>}
 */
export async function validarIntegridade() {
  const movimentacoes = await obterTodos(MOVIMENTACOES);

  const totalPeloLivroRazao = movimentacoes.reduce((total, mov) => {
    if (mov.tipo === TIPO_MOVIMENTACAO.RECEITA) return arredondar(total + mov.valor);
    if (mov.tipo === TIPO_MOVIMENTACAO.DESPESA) return arredondar(total - mov.valor);
    return total; // transferência: efeito líquido zero no Saldo Total
  }, 0);

  const totalPelosEnvelopes = await calcularSaldoTotal();

  if (arredondar(totalPeloLivroRazao) !== arredondar(totalPelosEnvelopes)) {
    throw erroIntegridade(
      `Violação da Regra 13: livro-razão=${totalPeloLivroRazao} MT, ` +
      `envelopes+semFuncao=${totalPelosEnvelopes} MT.`
    );
  }

  return { ok: true, saldoTotal: totalPelosEnvelopes };
}
