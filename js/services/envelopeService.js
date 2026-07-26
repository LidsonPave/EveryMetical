/**
 * EveryMetical — envelopeService.js
 *
 * CRUD de Envelopes e cálculo do seu estado visual.
 * Mutações de saldo NUNCA acontecem aqui diretamente — passam sempre por
 * financeiroService.js (transferências) ao criar/editar. Este ficheiro só
 * mexe nos campos descritivos do envelope (nome, emoji, meta, ordem).
 */

import { obter, obterTodos, guardar, eliminar, executarTransacao } from '../database/db.js';
import { STORES } from '../database/schema.js';
import { ESTADO_ENVELOPE, LIMIAR_ALERTA_ENVELOPE } from '../utils/constants.js';
import { calcularSaldoEnvelopeNoMes } from './financeiroService.js';

const { ENVELOPES, MOVIMENTACOES } = STORES;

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

/**
 * Calcula o estado visual de um envelope.
 *
 * Normal: saldo > 20% do valor planeado/meta.
 * Alerta: saldo <= 20% do valor planeado/meta.
 * Negativo: saldo < 0.
 *
 * Se o envelope não tiver valorPlaneado nem meta definidos, nunca entra
 * em Alerta (não há base de referência para calcular o limiar) — só pode
 * estar Normal ou Negativo.
 *
 * @param {{saldo:number, valorPlaneado?:number|null, meta?:{valor:number}|null}} envelope
 * @returns {'normal'|'alerta'|'negativo'}
 */
export function calcularEstadoEnvelope(envelope) {
  if (envelope.saldo < 0) return ESTADO_ENVELOPE.NEGATIVO;

  const referencia = envelope.valorPlaneado ?? envelope.meta?.valor ?? null;
  if (referencia === null || referencia <= 0) return ESTADO_ENVELOPE.NORMAL;

  const limiar = referencia * LIMIAR_ALERTA_ENVELOPE;
  if (envelope.saldo <= limiar) return ESTADO_ENVELOPE.ALERTA;

  return ESTADO_ENVELOPE.NORMAL;
}

/**
 * Cria um novo Envelope. Começa sempre com saldo 0 — só recebe dinheiro
 * através de uma transferência (planejarParaEnvelope, no financeiroService).
 *
 * @param {{nome:string, emoji?:string, valorPlaneado?:number|null,
 *          meta?:{valor:number}|null, ordem?:number}} dados
 */
export async function criarEnvelope(dados) {
  if (!dados.nome || !dados.nome.trim()) {
    throw erroValidacao('O envelope precisa de um nome.');
  }

  const todos = await obterTodos(ENVELOPES);
  const proximaOrdem = dados.ordem ?? todos.length;

  const envelope = {
    id: gerarId(),
    nome: dados.nome.trim(),
    emoji: dados.emoji ?? '📦',
    saldo: 0,
    valorPlaneado: dados.valorPlaneado ?? null,
    meta: dados.meta ?? null,
    ordem: proximaOrdem,
    criadoEm: agoraISO(),
    atualizadoEm: agoraISO(),
  };

  await guardar(ENVELOPES, envelope);
  return envelope;
}

/**
 * Edita os campos descritivos de um Envelope (nome, emoji, meta, valorPlaneado,
 * ordem). Nunca altera `saldo` diretamente — isso violaria a garantia de que
 * todo movimento de saldo passa pelo motor financeiro e fica rastreado
 * no histórico de movimentações.
 *
 * @param {string} id
 * @param {{nome?:string, emoji?:string, valorPlaneado?:number|null,
 *          meta?:{valor:number}|null, ordem?:number}} novosDados
 */
export async function editarEnvelope(id, novosDados) {
  const envelope = await obter(ENVELOPES, id);
  if (!envelope) throw erroValidacao(`Envelope ${id} não encontrado.`);

  if ('saldo' in novosDados) {
    throw erroValidacao('O saldo de um envelope não pode ser editado diretamente.');
  }

  const atualizado = {
    ...envelope,
    nome: novosDados.nome?.trim() ?? envelope.nome,
    emoji: novosDados.emoji ?? envelope.emoji,
    valorPlaneado: novosDados.valorPlaneado !== undefined ? novosDados.valorPlaneado : envelope.valorPlaneado,
    meta: novosDados.meta !== undefined ? novosDados.meta : envelope.meta,
    ordem: novosDados.ordem ?? envelope.ordem,
    atualizadoEm: agoraISO(),
  };

  await guardar(ENVELOPES, atualizado);
  return atualizado;
}

/**
 * Elimina um Envelope. Só é permitido se o saldo for exatamente 0 — eliminar
 * um envelope com saldo faria dinheiro "desaparecer" sem passar por uma
 * transferência, quebrando a rastreabilidade.
 *
 * @param {string} id
 */
export async function eliminarEnvelope(id) {
  const envelope = await obter(ENVELOPES, id);
  if (!envelope) throw erroValidacao(`Envelope ${id} não encontrado.`);

  if (envelope.saldo !== 0) {
    throw erroValidacao(
      `O envelope "${envelope.nome}" tem saldo de ${envelope.saldo} MT. ` +
      `Transfere o dinheiro para outro envelope antes de eliminar.`
    );
  }

  await eliminar(ENVELOPES, id);
}

/**
 * Lista todos os envelopes, ordenados por `ordem`, cada um já acompanhado
 * do seu estado calculado (normal/alerta/negativo).
 */
export async function listarEnvelopes() {
  const envelopes = await obterTodos(ENVELOPES);
  return envelopes
    .sort((a, b) => a.ordem - b.ordem)
    .map((envelope) => ({
      ...envelope,
      estado: calcularEstadoEnvelope(envelope),
    }));
}

/**
 * Lista envelopes com o saldo calculado "até ao mês M" (nunca inclui
 * planeamentos feitos para meses futuros a M). Usado pelo ecrã Orçamento,
 * que navega por mês. O estado (normal/alerta/negativo) também passa a
 * ser calculado sobre este saldo-no-mês, não sobre o saldo total.
 *
 * @param {string} mesReferencia - 'AAAA-MM'
 */
export async function listarEnvelopesNoMes(mesReferencia) {
  const envelopes = await obterTodos(ENVELOPES);

  const comSaldoNoMes = await Promise.all(
    envelopes.map(async (envelope) => {
      const saldoNoMes = await calcularSaldoEnvelopeNoMes(envelope.id, mesReferencia);
      const envelopeNoMes = { ...envelope, saldo: saldoNoMes };
      return { ...envelopeNoMes, estado: calcularEstadoEnvelope(envelopeNoMes) };
    })
  );

  return comSaldoNoMes.sort((a, b) => a.ordem - b.ordem);
}

/**
 * Obtém um envelope específico, já com o estado calculado.
 * @param {string} id
 */
export async function obterEnvelope(id) {
  const envelope = await obter(ENVELOPES, id);
  if (!envelope) return null;
  return { ...envelope, estado: calcularEstadoEnvelope(envelope) };
}

/**
 * Histórico de movimentações associado a um envelope específico
 * (inclui despesas do envelope e transferências onde ele é origem ou destino).
 * @param {string} envelopeId
 */
export async function historicoDoEnvelope(envelopeId) {
  const todas = await obterTodos(MOVIMENTACOES);
  return todas
    .filter(
      (m) =>
        m.envelopeId === envelopeId ||
        m.envelopeOrigemId === envelopeId ||
        m.envelopeDestinoId === envelopeId
    )
    .sort((a, b) => new Date(b.data) - new Date(a.data));
}
