/**
 * Onboarding de 5 ecrãs: Boas-vindas, Pergunta de Ouro (Contas),
 * Primeira Missão (criar Envelope), Reservar Dinheiro, Conquista.
 * Fala em linguagem humana, nunca em termos técnicos do motor financeiro.
 */

import { definirPerfilInicial } from '../services/configuracaoService.js';
import { criarConta } from '../services/contaService.js';
import { registrarReceita, planejarParaEnvelope, formatarMesReferencia } from '../services/financeiroService.js';
import { criarEnvelope } from '../services/envelopeService.js';
import { criarCampoTexto, criarCampoValor, criarGrupoOpcoes } from '../components/input.js';
import { criarBotao } from '../components/button.js';
import { mostrarToast } from '../components/toast.js';

const SUGESTOES_CONTA_EXTRA = [
  { nome: 'M-Pesa', tipo: 'mpesa', icone: '📱' },
  { nome: 'e-Mola', tipo: 'emola', icone: '📲' },
  { nome: 'Banco', tipo: 'banco', icone: '🏦' },
];

const SUGESTOES_ENVELOPE = [
  { nome: 'Rancho', icone: '🍚' },
  { nome: 'Energia', icone: '⚡' },
  { nome: 'Transporte', icone: '🚌' },
  { nome: 'Emergência', icone: '🚨' },
];

let passoAtual = 1;
const estado = {
  nome: '',
  tema: 'claro',
  contasParaCriar: [],
  envelopeId: null,
  envelopeNome: '',
};

function criarIndicadorPassos() {
  const container = document.createElement('div');
  container.className = 'onboarding__passos';
  for (let i = 1; i <= 5; i += 1) {
    const ponto = document.createElement('span');
    ponto.className = `onboarding__ponto ${i === passoAtual ? 'onboarding__ponto--ativo' : ''}`.trim();
    container.append(ponto);
  }
  return container;
}

function criarTitulo(texto) {
  const h1 = document.createElement('h1');
  h1.className = 'titulo-ecra';
  h1.textContent = texto;
  return h1;
}

function criarDescricao(texto) {
  const p = document.createElement('p');
  p.className = 'texto-secundario';
  p.textContent = texto;
  return p;
}

function renderEcra1(container, avancar) {
  const campoNome = criarCampoTexto({ nome: 'nome', rotulo: 'Como te chamas?', opcional: true });
  const grupoTema = criarGrupoOpcoes({
    nome: 'tema',
    rotulo: 'Tema',
    opcoes: [
      { valor: 'claro', texto: 'Claro' },
      { valor: 'escuro', texto: 'Escuro' },
    ],
    valorSelecionado: estado.tema,
  });

  const botao = criarBotao({
    texto: 'Continuar',
    larguraTotal: true,
    aoClicar: () => {
      estado.nome = campoNome.input.value.trim();
      estado.tema = grupoTema.obterValor();
      avancar();
    },
  });

  container.replaceChildren(
    criarIndicadorPassos(),
    criarTitulo('Bem-vindo ao EveryMetical'),
    campoNome.elemento,
    grupoTema.elemento,
    botao
  );
}

function renderEcra2(container, avancar) {
  const titulo = criarTitulo('Onde está o teu dinheiro?');
  const descricao = criarDescricao('Diz-nos quanto tens agora. Podes juntar mais do que uma conta.');

  const campoCarteira = criarCampoValor({ nome: 'carteira', rotulo: '👛 Carteira (dinheiro físico)', valorInicial: 0 });

  const listaExtras = document.createElement('div');
  listaExtras.className = 'onboarding__contas-extra';

  const chips = document.createElement('div');
  chips.className = 'filtros-horizontais';

  function adicionarContaExtra(sugestao) {
    const linha = document.createElement('div');
    linha.className = 'onboarding__conta-extra-linha';

    const campo = criarCampoValor({ nome: 'valor-' + sugestao.tipo, rotulo: sugestao.icone + ' ' + sugestao.nome, valorInicial: 0 });
    linha.append(campo.elemento);
    listaExtras.append(linha);

    estado.contasParaCriar.push({ ...sugestao, input: campo.input });
  }

  SUGESTOES_CONTA_EXTRA.forEach((sugestao) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'filtro-pill';
    chip.textContent = '+ ' + sugestao.nome;
    chip.addEventListener('click', () => {
      adicionarContaExtra(sugestao);
      chip.disabled = true;
      chip.classList.add('filtro-pill--ativo');
    });
    chips.append(chip);
  });

  const botao = criarBotao({
    texto: 'Continuar',
    larguraTotal: true,
    aoClicar: async () => {
      const valorCarteira = Number(campoCarteira.input.value) || 0;

      const contaCarteira = await criarConta({ nome: 'Carteira', tipo: 'carteira', icone: '👛' });
      if (valorCarteira > 0) {
        await registrarReceita({
          valor: valorCarteira,
          contaId: contaCarteira.id,
          origemDescricao: 'Saldo inicial',
          data: new Date().toISOString(),
        });
      }

      for (const extra of estado.contasParaCriar) {
        const valorExtra = Number(extra.input.value) || 0;
        const contaCriada = await criarConta({ nome: extra.nome, tipo: extra.tipo, icone: extra.icone });
        if (valorExtra > 0) {
          await registrarReceita({
            valor: valorExtra,
            contaId: contaCriada.id,
            origemDescricao: 'Saldo inicial',
            data: new Date().toISOString(),
          });
        }
      }

      avancar();
    },
  });

  container.replaceChildren(criarIndicadorPassos(), titulo, descricao, campoCarteira.elemento, listaExtras, chips, botao);
}

