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

const { ENVELOPES, CONTAS, MOVIMENTACOES, ESTADO_GLOBAL } = STORES;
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

function obterContaInterna(getStore, contaId) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(CONTAS).get(contaId);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function salvarContaInterna(getStore, conta) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(CONTAS).put(conta);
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
async function mutarSaldoConta(getStore, contaId, delta, idMovimentacao) {
  const conta = await obterContaInterna(getStore, contaId);
  if (!conta) {
    throw erroIntegridade(`Conta ${contaId} referenciada pela movimentação ${idMovimentacao} não existe.`);
  }
  conta.saldo = arredondar(conta.saldo + delta);
  conta.atualizadoEm = agoraISO();
  await salvarContaInterna(getStore, conta);
}

async function aplicarEfeito(getStore, movimentacao, direcao) {
  const valor = arredondar(movimentacao.valor) * direcao;

  if (movimentacao.tipo === TIPO_MOVIMENTACAO.RECEITA) {
    const estado = await obterEstadoGlobal(getStore);
    estado.saldoSemFuncao = arredondar(estado.saldoSemFuncao + valor);
    estado.atualizadoEm = agoraISO();
    await salvarEstadoGlobal(getStore, estado);

    if (movimentacao.contaId) {
      await mutarSaldoConta(getStore, movimentacao.contaId, valor, movimentacao.id);
    }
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

    if (movimentacao.contaId) {
      await mutarSaldoConta(getStore, movimentacao.contaId, -valor, movimentacao.id);
    }
    return;
  }

  if (movimentacao.tipo === TIPO_MOVIMENTACAO.TRANSFERENCIA) {
    // Origem: null representa o balde "Dinheiro Sem Função".
    // Nunca mexe em Contas — é dinheiro a mudar de "função", não de "lugar físico".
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

  if (movimentacao.tipo === TIPO_MOVIMENTACAO.TRANSFERENCIA_CONTA) {
    // Entre duas Contas reais — nunca mexe em Envelopes nem em Sem Função,
    // é puramente físico (ex: levantar do M-Pesa para a Carteira).
    await mutarSaldoConta(getStore, movimentacao.contaOrigemId, -valor, movimentacao.id);
    await mutarSaldoConta(getStore, movimentacao.contaDestinoId, valor, movimentacao.id);
    return;
  }

  throw erroIntegridade(`Tipo de movimentação desconhecido: ${movimentacao.tipo}`);
}

const STORES_ENVOLVIDOS = [ENVELOPES, CONTAS, MOVIMENTACOES, ESTADO_GLOBAL];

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
    contaId: dados.contaId ?? null,
    contaOrigemId: dados.contaOrigemId ?? null,
    contaDestinoId: dados.contaDestinoId ?? null,
    origemModulo: dados.origemModulo ?? ORIGEM_MODULO.MANUAL,
    referenciaId: dados.referenciaId ?? null,
    mesReferencia: dados.mesReferencia ?? null,
    criadoEm: agoraISO(),
    atualizadoEm: agoraISO(),
  };
  await aplicarEfeito(getStore, movimentacao, 1);
  await salvarMovimentacao(getStore, movimentacao);
  return movimentacao;
}

export async function registrarReceita(dados) {
  if (!dados.contaId) throw erroValidacao('A receita precisa de indicar em que conta o dinheiro entrou.');

  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const conta = await obterContaInterna(getStore, dados.contaId);
    if (!conta) throw erroValidacao(`Conta ${dados.contaId} não encontrada.`);

    return processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.RECEITA,
      valor: dados.valor,
      data: dados.data,
      observacao: dados.observacao,
      origemDescricao: dados.origemDescricao,
      contaId: dados.contaId,
      origemModulo: dados.origemModulo,
      referenciaId: dados.referenciaId,
    });
  });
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
  if (!dados.contaId) throw erroValidacao('A despesa precisa de indicar de que conta o dinheiro saiu.');

  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const envelope = await obterEnvelope(getStore, dados.envelopeId);
    if (!envelope) throw erroValidacao(`Envelope ${dados.envelopeId} não encontrado.`);

    const conta = await obterContaInterna(getStore, dados.contaId);
    if (!conta) throw erroValidacao(`Conta ${dados.contaId} não encontrada.`);

    // Nota: envelope (e conta) podem ficar negativos aqui — comportamento esperado.
    return processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.DESPESA,
      valor: dados.valor,
      data: dados.data,
      observacao: dados.observacao,
      envelopeId: dados.envelopeId,
      contaId: dados.contaId,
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
/**
 * Transferir dinheiro entre dois Envelopes que já possuem saldo.
 * NUNCA envolve o Dinheiro Sem Função — para isso usar planejarParaEnvelope.
 * Bloqueia se o envelope de origem não tiver saldo suficiente.
 */
