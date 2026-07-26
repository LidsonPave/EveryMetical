/**
 * Ecrã de Envelopes. Lista todos os envelopes com saldo, meta e estado
 * visual; permite criar, editar, transferir e consultar histórico.
 */

import {
  listarEnvelopes,
  criarEnvelope,
  editarEnvelope,
  historicoDoEnvelope,
} from '../services/envelopeService.js';
import { transferirEntreEnvelopes, planejarParaEnvelope, obterDinheiroSemFuncao, formatarMesReferencia } from '../services/financeiroService.js';
import { criarCard } from '../components/card.js';
import { criarBarraProgresso } from '../components/progress.js';
import { criarEstadoVazio } from '../components/emptyState.js';
import { criarBotao } from '../components/button.js';
import { criarCampoTexto, criarCampoValor } from '../components/input.js';
import { abrirBottomSheet, fecharBottomSheet } from '../components/bottomSheet.js';
import { mostrarToast } from '../components/toast.js';
import { formatarMoeda, formatarPercentagem, formatarDataRelativa } from '../utils/format.js';

/**
 * @param {HTMLElement} container
 */
export async function renderEnvelopes(container) {
  const [envelopes, semFuncao] = await Promise.all([listarEnvelopes(), obterDinheiroSemFuncao()]);

  const blocos = [];

  if (semFuncao > 0) {
    blocos.push(criarBannerSemFuncao(semFuncao, container));
  }

  const lista = document.createElement('div');
  lista.className = 'lista-envelopes';
  blocos.push(lista);

  if (envelopes.length === 0) {
    lista.append(
      criarEstadoVazio({
        icone: '📦',
        titulo: 'Nenhum envelope ainda',
        descricao: 'Toca no + acima para criar o teu primeiro envelope.',
      })
    );
  } else {
    envelopes.forEach((envelope) => lista.append(criarCardEnvelope(envelope, container)));
  }

  container.replaceChildren(...blocos);
}

function criarCardEnvelope(envelope, container) {
  const linhaTopo = document.createElement('div');
  linhaTopo.className = 'envelope-card__topo';

  const nome = document.createElement('span');
  nome.className = 'titulo-cartao';
  nome.textContent = `${envelope.emoji} ${envelope.nome}`;

  const saldo = document.createElement('span');
  saldo.className = `titulo-cartao ${
    envelope.estado === 'negativo' ? 'cor-negativo' : ''
  }`.trim();
  saldo.textContent = formatarMoeda(envelope.saldo);

  linhaTopo.append(nome, saldo);

  const elementosCard = [linhaTopo];

  const referencia = envelope.valorPlaneado ?? envelope.meta?.valor ?? null;

  // A barra aparece sempre, mesmo sem meta/valor planeado (fica vazia e
  // neutra nesse caso), para manter a lista visualmente consistente —
  // nenhum envelope parece "desativado" por falta de referência.
  const barra = criarBarraProgresso({
    valorAtual: envelope.saldo,
    valorReferencia: referencia,
    estado: envelope.estado,
  });
  elementosCard.push(barra);

  if (referencia) {
    const legenda = document.createElement('p');
    legenda.className = 'texto-secundario';
    legenda.textContent = envelope.meta
      ? `${formatarMoeda(envelope.saldo)} de ${formatarMoeda(referencia)} (${formatarPercentagem(envelope.saldo, referencia)})`
      : `Restam ${formatarMoeda(envelope.saldo)} de ${formatarMoeda(referencia)}`;
    elementosCard.push(legenda);
  } else if (envelope.estado === 'negativo') {
    const aviso = document.createElement('p');
    aviso.className = 'texto-secundario cor-negativo';
    aviso.textContent = 'Precisa de ajuste';
    elementosCard.push(aviso);
  }

  return criarCard({
    conteudo: elementosCard,
    aoClicar: () => abrirDetalheEnvelope(envelope, container),
  });
}

async function abrirDetalheEnvelope(envelope, container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = `${envelope.emoji} ${envelope.nome}`;

  const saldo = document.createElement('p');
  saldo.className = 'valor-principal';
  saldo.textContent = formatarMoeda(envelope.saldo);

  const botaoEditar = criarBotao({
    texto: 'Editar nome',
    tipo: 'secundario',
    aoClicar: () => abrirFormularioEditarEnvelope(envelope, container),
  });

  const botaoTransferir = criarBotao({
    texto: 'Transferir',
    tipo: 'secundario',
    aoClicar: () => abrirFormularioTransferencia(envelope, container),
  });

  const linhaBotoes = document.createElement('div');
  linhaBotoes.className = 'linha-botoes';
  linhaBotoes.append(botaoEditar, botaoTransferir);

  const tituloHistorico = document.createElement('p');
  tituloHistorico.className = 'titulo-secao';
  tituloHistorico.textContent = 'Histórico';

  const historico = await historicoDoEnvelope(envelope.id);
  const listaHistorico = document.createElement('div');
  listaHistorico.className = 'lista-historico';

  if (historico.length === 0) {
    listaHistorico.append(criarEstadoVazio({ icone: '📜', titulo: 'Sem movimentações ainda' }));
  } else {
    historico.slice(0, 10).forEach((mov) => {
      const linha = document.createElement('div');
      linha.className = 'linha-historico';
      linha.textContent = `${formatarDataRelativa(mov.data)} — ${mov.tipo} — ${formatarMoeda(mov.valor)}`;
      listaHistorico.append(linha);
    });
  }

  abrirBottomSheet([titulo, saldo, linhaBotoes, tituloHistorico, listaHistorico]);
}

