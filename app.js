// Sino: o som é gerado pelo próprio app, sem arquivo de áudio.
let som = null;

// O iPhone só libera o som depois de um toque na tela.
function prepararSom() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  som = som || new Audio();
  if (som.state !== 'running') som.resume().catch(() => {});
}

function tocarSino() {
  if (!som) return;
  if (som.state !== 'running') som.resume().catch(() => {});

  const inicio = som.currentTime;
  // Som de tigela tibetana. Cada parte: [frequência em Hz, volume, duração em segundos].
  // Os pares de frequências quase iguais criam a ondulação.
  [
    [220, 0.2, 8], [221.5, 0.2, 8],
    [607, 0.1, 6], [609.5, 0.1, 6],
    [1188, 0.04, 4],
  ].forEach(([frequencia, volume, duracao]) => {
    const nota = som.createOscillator();
    const ganho = som.createGain();
    nota.frequency.value = frequencia;
    ganho.gain.setValueAtTime(0.0001, inicio);
    ganho.gain.exponentialRampToValueAtTime(volume, inicio + 0.05);
    ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + duracao);
    nota.connect(ganho).connect(som.destination);
    nota.start(inicio);
    nota.stop(inicio + duracao);
  });
}

document.addEventListener('click', prepararSom);

// Tela acesa: enquanto algum cronômetro estiver contando.
let travaTela = null;
let pedindoTrava = false;
let esperaParaSoltar = null;

const haContagem = () => document.querySelector('[data-estado="contando"]') !== null;

async function acenderTela() {
  if (!('wakeLock' in navigator) || travaTela || pedindoTrava) return;
  if (document.visibilityState !== 'visible') return;
  pedindoTrava = true;
  try {
    const trava = await navigator.wakeLock.request('screen');
    travaTela = trava;
    // O sistema solta a trava quando o app sai da tela.
    trava.addEventListener('release', () => {
      if (travaTela === trava) travaTela = null;
    });
    ajustarTela(); // a contagem pode ter parado enquanto o pedido era atendido
  } catch (erro) {
    // Recusado: não insiste. Tenta de novo no próximo toque ou ao voltar à tela.
    console.warn('Não foi possível manter a tela acesa.', erro);
  } finally {
    pedindoTrava = false;
  }
}

function ajustarTela() {
  clearTimeout(esperaParaSoltar);
  if (haContagem()) {
    if (!travaTela) acenderTela();
  } else if (travaTela) {
    // Espera o sino terminar antes de liberar a tela.
    esperaParaSoltar = setTimeout(() => {
      if (travaTela) travaTela.release().catch(() => {});
      travaTela = null;
    }, 10000);
  }
}

document.addEventListener('visibilitychange', ajustarTela);