export async function transferirEntreEnvelopes(dados) {
  if (!dados.envelopeOrigemId) {
    throw erroValidacao('É necessário um envelope de origem. Para planear dinheiro do Sem Função, usa Planear.');
  }
  if (!dados.envelopeDestinoId) throw erroValidacao('É necessário um envelope de destino.');
  if (dados.envelopeOrigemId === dados.envelopeDestinoId) {
    throw erroValidacao('Origem e destino não podem ser o mesmo envelope.');
  }
  if (!(dados.valor > 0)) throw erroValidacao('O valor da transferência deve ser positivo.');

  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const origem = await obterEnvelope(getStore, dados.envelopeOrigemId);
    if (!origem) throw erroValidacao(`Envelope de origem ${dados.envelopeOrigemId} não encontrado.`);

    if (dados.valor > origem.saldo) {
      throw erroValidacao('Este envelope não possui saldo suficiente.');
    }

    const destino = await obterEnvelope(getStore, dados.envelopeDestinoId);
    if (!destino) throw erroValidacao(`Envelope de destino ${dados.envelopeDestinoId} não encontrado.`);

    const movimentacao = await processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.TRANSFERENCIA,
      valor: dados.valor,
      data: dados.data,
      observacao: dados.observacao,
      envelopeOrigemId: dados.envelopeOrigemId,
      envelopeDestinoId: dados.envelopeDestinoId,
    });

    await validarIntegridadeNaTransacao(getStore);
    return movimentacao;
  });
}

/**
 * Distribuir dinheiro do Dinheiro Sem Função para um Envelope.
 * Função independente (não é mais um wrapper sobre transferirEntreEnvelopes).
 * Bloqueia se o valor a planear for maior do que o Dinheiro Sem Função disponível.
 */
/**
 * Transferir dinheiro entre duas Contas reais (ex: levantar do M-Pesa
 * para a Carteira). Puramente físico — nunca mexe em Envelopes nem em
 * Dinheiro Sem Função. Bloqueia se a conta de origem não tiver saldo
 * suficiente (mesma política de transferirEntreEnvelopes).
 */
export async function transferirEntreContas(dados) {
  if (!dados.contaOrigemId) throw erroValidacao('É necessária uma conta de origem.');
  if (!dados.contaDestinoId) throw erroValidacao('É necessária uma conta de destino.');
  if (dados.contaOrigemId === dados.contaDestinoId) {
    throw erroValidacao('Origem e destino não podem ser a mesma conta.');
  }
  if (!(dados.valor > 0)) throw erroValidacao('O valor da transferência deve ser positivo.');

  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const origem = await obterContaInterna(getStore, dados.contaOrigemId);
    if (!origem) throw erroValidacao(`Conta de origem ${dados.contaOrigemId} não encontrada.`);

    if (dados.valor > origem.saldo) {
      throw erroValidacao('Esta conta não possui saldo suficiente.');
    }

    const destino = await obterContaInterna(getStore, dados.contaDestinoId);
    if (!destino) throw erroValidacao(`Conta de destino ${dados.contaDestinoId} não encontrada.`);

    const movimentacao = await processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.TRANSFERENCIA_CONTA,
      valor: dados.valor,
      data: dados.data,
      observacao: dados.observacao,
      contaOrigemId: dados.contaOrigemId,
      contaDestinoId: dados.contaDestinoId,
    });

    await validarIntegridadeNaTransacao(getStore);
    return movimentacao;
  });
}

