/**
 * CRUD de Contas (Carteira, M-Pesa, e-Mola, Bancos). Onde o dinheiro
 * está fisicamente guardado — distinto dos Envelopes (para que serve).
 * O saldo é sempre atualizado manualmente pelo utilizador; não há
 * sincronização automática nesta versão PWA.
 */

import { obter, obterTodos, guardar, eliminar } from '../database/db.js';
import { STORES } from '../database/schema.js';

const { CONTAS } = STORES;

/**
 * Sugestões rápidas para o mercado moçambicano — o utilizador escolhe
 * quais quer criar; nenhuma é criada automaticamente exceto "Carteira"
 * (feita no onboarding).
 */
export const SUGESTOES_CONTA = Object.freeze([
  { nome: 'Carteira', tipo: 'carteira', icone: '👛' },
  { nome: 'M-Pesa', tipo: 'mpesa', icone: '📱' },
  { nome: 'e-Mola', tipo: 'emola', icone: '📲' },
  { nome: 'Millennium BIM', tipo: 'banco', icone: '🏦' },
  { nome: 'BCI', tipo: 'banco', icone: '🏦' },
  { nome: 'Standard Bank', tipo: 'banco', icone: '🏦' },
]);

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
 * Cria uma nova Conta com o saldo inicial indicado pelo utilizador
 * (a "Pergunta de Ouro": quanto tens agora nesta conta).
 *
 * @param {{nome:string, tipo?:string, icone?:string, saldoInicial?:number}} dados
 */
export async function criarConta(dados) {
  if (!dados.nome || !dados.nome.trim()) {
    throw erroValidacao('A conta precisa de um nome.');
  }

  const todas = await obterTodos(CONTAS);
  const proximaOrdem = todas.length;

  const conta = {
    id: gerarId(),
    nome: dados.nome.trim(),
    tipo: dados.tipo ?? 'outro',
    icone: dados.icone ?? '💰',
    saldo: dados.saldoInicial ?? 0,
    ordem: proximaOrdem,
    criadoEm: agoraISO(),
    atualizadoEm: agoraISO(),
  };

  await guardar(CONTAS, conta);
  return conta;
}

/**
 * Edita campos descritivos (nome, ícone). O saldo NUNCA é editado
 * diretamente aqui — só através do motor financeiro (Receita, Despesa,
 * Transferência entre Contas), para o histórico refletir sempre a
 * origem real de cada mudança de saldo.
 */
export async function editarConta(id, novosDados) {
  const conta = await obter(CONTAS, id);
  if (!conta) throw erroValidacao(`Conta ${id} não encontrada.`);

  if ('saldo' in novosDados) {
    throw erroValidacao('O saldo de uma conta não pode ser editado diretamente.');
  }

  const atualizada = {
    ...conta,
    nome: novosDados.nome?.trim() ?? conta.nome,
    icone: novosDados.icone ?? conta.icone,
    atualizadoEm: agoraISO(),
  };

  await guardar(CONTAS, atualizada);
  return atualizada;
}

/**
 * Elimina uma Conta. Só permitido com saldo exatamente 0 — eliminar
 * uma conta com saldo faria dinheiro real "desaparecer" sem rasto.
 */
export async function eliminarConta(id) {
  const conta = await obter(CONTAS, id);
  if (!conta) throw erroValidacao(`Conta ${id} não encontrada.`);

  if (conta.saldo !== 0) {
    throw erroValidacao(
      `A conta "${conta.nome}" tem saldo de ${conta.saldo} MT. Transfere o dinheiro antes de eliminar.`
    );
  }

  await eliminar(CONTAS, id);
}

export async function listarContas() {
  const contas = await obterTodos(CONTAS);
  return contas.sort((a, b) => a.ordem - b.ordem);
}

export async function obterConta(id) {
  return obter(CONTAS, id);
}

/**
 * Soma o saldo de todas as Contas — deve ser sempre igual ao Saldo Total
 * derivado de Envelopes + Sem Função (Regra 8/13, agora sob duas óticas).
 */
export async function calcularSaldoTotalContas() {
  const contas = await obterTodos(CONTAS);
  return contas.reduce((soma, c) => soma + c.saldo, 0);
}
