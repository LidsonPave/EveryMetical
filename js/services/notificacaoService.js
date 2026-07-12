/**
 * EveryMetical — notificacaoService.js
 *
 * Camada de composição: não lê nem escreve no IndexedDB diretamente.
 * Agrega informação dos outros services para montar a lista de alertas
 * do Dashboard. Calculado sob demanda (quando o Dashboard é aberto),
 * nunca por polling em segundo plano.
 */

import { obterDinheiroSemFuncao } from './financeiroService.js';
import { listarEnvelopes } from './envelopeService.js';
import { listarGruposComResumo } from './xitiqueService.js';
import { listarDividas } from './dividaService.js';
import { TIPO_DIVIDA, ESTADO_ENVELOPE } from '../utils/constants.js';

const TIPO_ALERTA = Object.freeze({
  DINHEIRO_SEM_FUNCAO: 'dinheiro_sem_funcao',
  ENVELOPE_NEGATIVO: 'envelope_negativo',
  ENVELOPE_ALERTA: 'envelope_alerta',
  XITIQUE_QUOTA_PENDENTE: 'xitique_quota_pendente',
  XITIQUE_VEZ_DE_RECEBER: 'xitique_vez_de_receber',
  DIVIDA_DEVO_PENDENTE: 'divida_devo_pendente',
});

const SEVERIDADE = Object.freeze({
  INFO: 'info',
  ALERTA: 'alerta',
  NEGATIVO: 'negativo',
});

const DIAS_ANTECEDENCIA_DIVIDA = 3;

/**
 * Monta a lista completa de alertas para o Dashboard.
 * Cada alerta: { tipo, mensagem, severidade, referenciaId }
 * Alertas só aparecem quando existe algo real que os justifique — nunca
 * uma lista vazia "reservando espaço".
 *
 * @returns {Promise<Array<{tipo:string, mensagem:string, severidade:string, referenciaId:string|null}>>}
 */
export async function listarAlertas() {
  const alertas = [];

  // Dinheiro Sem Função
  const semFuncao = await obterDinheiroSemFuncao();
  if (semFuncao > 0) {
    alertas.push({
      tipo: TIPO_ALERTA.DINHEIRO_SEM_FUNCAO,
      mensagem: `Tens ${semFuncao} MT sem função.`,
      severidade: SEVERIDADE.INFO,
      referenciaId: null,
    });
  }

  // Envelopes negativos / em alerta
  const envelopes = await listarEnvelopes();
  for (const envelope of envelopes) {
    if (envelope.estado === ESTADO_ENVELOPE.NEGATIVO) {
      alertas.push({
        tipo: TIPO_ALERTA.ENVELOPE_NEGATIVO,
        mensagem: `${envelope.nome} está ${Math.abs(envelope.saldo)} MT negativo.`,
        severidade: SEVERIDADE.NEGATIVO,
        referenciaId: envelope.id,
      });
    } else if (envelope.estado === ESTADO_ENVELOPE.ALERTA) {
      alertas.push({
        tipo: TIPO_ALERTA.ENVELOPE_ALERTA,
        mensagem: `${envelope.nome} está quase a acabar (restam ${envelope.saldo} MT).`,
        severidade: SEVERIDADE.ALERTA,
        referenciaId: envelope.id,
      });
    }
  }

  // Xitique: quota vencida/pendente e vez de receber
  const gruposXitique = await listarGruposComResumo();
  for (const resumo of gruposXitique) {
    if (resumo.proximaQuota?.vencido) {
      alertas.push({
        tipo: TIPO_ALERTA.XITIQUE_QUOTA_PENDENTE,
        mensagem: `A quota do Xitique "${resumo.nome}" está pendente.`,
        severidade: SEVERIDADE.ALERTA,
        referenciaId: resumo.grupoId,
      });
    }
    if (resumo.recebimento?.chegouAVez) {
      alertas.push({
        tipo: TIPO_ALERTA.XITIQUE_VEZ_DE_RECEBER,
        mensagem: `Chegou a tua vez de receber o Xitique "${resumo.nome}"!`,
        severidade: SEVERIDADE.INFO,
        referenciaId: resumo.grupoId,
      });
    }
  }

  // Dívidas "Devo" próximas do vencimento ou já vencidas
  const dividasDevo = await listarDividas(TIPO_DIVIDA.DEVO);
  const agora = new Date();
  for (const divida of dividasDevo) {
    if (divida.saldoPendente <= 0) continue;
    const dataVencimento = new Date(divida.data);
    const diffDias = Math.floor((dataVencimento - agora) / (1000 * 60 * 60 * 24));

    if (diffDias <= DIAS_ANTECEDENCIA_DIVIDA) {
      const mensagem =
        diffDias < 0
          ? `A dívida com ${divida.nome} já venceu.`
          : diffDias === 0
          ? `A dívida com ${divida.nome} vence hoje.`
          : `A dívida com ${divida.nome} vence em ${diffDias} dia(s).`;

      alertas.push({
        tipo: TIPO_ALERTA.DIVIDA_DEVO_PENDENTE,
        mensagem,
        severidade: diffDias < 0 ? SEVERIDADE.NEGATIVO : SEVERIDADE.ALERTA,
        referenciaId: divida.id,
      });
    }
  }

  return alertas;
}

/**
 * Atalho: verdadeiro se existir pelo menos um alerta ativo.
 * Útil para a UI decidir se mostra ou esconde a secção de alertas.
 */
export async function existemAlertas() {
  const alertas = await listarAlertas();
  return alertas.length > 0;
}
