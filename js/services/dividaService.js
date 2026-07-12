/**
 * EveryMetical — dividaService.js
 *
 * CRUD de Dívidas (Devo / Devem-me) e registo de pagamentos/recebimentos.
 *
 * Criar uma dívida NÃO move dinheiro — é só um compromisso registado.
 * O dinheiro só se move quando existe um pagamento (Devo) ou um recebimento
 * (Devem-me), e isso é feito na MESMA transação que atualiza o saldo
 * pendente da dívida, via processarMovimentacaoInterna do financeiroService.
 */

import { obter, obterTodos, obterPorIndice, guardar, executarTransacao } from '../database/db.js';
import { STORES } from '../database/schema.js';
import {
  TIPO_DIVIDA,
  ESTADO_DIVIDA,
  TIPO_MOVIMENTACAO,
  ORIGEM_MODULO,
} from '../utils/constants.js';
import { processarMovimentacaoInterna } from './financeiroService.js';

const { DIVIDAS, DIVIDA_PAGAMENTOS, ENVELOPES, MOVIMENTACOES, ESTADO_GLOBAL } = STORES;
const STORES_PAGAMENTO = [DIVIDAS, DIVIDA_PAGAMENTOS, ENVELOPES, MOVIMENTACOES, ESTADO_GLOBAL];

function gerarId() {
  return crypto.randomUUID();
}

function agoraISO() {
  return new Date().toISOString();
}

