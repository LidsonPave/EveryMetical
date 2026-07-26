/**
 * Ecrã de Movimentações. Histórico completo com filtros, pesquisa,
 * edição (valor/data/observação) e eliminação com confirmação.
 */

import { obterTodos } from '../database/db.js';
import { STORES } from '../database/schema.js';
import { editarMovimentacao, eliminarMovimentacao } from '../services/financeiroService.js';
import { listarEnvelopes } from '../services/envelopeService.js';
import { criarCard } from '../components/card.js';
import { criarEstadoVazio } from '../components/emptyState.js';
import { criarCampoTexto, criarCampoValor } from '../components/input.js';
import { criarBotao } from '../components/button.js';
import { abrirBottomSheet, fecharBottomSheet } from '../components/bottomSheet.js';
import { confirmarComModal } from '../components/modal.js';
import { mostrarToast } from '../components/toast.js';
import { formatarMoeda, formatarDataRelativa, descreverMovimentacao } from '../utils/format.js';

const FILTROS_TEMPO = ['todos', 'hoje', 'semana', 'mes'];
const FILTROS_TIPO = ['todos', 'receita', 'despesa'];

let estadoFiltroTempo = 'todos';
let estadoFiltroTipo = 'todos';
let estadoTermoPesquisa = '';

/**
 * @param {HTMLElement} container
 */
export async function renderMovimentacoes(container) {
  const [movimentacoes, envelopes] = await Promise.all([
    obterTodos(STORES.MOVIMENTACOES),
    listarEnvelopes(),
  ]);

  const mapaEnvelopes = new Map(envelopes.map((e) => [e.id, e]));

  const titulo = document.createElement('h1');
  titulo.className = 'titulo-ecra';
  titulo.textContent = 'Movimentações';

  const campoPesquisa = criarCampoTexto({
    nome: 'pesquisa',
    rotulo: 'Pesquisar',
    opcional: true,
    valorInicial: estadoTermoPesquisa,
    placeholder: 'Nome, origem ou observação…',
  });
  campoPesquisa.input.addEventListener('input', () => {
    estadoTermoPesquisa = campoPesquisa.input.value;
    renderizarLista();
  });

  const filtrosTempo = criarFiltros(FILTROS_TEMPO, estadoFiltroTempo, (valor) => {
    estadoFiltroTempo = valor;
    renderizarLista();
  }, {
    todos: 'Todos',
    hoje: 'Hoje',
    semana: 'Semana',
    mes: 'Mês',
  });

  const filtrosTipo = criarFiltros(FILTROS_TIPO, estadoFiltroTipo, (valor) => {
    estadoFiltroTipo = valor;
    renderizarLista();
  }, {
    todos: 'Ver Todas',
    receita: 'Receitas',
    despesa: 'Despesas',
  });

  const listaContainer = document.createElement('div');
  listaContainer.className = 'lista-movimentacoes';

  function renderizarLista() {
    const filtradas = filtrarMovimentacoes(movimentacoes, {
      tempo: estadoFiltroTempo,
      tipo: estadoFiltroTipo,
      termo: estadoTermoPesquisa,
      mapaEnvelopes,
    });

    listaContainer.replaceChildren();

    if (filtradas.length === 0) {
      listaContainer.append(
        criarEstadoVazio({
          icone: '📜',
          titulo: 'Nenhuma movimentação encontrada',
          descricao: 'Ajusta os filtros ou a pesquisa.',
        })
      );
      return;
    }

    filtradas
      .sort((a, b) => new Date(b.data) - new Date(a.data))
      .forEach((mov) => {
        listaContainer.append(criarCardMovimentacao(mov, mapaEnvelopes, container));
      });
  }

  renderizarLista();

  container.replaceChildren(titulo, campoPesquisa.elemento, filtrosTempo, filtrosTipo, listaContainer);
}

function filtrarMovimentacoes(movimentacoes, { tempo, tipo, termo, mapaEnvelopes }) {
  const agora = new Date();
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const inicioSemana = new Date(inicioHoje);
  inicioSemana.setDate(inicioHoje.getDate() - inicioHoje.getDay());
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);

  return movimentacoes.filter((mov) => {
    if (tipo !== 'todos' && mov.tipo !== tipo) return false;

    const dataMov = new Date(mov.data);
    if (tempo === 'hoje' && dataMov < inicioHoje) return false;
    if (tempo === 'semana' && dataMov < inicioSemana) return false;
    if (tempo === 'mes' && dataMov < inicioMes) return false;

    if (termo.trim()) {
      const nomeEnvelopeOrigem = mov.envelopeId ? mapaEnvelopes.get(mov.envelopeId)?.nome ?? '' : '';
      const nomeEnvelopeTransferencia = [mov.envelopeOrigemId, mov.envelopeDestinoId]
        .map((id) => (id ? mapaEnvelopes.get(id)?.nome ?? '' : ''))
        .join(' ');

      const alvo = `${mov.origemDescricao ?? ''} ${mov.observacao ?? ''} ${nomeEnvelopeOrigem} ${nomeEnvelopeTransferencia} ${mov.valor}`
        .toLowerCase();

      if (!alvo.includes(termo.trim().toLowerCase())) return false;
    }

    return true;
  });
}

