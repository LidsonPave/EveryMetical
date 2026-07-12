/**
 * EveryMetical — backupService.js
 *
 * Criação e restauro do ficheiro everymetical_backup.json.
 *
 * Sem PIN ativo: backup em JSON simples (texto legível).
 * Com PIN ativo: o nó "dados" é cifrado com AES-GCM (chave derivada do PIN
 * via PBKDF2), e viaja como string base64 dentro do mesmo envelope JSON.
 *
 * Regra inegociável do restauro: validar TUDO antes de tocar no IndexedDB.
 * Nunca limpar os dados atuais primeiro e verificar depois.
 */

import { obterTodos, executarTransacao } from '../database/db.js';
import { STORES } from '../database/schema.js';
import {
  arrayBufferParaBase64,
  base64ParaArrayBuffer,
  gerarSalt,
  gerarIV,
  derivarChaveAES,
  encriptarComChave,
  decifrarComChave,
} from '../utils/crypto.js';

const NOME_ARQUIVO_BACKUP = 'everymetical_backup.json';
const SCHEMA_VERSION_BACKUP = 1;

function erroValidacao(mensagem) {
  const erro = new Error(mensagem);
  erro.tipo = 'ERRO_VALIDACAO_NEGOCIO';
  return erro;
}

// ── conversões auxiliares ─────────────────────────────────────────────────



// ── leitura/escrita de todas as stores ─────────────────────────────────────

async function construirSnapshotDados() {
  const nomes = Object.values(STORES);
  const dados = {};
  for (const nome of nomes) {
    dados[nome] = await obterTodos(nome);
  }
  return dados;
}

/**
 * Substitui TODO o conteúdo do IndexedDB pelo snapshot fornecido, numa
 * única transação atómica (limpa e repopula cada store dentro da mesma
 * transação — ou tudo é aplicado, ou nada é).
 */
async function aplicarRestauro(dados) {
  const nomes = Object.values(STORES);

  return executarTransacao(nomes, 'readwrite', async ({ getStore }) => {
    for (const nome of nomes) {
      await new Promise((resolve, reject) => {
        const pedido = getStore(nome).clear();
        pedido.onsuccess = () => resolve();
        pedido.onerror = () => reject(pedido.error);
      });
    }

    for (const nome of nomes) {
      const registos = dados[nome] ?? [];
      for (const registo of registos) {
        await new Promise((resolve, reject) => {
          const pedido = getStore(nome).put(registo);
          pedido.onsuccess = () => resolve();
          pedido.onerror = () => reject(pedido.error);
        });
      }
    }
  });
}

// ── API pública: criação ───────────────────────────────────────────────────

/**
 * Monta o objeto de backup (envelope JSON completo).
 * Se o PIN estiver ativo na configuração, exige o parâmetro `pin` e cifra
 * o conteúdo. Caso contrário, gera JSON em texto simples.
 *
 * @param {{pin?:string}} opcoes
 */
export async function criarBackup({ pin } = {}) {
  const configuracoes = await obterTodos(STORES.CONFIG);
  const seguranca = configuracoes.find((c) => c.chave === 'seguranca');
  const pinAtivo = seguranca?.pinAtivo === true;

  const dados = await construirSnapshotDados();

  if (pinAtivo) {
    if (!pin) throw erroValidacao('É necessário o PIN para criar este backup protegido.');

    const salt = gerarSalt();
    const iv = gerarIV();
    const chave = await derivarChaveAES(pin, salt);
    const dadosCifrados = await encriptarComChave(dados, chave, iv);

    return {
      app: 'EveryMetical',
      schemaVersion: SCHEMA_VERSION_BACKUP,
      criadoEm: new Date().toISOString(),
      encriptado: true,
      salt: arrayBufferParaBase64(salt),
      iv: arrayBufferParaBase64(iv),
      dados: dadosCifrados,
    };
  }

  return {
    app: 'EveryMetical',
    schemaVersion: SCHEMA_VERSION_BACKUP,
    criadoEm: new Date().toISOString(),
    encriptado: false,
    dados,
  };
}

