/**
 * Ecrã Perfil. Nome, tema, PIN, backup/restauro, feedback e partilha.
 */

import {
  obterPerfil,
  atualizarNome,
  atualizarTema,
  pinEstaAtivo,
  definirPin,
  desativarPin,
  trocarPin,
  biometriaEstaDisponivel,
  biometriaEstaAtiva,
  registrarBiometria,
  desativarBiometria,
} from '../services/configuracaoService.js';
import {
  criarEBaixarBackup,
  lerFicheiroComoTexto,
  ficheiroEstaEncriptado,
  restaurarBackup,
} from '../services/backupService.js';
import { criarCard } from '../components/card.js';
import { criarBotao } from '../components/button.js';
import { criarCampoTexto, criarInterruptor } from '../components/input.js';
import { abrirBottomSheet, fecharBottomSheet } from '../components/bottomSheet.js';
import { confirmarComModal } from '../components/modal.js';
import { mostrarToast } from '../components/toast.js';

function criarSecao(titulo, itens) {
  const container = document.createElement('div');
  container.className = 'perfil-secao';

  const tituloEl = document.createElement('p');
  tituloEl.className = 'titulo-secao';
  tituloEl.textContent = titulo;
  container.append(tituloEl);

  const card = criarCard({ conteudo: itens, classeExtra: 'perfil-secao__card' });
  container.append(card);

  return container;
}

function criarLinhaAcao(texto, aoClicar, opcoes = {}) {
  const linha = document.createElement('button');
  linha.type = 'button';
  linha.className = 'perfil-linha';
  if (opcoes.perigoso) linha.classList.add('perfil-linha--perigo');

  const rotulo = document.createElement('span');
  rotulo.textContent = texto;

  const seta = document.createElement('span');
  seta.className = 'perfil-linha__seta';
  seta.textContent = opcoes.semSeta ? '' : '›';

  linha.append(rotulo, seta);
  linha.addEventListener('click', aoClicar);
  return linha;
}

/**
 * Linha com um interruptor no lado direito, em vez de seta/clique na linha
 * inteira. Usado para preferências binárias (ex: biometria).
 */
function criarLinhaComInterruptor(texto, ativo, aoAlternar) {
  const linha = document.createElement('div');
  linha.className = 'perfil-linha perfil-linha--interruptor';

  const rotulo = document.createElement('span');
  rotulo.textContent = texto;

  const interruptor = criarInterruptor({ ativo, aoAlternar });

  linha.append(rotulo, interruptor);
  return linha;
}

/**
 * @param {HTMLElement} container
 */
export async function renderPerfil(container) {
  const perfil = await obterPerfil();
  const temPin = await pinEstaAtivo();

  const secaoPerfil = criarSecao('Perfil', [
    criarLinhaAcao(
      'Nome: ' + (perfil?.nome || 'Não definido'),
      () => abrirFormularioNome(perfil?.nome, container)
    ),
  ]);

  const secaoVisual = criarSecao('Visual', [
    criarLinhaAcao(
      'Tema: ' + (perfil?.tema === 'escuro' ? 'Escuro' : 'Claro'),
      () => abrirFormularioTema(perfil?.tema, container)
    ),
  ]);

  const biometriaDisponivel = temPin && (await biometriaEstaDisponivel());
  const biometriaAtiva = temPin && (await biometriaEstaAtiva());

  const secaoSeguranca = criarSecao('Segurança', [
    temPin
      ? criarLinhaAcao('Alterar PIN', () => abrirFormularioTrocarPin(container))
      : criarLinhaAcao('Ativar PIN', () => abrirFormularioAtivarPin(container)),
    ...(biometriaDisponivel
      ? [
          criarLinhaComInterruptor('Biometria', biometriaAtiva, async (novoValor) => {
            if (novoValor) {
              await ativarBiometriaAgora(container);
            } else {
              await desativarBiometriaAgora(container);
            }
          }),
        ]
      : []),
    ...(temPin ? [criarLinhaAcao('Desativar PIN', () => abrirFormularioDesativarPin(container), { perigoso: true })] : []),
  ]);

  const secaoBackup = criarSecao('Backup', [
    criarLinhaAcao('Criar Backup', () => criarBackupAgora(temPin)),
    criarLinhaAcao('Restaurar Backup', () => abrirRestaurarBackup(container)),
  ]);

  const secaoCrescimento = criarSecao('EveryMetical', [
    criarLinhaAcao('Dar Feedback / Reportar Erro', abrirFeedback),
    criarLinhaAcao('Partilhar o EveryMetical', partilharApp),
  ]);

  container.replaceChildren(secaoPerfil, secaoVisual, secaoSeguranca, secaoBackup, secaoCrescimento);
}