function renderEcra3(container, avancar) {
  const titulo = criarTitulo('Vamos dar uma missão ao teu dinheiro');
  const descricao = criarDescricao('Um envelope é um destino para o teu dinheiro — um objetivo, uma conta a pagar, o que precisares.');

  const exemplos = document.createElement('div');
  exemplos.className = 'onboarding__exemplos';
  SUGESTOES_ENVELOPE.forEach((sugestao) => {
    const badge = document.createElement('span');
    badge.className = 'legenda';
    badge.textContent = sugestao.icone + ' ' + sugestao.nome + '  ';
    exemplos.append(badge);
  });

  const campoNome = criarCampoTexto({ nome: 'envelope-nome', rotulo: 'Nome do teu primeiro envelope' });

  const botao = criarBotao({
    texto: 'Criar Primeiro Envelope',
    larguraTotal: true,
    aoClicar: async () => {
      const nome = campoNome.input.value.trim();
      if (!nome) {
        mostrarToast('Dá um nome ao teu envelope.', { tipo: 'erro' });
        return;
      }
      const envelope = await criarEnvelope({ nome });
      estado.envelopeId = envelope.id;
      estado.envelopeNome = envelope.nome;
      avancar();
    },
  });

  container.replaceChildren(criarIndicadorPassos(), titulo, descricao, exemplos, campoNome.elemento, botao);
}

function renderEcra4(container, avancar) {
  const titulo = criarTitulo('Quanto queres reservar para ' + estado.envelopeNome + '?');
  const descricao = criarDescricao('O dinheiro não desaparece — apenas ganha uma missão. Podes ajustar isto sempre que quiseres.');

  const campoValor = criarCampoValor({ nome: 'valor-reserva', rotulo: 'Valor a reservar' });

  const botao = criarBotao({
    texto: 'Reservar Dinheiro',
    larguraTotal: true,
    aoClicar: async () => {
      const valor = Number(campoValor.input.value) || 0;
      if (valor > 0) {
        try {
          await planejarParaEnvelope({
            envelopeId: estado.envelopeId,
            valor,
            data: new Date().toISOString(),
            mesReferencia: formatarMesReferencia(new Date()),
          });
        } catch (erro) {
          mostrarToast(erro.message, { tipo: 'erro' });
          return;
        }
      }
      avancar();
    },
  });

  const botaoSaltar = criarBotao({
    texto: 'Decidir mais tarde',
    tipo: 'texto',
    aoClicar: avancar,
  });

  container.replaceChildren(criarIndicadorPassos(), titulo, descricao, campoValor.elemento, botao, botaoSaltar);
}

function renderEcra5(container, aoFinalizar) {
  const emoji = document.createElement('p');
  emoji.className = 'onboarding__emoji-grande';
  emoji.textContent = '🎉';

  const titulo = criarTitulo('Muito bem!');
  const descricao = criarDescricao('Agora o teu dinheiro já tem um objetivo. Já podes começar a registar despesas e acompanhar os teus gastos.');

  const botao = criarBotao({
    texto: 'Entrar no EveryMetical',
    larguraTotal: true,
    aoClicar: aoFinalizar,
  });

  container.replaceChildren(criarIndicadorPassos(), emoji, titulo, descricao, botao);
}

/**
 * Ponto de entrada único do onboarding. Controla os 5 passos internamente.
 *
 * @param {HTMLElement} container
 * @param {(dados: {nome: string, tema: string}) => Promise<void>} aoFinalizar
 *   - chamado no fim, para o app.js gravar o perfil e navegar para o Orçamento.
 */
export function renderOnboarding(container, aoFinalizar) {
  passoAtual = 1;

  function irParaPasso(numero) {
    passoAtual = numero;
    renderPassoAtual();
  }

  function renderPassoAtual() {
    if (passoAtual === 1) renderEcra1(container, () => irParaPasso(2));
    else if (passoAtual === 2) renderEcra2(container, () => irParaPasso(3));
    else if (passoAtual === 3) renderEcra3(container, () => irParaPasso(4));
    else if (passoAtual === 4) renderEcra4(container, () => irParaPasso(5));
    else if (passoAtual === 5) {
      renderEcra5(container, async () => {
        await definirPerfilInicial({ nome: estado.nome, tema: estado.tema });
        await aoFinalizar({ nome: estado.nome, tema: estado.tema });
      });
    }
  }

  renderPassoAtual();
}