function criarFiltros(valores, ativo, aoSelecionar, rotulos) {
  const container = document.createElement('div');
  container.className = 'filtros-horizontais';

  const botoes = valores.map((valor) => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = `filtro-pill ${valor === ativo ? 'filtro-pill--ativo' : ''}`.trim();
    botao.textContent = rotulos[valor];
    botao.addEventListener('click', () => {
      botoes.forEach((b) => b.classList.remove('filtro-pill--ativo'));
      botao.classList.add('filtro-pill--ativo');
      aoSelecionar(valor);
    });
    container.append(botao);
    return botao;
  });

  return container;
}

function criarCardMovimentacao(mov, mapaEnvelopes, containerEcra) {
  const linha = document.createElement('div');
  linha.className = 'linha-movimentacao';

  const descricaoEnvelope = descreverMovimentacao(mov, mapaEnvelopes);

  const esquerda = document.createElement('div');
  esquerda.className = 'linha-movimentacao__esquerda';
  const descricao = document.createElement('p');
  
  descricao.textContent = descricaoEnvelope;
  const data = document.createElement('p');
  data.className = 'texto-secundario';
  data.textContent = formatarDataRelativa(mov.data);
  esquerda.append(descricao, data);

  const valor = document.createElement('p');
  const sinal = mov.tipo === 'despesa' ? '-' : mov.tipo === 'receita' ? '+' : '';
  valor.className = `titulo-cartao ${
    mov.tipo === 'despesa' ? 'cor-negativo' : mov.tipo === 'receita' ? 'cor-positivo' : ''
  }`.trim();
  valor.textContent = `${sinal}${formatarMoeda(mov.valor)}`;

  linha.append(esquerda, valor);

  return criarCard({
    conteudo: [linha],
    classeExtra: 'card--movimentacao',
    aoClicar: () => abrirDetalheMovimentacao(mov, mapaEnvelopes, containerEcra),
  });
}

function abrirDetalheMovimentacao(mov, mapaEnvelopes, containerEcra) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = descreverMovimentacao(mov, mapaEnvelopes);

  const valorAtual = document.createElement('p');
  valorAtual.className = 'valor-principal';
  valorAtual.textContent = formatarMoeda(mov.valor);

  const podeEditar = mov.tipo === 'receita' || mov.tipo === 'despesa';

  const elementos = [titulo, valorAtual];

  if (podeEditar) {
    const campoValor = criarCampoValor({ nome: 'valor', rotulo: 'Valor', valorInicial: mov.valor });
    const campoObservacao = criarCampoTexto({
      nome: 'observacao',
      rotulo: 'Observação',
      opcional: true,
      valorInicial: mov.observacao ?? '',
    });

    const botaoGuardar = criarBotao({
      texto: 'Guardar alterações',
      larguraTotal: true,
      aoClicar: async () => {
        const novoValor = Number(campoValor.input.value);
        if (!(novoValor > 0)) {
          mostrarToast('Introduz um valor válido.', { tipo: 'erro' });
          return;
        }
        try {
          await editarMovimentacao(mov.id, {
            valor: novoValor,
            observacao: campoObservacao.input.value.trim() || null,
          });
          fecharBottomSheet();
          mostrarToast('Movimentação atualizada.');
          await renderMovimentacoes(containerEcra);
        } catch (erro) {
          mostrarToast(erro.message, { tipo: 'erro' });
        }
      },
    });

    const botaoEliminar = criarBotao({
      texto: 'Eliminar',
      tipo: 'secundario',
      larguraTotal: true,
      aoClicar: async () => {
        const confirmado = await confirmarComModal({
          titulo: 'Eliminar movimentação?',
          mensagem: 'Os saldos serão recalculados. Esta ação não pode ser desfeita.',
          textoConfirmar: 'Eliminar',
          perigoso: true,
        });
        if (!confirmado) return;

        try {
          await eliminarMovimentacao(mov.id);
          fecharBottomSheet();
          mostrarToast('Movimentação eliminada.');
          await renderMovimentacoes(containerEcra);
        } catch (erro) {
          mostrarToast(erro.message, { tipo: 'erro' });
        }
      },
    });

    elementos.push(campoValor.elemento, campoObservacao.elemento, botaoGuardar, botaoEliminar);
  } else {
    const aviso = document.createElement('p');
    aviso.className = 'texto-secundario';
    aviso.textContent = 'Transferências não podem ser editadas ou eliminadas aqui.';
    elementos.push(aviso);
  }

  abrirBottomSheet(elementos);
}