function abrirFormularioNome(nomeAtual, container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Alterar Nome';

  const campo = criarCampoTexto({ nome: 'nome', rotulo: 'Nome', valorInicial: nomeAtual || '', opcional: true });

  const botao = criarBotao({
    texto: 'Guardar',
    larguraTotal: true,
    aoClicar: async () => {
      await atualizarNome(campo.input.value);
      fecharBottomSheet();
      mostrarToast('Nome atualizado.');
      await renderPerfil(container);
    },
  });

  abrirBottomSheet([titulo, campo.elemento, botao]);
}

function abrirFormularioTema(temaAtual, container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Tema';

  const opcaoClaro = criarBotao({
    texto: temaAtual === 'claro' ? '✓ Claro' : 'Claro',
    tipo: temaAtual === 'claro' ? 'principal' : 'secundario',
    larguraTotal: true,
    aoClicar: async () => {
      await atualizarTema('claro');
      document.body.dataset.tema = 'claro';
      fecharBottomSheet();
      await renderPerfil(container);
    },
  });

  const opcaoEscuro = criarBotao({
    texto: temaAtual === 'escuro' ? '✓ Escuro' : 'Escuro',
    tipo: temaAtual === 'escuro' ? 'principal' : 'secundario',
    larguraTotal: true,
    aoClicar: async () => {
      await atualizarTema('escuro');
      document.body.dataset.tema = 'escuro';
      fecharBottomSheet();
      await renderPerfil(container);
    },
  });

  abrirBottomSheet([titulo, opcaoClaro, opcaoEscuro]);
}

