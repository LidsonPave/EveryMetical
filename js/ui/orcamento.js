/**
 * Ecrã Orçamento — fusão do antigo Dashboard + Envelopes, com navegação
 * por mês. O saldo "disponível" de cada envelope passa a ser calculado
 * até ao mês selecionado (calcularSaldoEnvelopeNoMes), nunca o saldo
 * total contínuo — dinheiro planeado para meses futuros fica
 * matematicamente invisível em meses anteriores.
 */

import {
  calcularSaldoTotal,
  obterDinheiroSemFuncao,
  formatarMesReferencia,
} from '../services/financeiroService.js';
import { listarEnvelopesNoMes, criarEnvelope, editarEnvelope, historicoDoEnvelope } from '../services/envelopeService.js';
import { transferirEntreEnvelopes, planejarParaEnvelope } from '../services/financeiroService.js';
import { criarCard, criarCardResumo } from '../components/card.js';
import { criarBarraProgresso } from '../components/progress.js';
import { criarEstadoVazio } from '../components/emptyState.js';
import { criarBotao } from '../components/button.js';
import { criarCampoTexto, criarCampoValor } from '../components/input.js';
import { abrirBottomSheet, fecharBottomSheet } from '../components/bottomSheet.js';
import { mostrarToast } from '../components/toast.js';
import { formatarMoeda, formatarPercentagem, formatarDataRelativa } from '../utils/format.js';

const NOMES_MES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

let mesSelecionado = formatarMesReferencia(new Date());

function deslocarMes(mesReferencia, delta) {
  const [ano, mes] = mesReferencia.split('-').map(Number);
  const data = new Date(ano, mes - 1 + delta, 1);
  return formatarMesReferencia(data);
}

function rotuloMes(mesReferencia) {
  const [ano, mes] = mesReferencia.split('-').map(Number);
  return `${NOMES_MES[mes - 1]} ${ano}`;
}

/**
 * @param {HTMLElement} container
 */
export async function renderOrcamento(container) {
  const [saldoTotal, semFuncao, envelopesNoMes] = await Promise.all([
    calcularSaldoTotal(),
    obterDinheiroSemFuncao(),
    listarEnvelopesNoMes(mesSelecionado),
  ]);

  const planeadoNoMes = envelopesNoMes.reduce((soma, e) => soma + e.saldo, 0);

  const blocos = [
    criarSeletorMes(container),
    criarBlocoSaldoPrincipal(saldoTotal),
    criarGridResumo(planeadoNoMes, semFuncao),
  ];

  if (semFuncao > 0) {
    blocos.push(criarBannerSemFuncao(semFuncao, container));
  }

  blocos.push(criarListaEnvelopes(envelopesNoMes, container));

  container.replaceChildren(...blocos);
}

function criarSeletorMes(container) {
  const seletor = document.createElement('div');
  seletor.className = 'seletor-mes';

  const botaoAnterior = document.createElement('button');
  botaoAnterior.type = 'button';
  botaoAnterior.className = 'seletor-mes__seta';
  botaoAnterior.textContent = '←';
  botaoAnterior.setAttribute('aria-label', 'Mês anterior');
  botaoAnterior.addEventListener('click', async () => {
    mesSelecionado = deslocarMes(mesSelecionado, -1);
    await renderOrcamento(container);
  });

  const rotulo = document.createElement('p');
  rotulo.className = 'seletor-mes__rotulo';
  rotulo.textContent = rotuloMes(mesSelecionado);

  const botaoSeguinte = document.createElement('button');
  botaoSeguinte.type = 'button';
  botaoSeguinte.className = 'seletor-mes__seta';
  botaoSeguinte.textContent = '→';
  botaoSeguinte.setAttribute('aria-label', 'Mês seguinte');
  botaoSeguinte.addEventListener('click', async () => {
    mesSelecionado = deslocarMes(mesSelecionado, 1);
    await renderOrcamento(container);
  });

  seletor.append(botaoAnterior, rotulo, botaoSeguinte);
  return seletor;
}

function criarBlocoSaldoPrincipal(saldoTotal) {
  const rotulo = document.createElement('p');
  rotulo.className = 'texto-secundario';
  rotulo.textContent = 'Saldo disponível';

  const valor = document.createElement('p');
  valor.className = 'valor-principal';
  valor.textContent = formatarMoeda(saldoTotal);

  return criarCard({ conteudo: [rotulo, valor], classeExtra: 'card--saldo-principal' });
}

