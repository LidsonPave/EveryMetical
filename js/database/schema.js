/**
 * EveryMetical — schema.js
 *
 * Define a estrutura (object stores + índices) e o versionamento do IndexedDB.
 * Este ficheiro NÃO acede a dados. Apenas descreve a "forma" da base local.
 * A leitura/escrita real vive em js/database/db.js e é sempre mediada
 * pelo motor financeiro central (js/services/financeiroService.js),
 * conforme a Regra da Fundação (Doc 6 — Roadmap).
 *
 * Fonte da verdade matemática (Doc 4 — Regra 13):
 *   Saldo Total = Σ(saldo de todos os Envelopes) + Dinheiro Sem Função
 *
 * Por isso o Saldo Total NUNCA é armazenado como campo próprio.
 * Apenas os saldos dos Envelopes (store `envelopes`) e o Dinheiro Sem Função
 * (store `estado_global`, registo singleton) são persistidos.
 * O Saldo Total é sempre calculado a partir destes dois, nunca guardado
 * em duplicado — isto elimina o risco de dessincronização entre os valores.
 */

export const DB_NAME = 'everymetical_db';
export const DB_VERSION = 3;

/**
 * Nomes das object stores. Usar sempre esta constante — nunca strings soltas
 * espalhadas pelos services, para evitar erros de digitação silenciosos.
 */
export const STORES = Object.freeze({
  ENVELOPES: 'envelopes',
  CONTAS: 'contas',
  MOVIMENTACOES: 'movimentacoes',
  XITIQUE_GRUPOS: 'xitique_grupos',
  XITIQUE_EVENTOS: 'xitique_eventos',
  DIVIDAS: 'dividas',
  DIVIDA_PAGAMENTOS: 'divida_pagamentos',
  CONFIG: 'config',
  ESTADO_GLOBAL: 'estado_global',
});

/**
 * Cria a estrutura da Versão 1 do schema.
 * Chamado apenas dentro de um evento `onupgradeneeded`, nunca fora dele
 * (criar/alterar object stores só é permitido durante uma "version change transaction").
 *
 * @param {IDBDatabase} db
 */