function abrirFormularioAtivarPin(container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Ativar PIN';

  const campo = criarCampoTexto({ nome: 'pin', rotulo: 'Novo PIN (mínimo 4 dígitos)' });
  campo.input.type = 'password';
  campo.input.inputMode = 'numeric';

  const botao = criarBotao({
    texto: 'Ativar',
    larguraTotal: true,
    aoClicar: async () => {
      try {
        await definirPin(campo.input.value);
        fecharBottomSheet();
        mostrarToast('PIN ativado.');
        await renderPerfil(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campo.elemento, botao]);
}

function abrirFormularioTrocarPin(container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Alterar PIN';

  const campoAtual = criarCampoTexto({ nome: 'pin-atual', rotulo: 'PIN atual' });
  campoAtual.input.type = 'password';
  campoAtual.input.inputMode = 'numeric';

  const campoNovo = criarCampoTexto({ nome: 'pin-novo', rotulo: 'Novo PIN' });
  campoNovo.input.type = 'password';
  campoNovo.input.inputMode = 'numeric';

  const botao = criarBotao({
    texto: 'Guardar',
    larguraTotal: true,
    aoClicar: async () => {
      try {
        await trocarPin(campoAtual.input.value, campoNovo.input.value);
        fecharBottomSheet();
        mostrarToast('PIN atualizado.');
        await renderPerfil(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campoAtual.elemento, campoNovo.elemento, botao]);
}

function abrirFormularioDesativarPin(container) {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Desativar PIN';

  const campo = criarCampoTexto({ nome: 'pin-atual', rotulo: 'Confirma o PIN atual' });
  campo.input.type = 'password';
  campo.input.inputMode = 'numeric';

  const botao = criarBotao({
    texto: 'Desativar',
    tipo: 'secundario',
    larguraTotal: true,
    aoClicar: async () => {
      try {
        await desativarPin(campo.input.value);
        fecharBottomSheet();
        mostrarToast('PIN desativado.');
        await renderPerfil(container);
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, campo.elemento, botao]);
}

async function criarBackupAgora(temPin) {
  if (!temPin) {
    try {
      await criarEBaixarBackup();
      mostrarToast('Backup criado e descarregado.');
    } catch (erro) {
      mostrarToast(erro.message, { tipo: 'erro' });
    }
    return;
  }

  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Criar Backup Protegido';

  const descricao = document.createElement('p');
  descricao.className = 'texto-secundario';
  descricao.textContent = 'O teu PIN é usado para cifrar o ficheiro de backup.';

  const campo = criarCampoTexto({ nome: 'pin', rotulo: 'PIN' });
  campo.input.type = 'password';
  campo.input.inputMode = 'numeric';

  const botao = criarBotao({
    texto: 'Criar Backup',
    larguraTotal: true,
    aoClicar: async () => {
      try {
        await criarEBaixarBackup({ pin: campo.input.value });
        fecharBottomSheet();
        mostrarToast('Backup criado e descarregado.');
      } catch (erro) {
        mostrarToast(erro.message, { tipo: 'erro' });
      }
    },
  });

  abrirBottomSheet([titulo, descricao, campo.elemento, botao]);
}

function abrirRestaurarBackup(container) {
  const inputFicheiro = document.createElement('input');
  inputFicheiro.type = 'file';
  inputFicheiro.accept = 'application/json';
  inputFicheiro.style.display = 'none';
  document.body.append(inputFicheiro);

  inputFicheiro.addEventListener('change', async () => {
    const ficheiro = inputFicheiro.files[0];
    inputFicheiro.remove();
    if (!ficheiro) return;

    const texto = await lerFicheiroComoTexto(ficheiro);

    if (ficheiroEstaEncriptado(texto)) {
      const titulo = document.createElement('h2');
      titulo.className = 'titulo-secao';
      titulo.textContent = 'Restaurar Backup Protegido';

      const campo = criarCampoTexto({ nome: 'pin', rotulo: 'PIN usado neste backup' });
      campo.input.type = 'password';
      campo.input.inputMode = 'numeric';

      const botao = criarBotao({
        texto: 'Restaurar',
        larguraTotal: true,
        aoClicar: async () => {
          const confirmado = await confirmarComModal({
            titulo: 'Restaurar backup?',
            mensagem: 'Todos os dados atuais serão substituídos. Esta ação não pode ser desfeita.',
            textoConfirmar: 'Restaurar',
            perigoso: true,
          });
          if (!confirmado) return;

          try {
            await restaurarBackup(texto, { pin: campo.input.value });
            fecharBottomSheet();
            mostrarToast('Backup restaurado com sucesso.');
            window.location.reload();
          } catch (erro) {
            mostrarToast(erro.message, { tipo: 'erro' });
          }
        },
      });

      abrirBottomSheet([titulo, campo.elemento, botao]);
      return;
    }

    const confirmado = await confirmarComModal({
      titulo: 'Restaurar backup?',
      mensagem: 'Todos os dados atuais serão substituídos. Esta ação não pode ser desfeita.',
      textoConfirmar: 'Restaurar',
      perigoso: true,
    });
    if (!confirmado) return;

    try {
      await restaurarBackup(texto);
      mostrarToast('Backup restaurado com sucesso.');
      window.location.reload();
    } catch (erro) {
      mostrarToast(erro.message, { tipo: 'erro' });
    }
  });

  inputFicheiro.click();
}

function partilharApp() {
  const texto = 'Estou a usar o EveryMetical para gerir o meu dinheiro, experimenta também!';
  const url = window.location.origin;

  if (navigator.share) {
    navigator.share({ title: 'EveryMetical', text: texto, url }).catch(() => {});
  } else {
    const linkWhatsApp = 'https://wa.me/?text=' + encodeURIComponent(texto + ' ' + url);
    window.open(linkWhatsApp, '_blank');
  }
}

const NUMERO_WHATSAPP_SUPORTE = '258845582382';
const EMAIL_SUPORTE = 'everymetical.suporte@gmail.com';

function abrirFeedback() {
  const titulo = document.createElement('h2');
  titulo.className = 'titulo-secao';
  titulo.textContent = 'Dar Feedback';

  const descricao = document.createElement('p');
  descricao.className = 'texto-secundario';
  descricao.textContent = 'Encontraste um erro ou tens uma sugestão? Escolhe como preferes contactar-nos.';

  const botaoWhatsApp = criarBotao({
    texto: '💬 WhatsApp',
    larguraTotal: true,
    aoClicar: () => {
      const mensagem = 'Olá! Tenho um feedback sobre o EveryMetical: ';
      window.open('https://wa.me/' + NUMERO_WHATSAPP_SUPORTE + '?text=' + encodeURIComponent(mensagem), '_blank');
      fecharBottomSheet();
    },
  });

  const botaoEmail = criarBotao({
    texto: '✉️ E-mail',
    tipo: 'secundario',
    larguraTotal: true,
    aoClicar: () => {
      window.open('mailto:' + EMAIL_SUPORTE + '?subject=' + encodeURIComponent('Feedback EveryMetical'), '_blank');
      fecharBottomSheet();
    },
  });

  abrirBottomSheet([titulo, descricao, botaoWhatsApp, botaoEmail]);
}

async function ativarBiometriaAgora(container) {
  try {
    await registrarBiometria();
    mostrarToast('Biometria ativada!');
  } catch (erro) {
    mostrarToast(erro.message, { tipo: 'erro' });
  } finally {
    // Sempre re-renderiza, mesmo em erro/cancelamento — garante que o
    // interruptor reflete sempre o estado real guardado na base de dados,
    // nunca fica "ligado" visualmente sem o registo ter sido concluido.
    await renderPerfil(container);
  }
}

async function desativarBiometriaAgora(container) {
  await desativarBiometria();
  mostrarToast('Biometria desativada.');
  await renderPerfil(container);
}