function criarGridResumo(planeadoNoMes, semFuncao) {
  const grid = document.createElement('div');
  grid.className = 'grid-resumo';
  grid.append(
    criarCardResumo({ titulo: 'Planeado no mês', valor: formatarMoeda(planeadoNoMes) }),
    criarCardResumo({ titulo: 'Sem função', valor: formatarMoeda(semFuncao) })
  );
  return grid;
}

function criarBannerSemFuncao(semFuncao, container) {
  const banner = document.createElement('div');
  banner.className = 'banner-sem-funcao';
  banner.setAttribute('role', 'button');
  banner.tabIndex = 0;

  const texto = document.createElement('p');
  texto.textContent = `💰 Tens ${formatarMoeda(semFuncao)} sem função. Toca para planear ${rotuloMes(mesSelecionado)}.`;

  banner.append(texto);
  banner.addEventListener('click', () => abrirFormularioPlanear(semFuncao, container));

  return banner;
}

function criarListaEnvelopes(envelopesNoMes, container) {
  const lista = document.createElement('div');
  lista.className = 'lista-envelopes';

  if (envelopesNoMes.length === 0) {
    lista.append(
      criarEstadoVazio({
        icone: '📦',
        titulo: 'Nenhum envelope ainda',
        descricao: 'Toca no + para criar o teu primeiro envelope.',
      })
    );
    return lista;
  }

  envelopesNoMes.forEach((envelope) => lista.append(criarCardEnvelope(envelope, container)));
  return lista;
}

function criarCardEnvelope(envelope, container) {
  const linhaTopo = document.createElement('div');
  linhaTopo.className = 'envelope-card__topo';

  const nome = document.createElement('span');
  nome.className = 'titulo-cartao';
  nome.textContent = `${envelope.emoji} ${envelope.nome}`;

  const saldo = document.createElement('span');
  saldo.className = `titulo-cartao ${envelope.estado === 'negativo' ? 'cor-negativo' : ''}`.trim();
  saldo.textContent = formatarMoeda(envelope.saldo);

  linhaTopo.append(nome, saldo);

  const elementosCard = [linhaTopo];
  const referencia = envelope.valorPlaneado ?? envelope.meta?.valor ?? null;

  const barra = criarBarraProgresso({
    valorAtual: envelope.saldo,
    valorReferencia: referencia,
    estado: envelope.estado,
  });
  elementosCard.push(barra);

  if (referencia) {
    const legenda = document.createElement('p');
    legenda.className = 'texto-secundario';
    legenda.textContent = `${formatarMoeda(envelope.saldo)} de ${formatarMoeda(referencia)} (${formatarPercentagem(envelope.saldo, referencia)}) — meta`;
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

  const legendaMes = document.createElement('p');
  legendaMes.className = 'texto-secundario';
  legendaMes.textContent = `Disponível até ${rotuloMes(mesSelecionado)}`;

  const botaoTransferir = criarBotao({
    texto: 'Transferir',
    tipo: 'secundario',
    aoClicar: () => abrirFormularioTransferencia(envelope, container),
  });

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

  abrirBottomSheet([titulo, saldo, legendaMes, botaoTransferir, tituloHistorico, listaHistorico]);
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
        await renderOrcamento(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campoNome.elemento, campoMeta.elemento, botaoConfirmar]);
}

async function abrirFormularioTransferencia(envelopeOrigem, container) {
  const todos = await listarEnvelopesNoMes(mesSelecionado);
  const destinos = todos.filter((e) => e.id !== envelopeOrigem.id);

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = `Transferir de ${envelopeOrigem.nome}`;

  if (destinos.length === 0) {
    abrirBottomSheet([titulo, document.createTextNode('Cria outro envelope para poderes transferir.')]);
    return;
  }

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
        await renderOrcamento(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, selectDestino, campoValor.elemento, botaoConfirmar]);
}

export async function abrirFormularioPlanear(semFuncaoDisponivel, container) {
  const envelopes = await listarEnvelopesNoMes(mesSelecionado);

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = `Planear para ${rotuloMes(mesSelecionado)}`;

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
          mesReferencia: mesSelecionado,
        });
        fecharBottomSheet();
        mostrarToast('Dinheiro planeado com sucesso!');
        await renderOrcamento(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, subtitulo, wrapperEnvelope, campoValor.elemento, botaoConfirmar]);
}

export function obterMesSelecionadoAtual() {
  return mesSelecionado;
}