export async function planejarParaEnvelope({ envelopeId, valor, data, observacao, mesReferencia }) {
  if (!envelopeId) throw erroValidacao('É necessário indicar o envelope a planear.');
  if (!(valor > 0)) throw erroValidacao('O valor a planear deve ser positivo.');
  if (!mesReferencia) throw erroValidacao('É necessário indicar o mês para o qual este dinheiro é planeado.');

  return executarTransacao(STORES_ENVOLVIDOS, 'readwrite', async ({ getStore }) => {
    const estado = await obterEstadoGlobal(getStore);
    if (valor > estado.saldoSemFuncao) {
      throw erroValidacao('Não tens dinheiro suficiente para este planeamento.');
    }

    const destino = await obterEnvelope(getStore, envelopeId);
    if (!destino) throw erroValidacao(`Envelope ${envelopeId} não encontrado.`);

    const movimentacao = await processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.TRANSFERENCIA,
      valor,
      data,
      observacao,
      envelopeOrigemId: null,
      envelopeDestinoId: envelopeId,
      mesReferencia,
    });

    await validarIntegridadeNaTransacao(getStore);
    return movimentacao;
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

/**
 * Formata uma Date como 'AAAA-MM', usada como mesReferencia.
 * @param {Date} data
 * @returns {string}
 */
export function formatarMesReferencia(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  return `${ano}-${mes}`;
}

/**
 * Calcula o saldo "gastável" de um envelope, considerando apenas o
 * dinheiro planeado PARA o mês M ou meses anteriores (nunca planeamentos
 * de meses futuros), menos as despesas já feitas nesse envelope até ao
 * fim do mês M. Isto é o que torna dinheiro planeado para um mês futuro
 * matematicamente indisponível em meses anteriores — sem bloqueio
 * explícito, só pela forma como a soma é construída.
 *
 * @param {string} envelopeId
 * @param {string} mesReferencia - 'AAAA-MM'
 * @returns {Promise<number>}
 */
export async function calcularSaldoEnvelopeNoMes(envelopeId, mesReferencia) {
  const todasMovimentacoes = await obterTodos(MOVIMENTACOES);
  const fimDoMes = new Date(`${mesReferencia}-01T00:00:00`);
  fimDoMes.setMonth(fimDoMes.getMonth() + 1);
  fimDoMes.setMilliseconds(-1);

  let saldo = 0;

  for (const mov of todasMovimentacoes) {
    if (mov.tipo === TIPO_MOVIMENTACAO.DESPESA && mov.envelopeId === envelopeId) {
      if (new Date(mov.data) <= fimDoMes) {
        saldo = arredondar(saldo - mov.valor);
      }
      continue;
    }

    if (mov.tipo === TIPO_MOVIMENTACAO.TRANSFERENCIA) {
      // Planeamento (Sem Função -> Envelope): só conta se mesReferencia <= mês visto.
      if (mov.envelopeOrigemId === null && mov.envelopeDestinoId === envelopeId) {
        if (mov.mesReferencia && mov.mesReferencia <= mesReferencia) {
          saldo = arredondar(saldo + mov.valor);
        }
        continue;
      }
      // Transferência entre envelopes reais: sempre conta se já aconteceu até ao fim do mês.
      if (mov.envelopeOrigemId === envelopeId && new Date(mov.data) <= fimDoMes) {
        saldo = arredondar(saldo - mov.valor);
      }
      if (mov.envelopeDestinoId === envelopeId && mov.envelopeOrigemId !== null && new Date(mov.data) <= fimDoMes) {
        saldo = arredondar(saldo + mov.valor);
      }
    }
  }

  return saldo;
}

export async function calcularSaldoTotal() {
  const envelopes = await obterTodos(ENVELOPES);
  const estado = await obter(ESTADO_GLOBAL, ID_ESTADO_GLOBAL);
  const somaEnvelopes = envelopes.reduce((soma, e) => arredondar(soma + e.saldo), 0);
  const semFuncao = estado?.saldoSemFuncao ?? 0;
  return arredondar(somaEnvelopes + semFuncao);
}

/**
 * Versão interna de validação de integridade que corre DENTRO de uma
 * transação já aberta, lendo pelo mesmo getStore (nunca abre uma nova
 * transação). Usada por planejarParaEnvelope e transferirEntreEnvelopes
 * para garantir a Regra 8 antes da transação atómica terminar — se a
 * equação falhar, esta função lança erro, o que aborta a transação
 * inteira e nenhuma mutação fica gravada.
 *
 * @param {(nome: string) => IDBObjectStore} getStore
 */
async function validarIntegridadeNaTransacao(getStore) {
  const movimentacoes = await new Promise((resolve, reject) => {
    const pedido = getStore(MOVIMENTACOES).getAll();
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });

  const totalPeloLivroRazao = movimentacoes.reduce((total, mov) => {
    if (mov.tipo === TIPO_MOVIMENTACAO.RECEITA) return arredondar(total + mov.valor);
    if (mov.tipo === TIPO_MOVIMENTACAO.DESPESA) return arredondar(total - mov.valor);
    return total;
  }, 0);

  const envelopes = await new Promise((resolve, reject) => {
    const pedido = getStore(ENVELOPES).getAll();
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
  const estado = await obterEstadoGlobal(getStore);

  const somaEnvelopes = envelopes.reduce((soma, e) => arredondar(soma + e.saldo), 0);
  const totalPelosEnvelopes = arredondar(somaEnvelopes + (estado?.saldoSemFuncao ?? 0));

  if (arredondar(totalPeloLivroRazao) !== totalPelosEnvelopes) {
    throw erroIntegridade(
      `Violação da Regra 8: livro-razão=${totalPeloLivroRazao} MT, ` +
      `envelopes+semFuncao=${totalPelosEnvelopes} MT.`
    );
  }

  // Segunda ótica do mesmo total: soma das Contas (onde o dinheiro está
  // fisicamente) tem de bater com a soma de Envelopes + Sem Função
  // (para que serve o dinheiro). As duas descrevem o mesmo Saldo Total.
  const contas = await new Promise((resolve, reject) => {
    const pedido = getStore(CONTAS).getAll();
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
  const somaContas = arredondar(contas.reduce((soma, c) => soma + c.saldo, 0));

  if (contas.length > 0 && somaContas !== totalPelosEnvelopes) {
    throw erroIntegridade(
      `Violação da Regra 8 (Contas): soma das contas=${somaContas} MT, ` +
      `envelopes+semFuncao=${totalPelosEnvelopes} MT.`
    );
  }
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