function baixarComoArquivo(conteudoTexto, nomeArquivo) {
  const blob = new Blob([conteudoTexto], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Cria o backup e dispara imediatamente o download do ficheiro
 * everymetical_backup.json no dispositivo.
 *
 * @param {{pin?:string}} opcoes
 */
export async function criarEBaixarBackup({ pin } = {}) {
  const objetoBackup = await criarBackup({ pin });
  const texto = JSON.stringify(objetoBackup, null, 2);
  baixarComoArquivo(texto, NOME_ARQUIVO_BACKUP);
  return objetoBackup;
}

// ── API pública: leitura de ficheiro (File API) ────────────────────────────

/**
 * Lê um File (vindo de <input type="file">) como texto.
 * @param {File} ficheiro
 * @returns {Promise<string>}
 */
export function lerFicheiroComoTexto(ficheiro) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsText(ficheiro);
  });
}

// ── API pública: validação e restauro ──────────────────────────────────────

/**
 * Valida a estrutura do ficheiro SEM tocar no IndexedDB.
 * Lança erro com mensagem amigável se o ficheiro não for um backup válido.
 *
 * @param {string} conteudoTexto
 * @returns {object} o envelope JSON já parseado, se válido
 */
export function validarEstruturaBackup(conteudoTexto) {
  const mensagemInvalido = 'Este ficheiro não parece ser um backup válido do EveryMetical.';
  let objeto;

  try {
    objeto = JSON.parse(conteudoTexto);
  } catch (_) {
    throw erroValidacao(mensagemInvalido);
  }

  if (!objeto || typeof objeto !== 'object' || objeto.app !== 'EveryMetical') {
    throw erroValidacao(mensagemInvalido);
  }

  if (typeof objeto.schemaVersion !== 'number' || objeto.schemaVersion > SCHEMA_VERSION_BACKUP) {
    throw erroValidacao('Este backup foi criado por uma versão do EveryMetical incompatível com esta.');
  }

  if (objeto.encriptado) {
    if (!objeto.salt || !objeto.iv || typeof objeto.dados !== 'string') {
      throw erroValidacao(mensagemInvalido);
    }
  } else if (typeof objeto.dados !== 'object' || objeto.dados === null) {
    throw erroValidacao(mensagemInvalido);
  }

  return objeto;
}

/**
 * Restaura o EveryMetical a partir do conteúdo de um ficheiro de backup.
 *
 * Ordem obrigatória: validar estrutura → (decifrar, se aplicável) →
 * validar conteúdo interno → só então substituir os dados atuais.
 * Se qualquer validação falhar, os dados atuais permanecem intactos.
 *
 * @param {string} conteudoTexto
 * @param {{pin?:string}} opcoes
 */
export async function restaurarBackup(conteudoTexto, { pin } = {}) {
  const objeto = validarEstruturaBackup(conteudoTexto);

  let dados;
  if (objeto.encriptado) {
    if (!pin) {
      throw erroValidacao('Introduza o PIN de segurança utilizado na criação deste backup.');
    }
    const salt = base64ParaArrayBuffer(objeto.salt);
    const iv = base64ParaArrayBuffer(objeto.iv);
    const chave = await derivarChaveAES(pin, salt);

    try {
      dados = await decifrarComChave(objeto.dados, chave, iv);
    } catch (_) {
      throw erroValidacao('PIN incorreto ou ficheiro corrompido.');
    }
  } else {
    dados = objeto.dados;
  }

  const nomesEsperados = Object.values(STORES);
  for (const nome of nomesEsperados) {
    if (!Array.isArray(dados[nome])) {
      throw erroValidacao(`O backup está incompleto ou corrompido (secção "${nome}" em falta).`);
    }
  }

  await aplicarRestauro(dados);
  return { ok: true };
}

/**
 * Indica se o ficheiro fornecido está cifrado, sem lançar erro.
 * Útil para a UI decidir se mostra o campo de PIN antes de tentar restaurar.
 *
 * @param {string} conteudoTexto
 * @returns {boolean}
 */
export function ficheiroEstaEncriptado(conteudoTexto) {
  try {
    const objeto = JSON.parse(conteudoTexto);
    return objeto?.encriptado === true;
  } catch (_) {
    return false;
  }
}
