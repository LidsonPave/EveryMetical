/**
 * Ecrã Contas. Lista as Contas (onde o dinheiro está fisicamente
 * guardado) com saldo atualizado manualmente. Distinto dos Envelopes
 * (para que serve o dinheiro).
 */

import {
  listarContas,
  criarConta,
  editarConta,
  SUGESTOES_CONTA,
} from '../services/contaService.js';
import { transferirEntreContas } from '../services/financeiroService.js';
import { criarCard } from '../components/card.js';
import { criarEstadoVazio } from '../components/emptyState.js';
import { criarBotao } from '../components/button.js';
import { criarCampoValor } from '../components/input.js';
import { abrirBottomSheet, fecharBottomSheet } from '../components/bottomSheet.js';
import { mostrarToast } from '../components/toast.js';
import { formatarMoeda } from '../utils/format.js';

export async function renderContas(container) {
  const contas = await listarContas();
  const saldoLiquido = contas.reduce((soma, c) => soma + c.saldo, 0);

  const cartaoSaldo = criarCard({
    conteudo: [
      criarParagrafo('Saldo líquido total', 'texto-secundario'),
      criarParagrafo(formatarMoeda(saldoLiquido), 'valor-principal'),
    ],
    classeExtra: 'card--saldo-principal',
  });

  const lista = document.createElement('div');
  lista.className = 'lista-envelopes';

  if (contas.length === 0) {
    lista.append(
      criarEstadoVazio({
        icone: '🏦',
        titulo: 'Nenhuma conta ainda',
        descricao: 'Toca no + acima para adicionares a tua primeira conta.',
      })
    );
  } else {
    contas.forEach((conta) => lista.append(criarCardConta(conta, container)));
  }

  container.replaceChildren(cartaoSaldo, lista);
}

function criarParagrafo(texto, classe) {
  const p = document.createElement('p');
  p.className = classe;
  p.textContent = texto;
  return p;
}

function criarCardConta(conta, container) {
  const linha = document.createElement('div');
  linha.className = 'envelope-card__topo';

  const nome = document.createElement('span');
  nome.className = 'titulo-cartao';
  nome.textContent = conta.icone + ' ' + conta.nome;

  const saldo = document.createElement('span');
  saldo.className = ('titulo-cartao ' + (conta.saldo < 0 ? 'cor-negativo' : '')).trim();
  saldo.textContent = formatarMoeda(conta.saldo);

  linha.append(nome, saldo);

  return criarCard({
    conteudo: [linha],
    aoClicar: () => abrirDetalheConta(conta, container),
  });
}

function abrirDetalheConta(conta, container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = conta.icone + ' ' + conta.nome;

  const saldo = document.createElement('p');
  saldo.className = 'valor-principal';
  saldo.textContent = formatarMoeda(conta.saldo);

  const botaoTransferir = criarBotao({
    texto: 'Transferir para outra conta',
    tipo: 'secundario',
    larguraTotal: true,
    aoClicar: () => abrirFormularioTransferenciaConta(conta, container),
  });

  const botaoRenomear = criarBotao({
    texto: 'Renomear',
    tipo: 'texto',
    aoClicar: () => abrirFormularioRenomearConta(conta, container),
  });

  abrirBottomSheet([titulo, saldo, botaoTransferir, botaoRenomear]);
}

function abrirFormularioRenomearConta(conta, container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Renomear Conta';

  const input = document.createElement('input');
  input.className = 'campo-formulario__input';
  input.value = conta.nome;

  const botaoConfirmar = criarBotao({
    texto: 'Guardar',
    larguraTotal: true,
    aoClicar: async () => {
      const nome = input.value.trim();
      if (!nome) {
        mostrarToast('O nome não pode ficar vazio.', { tipo: 'erro' });
        return;
      }
      try {
        await editarConta(conta.id, { nome });
        fecharBottomSheet();
        mostrarToast('Conta atualizada.');
        await renderContas(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, input, botaoConfirmar]);
}

async function abrirFormularioTransferenciaConta(contaOrigem, container) {
  const todas = await listarContas();
  const destinos = todas.filter((c) => c.id !== contaOrigem.id);

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Transferir de ' + contaOrigem.nome;

  if (destinos.length === 0) {
    abrirBottomSheet([titulo, document.createTextNode('Cria outra conta para poderes transferir.')]);
    return;
  }

  const selectDestino = document.createElement('select');
  selectDestino.className = 'campo-formulario__input';
  destinos.forEach((c) => {
    const opcao = document.createElement('option');
    opcao.value = c.id;
    opcao.textContent = c.icone + ' ' + c.nome;
    selectDestino.append(opcao);
  });

  const campoValor = criarCampoValor({ nome: 'valor', rotulo: 'Valor a transferir' });

  const botaoConfirmar = criarBotao({
    texto: 'Confirmar Transferência',
    larguraTotal: true,
    aoClicar: async () => {
      const valor = Number(campoValor.input.value);
      if (!(valor > 0)) {
        mostrarToast('Introduz um valor válido.', { tipo: 'erro' });
        return;
      }
      try {
        await transferirEntreContas({
          contaOrigemId: contaOrigem.id,
          contaDestinoId: selectDestino.value,
          valor,
          data: new Date().toISOString(),
        });
        fecharBottomSheet();
        mostrarToast('Transferência concluída.');
        await renderContas(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, selectDestino, campoValor.elemento, botaoConfirmar]);
}

export async function abrirFormularioNovaConta(container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Nova Conta';

  const chips = document.createElement('div');
  chips.className = 'filtros-horizontais';

  SUGESTOES_CONTA.forEach((sugestao) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'filtro-pill';
    chip.textContent = sugestao.icone + ' ' + sugestao.nome;
    chip.addEventListener('click', async () => {
      try {
        await criarConta(sugestao);
        fecharBottomSheet();
        mostrarToast('Conta "' + sugestao.nome + '" criada!');
        await renderContas(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    });
    chips.append(chip);
  });

  const separador = document.createElement('p');
  separador.className = 'texto-secundario';
  separador.textContent = 'Ou cria uma conta personalizada:';

  const input = document.createElement('input');
  input.className = 'campo-formulario__input';
  input.placeholder = 'Nome da conta';

  const botaoConfirmar = criarBotao({
    texto: 'Criar Conta',
    larguraTotal: true,
    aoClicar: async () => {
      const nome = input.value.trim();
      if (!nome) {
        mostrarToast('Dá um nome à conta.', { tipo: 'erro' });
        return;
      }
      try {
        await criarConta({ nome, tipo: 'outro', icone: '💰' });
        fecharBottomSheet();
        mostrarToast('Conta criada!');
        await renderContas(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, chips, separador, input, botaoConfirmar]);
}