function criarSchemaV1(db) {
  // ── envelopes ──────────────────────────────────────────────────────────
  // Doc 2 / Doc 7 (Secção 8, 12): meta é um campo EMBUTIDO no envelope,
  // nunca uma store separada ("Metas não constituem uma área separada").
  //
  // Formato do registo:
  // {
  //   id: string (uuid),
  //   nome: string,
  //   emoji: string,
  //   saldo: number,                 // valor algébrico, pode ser negativo (Doc 4 Regra 6)
  //   valorPlaneado: number|null,    // usado para calcular o estado de Alerta (20%)
  //   meta: { valor: number, ... } | null,
  //   ordem: number,
  //   criadoEm: string (ISO),
  //   atualizadoEm: string (ISO),
  // }
  const envelopes = db.createObjectStore(STORES.ENVELOPES, { keyPath: 'id' });
  envelopes.createIndex('porNome', 'nome', { unique: false });
  envelopes.createIndex('porOrdem', 'ordem', { unique: false });

  // ── movimentacoes ──────────────────────────────────────────────────────
  // Doc 4 Regra 7: histórico permanente. Doc 7 Secção 13: editar/eliminar
  // exige reverter o efeito antigo e reaplicar o novo (nunca update direto de saldo).
  //
  // Formato do registo:
  // {
  //   id: string (uuid),
  //   tipo: 'receita' | 'despesa' | 'transferencia',
  //   valor: number,                    // sempre positivo; o sinal é dado pelo `tipo`
  //   data: string (ISO),
  //   observacao: string|null,
  //   origemDescricao: string|null,     // ex: 'Salário', 'Biscate' (só receita)
  //   envelopeId: string|null,          // despesa: envelope debitado
  //   envelopeOrigemId: string|null,    // transferência
  //   envelopeDestinoId: string|null,   // transferência
  //   origemModulo: 'manual' | 'xitique' | 'divida',
  //   referenciaId: string|null,        // id do xitique_evento ou divida_pagamento associado
  //   mesReferencia: string|null,       // 'AAAA-MM' — só para planeamentos (Sem Funcao -> Envelope);
  //                                      // define para QUE MES o dinheiro foi planeado, tornando
  //                                      // esse mes um conceito real e persistido, nao so um filtro.
  //   criadoEm: string (ISO),
  //   atualizadoEm: string (ISO),
  // }
  const movimentacoes = db.createObjectStore(STORES.MOVIMENTACOES, { keyPath: 'id' });
  movimentacoes.createIndex('porData', 'data', { unique: false });
  movimentacoes.createIndex('porTipo', 'tipo', { unique: false });
  movimentacoes.createIndex('porEnvelopeId', 'envelopeId', { unique: false });
  movimentacoes.createIndex('porEnvelopeOrigemId', 'envelopeOrigemId', { unique: false });
  movimentacoes.createIndex('porEnvelopeDestinoId', 'envelopeDestinoId', { unique: false });
  movimentacoes.createIndex('porOrigemModulo', 'origemModulo', { unique: false });

  // ── xitique_grupos ─────────────────────────────────────────────────────
  // Doc 7 Secção 14.
  //
  // Formato do registo:
  // {
  //   id: string (uuid),
  //   nome: string,
  //   frequencia: 'diario' | 'semanal' | 'quinzenal' | 'mensal',
  //   valorQuota: number,
  //   numeroParticipantes: number,
  //   dataInicio: string (ISO),
  //   posicaoRecebimento: number,       // "quando é a minha vez" (Fluxo 7)
  //   envelopeAssociadoId: string|null, // envelope usado para pagar as quotas
  //   criadoEm: string (ISO),
  // }
  const xitiqueGrupos = db.createObjectStore(STORES.XITIQUE_GRUPOS, { keyPath: 'id' });
  xitiqueGrupos.createIndex('porNome', 'nome', { unique: false });

  // ── xitique_eventos ────────────────────────────────────────────────────
  // Períodos/quotas calculados a partir da frequência do grupo.
  // Store separada da `xitique_grupos` para permitir consultar rapidamente
  // "quotas pendentes" ou "próxima data" sem recalcular o grupo inteiro.
  //
  // Formato do registo:
  // {
  //   id: string (uuid),
  //   grupoId: string,
  //   tipoEvento: 'quota' | 'recebimento',
  //   periodoIndex: number,
  //   dataVencimento: string (ISO),
  //   estado: 'pendente' | 'pago',
  //   movimentacaoId: string|null,      // só existe se estado === 'pago'
  //                                      // (Doc 7: "não deve marcar como paga sem
  //                                      //  existir a operação financeira correspondente")
  // }
  const xitiqueEventos = db.createObjectStore(STORES.XITIQUE_EVENTOS, { keyPath: 'id' });
  xitiqueEventos.createIndex('porGrupoId', 'grupoId', { unique: false });
  xitiqueEventos.createIndex('porEstado', 'estado', { unique: false });
  xitiqueEventos.createIndex('porDataVencimento', 'dataVencimento', { unique: false });

  // ── dividas ────────────────────────────────────────────────────────────
  // Doc 4 Regra 11: criar dívida NÃO movimenta dinheiro, é só um compromisso.
  // Doc 7 Secção 15 + decisão desta conversa: contacto é sempre opcional na
  // criação, mesmo em "devem_me" — condiciona apenas a ativação do botão WhatsApp.
  //
  // Formato do registo:
  // {
  //   id: string (uuid),
  //   tipo: 'devo' | 'devem_me',
  //   nome: string,
  //   contacto: string|null,
  //   valorOriginal: number,
  //   data: string (ISO),
  //   observacao: string|null,
  //   estado: 'aberta' | 'paga',
  //   criadoEm: string (ISO),
  // }
  const dividas = db.createObjectStore(STORES.DIVIDAS, { keyPath: 'id' });
  dividas.createIndex('porTipo', 'tipo', { unique: false });
  dividas.createIndex('porEstado', 'estado', { unique: false });

  // ── divida_pagamentos ──────────────────────────────────────────────────
  // Doc 7 Secção 15: pagamentos parciais, histórico preservado.
  //
  // Formato do registo:
  // {
  //   id: string (uuid),
  //   dividaId: string,
  //   valor: number,
  //   data: string (ISO),
  //   movimentacaoId: string,   // ligação obrigatória à movimentação real
  // }
  const dividaPagamentos = db.createObjectStore(STORES.DIVIDA_PAGAMENTOS, { keyPath: 'id' });
  dividaPagamentos.createIndex('porDividaId', 'dividaId', { unique: false });

  // ── config ─────────────────────────────────────────────────────────────
  // Store tipo key-value para preferências e segurança.
  // Registos esperados (Doc 7 Secções 2 e 16):
  //   { chave: 'perfil', nome, tema }
  //   { chave: 'seguranca', pinAtivo: boolean, pinHashDerivado, salt }
  //   { chave: 'app', moeda: 'MT', schemaVersion: 1 }
  db.createObjectStore(STORES.CONFIG, { keyPath: 'chave' });

  // ── estado_global ──────────────────────────────────────────────────────
  // Registo único (singleton) que guarda o Dinheiro Sem Função.
  // É o ÚNICO valor financeiro agregado persistido — o Saldo Total nunca é
  // guardado, é sempre derivado (Doc 4 Regra 13).
  const estadoGlobal = db.createObjectStore(STORES.ESTADO_GLOBAL, { keyPath: 'id' });
  estadoGlobal.put({
    id: 'global',
    saldoSemFuncao: 0,
    atualizadoEm: new Date().toISOString(),
  });
}

