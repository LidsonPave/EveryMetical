/**
 * EveryMetical — xitiqueService.js
 *
 * Gestão de grupos de Xitique. Abordagem "sob demanda" (opção B):
 * nada é pré-gerado. As datas de quota e de recebimento são calculadas
 * em memória a partir de dataInicio + frequência sempre que necessário.
 * Só gravamos um registo em xitique_eventos quando existe uma AÇÃO real
 * (quota paga ou recebimento confirmado) — nunca eventos "futuros vazios".
 *
 * Suposição de negócio assumida (sem documento que a resolva explicitamente):
 * o utilizador paga quota em todos os períodos do ciclo, incluindo o período
 * em que lhe calha receber. Ajustável isoladamente em calcularEventosPendentes.
 */

import { obter, obterTodos, guardar, executarTransacao } from '../database/db.js';
import { STORES } from '../database/schema.js';
import {
  FREQUENCIA_XITIQUE,
  ESTADO_XITIQUE_EVENTO,
  TIPO_EVENTO_XITIQUE,
  TIPO_MOVIMENTACAO,
  ORIGEM_MODULO,
} from '../utils/constants.js';
import { processarMovimentacaoInterna } from './financeiroService.js';

const { XITIQUE_GRUPOS, XITIQUE_EVENTOS, ENVELOPES, MOVIMENTACOES, ESTADO_GLOBAL } = STORES;
const STORES_OPERACAO = [XITIQUE_GRUPOS, XITIQUE_EVENTOS, ENVELOPES, MOVIMENTACOES, ESTADO_GLOBAL];

function gerarId() {
  return crypto.randomUUID();
}

function agoraISO() {
  return new Date().toISOString();
}

function erroValidacao(mensagem) {
  const erro = new Error(mensagem);
  erro.tipo = 'ERRO_VALIDACAO_NEGOCIO';
  return erro;
}

// ── matemática de calendário ─────────────────────────────────────────────

const DIAS_POR_PERIODO = {
  [FREQUENCIA_XITIQUE.DIARIO]: 1,
  [FREQUENCIA_XITIQUE.SEMANAL]: 7,
  [FREQUENCIA_XITIQUE.QUINZENAL]: 14,
};

/**
 * Data de vencimento do período N (0-indexado) a partir da data de início.
 * Mensal usa aritmética de meses de calendário (não 30 dias fixos).
 */
export function calcularDataPeriodo(dataInicioISO, frequencia, periodoIndex) {
  const data = new Date(dataInicioISO);
  if (frequencia === FREQUENCIA_XITIQUE.MENSAL) {
    data.setMonth(data.getMonth() + periodoIndex);
  } else {
    const dias = DIAS_POR_PERIODO[frequencia];
    if (!dias) throw erroValidacao(`Frequência inválida: ${frequencia}`);
    data.setDate(data.getDate() + dias * periodoIndex);
  }
  return data;
}

/**
 * Índice (0-indexado) do período em que "agora" se encontra.
 * Devolve -1 se o grupo ainda não começou.
 */
export function calcularPeriodoAtual(dataInicioISO, frequencia, agora = new Date()) {
  const inicio = new Date(dataInicioISO);
  if (agora < inicio) return -1;

  if (frequencia === FREQUENCIA_XITIQUE.MENSAL) {
    let meses = (agora.getFullYear() - inicio.getFullYear()) * 12 + (agora.getMonth() - inicio.getMonth());
    if (agora.getDate() < inicio.getDate()) meses -= 1;
    return Math.max(meses, 0);
  }

  const dias = DIAS_POR_PERIODO[frequencia];
  const diffDias = Math.floor((agora - inicio) / (1000 * 60 * 60 * 24));
  return Math.floor(diffDias / dias);
}

function idEventoQuota(grupoId, periodoIndex) {
  return `${grupoId}_quota_${periodoIndex}`;
}

function idEventoRecebimento(grupoId) {
  return `${grupoId}_recebimento`;
}

// ── CRUD do grupo ─────────────────────────────────────────────────────────

/**
 * @param {{nome:string, frequencia:string, valorQuota:number,
 *          numeroParticipantes:number, dataInicio:string,
 *          posicaoRecebimento:number, envelopeAssociadoId?:string|null}} dados
 */
