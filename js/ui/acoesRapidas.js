/**
 * Formulários de Nova Receita e Nova Despesa, acionados pelo botão "+"
 * em qualquer ecrã. Não pertencem a nenhuma rota específica.
 */

import { registrarReceita, registrarDespesa } from '../services/financeiroService.js';
import { listarEnvelopes } from '../services/envelopeService.js';
import { criarCampoTexto, criarCampoValor } from '../components/input.js';
import { criarBotao } from '../components/button.js';
import { abrirBottomSheet, fecharBottomSheet } from '../components/bottomSheet.js';
import { mostrarToast } from '../components/toast.js';

const ORIGENS_RECEITA_SUGERIDAS = ['Salário', 'Biscate', 'Venda', 'Presente', 'Recebimento de dívida'];

/**
 * @param {() => void} aoConcluir - chamado após sucesso, para o ecrã
 *   atual poder re-renderizar (ex: Dashboard atualizar o saldo).
 */
export function abrirFormularioReceita(aoConcluir) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = '💰 Nova Receita';

  const campoValor = criarCampoValor({ nome: 'valor', rotulo: 'Valor' });
  const campoOrigem = criarCampoTexto({
    nome: 'origem',
    rotulo: 'Origem',
    opcional: true,
    placeholder: ORIGENS_RECEITA_SUGERIDAS.join(' · '),
  });
  const campoObservacao = criarCampoTexto({ nome: 'observacao', rotulo: 'Observação', opcional: true });

  const botaoConfirmar = criarBotao({
    texto: 'Confirmar Receita',
    larguraTotal: true,
    aoClicar: async () => {
      const valor = Number(campoValor.input.value);
      if (!(valor > 0)) {
        mostrarToast('Introduz um valor válido.', { tipo: 'erro' });
        return;
      }
      try {
        await registrarReceita({
          valor,
          origemDescricao: campoOrigem.input.value.trim() || null,
          observacao: campoObservacao.input.value.trim() || null,
          data: new Date().toISOString(),
        });
        fecharBottomSheet();
        mostrarToast('Receita registada! Já podes distribuí-la pelos envelopes.');
        await aoConcluir();
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campoValor.elemento, campoOrigem.elemento, campoObservacao.elemento, botaoConfirmar]);
}

/**
 * @param {() => void} aoConcluir
 */
export async function abrirFormularioDespesa(aoConcluir) {
  const envelopes = await listarEnvelopes();

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = '💸 Nova Despesa';

  if (envelopes.length === 0) {
    const aviso = document.createElement('p');
    aviso.className = 'texto-secundario';
    aviso.textContent = 'Cria pelo menos um envelope antes de registar uma despesa.';
    abrirBottomSheet([titulo, aviso]);
    return;
  }

  const campoValor = criarCampoValor({ nome: 'valor', rotulo: 'Valor' });

  const rotuloEnvelope = document.createElement('label');
  rotuloEnvelope.className = 'campo-formulario__rotulo';
  rotuloEnvelope.textContent = 'Envelope';

  const selectEnvelope = document.createElement('select');
  selectEnvelope.className = 'campo-formulario__input';
  envelopes.forEach((e) => {
    const opcao = document.createElement('option');
    opcao.value = e.id;
    opcao.textContent = `${e.emoji} ${e.nome} (${e.saldo} MT)`;
    selectEnvelope.append(opcao);
  });

  const wrapperEnvelope = document.createElement('div');
  wrapperEnvelope.className = 'campo-formulario';
  wrapperEnvelope.append(rotuloEnvelope, selectEnvelope);

  const campoObservacao = criarCampoTexto({ nome: 'observacao', rotulo: 'Observação', opcional: true });

  const botaoConfirmar = criarBotao({
    texto: 'Confirmar Despesa',
    larguraTotal: true,
    aoClicar: async () => {
      const valor = Number(campoValor.input.value);
      if (!(valor > 0)) {
        mostrarToast('Introduz um valor válido.', { tipo: 'erro' });
        return;
      }
      try {
        await registrarDespesa({
          valor,
          envelopeId: selectEnvelope.value,
          observacao: campoObservacao.input.value.trim() || null,
          data: new Date().toISOString(),
        });
        fecharBottomSheet();
        mostrarToast('Despesa registada.');
        await aoConcluir();
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campoValor.elemento, wrapperEnvelope, campoObservacao.elemento, botaoConfirmar]);
}