// Componente: cada chamada cria um cronômetro independente, com o próprio estado.
function criarContador(destino, chave) {
  const raiz = document.getElementById('molde-contador').content.firstElementChild.cloneNode(true);
  destino.append(raiz);

  const parte = (nome) => raiz.querySelector(`[data-parte="${nome}"]`);
  const nome = parte('nome');
  const campos = ['horas', 'minutos', 'segundos'].map(parte);
  const tempo = parte('tempo');
  const mensagem = parte('mensagem');
  const progresso = parte('progresso');
  const duracao = parte('duracao');
  const atalhos = parte('atalhos');
  const botoesAtalho = [...atalhos.querySelectorAll('[data-minutos]')];
  const botaoPrincipal = parte('principal');
  const botaoZerar = parte('zerar');

  let estado = 'parado';   // 'parado', 'contando', 'pausado' ou 'esgotado'
  let horaTermino = null;  // momento em que a contagem acaba (em milissegundos)
  let restantePausado = 0; // quanto faltava quando foi pausado
  let atualizador = null;

  function salvar() {
    const dados = {
      nome: nome.value,
      duracao: campos.map((campo) => campo.value),
      estado,
      horaTermino,
      restantePausado,
    };
    try {
      localStorage.setItem(chave, JSON.stringify(dados));
    } catch (erro) {
      console.warn('Não foi possível salvar.', erro);
    }
  }

  function recuperar() {
    let dados = null;
    try {
      dados = JSON.parse(localStorage.getItem(chave));
    } catch (erro) {
      console.warn('Não foi possível recuperar.', erro);
    }
    if (!dados) return;

    nome.value = dados.nome;
    campos.forEach((campo, i) => { campo.value = dados.duracao[i]; });
    estado = dados.estado;
    horaTermino = dados.horaTermino;
    restantePausado = dados.restantePausado;
  }

  function duracaoDigitada() {
    const [horas, minutos, segundos] = campos.map((campo) =>
      Math.max(0, Math.floor(Number(campo.value) || 0)));
    return (horas * 3600 + minutos * 60 + segundos) * 1000;
  }

  function restante() {
    if (estado === 'contando') return Math.max(0, horaTermino - Date.now());
    if (estado === 'pausado') return restantePausado;
    if (estado === 'esgotado') return 0;
    return duracaoDigitada();
  }

  function mostrar() {
    const falta = restante();
    const total = Math.ceil(falta / 1000);
    const horas = Math.floor(total / 3600);
    const partes = [Math.floor(total / 60) % 60, total % 60];
    if (horas > 0) partes.unshift(horas); // horas só aparecem quando existem
    tempo.textContent = partes.map((numero) => String(numero).padStart(2, '0')).join(':');
    tempo.classList.toggle('longo', horas > 0);

    // Marca o atalho que corresponde ao tempo escolhido.
    botoesAtalho.forEach((botao) => {
      botao.setAttribute('aria-pressed', duracaoDigitada() === botao.dataset.minutos * 60000);
    });

    // O anel mostra a fração que ainda falta.
    const inteiro = duracaoDigitada();
    const fracao = inteiro > 0 ? Math.min(1, falta / inteiro) : 0;
    progresso.style.strokeDashoffset = 100 - 100 * fracao;
    progresso.style.visibility = fracao > 0 ? 'visible' : 'hidden';
  }

  // Deixa a tela e o relógio interno de acordo com o estado atual.
  function aplicarEstado() {
    clearInterval(atualizador);
    if (estado === 'contando') atualizador = setInterval(atualizar, 200);

    botaoPrincipal.textContent =
      { contando: 'Pausar', pausado: 'Continuar' }[estado] || 'Iniciar';
    // Os campos de tempo só somem enquanto há uma contagem em andamento ou pausada.
    duracao.hidden = estado === 'contando' || estado === 'pausado';
    atalhos.hidden = duracao.hidden;
    mensagem.textContent = estado === 'esgotado' ? 'Tempo esgotado' : '';
    mostrar();
    if (estado !== 'esgotado') raiz.classList.remove('pulsando');
    raiz.dataset.estado = estado;
    ajustarTela();
  }

  function mudarPara(novoEstado) {
    estado = novoEstado;
    if (estado !== 'contando') horaTermino = null;
    if (estado !== 'pausado') restantePausado = 0;
    aplicarEstado();
    salvar();
  }

  function atualizar() {
    if (estado !== 'contando') return;
    if (restante() === 0) {
      // Só pulsa se o zero aconteceu agora, com o app à vista.
      const chegouAgora = document.visibilityState === 'visible' && Date.now() - horaTermino < 2000;
      mudarPara('esgotado');
      if (chegouAgora) raiz.classList.add('pulsando');
      tocarSino();
    } else {
      mostrar();
    }
  }

  // Um botão só: inicia, pausa ou continua, conforme o estado.
  botaoPrincipal.addEventListener('click', () => {
    const falta = estado === 'pausado' || estado === 'contando' ? restante() : duracaoDigitada();

    if (estado === 'contando') {
      if (falta === 0) {
        atualizar();
        return;
      }
      restantePausado = falta;
      mudarPara('pausado');
      return;
    }

    if (falta === 0) {
      mensagem.textContent = 'Digite um tempo';
      return;
    }
    horaTermino = Date.now() + falta;
    mudarPara('contando');
  });

  botaoZerar.addEventListener('click', () => mudarPara('parado'));

  botoesAtalho.forEach((botao) => botao.addEventListener('click', () => {
    const [horas, minutos, segundos] = campos;
    horas.value = '';
    minutos.value = botao.dataset.minutos;
    segundos.value = '';
    mudarPara('parado');
  }));

  nome.addEventListener('input', salvar);
  campos.forEach((campo) => campo.addEventListener('input', () => mudarPara('parado')));

  // Ao voltar para a tela (depois de bloquear, por exemplo), recalcula na hora.
  document.addEventListener('visibilitychange', atualizar);

  recuperar();
  aplicarEstado();
  atualizar(); // se o tempo acabou com a página fechada, mostra "Tempo esgotado"
}

// Com o iPhone deitado os títulos dos campos somem, então a indicação vai dentro deles.
// A condição é a mesma do estilo.css.
const deitado = window.matchMedia('(orientation: landscape) and (max-height: 500px)');

function ajustarIndicacoes() {
  Object.entries({ horas: 'h', minutos: 'min', segundos: 'seg' }).forEach(([parte, sigla]) => {
    document.querySelectorAll(`[data-parte="${parte}"]`).forEach((campo) => {
      campo.placeholder = deitado.matches ? sigla : '0';    });
  });
}

deitado.addEventListener('change', ajustarIndicacoes);

const destino = document.getElementById('contadores');
criarContador(destino, 'doisContadores.1');
criarContador(destino, 'doisContadores.2');
ajustarIndicacoes();

// Uso sem internet. Só funciona em endereço https ou no próprio computador (localhost).
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js')
    .catch((erro) => console.warn('Não foi possível preparar o uso sem internet.', erro));
}