function arredondar(valor) {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function erroValidacao(mensagem) {
  const erro = new Error(mensagem);
  erro.tipo = 'ERRO_VALIDACAO_NEGOCIO';
  return erro;
}

// ── helpers internos (leem/escrevem dentro de uma transação já aberta) ──

function obterDividaRaw(getStore, id) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(DIVIDAS).get(id);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function salvarDividaRaw(getStore, divida) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(DIVIDAS).put(divida);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function salvarPagamentoRaw(getStore, pagamento) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(DIVIDA_PAGAMENTOS).put(pagamento);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function obterEnvelopeRaw(getStore, envelopeId) {
  return new Promise((resolve, reject) => {
    const pedido = getStore(ENVELOPES).get(envelopeId);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

// ── API pública ─────────────────────────────────────────────────────────

/**
 * Regista uma nova dívida. Não move dinheiro nenhum — é só o compromisso.
 * Contacto é sempre opcional, mesmo em 'devem_me' (condiciona apenas o
 * botão de lembrete via WhatsApp, nunca a criação do registo).
 *
 * @param {{tipo:'devo'|'devem_me', nome:string, contacto?:string,
 *          valorOriginal:number, data:string, observacao?:string}} dados
 */
export async function criarDivida(dados) {
  if (!Object.values(TIPO_DIVIDA).includes(dados.tipo)) {
    throw erroValidacao(`Tipo de dívida inválido: ${dados.tipo}`);
  }
  if (!dados.nome || !dados.nome.trim()) {
    throw erroValidacao('A dívida precisa de um nome.');
  }
  if (!(dados.valorOriginal > 0)) {
    throw erroValidacao('O valor da dívida deve ser positivo.');
  }

  const divida = {
    id: gerarId(),
    tipo: dados.tipo,
    nome: dados.nome.trim(),
    contacto: dados.contacto ?? null,
    valorOriginal: arredondar(dados.valorOriginal),
    data: dados.data,
    observacao: dados.observacao ?? null,
    estado: ESTADO_DIVIDA.ABERTA,
    criadoEm: agoraISO(),
  };

  await guardar(DIVIDAS, divida);
  return divida;
}

/**
 * Edita campos descritivos da dívida (nome, contacto, observação).
 * Nunca altera valorOriginal, tipo ou estado por esta via — isso teria
 * de passar por um pagamento real ou por uma correção administrativa
 * fora do escopo desta função.
 */
export async function editarDivida(id, novosDados) {
  const divida = await obter(DIVIDAS, id);
  if (!divida) throw erroValidacao(`Dívida ${id} não encontrada.`);

  const atualizada = {
    ...divida,
    nome: novosDados.nome?.trim() ?? divida.nome,
    contacto: novosDados.contacto !== undefined ? novosDados.contacto : divida.contacto,
    observacao: novosDados.observacao !== undefined ? novosDados.observacao : divida.observacao,
  };

  await guardar(DIVIDAS, atualizada);
  return atualizada;
}

/**
 * Soma todos os pagamentos já registados para uma dívida.
 */
async function calcularTotalPago(dividaId) {
  const pagamentos = await obterPorIndice(DIVIDA_PAGAMENTOS, 'porDividaId', dividaId);
  return pagamentos.reduce((soma, p) => arredondar(soma + p.valor), 0);
}

/**
 * Calcula o saldo pendente de uma dívida (valorOriginal - total já pago).
 * @param {string} dividaId
 */
export async function calcularSaldoPendente(dividaId) {
  const divida = await obter(DIVIDAS, dividaId);
  if (!divida) throw erroValidacao(`Dívida ${dividaId} não encontrada.`);
  const totalPago = await calcularTotalPago(dividaId);
  return arredondar(divida.valorOriginal - totalPago);
}

/**
 * Regista um pagamento (parcial ou total) de uma dívida.
 *
 * Se tipo === 'devo': o dinheiro sai de um envelope (despesa real).
 * Se tipo === 'devem_me': o dinheiro entra como receita (vai para Sem Função).
 *
 * Tudo acontece numa única transação atómica: mover o dinheiro, gravar o
 * pagamento e atualizar o estado da dívida (fica 'paga' quando o saldo
 * pendente chega a zero ou menos).
 *
 * @param {{dividaId:string, valor:number, data:string,
 *          envelopeId?:string}} dados - envelopeId obrigatório apenas para 'devo'
 */
export async function registrarPagamentoDivida(dados) {
  if (!(dados.valor > 0)) throw erroValidacao('O valor do pagamento deve ser positivo.');

  return executarTransacao(STORES_PAGAMENTO, 'readwrite', async ({ getStore }) => {
    const divida = await obterDividaRaw(getStore, dados.dividaId);
    if (!divida) throw erroValidacao(`Dívida ${dados.dividaId} não encontrada.`);
    if (divida.estado === ESTADO_DIVIDA.PAGA) {
      throw erroValidacao('Esta dívida já está marcada como paga.');
    }

    if (divida.tipo === TIPO_DIVIDA.DEVO && !dados.envelopeId) {
      throw erroValidacao('É necessário indicar de qual envelope sai o pagamento.');
    }
    if (divida.tipo === TIPO_DIVIDA.DEVO) {
      const envelope = await obterEnvelopeRaw(getStore, dados.envelopeId);
      if (!envelope) throw erroValidacao(`Envelope ${dados.envelopeId} não encontrado.`);
    }

    const movimentacao = await processarMovimentacaoInterna(getStore, {
      tipo: divida.tipo === TIPO_DIVIDA.DEVO ? TIPO_MOVIMENTACAO.DESPESA : TIPO_MOVIMENTACAO.RECEITA,
      valor: dados.valor,
      data: dados.data,
      envelopeId: divida.tipo === TIPO_DIVIDA.DEVO ? dados.envelopeId : null,
      origemDescricao: divida.tipo === TIPO_DIVIDA.DEVEM_ME ? `Recebimento de ${divida.nome}` : null,
      observacao: divida.tipo === TIPO_DIVIDA.DEVO ? `Pagamento de dívida a ${divida.nome}` : null,
      origemModulo: ORIGEM_MODULO.DIVIDA,
      referenciaId: divida.id,
    });

    const pagamento = {
      id: gerarId(),
      dividaId: divida.id,
      valor: arredondar(dados.valor),
      data: dados.data,
      movimentacaoId: movimentacao.id,
    };
    await salvarPagamentoRaw(getStore, pagamento);

    const totalPagoAtual = arredondar(
      (await new Promise((resolve, reject) => {
        const idx = getStore(DIVIDA_PAGAMENTOS).index('porDividaId');
        const pedido = idx.getAll(divida.id);
        pedido.onsuccess = () => resolve(pedido.result.reduce((s, p) => s + p.valor, 0));
        pedido.onerror = () => reject(pedido.error);
      }))
    );
    const saldoPendente = arredondar(divida.valorOriginal - totalPagoAtual);

    const dividaAtualizada = {
      ...divida,
      estado: saldoPendente <= 0 ? ESTADO_DIVIDA.PAGA : ESTADO_DIVIDA.ABERTA,
    };
    await salvarDividaRaw(getStore, dividaAtualizada);

    return { pagamento, dividaAtualizada, saldoPendente: Math.max(saldoPendente, 0) };
  });
}

/**
 * Atalho para liquidar a dívida de uma vez: paga o saldo pendente inteiro
 * na chamada de registrarPagamentoDivida.
 */
export async function marcarDividaComoPaga({ dividaId, data, envelopeId }) {
  const saldoPendente = await calcularSaldoPendente(dividaId);
  if (saldoPendente <= 0) {
    throw erroValidacao('Esta dívida já não tem saldo pendente.');
  }
  return registrarPagamentoDivida({ dividaId, valor: saldoPendente, data, envelopeId });
}

/**
 * Lista dívidas de um tipo, cada uma já com saldoPendente calculado.
 * @param {'devo'|'devem_me'} [tipo] - se omitido, lista todos os tipos.
 */
export async function listarDividas(tipo) {
  const todas = await obterTodos(DIVIDAS);
  const filtradas = tipo ? todas.filter((d) => d.tipo === tipo) : todas;

  return Promise.all(
    filtradas.map(async (divida) => ({
      ...divida,
      saldoPendente: await calcularSaldoPendente(divida.id),
    }))
  );
}

/**
 * Histórico de pagamentos de uma dívida específica, mais recente primeiro.
 */
export async function historicoPagamentos(dividaId) {
  const pagamentos = await obterPorIndice(DIVIDA_PAGAMENTOS, 'porDividaId', dividaId);
  return pagamentos.sort((a, b) => new Date(b.data) - new Date(a.data));
}

/**
 * Gera o link de deep link do WhatsApp para lembrete de cobrança.
 * Só deve ser exposto na UI quando divida.contacto existir.
 *
 * @param {{nome:string, contacto:string}} divida
 * @param {number} saldoPendente
 * @returns {string|null} - null se não houver contacto
 */
export function gerarLinkWhatsApp(divida, saldoPendente) {
  if (!divida.contacto) return null;

  const numero = divida.contacto.replace(/\D/g, '');
  const mensagem =
    `Olá ${divida.nome}! Passando para lembrar do valor de ${saldoPendente} MT. ` +
    `Quando puderes acertar, agradeço :)`;

  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
}