export async function criarGrupoXitique(dados) {
  if (!dados.nome || !dados.nome.trim()) throw erroValidacao('O grupo precisa de um nome.');
  if (!Object.values(FREQUENCIA_XITIQUE).includes(dados.frequencia)) {
    throw erroValidacao(`Frequência inválida: ${dados.frequencia}`);
  }
  if (!(dados.valorQuota > 0)) throw erroValidacao('O valor da quota deve ser positivo.');
  if (!(dados.numeroParticipantes > 0)) throw erroValidacao('Número de participantes inválido.');
  if (!(dados.posicaoRecebimento >= 1 && dados.posicaoRecebimento <= dados.numeroParticipantes)) {
    throw erroValidacao('A posição de recebimento deve estar entre 1 e o número de participantes.');
  }

  const grupo = {
    id: gerarId(),
    nome: dados.nome.trim(),
    frequencia: dados.frequencia,
    valorQuota: dados.valorQuota,
    numeroParticipantes: dados.numeroParticipantes,
    dataInicio: dados.dataInicio,
    posicaoRecebimento: dados.posicaoRecebimento,
    envelopeAssociadoId: dados.envelopeAssociadoId ?? null,
    criadoEm: agoraISO(),
  };

  await guardar(XITIQUE_GRUPOS, grupo);
  return grupo;
}

export async function editarGrupoXitique(id, novosDados) {
  const grupo = await obter(XITIQUE_GRUPOS, id);
  if (!grupo) throw erroValidacao(`Grupo de Xitique ${id} não encontrado.`);

  const atualizado = {
    ...grupo,
    nome: novosDados.nome?.trim() ?? grupo.nome,
    valorQuota: novosDados.valorQuota ?? grupo.valorQuota,
    envelopeAssociadoId:
      novosDados.envelopeAssociadoId !== undefined ? novosDados.envelopeAssociadoId : grupo.envelopeAssociadoId,
    observacao: novosDados.observacao ?? grupo.observacao,
  };

  await guardar(XITIQUE_GRUPOS, atualizado);
  return atualizado;
}

// ── consulta de eventos (calculados sob demanda) ──────────────────────────

/**
 * Lista o estado de todas as quotas do ciclo do grupo, mesclando o que já
 * está gravado (pago) com o que ainda é apenas calculado (pendente/futuro).
 *
 * @param {object} grupo
 * @returns {Promise<Array<{periodoIndex:number, dataVencimento:Date,
 *            estado:'pago'|'pendente', vencido:boolean, movimentacaoId:string|null}>>}
 */
export async function listarQuotasDoGrupo(grupo) {
  const periodoAtual = calcularPeriodoAtual(grupo.dataInicio, grupo.frequencia);
  const eventos = [];

  for (let i = 0; i < grupo.numeroParticipantes; i += 1) {
    const dataVencimento = calcularDataPeriodo(grupo.dataInicio, grupo.frequencia, i);
    const registoExistente = await obter(XITIQUE_EVENTOS, idEventoQuota(grupo.id, i));

    eventos.push({
      periodoIndex: i,
      dataVencimento,
      estado: registoExistente?.estado ?? ESTADO_XITIQUE_EVENTO.PENDENTE,
      vencido: i <= periodoAtual && !registoExistente,
      movimentacaoId: registoExistente?.movimentacaoId ?? null,
    });
  }

  return eventos;
}

/**
 * Devolve a próxima quota ainda não paga (a mais antiga em aberto), ou null
 * se todas as quotas do ciclo já estiverem pagas.
 */
export async function obterProximaQuotaPendente(grupo) {
  const quotas = await listarQuotasDoGrupo(grupo);
  const pendentes = quotas.filter((q) => q.estado === ESTADO_XITIQUE_EVENTO.PENDENTE);
  if (pendentes.length === 0) return null;
  return pendentes.sort((a, b) => a.dataVencimento - b.dataVencimento)[0];
}

/**
 * Estado do recebimento do grupo: se já foi confirmado, e qual a data
 * calculada em que calha a vez do utilizador.
 */
export async function obterEstadoRecebimento(grupo) {
  const dataRecebimento = calcularDataPeriodo(grupo.dataInicio, grupo.frequencia, grupo.posicaoRecebimento - 1);
  const registo = await obter(XITIQUE_EVENTOS, idEventoRecebimento(grupo.id));
  const agora = new Date();

  return {
    dataRecebimento,
    confirmado: registo?.estado === ESTADO_XITIQUE_EVENTO.PAGO,
    chegouAVez: dataRecebimento <= agora && registo?.estado !== ESTADO_XITIQUE_EVENTO.PAGO,
    movimentacaoId: registo?.movimentacaoId ?? null,
  };
}

/**
 * Resumo compacto de um grupo, pronto para renderizar no ecrã de Xitique
 * (Doc 5 — cartão compacto com nome, frequência, quota, próxima data, estado).
 */
export async function calcularResumoGrupo(grupo) {
  const quotas = await listarQuotasDoGrupo(grupo);
  const quotasPagas = quotas.filter((q) => q.estado === ESTADO_XITIQUE_EVENTO.PAGO).length;
  const proximaQuota = await obterProximaQuotaPendente(grupo);
  const recebimento = await obterEstadoRecebimento(grupo);

  return {
    grupoId: grupo.id,
    nome: grupo.nome,
    frequencia: grupo.frequencia,
    valorQuota: grupo.valorQuota,
    quotasPagas,
    quotasTotais: grupo.numeroParticipantes,
    proximaQuota,
    recebimento,
  };
}