export function abrirFormularioNovoEnvelope(container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Novo Envelope';

  const campoNome = criarCampoTexto({ nome: 'nome', rotulo: 'Nome do envelope' });
  const campoMeta = criarCampoValor({ nome: 'meta', rotulo: 'Meta ou valor planeado', opcional: true });

  const botaoConfirmar = criarBotao({
    texto: 'Criar Envelope',
    larguraTotal: true,
    aoClicar: async () => {
      const nome = campoNome.input.value.trim();
      if (!nome) {
        mostrarToast('Dá um nome ao envelope.', { tipo: 'erro' });
        return;
      }
      const valorMeta = campoMeta.input.value ? Number(campoMeta.input.value) : null;

      try {
        await criarEnvelope({ nome, valorPlaneado: valorMeta });
        fecharBottomSheet();
        mostrarToast('Envelope criado!');
        await renderEnvelopes(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campoNome.elemento, campoMeta.elemento, botaoConfirmar]);
}

function abrirFormularioEditarEnvelope(envelope, container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Editar Envelope';

  const campoNome = criarCampoTexto({ nome: 'nome', rotulo: 'Nome do envelope', valorInicial: envelope.nome });

  const botaoConfirmar = criarBotao({
    texto: 'Guardar',
    larguraTotal: true,
    aoClicar: async () => {
      const nome = campoNome.input.value.trim();
      if (!nome) {
        mostrarToast('O nome não pode ficar vazio.', { tipo: 'erro' });
        return;
      }
      try {
        await editarEnvelope(envelope.id, { nome });
        fecharBottomSheet();
        mostrarToast('Envelope atualizado.');
        await renderEnvelopes(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campoNome.elemento, botaoConfirmar]);
}

async function abrirFormularioTransferencia(envelopeOrigem, container) {
  const todos = await listarEnvelopes();
  const destinos = todos.filter((e) => e.id !== envelopeOrigem.id);

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = `Transferir de ${envelopeOrigem.nome}`;

  const selectDestino = document.createElement('select');
  selectDestino.className = 'campo-formulario__input';
  destinos.forEach((e) => {
    const opcao = document.createElement('option');
    opcao.value = e.id;
    opcao.textContent = `${e.emoji} ${e.nome}`;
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
        await transferirEntreEnvelopes({
          envelopeOrigemId: envelopeOrigem.id,
          envelopeDestinoId: selectDestino.value,
          valor,
          data: new Date().toISOString(),
        });
        fecharBottomSheet();
        mostrarToast('Transferência concluída.');
        await renderEnvelopes(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, selectDestino, campoValor.elemento, botaoConfirmar]);
}

function criarBannerSemFuncao(semFuncao, container) {
  const banner = document.createElement('div');
  banner.className = 'banner-sem-funcao';
  banner.setAttribute('role', 'button');
  banner.tabIndex = 0;

  const texto = document.createElement('p');
  texto.textContent = `💰 Tens ${formatarMoeda(semFuncao)} sem função. Toca para planear.`;

  banner.append(texto);
  banner.addEventListener('click', () => abrirFormularioPlanear(semFuncao, container));

  return banner;
}

/**
 * @param {number} semFuncaoDisponivel
 * @param {HTMLElement} container
 */
export async function abrirFormularioPlanear(semFuncaoDisponivel, container, mesReferencia = formatarMesReferencia(new Date())) {
  const envelopes = await listarEnvelopes();

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Planear dinheiro';

  const subtitulo = document.createElement('p');
  subtitulo.className = 'texto-secundario';
  subtitulo.textContent = `Tens ${formatarMoeda(semFuncaoDisponivel)} sem função para distribuir.`;

  if (envelopes.length === 0) {
    abrirBottomSheet([titulo, subtitulo]);
    mostrarToast('Cria um envelope antes de planear.', { tipo: 'info' });
    return;
  }

  const rotuloEnvelope = document.createElement('label');
  rotuloEnvelope.className = 'campo-formulario__rotulo';
  rotuloEnvelope.textContent = 'Envelope';

  const selectEnvelope = document.createElement('select');
  selectEnvelope.className = 'campo-formulario__input';
  envelopes.forEach((e) => {
    const opcao = document.createElement('option');
    opcao.value = e.id;
    opcao.textContent = `${e.emoji} ${e.nome} (${formatarMoeda(e.saldo)})`;
    selectEnvelope.append(opcao);
  });

  const wrapperEnvelope = document.createElement('div');
  wrapperEnvelope.className = 'campo-formulario';
  wrapperEnvelope.append(rotuloEnvelope, selectEnvelope);

  const campoValor = criarCampoValor({ nome: 'valor', rotulo: 'Valor a planear' });

  const botaoConfirmar = criarBotao({
    texto: 'Confirmar Planeamento',
    larguraTotal: true,
    aoClicar: async () => {
      const valor = Number(campoValor.input.value);
      if (!(valor > 0)) {
        mostrarToast('Introduz um valor válido.', { tipo: 'erro' });
        return;
      }
      try {
        await planejarParaEnvelope({
          envelopeId: selectEnvelope.value,
          valor,
          data: new Date().toISOString(),
          mesReferencia,
        });
        fecharBottomSheet();
        mostrarToast('Dinheiro planeado com sucesso!');
        await renderEnvelopes(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, subtitulo, wrapperEnvelope, campoValor.elemento, botaoConfirmar]);
}
