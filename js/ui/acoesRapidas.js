/**
 * Formulários de Nova Receita e Nova Despesa, acionados pelo botão "+"
 * em qualquer ecrã. Não pertencem a nenhuma rota específica.
 */

import { registrarReceita, registrarDespesa } from '../services/financeiroService.js';
import { listarEnvelopes } from '../services/envelopeService.js';
import { listarContas } from '../services/contaService.js';
import { criarCampoTexto, criarCampoValor } from '../components/input.js';
import { criarBotao } from '../components/button.js';
import { abrirBottomSheet, fecharBottomSheet } from '../components/bottomSheet.js';
import { mostrarToast } from '../components/toast.js';

const ORIGENS_RECEITA_SUGERIDAS = ['Salário', 'Biscate', 'Venda', 'Presente', 'Recebimento de dívida'];

function criarSelectConta(contas) {
  const rotulo = document.createElement('label');
  rotulo.className = 'campo-formulario__rotulo';
  rotulo.textContent = 'Conta';

  const select = document.createElement('select');
  select.className = 'campo-formulario__input';
  contas.forEach((c) => {
    const opcao = document.createElement('option');
    opcao.value = c.id;
    opcao.textContent = c.icone + ' ' + c.nome + ' (' + c.saldo + ' MT)';
    select.append(opcao);
  });

  const wrapper = document.createElement('div');
  wrapper.className = 'campo-formulario';
  wrapper.append(rotulo, select);

  return { elemento: wrapper, select };
}

/**
 * @param {() => void} aoConcluir - chamado após sucesso, para o ecrã
 *   atual poder re-renderizar.
 */
export async function abrirFormularioReceita(aoConcluir) {
  const contas = await listarContas();

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = '💰 Nova Receita';

  if (contas.length === 0) {
    const aviso = document.createElement('p');
    aviso.className = 'texto-secundario';
    aviso.textContent = 'Cria uma conta antes de registar uma receita.';
    abrirBottomSheet([titulo, aviso]);
    return;
  }

  const campoValor = criarCampoValor({ nome: 'valor', rotulo: 'Valor' });
  const { elemento: elementoConta, select: selectConta } = criarSelectConta(contas);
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
          contaId: selectConta.value,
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

  abrirBottomSheet([
    titulo,
    campoValor.elemento,
    elementoConta,
    campoOrigem.elemento,
    campoObservacao.elemento,
    botaoConfirmar,
  ]);
}

/**
 * @param {() => void} aoConcluir
 */
export async function abrirFormularioDespesa(aoConcluir) {
  const [envelopes, contas] = await Promise.all([listarEnvelopes(), listarContas()]);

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

  if (contas.length === 0) {
    const aviso = document.createElement('p');
    aviso.className = 'texto-secundario';
    aviso.textContent = 'Cria uma conta antes de registar uma despesa.';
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
    opcao.textContent = e.emoji + ' ' + e.nome + ' (' + e.saldo + ' MT)';
    selectEnvelope.append(opcao);
  });

  const wrapperEnvelope = document.createElement('div');
  wrapperEnvelope.className = 'campo-formulario';
  wrapperEnvelope.append(rotuloEnvelope, selectEnvelope);

  const { elemento: elementoConta, select: selectConta } = criarSelectConta(contas);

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
          contaId: selectConta.value,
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

  abrirBottomSheet([
    titulo,
    campoValor.elemento,
    wrapperEnvelope,
    elementoConta,
    campoObservacao.elemento,
    botaoConfirmar,
  ]);
}
