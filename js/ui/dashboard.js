/**
 * Ecrã Início (Dashboard). Ordem visual: saldo total em destaque,
 * grid Planeado/Sem Função, alertas condicionais, atalhos Xitique/Dívidas,
 * últimas movimentações.
 */

import { calcularSaldoTotal, obterDinheiroSemFuncao } from '../services/financeiroService.js';
import { listarEnvelopes } from '../services/envelopeService.js';
import { listarAlertas } from '../services/notificacaoService.js';
import { listarGruposComResumo } from '../services/xitiqueService.js';
import { listarDividas } from '../services/dividaService.js';
import { obterTodos } from '../database/db.js';
import { STORES } from '../database/schema.js';
import { criarCard, criarCardResumo } from '../components/card.js';
import { criarEstadoVazio } from '../components/emptyState.js';
import { formatarMoeda, formatarDataRelativa, descreverMovimentacao } from '../utils/format.js';
import { navegarPara } from '../router.js';
import { ROTAS } from '../config/appConfig.js';

const ICONE_SEVERIDADE = {
  info: 'ℹ️',
  alerta: '⚠️',
  negativo: '🔴',
};

/**
 * @param {HTMLElement} container
 */
export async function renderInicio(container) {
  const [saldoTotal, semFuncao, envelopes, alertas, gruposXitique, dividasDevo, dividasDevemMe, movimentacoes] =
    await Promise.all([
      calcularSaldoTotal(),
      obterDinheiroSemFuncao(),
      listarEnvelopes(),
      listarAlertas(),
      listarGruposComResumo(),
      listarDividas('devo'),
      listarDividas('devem_me'),
      obterTodos(STORES.MOVIMENTACOES),
    ]);

  const planeado = envelopes.reduce((soma, e) => soma + e.saldo, 0);

  const blocos = [
    criarBlocoSaldoPrincipal(saldoTotal),
    criarGridResumo(planeado, semFuncao),
  ];

  const blocoAlertas = criarBlocoAlertas(alertas);
  if (blocoAlertas) blocos.push(blocoAlertas);

  blocos.push(criarBlocoAtalhos(gruposXitique, dividasDevo, dividasDevemMe));
  const mapaEnvelopes = new Map(envelopes.map((e) => [e.id, e]));
  blocos.push(criarBlocoUltimasMovimentacoes(movimentacoes, mapaEnvelopes));

  container.replaceChildren(...blocos);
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

function criarGridResumo(planeado, semFuncao) {
  const grid = document.createElement('div');
  grid.className = 'grid-resumo';
  grid.append(
    criarCardResumo({ titulo: 'Planeado', valor: formatarMoeda(planeado) }),
    criarCardResumo({ titulo: 'Sem função', valor: formatarMoeda(semFuncao) })
  );
  return grid;
}

function criarBlocoAlertas(alertas) {
  if (alertas.length === 0) return null;

  const container = document.createElement('div');
  container.className = 'lista-alertas';

  alertas.forEach((alerta) => {
    const linha = document.createElement('div');
    linha.className = `alerta alerta--${alerta.severidade}`;
    linha.textContent = `${ICONE_SEVERIDADE[alerta.severidade] ?? 'ℹ️'} ${alerta.mensagem}`;

    if (alerta.tipo === 'dinheiro_sem_funcao') {
      linha.classList.add('alerta--clicavel');
      linha.setAttribute('role', 'button');
      linha.tabIndex = 0;
      linha.addEventListener('click', () => navegarPara(ROTAS.ENVELOPES));
    }

    container.append(linha);
  });

  return container;
}

function criarBlocoAtalhos(gruposXitique, dividasDevo, dividasDevemMe) {
  const totalDividasPendentes =
    dividasDevo.filter((d) => d.saldoPendente > 0).length +
    dividasDevemMe.filter((d) => d.saldoPendente > 0).length;

  const grid = document.createElement('div');
  grid.className = 'grid-atalhos';

  const cardXitique = criarCardResumo({
    titulo: 'Xitique',
    valor: `${gruposXitique.length} grupo(s) ativo(s)`,
    classeExtra: 'card--atalho',
  });
  cardXitique.addEventListener('click', () => navegarPara(ROTAS.XITIQUE));
  cardXitique.classList.add('card--clicavel');

  const cardDividas = criarCardResumo({
    titulo: 'Dívidas',
    valor: `${totalDividasPendentes} pendente(s)`,
    classeExtra: 'card--atalho',
  });
  cardDividas.addEventListener('click', () => navegarPara(ROTAS.DIVIDAS));
  cardDividas.classList.add('card--clicavel');

  grid.append(cardXitique, cardDividas);
  return grid;
}

function criarBlocoUltimasMovimentacoes(movimentacoes, mapaEnvelopes) {
  const secao = document.createElement('div');
  secao.className = 'secao-ultimas-movimentacoes';

  const cabecalho = document.createElement('div');
  cabecalho.className = 'secao__cabecalho';

  const titulo = document.createElement('p');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Últimas movimentações';
  cabecalho.append(titulo);

  if (movimentacoes.length > 0) {
    const verTodas = document.createElement('button');
    verTodas.type = 'button';
    verTodas.className = 'botao botao--texto';
    verTodas.textContent = 'Ver todas';
    verTodas.addEventListener('click', () => navegarPara(ROTAS.MOVIMENTACOES));
    cabecalho.append(verTodas);
  }

  secao.append(cabecalho);

  const recentes = movimentacoes
    .slice()
    .sort((a, b) => new Date(b.data) - new Date(a.data))
    .slice(0, 5);

  if (recentes.length === 0) {
    secao.append(
      criarEstadoVazio({
        icone: '💰',
        titulo: 'Ainda sem movimentações',
        descricao: 'Regista a tua primeira receita para começares.',
      })
    );
    return secao;
  }

  const lista = document.createElement('div');
  lista.className = 'lista-movimentacoes-recentes';

  recentes.forEach((mov) => {
    const linha = document.createElement('div');
    linha.className = 'linha-movimentacao-recente';

    const descricao = document.createElement('span');
    descricao.textContent = descreverMovimentacao(mov, mapaEnvelopes);

    const valorEData = document.createElement('span');
    const sinal = mov.tipo === 'despesa' ? '-' : mov.tipo === 'receita' ? '+' : '';
    valorEData.className = mov.tipo === 'despesa' ? 'cor-negativo' : mov.tipo === 'receita' ? 'cor-positivo' : '';
    valorEData.textContent = `${sinal}${formatarMoeda(mov.valor)}`;

    linha.append(descricao, valorEData);
    lista.append(linha);
  });

  secao.append(lista);
  return secao;
}