export async function listarGruposComResumo() {
  const grupos = await obterTodos(XITIQUE_GRUPOS);
  return Promise.all(grupos.map((g) => calcularResumoGrupo(g)));
}

// ── ações financeiras (única forma de marcar um evento como concluído) ────

/**
 * Regista o pagamento de uma quota específica. Move dinheiro real (despesa
 * do envelope associado ao grupo, ou o indicado explicitamente) e só marca
 * a quota como paga se a movimentação for criada com sucesso — tudo na
 * mesma transação atómica.
 *
 * @param {{grupo:object, periodoIndex:number, data:string, envelopeId?:string}} dados
 */
export async function registrarPagamentoQuota({ grupo, periodoIndex, data, envelopeId }) {
  const envelopeAlvo = envelopeId ?? grupo.envelopeAssociadoId;
  if (!envelopeAlvo) {
    throw erroValidacao('É necessário indicar de qual envelope sai o pagamento da quota.');
  }

  return executarTransacao(STORES_OPERACAO, 'readwrite', async ({ getStore }) => {
    const idEvento = idEventoQuota(grupo.id, periodoIndex);
    const jaExiste = await new Promise((resolve, reject) => {
      const pedido = getStore(XITIQUE_EVENTOS).get(idEvento);
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
    if (jaExiste?.estado === ESTADO_XITIQUE_EVENTO.PAGO) {
      throw erroValidacao('Esta quota já está paga.');
    }

    const movimentacao = await processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.DESPESA,
      valor: grupo.valorQuota,
      data,
      envelopeId: envelopeAlvo,
      observacao: `Quota do Xitique "${grupo.nome}" — período ${periodoIndex + 1}`,
      origemModulo: ORIGEM_MODULO.XITIQUE,
      referenciaId: grupo.id,
    });

    const evento = {
      id: idEvento,
      grupoId: grupo.id,
      tipoEvento: TIPO_EVENTO_XITIQUE.QUOTA,
      periodoIndex,
      dataVencimento: calcularDataPeriodo(grupo.dataInicio, grupo.frequencia, periodoIndex).toISOString(),
      estado: ESTADO_XITIQUE_EVENTO.PAGO,
      movimentacaoId: movimentacao.id,
    };

    await new Promise((resolve, reject) => {
      const pedido = getStore(XITIQUE_EVENTOS).put(evento);
      pedido.onsuccess = () => resolve();
      pedido.onerror = () => reject(pedido.error);
    });

    return { evento, movimentacao };
  });
}

/**
 * Confirma o recebimento do Xitique. Nunca é automático — exige que o
 * utilizador confirme explicitamente que o dinheiro entrou de facto.
 * Entra sempre como Receita (Dinheiro Sem Função), nunca direto num envelope.
 *
 * @param {{grupo:object, data:string}} dados
 */
export async function confirmarRecebimentoXitique({ grupo, data }) {
  return executarTransacao(STORES_OPERACAO, 'readwrite', async ({ getStore }) => {
    const idEvento = idEventoRecebimento(grupo.id);
    const jaExiste = await new Promise((resolve, reject) => {
      const pedido = getStore(XITIQUE_EVENTOS).get(idEvento);
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
    if (jaExiste?.estado === ESTADO_XITIQUE_EVENTO.PAGO) {
      throw erroValidacao('O recebimento deste Xitique já foi confirmado.');
    }

    const movimentacao = await processarMovimentacaoInterna(getStore, {
      tipo: TIPO_MOVIMENTACAO.RECEITA,
      valor: grupo.valorQuota * grupo.numeroParticipantes,
      data,
      origemDescricao: `Recebimento do Xitique "${grupo.nome}"`,
      origemModulo: ORIGEM_MODULO.XITIQUE,
      referenciaId: grupo.id,
    });

    const evento = {
      id: idEvento,
      grupoId: grupo.id,
      tipoEvento: TIPO_EVENTO_XITIQUE.RECEBIMENTO,
      periodoIndex: grupo.posicaoRecebimento - 1,
      dataVencimento: calcularDataPeriodo(
        grupo.dataInicio,
        grupo.frequencia,
        grupo.posicaoRecebimento - 1
      ).toISOString(),
      estado: ESTADO_XITIQUE_EVENTO.PAGO,
      movimentacaoId: movimentacao.id,
    };

    await new Promise((resolve, reject) => {
      const pedido = getStore(XITIQUE_EVENTOS).put(evento);
      pedido.onsuccess = () => resolve();
      pedido.onerror = () => reject(pedido.error);
    });

    return { evento, movimentacao };
  });
}
