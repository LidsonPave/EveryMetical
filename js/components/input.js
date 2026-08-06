/**
 * Componente de campo de formulário. Label sempre visível — nunca depende
 * apenas de placeholder. Devolve um wrapper (div) contendo label + input,
 * mais uma referência direta ao próprio <input> para leitura de valor.
 */

/**
 * @param {{
 *   nome: string,
 *   rotulo: string,
 *   tipo?: string,
 *   opcional?: boolean,
 *   valorInicial?: string,
 *   placeholder?: string,
 * }} opcoes
 * @returns {{elemento: HTMLDivElement, input: HTMLInputElement}}
 */
export function criarCampoTexto({
  nome,
  rotulo,
  tipo = 'text',
  opcional = false,
  valorInicial = '',
  placeholder = '',
}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'campo-formulario';

  const label = document.createElement('label');
  label.className = 'campo-formulario__rotulo';
  label.htmlFor = `campo-${nome}`;
  label.textContent = opcional ? `${rotulo} (opcional)` : rotulo;

  const input = document.createElement('input');
  input.id = `campo-${nome}`;
  input.name = nome;
  input.type = tipo;
  input.value = valorInicial;
  input.placeholder = placeholder;
  input.className = 'campo-formulario__input';
  if (!opcional) input.required = true;

  wrapper.append(label, input);
  return { elemento: wrapper, input };
}

/**
 * Campo específico para valores monetários. Usa type="number" com
 * step decimal, alinhado à direita por convenção de leitura de valores.
 *
 * @param {{nome:string, rotulo?:string, valorInicial?:number, opcional?:boolean}} opcoes
 * @returns {{elemento: HTMLDivElement, input: HTMLInputElement}}
 */
export function criarCampoValor({ nome, rotulo = 'Valor', valorInicial = '', opcional = false }) {
  const resultado = criarCampoTexto({
    nome,
    rotulo,
    tipo: 'number',
    opcional,
    valorInicial: valorInicial === '' ? '' : String(valorInicial),
    placeholder: '0',
  });
  resultado.input.step = '0.01';
  resultado.input.min = '0';
  resultado.input.inputMode = 'decimal';
  resultado.input.classList.add('campo-formulario__input--valor');
  return resultado;
}

/**
 * Grupo de seleção única (radio), usado por ex. na escolha de tema
 * ou tipo de dívida (Devo / Devem-me).
 *
 * @param {{nome:string, rotulo:string, opcoes: Array<{valor:string, texto:string}>, valorSelecionado?:string}} config
 * @returns {{elemento: HTMLFieldSetElement, obterValor: () => string}}
 */
export function criarGrupoOpcoes({ nome, rotulo, opcoes, valorSelecionado }) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'campo-formulario campo-formulario--grupo';

  const legend = document.createElement('legend');
  legend.className = 'campo-formulario__rotulo';
  legend.textContent = rotulo;
  fieldset.append(legend);

  opcoes.forEach((opcao, indice) => {
    const label = document.createElement('label');
    label.className = 'campo-formulario__opcao';

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = nome;
    radio.value = opcao.valor;
    radio.checked = valorSelecionado ? opcao.valor === valorSelecionado : indice === 0;

    label.append(radio, document.createTextNode(` ${opcao.texto}`));
    fieldset.append(label);
  });

  return {
    elemento: fieldset,
    obterValor: () => fieldset.querySelector('input:checked')?.value ?? null,
  };
}

/**
 * Interruptor (toggle switch) — bolinha desliza para a direita/verde
 * quando ativo, cinza/esquerda quando inativo.
 *
 * @param {{ativo: boolean, aoAlternar: (novoValor: boolean) => void}} opcoes
 * @returns {HTMLButtonElement}
 */
export function criarInterruptor({ ativo, aoAlternar }) {
  let estadoAtual = ativo;

  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = `interruptor ${estadoAtual ? 'interruptor--ativo' : ''}`.trim();
  botao.setAttribute('role', 'switch');
  botao.setAttribute('aria-checked', String(estadoAtual));

  const bolinha = document.createElement('span');
  bolinha.className = 'interruptor__bolinha';
  botao.append(bolinha);

  botao.addEventListener('click', () => {
    estadoAtual = !estadoAtual;
    botao.classList.toggle('interruptor--ativo', estadoAtual);
    botao.setAttribute('aria-checked', String(estadoAtual));
    aoAlternar(estadoAtual);
  });

  return botao;
}