/**
 * Ponto único de entrada para migrações. db.js chama esta função dentro
 * do evento onupgradeneeded, passando a versão antiga do schema.
 *
 * Futuras versões (V2, V3...) devem adicionar novos blocos `if`, nunca
 * alterar a lógica da V1 já em produção — isto preserva os dados de quem
 * já tem o app instalado (essencial para o Restauro/Backup, Doc 7 Secção 18).
 *
 * @param {IDBDatabase} db
 * @param {number} oldVersion
 */
/**
 * V2: adiciona o indice `porMesReferencia` a store `movimentacoes` ja
 * existente. Criar um indice numa store existente exige a transacao de
 * upgrade (nao o objeto `db` sozinho, que so serve para criar stores novas).
 *
 * @param {IDBTransaction} transacaoUpgrade
 */
function criarSchemaV2(transacaoUpgrade) {
  const movimentacoes = transacaoUpgrade.objectStore(STORES.MOVIMENTACOES);
  movimentacoes.createIndex('porMesReferencia', 'mesReferencia', { unique: false });
}

/**
 * V3: nova store `contas` (Carteira, M-Pesa, e-Mola, Bancos). Store nova,
 * por isso usa db.createObjectStore diretamente (não precisa da transação
 * de upgrade, ao contrário de adicionar índice a uma store existente).
 *
 * Formato do registo:
 * {
 *   id: string (uuid),
 *   nome: string,
 *   tipo: 'carteira' | 'mpesa' | 'emola' | 'banco' | 'outro',
 *   icone: string,
 *   saldo: number,           // atualizado manualmente pelo utilizador
 *   ordem: number,
 *   criadoEm: string (ISO),
 *   atualizadoEm: string (ISO),
 * }
 *
 * @param {IDBDatabase} db
 */
function criarSchemaV3(db) {
  const contas = db.createObjectStore(STORES.CONTAS, { keyPath: 'id' });
  contas.createIndex('porNome', 'nome', { unique: false });
  contas.createIndex('porOrdem', 'ordem', { unique: false });
}

export function aplicarMigracoes(db, oldVersion, transacaoUpgrade) {
  if (oldVersion < 1) {
    criarSchemaV1(db);
  }
  if (oldVersion < 2) {
    criarSchemaV2(transacaoUpgrade);
  }
  if (oldVersion < 3) {
    criarSchemaV3(db);
  }
}
