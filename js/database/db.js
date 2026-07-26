/**
 * EveryMetical — db.js
 *
 * Camada de acesso ao IndexedDB. Único ficheiro que fala diretamente com a
 * API nativa `indexedDB`. Nenhum outro módulo deve chamar `indexedDB.open`,
 * `transaction()` ou `objectStore()` fora daqui.
 *
 * Os services (financeiroService.js, envelopeService.js, etc.) usam apenas
 * as funções expostas neste ficheiro — nunca tocam no IDBDatabase bruto.
 *
 * Princípio (Doc 7, Secção 4):
 *   "erros de escrita são tratados sem corromper todo o estado financeiro."
 * → toda escrita composta (mais de um store) passa por `executarTransacao`,
 *   que é atómica: ou todas as mutações são aplicadas, ou nenhuma é.
 */

import { DB_NAME, DB_VERSION, aplicarMigracoes } from './schema.js';

/** @type {IDBDatabase|null} */
let dbInstance = null;

/** @type {Promise<IDBDatabase>|null} */
let aberturaEmCurso = null;

/**
 * Abre (ou devolve, se já aberta) a ligação singleton ao IndexedDB.
 * Aplica as migrações de schema via onupgradeneeded.
 *
 * @returns {Promise<IDBDatabase>}
 */
export function abrirBD() {
  if (dbInstance) {
    return Promise.resolve(dbInstance);
  }
  if (aberturaEmCurso) {
    return aberturaEmCurso;
  }

  aberturaEmCurso = new Promise((resolve, reject) => {
    const pedido = indexedDB.open(DB_NAME, DB_VERSION);

    pedido.onupgradeneeded = (evento) => {
      const db = pedido.result;
      const oldVersion = evento.oldVersion;
      const transacaoUpgrade = pedido.transaction;
      aplicarMigracoes(db, oldVersion, transacaoUpgrade);
    };

    pedido.onsuccess = () => {
      dbInstance = pedido.result;

      // Se outra aba/instância alterar o schema, esta ligação fecha-se
      // sozinha para não ficar presa numa versão antiga.
      dbInstance.onversionchange = () => {
        dbInstance.close();
        dbInstance = null;
      };

      aberturaEmCurso = null;
      resolve(dbInstance);
    };

    pedido.onerror = () => {
      aberturaEmCurso = null;
      reject(new Error(`Falha ao abrir o IndexedDB: ${pedido.error?.message ?? 'erro desconhecido'}`));
    };

    pedido.onblocked = () => {
      reject(new Error('Abertura do IndexedDB bloqueada por outra instância aberta do EveryMetical.'));
    };
  });

  return aberturaEmCurso;
}

/**
 * Converte um IDBRequest num Promise.
 * @param {IDBRequest} request
 * @returns {Promise<any>}
 */
function promisificarRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Executa uma transação sobre um ou mais stores de forma atómica.
 *
 * O `callback` recebe um objeto `{ getStore(nome) }` para aceder aos stores
 * envolvidos, e deve devolver o valor final desejado (ou uma Promise dele).
 * Todas as operações de escrita feitas dentro do callback só se tornam
 * permanentes se a transação inteira completar com sucesso (oncomplete).
 * Qualquer erro dentro do callback aborta a transação inteira — nenhuma
 * mutação parcial fica gravada.
 *
 * @param {string[]} nomesStores - stores envolvidos nesta transação
 * @param {'readonly'|'readwrite'} modo
 * @param {(ctx: { getStore: (nome: string) => IDBObjectStore }) => any} callback
 * @returns {Promise<any>}
 */
export async function executarTransacao(nomesStores, modo, callback) {
  const db = await abrirBD();

  return new Promise((resolve, reject) => {
    const transacao = db.transaction(nomesStores, modo);
    let resultado;
    let erroDoCallback = null;

    transacao.oncomplete = () => {
      if (erroDoCallback) {
        // Nunca deve acontecer (o callback deveria ter abortado a transação
        // antes disto), mas fica como rede de segurança.
        reject(erroDoCallback);
        return;
      }
      resolve(resultado);
    };

    transacao.onerror = () => {
      reject(transacao.error ?? erroDoCallback ?? new Error('Transação falhou.'));
    };

    transacao.onabort = () => {
      reject(erroDoCallback ?? transacao.error ?? new Error('Transação abortada.'));
    };

    const ctx = {
      getStore(nome) {
        return transacao.objectStore(nome);
      },
    };

    Promise.resolve()
      .then(() => callback(ctx))
      .then((valor) => {
        resultado = valor;
      })
      .catch((erro) => {
        erroDoCallback = erro;
        // Aborta explicitamente para garantir que nada parcial é gravado.
        try {
          transacao.abort();
        } catch (_) {
          /* transação pode já estar terminada; ignorar */
        }
      });
  });
}

/**
 * Obtém um registo pelo seu keyPath.
 * @param {string} nomeStore
 * @param {string} id
 * @returns {Promise<any|undefined>}
 */
export async function obter(nomeStore, id) {
  return executarTransacao([nomeStore], 'readonly', ({ getStore }) =>
    promisificarRequest(getStore(nomeStore).get(id))
  );
}

/**
 * Obtém todos os registos de um store.
 * @param {string} nomeStore
 * @returns {Promise<any[]>}
 */
export async function obterTodos(nomeStore) {
  return executarTransacao([nomeStore], 'readonly', ({ getStore }) =>
    promisificarRequest(getStore(nomeStore).getAll())
  );
}

/**
 * Obtém todos os registos que correspondem a um valor num índice.
 * Ex: obterPorIndice('movimentacoes', 'porEnvelopeId', envelopeId)
 *
 * @param {string} nomeStore
 * @param {string} nomeIndice
 * @param {any} valor
 * @returns {Promise<any[]>}
 */
export async function obterPorIndice(nomeStore, nomeIndice, valor) {
  return executarTransacao([nomeStore], 'readonly', ({ getStore }) =>
    promisificarRequest(getStore(nomeStore).index(nomeIndice).getAll(valor))
  );
}

/**
 * Cria ou substitui um registo (upsert, baseado no keyPath do objeto).
 * @param {string} nomeStore
 * @param {object} objeto
 * @returns {Promise<any>}
 */
export async function guardar(nomeStore, objeto) {
  return executarTransacao([nomeStore], 'readwrite', ({ getStore }) =>
    promisificarRequest(getStore(nomeStore).put(objeto))
  );
}

/**
 * Elimina um registo pelo seu keyPath.
 * @param {string} nomeStore
 * @param {string} id
 * @returns {Promise<void>}
 */
export async function eliminar(nomeStore, id) {
  return executarTransacao([nomeStore], 'readwrite', ({ getStore }) =>
    promisificarRequest(getStore(nomeStore).delete(id))
  );
}

/**
 * Elimina TODOS os registos de TODOS os stores fornecidos, dentro da MESMA
 * transação atómica. Usado exclusivamente pelo Restauro de Backup
 * (Doc 7, Secção 19 — "o restauro não deve apagar primeiro e validar depois";
 * aqui a limpeza só é chamada DEPOIS de o backup já ter sido validado).
 *
 * @param {string[]} nomesStores
 * @returns {Promise<void>}
 */
export async function limparStores(nomesStores) {
  return executarTransacao(nomesStores, 'readwrite', ({ getStore }) =>
    Promise.all(
      nomesStores.map((nome) => promisificarRequest(getStore(nome).clear()))
    )
  );
}
