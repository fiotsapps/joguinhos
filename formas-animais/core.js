/* core.js - base comum dos joguinhos
   camera (area segura + sangria), carregamento do layout.json, entrada (toque/mouse),
   tween, animacoes por nome de camada e particulas. */

const BLEND = {
  multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten',
  color_dodge: 'color-dodge', color_burn: 'color-burn', hard_light: 'hard-light', soft_light: 'soft-light',
  difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation',
  color: 'color', luminosity: 'luminosity', linear_dodge: 'lighter',
};
const EASE = {
  linear: t => t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  outBack: t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
};

/* CORINGAS DE NOME no PSB (valem em qualquer joguinho; maiuscula/acento tanto faz)
   REGRA: com Loop (e movMar) roda sozinho; sem Loop e interativo, so ativa com toque/clique em cima.
   Um sem Loop so pode ser ativado de novo depois que o ciclo dele termina.
   Em CAMADAS:
     nome_anim_rot360       gira 360 graus uma vez e para
     nome_anim_rot360Loop   gira 360 graus sem parar
     nome_anim_rot45        balanco pra la e pra ca, e para
     nome_anim_rot45Loop    balanco sem parar
     nome_anim_mov          anda para a direita, sai da tela, volta pela esquerda e para na posicao inicial
     nome_anim_movLoop      o mesmo, sem parar
     nome_anim_movMar       vai e vem para os dois lados (mar), sem parar
     nome_anim_raio         imita um raio: pisca e some, em intervalos irregulares, sem parar (use em camada ou grupo)
   Em GRUPOS:
     nome_anim_seq          os itens do grupo viram quadros: toca uma vez
     nome_anim_seqLoop      o mesmo, em loop
   Velocidade no nome: numero logo depois do coringa = quantas vezes mais LENTO (5 = 5x mais lento; aceita 2.5). Vale para todos:
     agua_anim_seqLoop_5   rot360Loop_5   rot45_2   movMar_3   mov_4   raio_2   ...   Sem numero = velocidade normal.
   Quadros: ordem pelo numero no fim do nome (se todos tiverem); senao de baixo para cima.
   Cada filho direto do grupo e um quadro (um subgrupo = um quadro com varias camadas).
   Para usar num jogo novo:  core.desenharCenario(grupo)  no desenhar  e  core.tocarCena(x, y)  no aoPressionar. */
// jeito de desenho animado nos toques do CENARIO (sem Loop; a pasta animacoes/ nao usa): antecipacao -> acao -> quique na chegada
const CARTOON = 1;            // intensidade (0 = sem efeito, 0.5 = suave, 1.5 = exagerado)
const ANTES_SEG = 0.25;       // antecipacao: se abaixa / puxa para tras antes de sair
const DEPOIS_SEG = 0.6;       // chegada: passa um pouco do ponto e treme ate assentar
const AMASSA = 0.18;          // quanto amassa e estica (0.18 = 18%)
const GIRO_TRAS = 25, GIRO_PASSA = 20;   // rot360: graus para tras antes de girar / alem da volta
const MOV_TRAS = 40, MOV_PASSA = 50;     // mov: px para tras antes de sair / alem do ponto na volta
const suave = p => p * p * (3 - 2 * p);
function amassar(t, fim) {    // fator de amassado (+ = achatado, - = esticado); fim = quando a acao termina
  if (t < ANTES_SEG) return AMASSA * CARTOON * Math.sin(Math.PI * t / ANTES_SEG);
  const v = (t - fim) / DEPOIS_SEG;
  return v >= 0 && v < 1 ? AMASSA * CARTOON * Math.sin(v * Math.PI * 3) * (1 - v) : 0;
}
const COMIC_SOM = 'audioFX/comic.wav';          // som que toca quando uma animacao do cenario e ativada por toque/clique
const COMIC_TOKS = new Set(['rot360', 'rot45', 'mov']);   // quais coringas fazem o som (acrescente 'seq' para os quadros tambem)
const COMIC_VOL = 1;                            // volume do som (0 a 1)
const TOQUE_PAD = 20;         // folga (px) em volta da camada interativa para acertar o toque
const ROT360_SEG = 1.2;       // rot360: duracao da volta unica
const ROT360LOOP_SEG = 20;    // rot360Loop: duracao de cada volta
const ROT45_GRAUS = 45;       // rot45: quanto inclina para cada lado
const ROT45_SEG = 2;          // rot45: duracao de um vai e vem
const ROT45_VEZES = 2;        // rot45 sem Loop: quantos vai e vem antes de parar
const MOV_VEL = 300;          // mov / movLoop: px da cena por segundo
const MAR_PX = 40;            // movMar: quanto anda para cada lado
const MAR_SEG = 4;            // movMar: duracao de um vai e vem
const RAIO_PERIODO = 3;       // raio: a cada quantos segundos ha um relampago (o instante dentro do ciclo e sorteado)
const RAIO_BRILHO = 1;        // raio: opacidade maxima do clarao (0 a 1; ainda multiplica a opacidade da camada no PSB)
const SEQ_FPS = 10;           // seq / seqLoop: quadros por segundo
const VEL_VARIA = 0.3;        // rot*, mov* : cada camada sorteia sua velocidade, ate 30% mais lenta ou mais rapida (0 = todas iguais)

const coringaDe = nome => (chave(nome).match(/_anim_(rot360loop|rot360|rot45loop|rot45|movloop|movmar|mov|raio|seqloop|seq)(?![a-z0-9])/) || [])[1];
// numero logo depois do coringa (agua_anim_seqLoop_5, onda_anim_movMar_3) = quantas vezes mais lento; sem numero = 1
const lentoAnim = nome => { const m = chave(nome).match(/_anim_(?:rot360loop|rot360|rot45loop|rot45|movloop|movmar|mov|raio|seqloop|seq)_(\d+(?:\.\d+)?)(?![a-z0-9])/); return m && +m[1] > 0 ? +m[1] : 1; };
const fpsSeq = no => (no.fps ?? SEQ_FPS) / lentoAnim(no.name);   // no.fps: ritmo definido pela cena; o numero do nome divide por cima
const EM_LOOP = new Set(['rot360loop', 'rot45loop', 'movloop', 'movmar', 'raio', 'seqloop']);
const escondida = n => n.visible === false || n.hidden === true;

const chave = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* Cor de fundo pelo PSB: dentro do grupo "cenario" (ou cenario_N), uma camada chamada so com a cor, ex.: "#acf5ef" (ou #fff, #acf5efcc),
   nao e sprite: a camada e removida da arvore (nao e desenhada nem tem PNG carregado) e a cor vira o fundo da tela.
   Devolve a cor (string) ou null. Os ids removidos vao em ids (para nao baixar o PNG). */
const COR_FUNDO = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function extrairCorFundo(layers, ids) {
  let cor = null;
  const varrer = (lista, dentro) => {
    for (let i = lista.length - 1; i >= 0; i--) {
      const n = lista[i], nome = String(n.name ?? '').trim();
      if (dentro && COR_FUNDO.test(nome)) {
        cor = nome; if (ids && n.id != null) ids.add(n.id); lista.splice(i, 1); continue;
      }
      if (n.type === 'group' && n.children) varrer(n.children, dentro || /^cenario(_\d+)?$/.test(chave(nome).trim()));
    }
  };
  varrer(layers, false);
  return cor;
}
const numeroDe = nome => { const m = String(nome).match(/(\d+)\s*$/); return m ? +m[1] : null; };

// Versoes dos arquivos (cada arquivo registra a sua; aparecem no canto do jogo, ver Core.mostrarVersao).
// Ao mexer num arquivo, mude o numero dele: assim voce ve na tela se o navegador pegou a versao nova.
const VERSOES = { core: '4.10' };

// pivotAnim_grp0 (camada do PSB) = ponto onde entra uma animacao sorteada da pasta animacoes/grupo0 (ver animacoes.js).
// A animacao e sempre desenhada POR CIMA de tudo (no fim do render), qualquer que seja a posicao do pivot no PSB; so o congratulations fica acima dela.
const ehPivotAnim = s => /^pivotanim_grp\d+/.test(chave(s.name));
const grupoDoPivotAnim = s => 'grupo' + chave(s.name).match(/^pivotanim_grp(\d+)/)[1];

const embaralhar = a => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/* Sacola: sorteio embaralhado, usa todos antes de repetir e nunca repete o mesmo em seguida. */
class Sacola {
  constructor(lista) { this.lista = lista; this.saco = []; this.ult = null; }
  proxima() {
    if (!this.lista.length) return null;
    if (!this.saco.length) {
      this.saco = embaralhar([...this.lista]);
      const n = this.saco.length;   // evita repetir o ultimo da rodada anterior (pop pega do fim)
      if (n > 1 && this.saco[n - 1] === this.ult) [this.saco[0], this.saco[n - 1]] = [this.saco[n - 1], this.saco[0]];
    }
    return this.ult = this.saco.pop();
  }
}

/* Congrats - animacoes de parabens por cima da cena (pasta "congratulations").
   congratulations/index.json: ["anim1", "anim2"]. Para cada nome carrega congratulations/<nome>.js,
   que se registra em Congrats.registro[nome] = { duracao, carregar(core, pasta), iniciar(core), atualizar(dt, t), desenhar(c, t) }.
   Musicas: audioCongratulations/index.json: ["musica1.mp3", ...]; sorteia uma e toca junto, com fade no fim.
   Sem animacao registrada, cai na festa de confetes.
   tocar(fim, aoSair): fim = animacao acabou; aoSair = a animacao COMECOU A SAIR da tela visivel (ou acabou, o que vier primeiro).
   Quando aoSair dispara: a animacao pode definir  saidaEm  (segundos) para dizer exatamente quando; sem isso, o core
   mede a posicao dos drawImage dela: depois de ficar toda dentro da tela, o 1o quadro em que passa da borda = comecou a sair. */
const MUSICA_VOL_COM_VOZ = 0.25;   // volume da musica (0 a 1) enquanto a voz fala
const MUSICA_DESCE = 0.3;          // segundos para a musica abaixar quando a voz comeca
const MUSICA_SOBE = 1.5;           // segundos para a musica voltar ao volume normal quando a voz termina
const MUSICA_EM_LOOP = false;   // true: a musica repete ate o jogador sair da tela; false: toca ate o fim e para

class Congrats {
  constructor(core) {
    this.core = core; this.nomes = []; this.atual = null;
    this.aoOcultar = () => {   // aba/app em segundo plano: pausa a musica
      const a = this.musica; if (!a) return;
      if (document.hidden) a.pause(); else if (!a.ended) a.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', this.aoOcultar);
    this.sacAnim = new Sacola([]); this.sacMus = new Sacola([]); this.musicas = {};
    this.musica = null; this.sumindo = null; this.destravada = false; this.falhas = []; this.avisosMusica = [];
    this.duck = false; this.vol = 1;   // duck: true enquanto a voz toca (musica fica mais baixa)
  }
  async carregar(pasta, pastaAudio = 'audioCongratulations') {
    let nomes = [];
    try { const j = await (await fetch(`${pasta}/index.json?v=${Date.now()}`, { cache: 'no-store' })).json(); nomes = Array.isArray(j) ? j : (j.animacoes || []); } catch (e) {}
    this.nomes = [];
    for (const nome of nomes) {
      try {
        await new Promise((ok, erro) => {
          const s = document.createElement('script');
          s.src = `${pasta}/${nome}.js?v=${Date.now()}`;   // ?v= evita pegar o .js antigo do cache
          s.onload = ok; s.onerror = () => erro(new Error(`arquivo ${pasta}/${nome}.js nao encontrado`)); document.head.append(s);
        });
        await Congrats.registro[nome]?.carregar?.(this.core, `${pasta}/${nome}`);
        if (!Congrats.registro[nome]) throw new Error(`${nome}.js carregou mas nao registrou Congrats.registro['${nome}']`);
        this.nomes.push(nome);
      } catch (e) { this.falhas.push(`${nome}: ${e.message || e}`); console.warn('congrats nao carregou:', nome, e); }
    }
    this.sacAnim = new Sacola(this.nomes);
    let lista = [];
    try {
      const r = await fetch(`${pastaAudio}/index.json?v=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const m = await r.json(); lista = Array.isArray(m) ? m : (m.musicas || []);
    } catch (e) { this.avisosMusica.push(`${pastaAudio}/index.json nao encontrado ou invalido`); }
    for (const f of lista) {
      const url = await this.resolverMusica(pastaAudio, f);
      if (!url) { this.avisosMusica.push(`${f} nao encontrada em ${pastaAudio}`); continue; }
      const a = new Audio(url); a.preload = 'auto';
      a.addEventListener('error', () => this.avisosMusica.push(`${f} nao carregou (formato?)`));
      this.musicas[f] = a;
    }
    this.sacMus = new Sacola(Object.keys(this.musicas));
  }
  // acha o arquivo da musica; se a extensao do index.json nao existir, tenta outras com o mesmo nome (mp3, ogg, wav, m4a, mp2, aac)
  async resolverMusica(pasta, f) {
    const base = f.replace(/\.[^.]+$/, ''), ext0 = (f.match(/\.([^.]+)$/) || [])[1];
    for (const e of [...new Set([ext0, 'mp3', 'ogg', 'wav', 'm4a', 'mp2', 'aac'].filter(Boolean))]) {
      const url = `${pasta}/${base}.${e}`;
      try { const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); if (r.ok) return url; } catch (_) {}
    }
    return null;
  }
  destravar() {   // chamado no 1o toque: libera o play das musicas no celular
    if (this.destravada) return; this.destravada = true;
    for (const a of Object.values(this.musicas)) {
      a.muted = true;
      a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; });
    }
  }
  tocarMusica() {
    const a = this.musicas[this.sacMus.proxima()]; if (!a) return;
    if (this.musica && this.musica !== a) this.musica.pause();
    this.sumindo = null; a.currentTime = 0; this.vol = this.duck ? MUSICA_VOL_COM_VOZ : 1; a.volume = this.vol; a.loop = MUSICA_EM_LOOP;
    a.play().catch(e => this.avisosMusica.push(`nao tocou: ${e.name} (${e.message})`)); this.musica = a;
  }
  // chame ao sair da tela (proxima fase, menu, reiniciar): musica some com fade de 0.6s
  pararMusica() { if (this.musica) this.sumindo = { a: this.musica, v: 1 }; this.musica = null; }
  tocar(fim, aoSair) {
    const nome = this.sacAnim.proxima(), a = nome && Congrats.registro[nome];
    this.tocarMusica();
    // a musica NAO para quando a animacao acaba: segue ate o jogador sair da tela (chame core.congrats.pararMusica() ao sair)
    const x = { a, t: 0, aoSair, saiu: false, viu: false };
    x.fim = () => { this.sair(x); fim?.(); };   // se nao detectou a saida antes, avisa aqui
    if (!a) { this.core.festa(); setTimeout(x.fim, 1500); return; }
    this.atual = x; a.iniciar?.(this.core);
  }
  sair(x) { if (x.saiu || !x.aoSair) return; x.saiu = true; x.aoSair(); }
  atualizar(dt) {
    if (this.musica) {   // volume da musica desce rapido e sobe devagar quando a voz comeca/termina
      const alvo = this.duck ? MUSICA_VOL_COM_VOZ : 1;
      this.vol += Math.max(-dt / MUSICA_DESCE, Math.min(dt / MUSICA_SOBE, alvo - this.vol));
      this.musica.volume = Math.max(0, Math.min(1, this.vol));
    }
    if (this.sumindo) {   // fade-out de 0.6s
      const s = this.sumindo; s.v = Math.max(0, s.v - dt / 0.6); s.a.volume = s.v;
      if (s.v <= 0) { s.a.pause(); this.sumindo = null; }
    }
    const x = this.atual; if (!x) return;
    x.t += dt; x.a.atualizar?.(dt, x.t);
    if (x.a.saidaEm !== undefined && x.t >= x.a.saidaEm) this.sair(x);
    if (x.t >= x.a.duracao) { this.atual = null; x.fim?.(); }
  }
  desenhar(c) {
    const x = this.atual; if (!x) return;
    if (x.aoSair && !x.saiu && x.a.saidaEm === undefined) this.medirSaida(c, x); else x.a.desenhar?.(c, x.t);
  }
  // desenha a animacao medindo o retangulo (em pixels da tela) de tudo que ela passou por drawImage
  medirSaida(c, x) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    c.drawImage = function (im, ...a) {
      const r = a.length === 2 ? [a[0], a[1], im.naturalWidth || im.width, im.naturalHeight || im.height] : a.length === 4 ? a : a.slice(4, 8);
      const m = this.getTransform();
      for (const [px, py] of [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0], r[1] + r[3]], [r[0] + r[2], r[1] + r[3]]]) {
        const X = m.a * px + m.c * py + m.e, Y = m.b * px + m.d * py + m.f;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      }
      return CanvasRenderingContext2D.prototype.drawImage.call(this, im, ...a);
    };
    try { x.a.desenhar?.(c, x.t); } finally { delete c.drawImage; }
    if (x0 === Infinity) return;                     // nada desenhado neste quadro
    const W = this.core.cv.width, H = this.core.cv.height, tol = 2 * (this.core.dpr || 1);
    const dentro = x0 >= -tol && x1 <= W + tol && y0 >= -tol && y1 <= H + tol;
    if (dentro) x.viu = true; else if (x.viu) this.sair(x);   // ja esteve toda na tela e agora passou da borda
  }
}
Congrats.registro = {};

/* Piscar - olhos que piscam. Os sprites sao de olho FECHADO (so aparecem durante a piscada).
   Cada filho direto do grupo e uma "cabeca": sprite solto = um olho; subgrupo = olhos que piscam juntos.
   Uma camada solta (sem grupo) tambem vale. Uso: p.atualizar(dt) no atualizar e p.desenhar() no desenhar. */
class Piscar {
  constructor(core, no) {
    this.core = core;
    const cabecas = !no ? [] : no.children || [no];
    this.olhos = cabecas.map(n => ({ sprites: n.type === 'group' ? core.folhas(n) : [n],
      fechado: false, prox: 0.5 + Math.random() * 2.5, resta: 0, dupla: false }));
  }
  // piscar natural: intervalos irregulares, olho fechado por ~0.1-0.18s, as vezes piscada dupla
  atualizar(dt) {
    const r = (a, b) => a + Math.random() * (b - a);
    for (const o of this.olhos) {
      if (o.fechado) {
        o.resta -= dt;
        if (o.resta <= 0) {
          o.fechado = false;
          if (o.dupla) { o.dupla = false; o.prox = r(0.1, 0.18); } else o.prox = r(2.5, 6);
        }
      } else if ((o.prox -= dt) <= 0) {
        o.fechado = true; o.resta = r(0.1, 0.18); o.dupla = Math.random() < 0.2;
      }
    }
  }
  desenhar(ajuste) {   // ajuste(sprite) -> opcoes do core.desenhar (ex.: escala em grupo)
    for (const o of this.olhos) if (o.fechado) for (const s of o.sprites) this.core.desenhar(s, ajuste?.(s));
  }
}

/* MusicaFundo - musica de fundo do jogo todo: uma so, em loop, em volume baixo, que NAO para na troca de cena.
   Vive fora do Core (cada cena cria um Core novo). Quem diz qual e a musica e o audio/musica.json ({"arquivo": "musica0.mp3"}),
   gravado pelo montador conforme a escolha feita na hora de criar o jogo. Sem esse arquivo, nao toca nada.
   Fica muda enquanto a musica do congratulations toca (e volta devagar depois) e abaixa um pouco quando a voz fala.
   Usa um GainNode proprio: no iPhone o audio.volume e ignorado, o ganho do WebAudio funciona. */
const MUSICA_FUNDO_VOL = 0.05;        // volume normal (0 a 1)
const MUSICA_FUNDO_COM_VOZ = 0.5;     // fator aplicado enquanto a voz fala (0.5 = metade)
const MUSICA_FUNDO_DESCE = 0.4;       // segundos para ficar muda quando o congratulations comeca
const MUSICA_FUNDO_SOBE = 2.5;        // segundos para voltar ao volume normal
const MusicaFundo = {
  fonte: null,                        // o Core da cena na tela (o core.iniciar/parar atualizam)
  audio: null, ac: null, ganho: null, vol: 0, iniciada: false, liberada: false, aviso: '',
  async iniciar(pasta = 'audio') {    // pode chamar varias vezes: so a 1a vale
    if (this.iniciada) return; this.iniciada = true;
    try {
      const r = await fetch(`${pasta}/musica.json?v=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const arq = (await r.json()).arquivo; if (!arq) return;
      const a = new Audio(`${pasta}/${arq}`); a.loop = true; a.preload = 'auto';
      a.addEventListener('error', () => { this.aviso = `${arq} nao carregou (formato?)`; });
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          this.ac = new AC(); this.ganho = this.ac.createGain(); this.ganho.gain.value = 0;
          this.ac.createMediaElementSource(a).connect(this.ganho); this.ganho.connect(this.ac.destination);
        } catch (e) { this.ac = null; this.ganho = null; }
      }
      if (!this.ganho) a.volume = 0;
      this.audio = a;
    } catch (e) { return; }           // sem musica nesse jogo
    const liberar = () => {           // celular/navegador so deixam tocar depois do 1o toque
      this.liberada = true; this.ac?.resume?.(); this.tocar();
      for (const ev of ['pointerdown', 'touchend', 'keydown']) removeEventListener(ev, liberar, true);
    };
    for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, liberar, true);
    document.addEventListener('visibilitychange', () => {   // app/aba em segundo plano: pausa
      if (document.hidden) this.audio.pause(); else if (this.liberada) this.tocar();
    });
    this.tocar();                     // se o navegador ja deixar, comeca agora
    let ult = performance.now();
    const loop = t => { const dt = Math.min(0.1, (t - ult) / 1000); ult = t; this.passo(dt); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  },
  tocar() { this.audio?.play().catch(() => {}); },
  passo(dt) {
    const c = this.fonte, g = c?.congrats, m = g?.musica;
    const congrats = !!m && !m.paused && !m.ended;                       // musica do congratulations tocando
    const alvo = congrats ? 0 : MUSICA_FUNDO_VOL * (c?.vozSrc ? MUSICA_FUNDO_COM_VOZ : 1);
    const passo = MUSICA_FUNDO_VOL * dt;
    this.vol += Math.max(-passo / MUSICA_FUNDO_DESCE, Math.min(passo / MUSICA_FUNDO_SOBE, alvo - this.vol));
    if (this.ganho) this.ganho.gain.value = this.vol; else this.audio.volume = Math.max(0, Math.min(1, this.vol));
  },
};

class Core {
  constructor(canvas, { fundo = '#000' } = {}) {
    this.congrats = new Congrats(this); this.tipoPtr = 'mouse';
    // texto de depuracao no canto: desligado; abra com ?debug=1
    this.mostrarVersao = typeof location !== 'undefined' && new URLSearchParams(location.search).get('debug') === '1';
    // contorno das areas de toque (depuracao): abra com ?colisores=1 ; depois a UI pode ligar/desligar aqui
    this.mostrarColisores = typeof location !== 'undefined' && new URLSearchParams(location.search).get('colisores') === '1';
    this.btnTamanhoFixo = false;   // false = botoes ancorados mantem o tamanho do PSB, na mesma proporcao da cena (true = tamanho fixo em pixels, ver ancorar)
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.fundo = fundo;
    this.ritmos = new WeakMap();   // velocidade sorteada de cada camada
    this.tempo = 0; this.tweens = []; this.parts = []; this.jogo = null; this.ptr = null;
    this.resetarCenario();
    this.aoRedimensionar = () => this.redimensionar();
    addEventListener('resize', this.aoRedimensionar);
    this.ligarEntrada();
  }

  // ---------------------------------------------------------- carregamento
  async carregar(pasta) {
    const bust = '?v=' + Date.now();   // nunca usar layout/sprites antigos do cache
    this.data = await (await fetch(`${pasta}/layout.json${bust}`, { cache: 'no-store' })).json();
    this.resetarCenario();
    const nomes = [], listar = l => l.forEach(n => { if (coringaDe(n.name)) nomes.push(n.name); if (n.children) listar(n.children); });
    listar(this.data.layers);   // diagnostico: o que foi realmente lido do disco
    this.cenaInfo = `cena: ${new URL(pasta + '/layout.json', document.baseURI).pathname} (psb: ${this.data.source || '?'}) -> ${nomes.join(', ') || 'sem coringas'}`;
    this.imgs = {};
    const idsCor = new Set(), corFundo = extrairCorFundo(this.data.layers, idsCor);   // "#rrggbb" no grupo cenario = cor do fundo
    if (corFundo) this.fundo = corFundo;
    await Promise.all(this.data.sprites.map(s => new Promise(ok => {
      if (!s.file || idsCor.has(s.id)) return ok();                     // so de posicao (target, origem, cenario_N, pivots): sem PNG
      const im = new Image();
      im.onload = im.onerror = ok;
      im.src = `${pasta}/${s.file}${bust}`;
      this.imgs[s.id] = im;
    })));
    await this.carregarFundos();
    const c = this.data.canvas;
    this.area = this.data.safe_area ||
      { x: 0, y: 0, width: c.width, height: c.height, center_x: c.width / 2, center_y: c.height / 2 };
    this.redimensionar();
  }

  /* Grupo "cenario_0", "cenario_1"... no PSB = marcador: o conteudo vem de fundo/cenario_N/ (saida do psb_para_json, montada
     pelo montador a partir de <projeto>/fundo/cenario_N.psb). O fundo pode ser estatico ou ter coringas de animacao.
     O que estiver escrito dentro do grupo e ignorado; so se o fundo nao existir o grupo segue como esta no PSB.
     Se o canvas do fundo for diferente do da cena, ele fica centralizado. */
  async carregarFundos(pasta = 'fundo') {
    const marcadores = [], achar = l => l.forEach(n => {
      if (n.type === 'group') { if (/^cenario_\d+$/.test(chave(n.name).trim())) marcadores.push(n); else achar(n.children || []); }
    });
    achar(this.data.layers);
    const bust = '?v=' + Date.now(), W = this.data.canvas;
    await Promise.all(marcadores.map(async g => {
      const nome = chave(g.name).trim(), dir = `${pasta}/${nome}`;
      try {
        const r = await fetch(`${dir}/layout.json${bust}`, { cache: 'no-store' });
        if (!r.ok) throw new Error(`${dir}/layout.json nao encontrado (${r.status})`);
        const d = await r.json(), dx = Math.round((W.width - d.canvas.width) / 2), dy = Math.round((W.height - d.canvas.height) / 2);
        const novo = n => {   // copia com ids proprios (nao colidem com os da cena) e posicao ajustada
          const c = { ...n, id: `${nome}:${n.id}` };
          for (const k of ['x', 'center_x']) if (k in c) c[k] += dx;
          for (const k of ['y', 'center_y']) if (k in c) c[k] += dy;
          if (n.children) c.children = n.children.map(novo);
          return c;
        };
        const idsCor = new Set(), corFundo = extrairCorFundo([{ type: 'group', name: 'cenario', children: d.layers }], idsCor);   // cor tambem pode vir do PSB do fundo
        if (corFundo) this.fundo = corFundo;
        const camadas = d.layers.filter(n => chave(n.name).trim() !== 'area').map(novo);
        const sprites = d.sprites.filter(s => s.file && !idsCor.has(s.id)).map(s => ({ id: `${nome}:${s.id}`, file: s.file }));
        await Promise.all(sprites.map(s => new Promise(ok => {
          const im = new Image(); im.onload = im.onerror = ok; im.src = `${dir}/${s.file}${bust}`; this.imgs[s.id] = im;
        })));
        g.children = camadas; g.visible = true;
      } catch (e) { console.warn(`fundo ${nome} nao carregou (segue com o que esta no PSB):`, e); }
    }));
  }

  // true se a cena existe no projeto (pasta com o layout.json gerado a partir do PSB)
  async existeCena(pasta) {
    try { return (await fetch(`${pasta}/layout.json?v=${Date.now()}`, { cache: 'no-store' })).ok; } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- camera
  redimensionar() {
    if (!this.area) return;
    const dpr = this.dpr = devicePixelRatio || 1;
    this.w = innerWidth; this.h = innerHeight;
    this.cv.width = this.w * dpr; this.cv.height = this.h * dpr;
    this.cv.style.width = this.w + 'px'; this.cv.style.height = this.h + 'px';
    // a area segura sempre cabe inteira; o que sobra mostra a sangria
    this.esc = Math.min(this.w / this.area.width, this.h / this.area.height);
    this.escRef ??= this.esc;   // escala da camera ao abrir: o tamanho "natural" dos botoes ancorados
  }

  paraMundo(e) {
    const r = this.cv.getBoundingClientRect(), a = this.area;
    return [(e.clientX - r.left - this.w / 2) / this.esc + a.center_x,
            (e.clientY - r.top - this.h / 2) / this.esc + a.center_y];
  }

  // Ancora um botao na borda da TELA, mantendo a distancia que ele tem da borda da area segura no PSB.
  // b precisa ter x0,x1,y0,y1,cx,cy (como os botoes das cenas). Chame todo quadro (acompanha o resize).
  // b.soX = true: ancora so na horizontal (a altura fica a do PSB).
  // Botao no meio da area (centro) nao anda. Nunca passa do canvas do PSB (a sangria desenhada).
  // Tamanho: com btnTamanhoFixo o botao (e a distancia da borda) nao muda quando a janela e redimensionada:
  // fica com o tamanho que tinha ao abrir a pagina (escRef). Com false, acompanha a camera como o resto da cena.
  ancorar(b) {
    const a = this.area, W = this.data.canvas;
    const o = b.orig ??= { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, cx: b.cx, cy: b.cy };
    const hw = this.w / 2 / this.esc, hh = this.h / 2 / this.esc;   // meia tela em unidades do PSB
    const f = b.f = this.btnTamanhoFixo && this.escRef ? this.escRef / this.esc : 1;
    const eixo = (o0, o1, oc, ca, la, meia, max, solto) => {
      const ini = ca - la / 2, fim = ca + la / 2;
      let m, anc = true;
      if (!solto && oc < ca - la * 0.25) { const e = ca - meia; m = x => e + (x - ini) * f; }
      else if (!solto && oc > ca + la * 0.25) { const e = ca + meia; m = x => e - (fim - x) * f; }
      else { m = x => oc + (x - oc) * f; anc = false; }
      let n0 = m(o0), n1 = m(o1), nc = m(oc);
      if (anc) { const s = n0 < 0 ? -n0 : n1 > max ? max - n1 : 0; n0 += s; n1 += s; nc += s; }   // nao sai do canvas
      return [n0, n1, nc];
    };
    [b.x0, b.x1, b.cx] = eixo(o.x0, o.x1, o.cx, a.center_x, a.width, hw, W.width);
    [b.y0, b.y1, b.cy] = eixo(o.y0, o.y1, o.cy, a.center_y, a.height, hh, W.height, b.soX);
    b.dx = b.cx - o.cx; b.dy = b.cy - o.cy;
  }

  // desenha um botao (com zoom k em volta do centro) ja na posicao e no tamanho ancorados
  desenharBotao(b, k = b.k, extra = {}) {
    const ox = b.orig?.cx ?? b.cx, oy = b.orig?.cy ?? b.cy, e = k * (b.f || 1);   // centro original do PSB
    for (const s of b.sprites)
      this.desenhar(s, { cx: b.cx + (s.center_x - ox) * e, cy: b.cy + (s.center_y - oy) * e, escala: e, ...extra });
  }

  ligarEntrada() {
    const cv = this.cv; cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', e => {
      if (!this.jogo || this.ptr !== null) return;
      this.ptr = e.pointerId; this.tipoPtr = e.pointerType; cv.setPointerCapture(e.pointerId);
      this.ac?.resume(); this.congrats.destravar();
      this.jogo.aoPressionar?.(...this.paraMundo(e));
    });
    cv.addEventListener('pointermove', e => {
      if (e.pointerId === this.ptr) this.jogo?.aoMover?.(...this.paraMundo(e));
    });
    const fim = e => {
      if (e.pointerId !== this.ptr) return;
      this.ptr = null; this.jogo?.aoSoltar?.(...this.paraMundo(e));
    };
    cv.addEventListener('pointerup', fim); cv.addEventListener('pointercancel', fim);
  }

  // ------------------------------------------------------ busca no layout
  grupo(nome) {   // acha um grupo pelo nome (sem acento/maiuscula), em qualquer nivel
    const k = chave(nome);
    const achar = lista => {
      for (const n of lista) if (n.type === 'group') {
        if (chave(n.name) === k) return n;
        const r = achar(n.children); if (r) return r;
      }
      return null;
    };
    return achar(this.data.layers);
  }
  folhas(g) {     // todos os sprites de um grupo, em ordem de empilhamento
    const out = []; const rec = l => l.forEach(n => n.type === 'group' ? rec(n.children) : out.push(n));
    if (g) rec(g.children); return out;
  }
  porNumero(g) {  // Map numero -> sprite (layer0, layer1... -> 0, 1...)
    const m = new Map();
    this.folhas(g).forEach(s => { const n = numeroDe(s.name); if (n !== null) m.set(n, s); });
    return m;
  }

  // ----------------------------------------------------------------- tween
  tween(obj, props, dur, ease = 'outQuad', fim) {
    for (const t of this.tweens) if (t.obj === obj && Object.keys(props).some(k => k in t.de)) t.morto = true;
    this.tweens = this.tweens.filter(t => !t.morto);
    const de = {}; for (const k in props) de[k] = obj[k];
    this.tweens.push({ obj, de, ate: props, t: 0, dur, ease: EASE[ease], fim });
  }
  passoTweens(dt) {
    for (const tw of [...this.tweens]) {
      if (tw.morto) continue;
      tw.t = Math.min(tw.dur, tw.t + dt);
      const p = tw.ease(tw.t / tw.dur);
      for (const k in tw.ate) tw.obj[k] = tw.de[k] + (tw.ate[k] - tw.de[k]) * p;
      if (tw.t >= tw.dur) { tw.morto = true; this.tweens = this.tweens.filter(x => x !== tw); tw.fim?.(); }
    }
  }

  // ------------------------------------------------------------- particulas
  burst(x, y, { n = 28, cores = ['#ff5d73', '#ffd43b', '#4dd4ac', '#4dabf7', '#b197fc'],
                vel = [250, 750], vida = [0.6, 1.1], tam = [10, 22], grav = 1500 } = {}) {
    const r = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < n; i++) {
      const ang = r(0, Math.PI * 2), v = r(...vel);
      this.parts.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - 200, t: 0, vida: r(...vida),
        tam: r(...tam) * (i % 3 === 0 ? 1.8 : 1), cor: cores[i % cores.length], rot: r(0, 6.28), vr: r(-8, 8), quad: i % 3 === 0, grav });
    }
  }
  festa() {       // comemoracao: varias explosoes dentro da area segura
    const a = this.area;
    for (let i = 0; i < 6; i++) setTimeout(() =>
      this.burst(a.x + Math.random() * a.width, a.y + Math.random() * a.height * 0.7, { n: 36 }), i * 220);
  }
  passoParts(dt) {
    this.parts = this.parts.filter(p => {
      p.t += dt; p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      return p.t < p.vida;
    });
  }

  // ----------------------------------------------------------------- desenho
  // ------------------------------------------------------------------- audio
  async carregarAudios(pasta, nomes) {   // <pasta>/<nome>.wav ; se faltar algum, o jogo segue sem o som
    this.sons = {}; if (!this.garantirAC()) return;
    await Promise.all(nomes.map(async n => {
      try {
        const buf = await (await fetch(`${pasta}/${n}.wav`)).arrayBuffer();
        this.sons[n] = await this.ac.decodeAudioData(buf);
      } catch (e) { console.warn('audio nao carregou:', n); }
    }));
  }
  garantirAC() {   // um unico AudioContext para sons, voz e animacoes
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!Core.ac && AC) Core.ac = new AC({ latencyHint: 'interactive' });   // o mesmo em todas as cenas (ja liberado pelo 1o toque)
    return this.ac = Core.ac;
  }
  async carregarComic() {   // comic.wav fica guardado para todas as cenas; sem o arquivo, segue sem som
    if (Core.comicBuf || Core.comicCarregando || !this.garantirAC()) return;
    Core.comicCarregando = true;
    try {
      const r = await fetch(COMIC_SOM);
      if (!r.ok) throw new Error(r.status);
      Core.comicBuf = await this.ac.decodeAudioData(await r.arrayBuffer());
    } catch (e) { console.warn('audio nao carregou:', COMIC_SOM); }
    Core.comicCarregando = false;
  }
  tocarComic() {
    const b = Core.comicBuf, ac = this.ac; if (!b || !ac) return;
    const src = ac.createBufferSource(), g = ac.createGain();
    if (ac.state !== 'running') ac.resume();
    src.buffer = b; g.gain.value = COMIC_VOL; src.connect(g).connect(ac.destination); src.start(0);
  }
  som(nome, vol = 1) {
    const b = this.sons?.[nome]; if (!b) return;
    const src = this.ac.createBufferSource(), g = this.ac.createGain();
    if (this.ac.state !== 'running') this.ac.resume();
    src.buffer = b; g.gain.value = vol; src.connect(g).connect(this.ac.destination); src.start(0);
  }

  // -------------------------------------------------------------------- voz
  // <pasta>/vozes.txt, uma linha por fase:   encaixe01 = leao.mp3   (# comenta; extensao opcional)
  // Sem linha para a fase (ou sem arquivo) = a fase fica sem voz.
  async carregarVoz(pasta, fase) {
    this.voz = null; this.vozSrc = null; this.vozInfo = `nenhuma para ${fase}`;
    try {
      const r = await fetch(`${pasta}/vozes.txt?v=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) { this.vozInfo = `${pasta}/vozes.txt nao encontrado`; return; }
      let arq = null;
      for (let l of (await r.text()).split(/\r?\n/)) {
        l = l.replace(/#.*/, '').trim(); const i = l.indexOf('='); if (i < 0) continue;
        if (chave(l.slice(0, i).trim()) === chave(fase)) arq = l.slice(i + 1).trim();
      }
      if (!arq) return;
      if (!this.ac) { this.vozInfo = 'sem audio no navegador'; return; }
      const url = await this.congrats.resolverMusica(pasta, arq);
      if (!url) { this.vozInfo = `${arq} nao encontrado em ${pasta}`; return; }
      this.voz = await this.ac.decodeAudioData(await (await fetch(url)).arrayBuffer());
      this.vozInfo = arq;
    } catch (e) { this.vozInfo = `erro: ${e.message || e}`; console.warn('voz nao carregou:', e); }
  }
  tocarVoz(fim) {   // enquanto fala, a musica abaixa; ao terminar, volta
    if (!this.voz) { fim?.(); return; }
    const src = this.ac.createBufferSource(); this.pararVoz();
    if (this.ac.state !== 'running') this.ac.resume();
    src.buffer = this.voz; src.connect(this.ac.destination);
    this.vozSrc = src; this.congrats.duck = true;
    src.onended = () => { if (this.vozSrc === src) { this.vozSrc = null; this.congrats.duck = false; } fim?.(); };
    src.start(0);
  }
  pararVoz() { const s = this.vozSrc; this.vozSrc = null; this.congrats.duck = false; try { s?.stop(); } catch (e) {} }
  sairDaTela() { this.animacoes?.pararAudios(); this.pararVoz(); this.congrats.pararMusica(); }   // chame ao sair da fase (proxima fase, menu, reiniciar)

  async carregarAnimacoes(pasta = 'animacoes') {   // procura pivotAnim_grpN no layout e sorteia uma animacao de cada grupo
    if (typeof Animacoes === 'undefined') return;
    this.animacoes = new Animacoes(this); await this.animacoes.carregar(pasta);
  }

  desenhar(s, { cx = s.center_x, cy = s.center_y, escala = 1, rot = 0, alpha = 1, sx = 1, sy = 1 } = {}) {
    if (ehPivotAnim(s)) return;                                    // a animacao do pivotAnim_grpN e desenhada por cima de tudo, no fim do render()
    if (/^pivot/i.test(s.name)) return;                            // outros pivots (pivotParticula...) nunca aparecem na cena
    const im = this.imgs[s.id];
    if (!im || !im.naturalWidth) return;
    const c = this.ctx;
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, (s.opacity ?? 1) * alpha));
    c.globalCompositeOperation = BLEND[s.blend_mode] || 'source-over';
    c.translate(cx, cy); if (rot) c.rotate(rot); c.scale(escala * sx, escala * sy);
    c.drawImage(im, -s.width / 2, -s.height / 2, s.width, s.height);
    c.restore();
  }
  // --------------------------------------------------------- coringas de nome
  resetarCenario() { this.cenarioAnim = { cartoon: true, ativa: false, t0: 0, loopSempre: true, loopGlobal: true, toques: new Map() }; this.alvos = []; }

  // toque/clique na cena: ativa o que for interativo (animacoes/ e camadas sem Loop do cenario); true se acertou algo
  tocarCena(x, y) {
    const a = this.animacoes?.toque(x, y), b = this.toqueCenario(x, y);
    return !!(a || b);
  }
  toqueCenario(x, y) {   // usa as posicoes desenhadas no ultimo quadro
    const nos = new Set(this.alvos.filter(r => Math.abs(x - r.x) <= r.w / 2 + TOQUE_PAD && Math.abs(y - r.y) <= r.h / 2 + TOQUE_PAD).map(r => r.no));
    const e = this.cenarioAnim; let comic = false;
    for (const no of nos) {
      const t0 = e.toques.get(no) ?? (e.ativa ? e.t0 : null);
      if (t0 === null || this.tempo - t0 >= this.duracaoAnim(no)) {   // ciclo em andamento: ignora
        e.toques.set(no, this.tempo);
        if (COMIC_TOKS.has(coringaDe(no.name))) comic = true;
      }
    }
    if (comic) this.tocarComic();   // um som so por toque, mesmo que varias camadas comecem juntas
    return nos.size > 0;
  }
  ativarCenario() { this.cenarioAnim.ativa = true; this.cenarioAnim.t0 = this.tempo; }   // dispara os sem Loop (de novo = recomeca)

  desenharCenario(no) {   // no = grupo do layout (ou lista de nos); os Loop e o movMar rodam desde o inicio
    const raiz = Array.isArray(no) ? { children: no } : no;
    this.percorrerAnim(raiz, this.cenarioAnim, (s, pose, interativos) => {
      for (const px of pose.dxs) {
        this.desenhar(s, { cx: s.center_x + px, cy: s.center_y + pose.dy, rot: pose.rot, sx: pose.sx, sy: pose.sy, alpha: pose.alpha ?? 1 });
        for (const alvo of interativos) this.alvos.push({ no: alvo, x: s.center_x + px, y: s.center_y, w: s.width, h: s.height });
      }
    });
  }

  /* Percorre a arvore e chama fn(sprite, {rot, dxs}) para cada sprite visivel AGORA.
     estado: { ativa, t0, loopSempre, loopGlobal }   dxs: deslocamentos horizontais onde desenhar
     visivel: pula camadas escondidas (menos os quadros de seq)   ox: deslocamento x ja aplicado por quem desenha
     seqVolta: ao fim do _anim_seq, true volta ao 1o quadro; false segura o ultimo */
  percorrerAnim(raiz, estado, fn, { visivel = false, ox = 0, seqVolta = true } = {}) {
    const visitar = (no, ver, inter = [], k = 0) => {   // k = amassado herdado do grupo seq
      if (ver && escondida(no)) return;
      const tok = coringaDe(no.name);
      if (tok && !EM_LOOP.has(tok)) inter = [...inter, no];   // sem Loop = interativo
      if (no.children) {
        if (tok === 'seq' || tok === 'seqloop') {
          const q = this.quadro(no, tok, estado, seqVolta);
          const t = estado.cartoon && tok === 'seq' ? this.tempoAnim(tok, estado, no) : null;
          if (q) visitar(q, false, inter, t === null ? k : amassar(t, ANTES_SEG + no.children.length / fpsSeq(no)));
        } else for (const f of no.children) visitar(f, ver, inter, k);
      } else {
        const p = this.pose(no, tok, estado, ox);
        if (k) { p.sx *= 1 + k; p.sy *= 1 - k; p.dy += no.height * k / 2; }   // apoiado na base
        fn(no, p, inter);
      }
    };
    for (const n of raiz.children) visitar(n, visivel);
  }

  tempoAnim(tok, e, no) {   // segundos de animacao; null = parado na pose inicial
    if (!EM_LOOP.has(tok)) {
      const t0 = e.toques?.get(no) ?? (e.ativa ? e.t0 : null);
      return t0 === null ? null : this.tempo - t0;
    }
    if (e.loopGlobal) return e.loopSempre || e.ativa ? this.tempo : null;
    if (e.ativa) return this.tempo - e.t0;
    return e.loopSempre ? this.tempo : null;
  }

  quadro(grupo, tok, estado, seqVolta) {
    const filhos = grupo.children;
    const q = filhos.every(f => numeroDe(f.name) !== null)
      ? [...filhos].sort((a, b) => numeroDe(a.name) - numeroDe(b.name)) : filhos;
    const t = this.tempoAnim(tok, estado, grupo);
    if (t === null) return q[0];
    const espera = estado.cartoon && tok === 'seq' ? ANTES_SEG : 0;   // 1o quadro parado enquanto se abaixa
    const i = Math.floor(Math.max(0, t - espera) * fpsSeq(grupo));
    if (tok === 'seqloop') return q[i % q.length];
    return i < q.length ? q[i] : q[seqVolta ? 0 : q.length - 1];
  }

  ritmo(s) {   // sorteado uma vez por camada: repetidas na mesma cena nao andam juntas
    if (!this.ritmos.has(s)) this.ritmos.set(s, (1 + (Math.random() * 2 - 1) * VEL_VARIA) / lentoAnim(s.name));
    return this.ritmos.get(s);
  }

  duracaoAnim(no, cartoon = true) {   // segundos de um ciclo sem Loop (0 = nao e interativo)
    const tok = coringaDe(no.name);
    const extra = cartoon ? ANTES_SEG + DEPOIS_SEG : 0;
    if (tok === 'seq') return no.children ? no.children.length / fpsSeq(no) + extra : 0;
    if (tok === 'rot360') return (ROT360_SEG + extra) / this.ritmo(no);
    if (tok === 'rot45') return (ROT45_SEG * ROT45_VEZES + extra) / this.ritmo(no);
    if (tok === 'mov') return ((this.data.canvas.width + no.width) / MOV_VEL + extra) / this.ritmo(no);
    return 0;
  }

  pose(s, tok, estado, ox) {
    let rot = 0, dx = 0, alpha = 1;
    let t = tok && tok !== 'seq' && tok !== 'seqloop' ? this.tempoAnim(tok, estado, s) : null;
    if (t !== null && estado.cartoon && !EM_LOOP.has(tok)) return this.poseCartoon(s, tok, t * this.ritmo(s), ox);
    if (t !== null) {
      t *= this.ritmo(s);
      const volta = Math.PI * 2;
      if (tok === 'rot360') rot = t < ROT360_SEG ? (t / ROT360_SEG) * volta : 0;
      else if (tok === 'rot360loop') rot = (t / ROT360LOOP_SEG % 1) * volta;
      else if (tok === 'rot45loop' || (tok === 'rot45' && t < ROT45_SEG * ROT45_VEZES))
        rot = Math.sin(t / ROT45_SEG * volta) * ROT45_GRAUS * Math.PI / 180;
      else if (tok === 'raio') alpha = RAIO_BRILHO * this.clarao(t, s);
      else if (tok === 'movmar') dx = Math.sin(t / MAR_SEG * volta) * MAR_PX;
      else if (tok === 'mov' || tok === 'movloop') {
        const W = this.data.canvas.width, ciclo = W + s.width;   // sai inteiro pela direita antes de entrar pela esquerda
        const andou = t * MOV_VEL;
        if (tok === 'movloop' || andou < ciclo) {
          dx = andou % ciclo;
          if (s.center_x + ox - s.width / 2 + dx >= W) dx -= ciclo;
        }
      }
    }
    // raio: sem tempo ainda (t === null) fica apagado
    if (tok === 'raio' && t === null) alpha = 0;
    return { rot, dxs: [dx], dy: 0, sx: 1, sy: 1, alpha };
  }

  // raio: opacidade (0 a 1) no instante t. Um relampago por RAIO_PERIODO, em ponto sorteado do ciclo:
  // pisca, apaga rapido, pisca de novo mais forte e some aos poucos.
  clarao(t, s) {
    const ciclo = Math.floor(t / RAIO_PERIODO), fase = t - ciclo * RAIO_PERIODO;
    const seed = Math.sin(ciclo * 12.9898 + this.ritmo(s) * 78.233) * 43758.5453;
    const u = fase - (seed - Math.floor(seed)) * (RAIO_PERIODO - 0.6);   // segundos desde o inicio do relampago
    if (u < 0) return 0;
    if (u < 0.07) return 0.8;
    if (u < 0.13) return 0.05;
    if (u < 0.22) return 1;
    if (u < 0.5) return (1 - (u - 0.22) / 0.28) ** 2;
    return 0;
  }

  poseCartoon(s, tok, t, ox) {   // rot360, rot45 e mov ativados por toque
    const W = this.data.canvas.width, ciclo = W + s.width, grau = Math.PI / 180;
    const dur = tok === 'rot360' ? ROT360_SEG : tok === 'rot45' ? ROT45_SEG * ROT45_VEZES : ciclo / MOV_VEL;
    const fim = ANTES_SEG + dur;
    let rot = 0, dx = 0;
    if (t < fim + DEPOIS_SEG) {
      const antes = t < ANTES_SEG, depois = t >= fim;
      const a = Math.sin(Math.min(1, t / ANTES_SEG) * Math.PI / 2);        // puxa para tras
      const p = Math.max(0, Math.min(1, (t - ANTES_SEG) / dur));           // acao
      const v = Math.max(0, (t - fim) / DEPOIS_SEG);
      const mola = Math.cos(v * Math.PI * 3) * (1 - v) ** 2;               // treme ate assentar
      const trajeto = (tras, ate, passa) => antes ? -tras * a : depois ? passa * mola : -tras + (ate + passa + tras) * suave(p);
      if (tok === 'rot360') rot = trajeto(GIRO_TRAS * CARTOON, 360, GIRO_PASSA * CARTOON) * grau;
      else if (tok === 'rot45') { if (!antes && !depois) rot = Math.sin(p * ROT45_VEZES * Math.PI * 2) * ROT45_GRAUS * (1 - 0.6 * p) * grau; }
      else {
        dx = trajeto(MOV_TRAS * CARTOON, ciclo, MOV_PASSA * CARTOON);
        if (s.center_x + ox - s.width / 2 + dx >= W) dx -= ciclo;
      }
    }
    const k = amassar(t, fim);
    return { rot, dxs: [dx], dy: tok === 'mov' ? s.height * k / 2 : 0, sx: 1 + k, sy: 1 - k };   // mov apoia na base
  }

  // -------------------------------------------------------------------- loop
  iniciar(jogo) {
    this.jogo = jogo; let ult = performance.now();
    MusicaFundo.fonte = this;   // a musica de fundo acompanha a cena que esta na tela
    this.carregarComic();
    const loop = t => {
      const dt = Math.min(0.05, (t - ult) / 1000); ult = t; this.tempo += dt;
      this.passoTweens(dt); this.passoParts(dt); jogo.atualizar?.(dt); this.congrats.atualizar(dt);
      this.render(); this.quadroId = requestAnimationFrame(loop);
    };
    this.quadroId = requestAnimationFrame(loop);
  }

  navegar(url) { location.href = url; }   // o index.html troca isto para mudar de cena sem recarregar a pagina

  parar() {   // encerra a cena: para o loop e os sons
    cancelAnimationFrame(this.quadroId); this.jogo = null;
    if (MusicaFundo.fonte === this) MusicaFundo.fonte = null;
    this.sairDaTela(); this.congrats.sumindo?.a.pause(); this.congrats.sumindo = null;
    removeEventListener('resize', this.aoRedimensionar);
    document.removeEventListener('visibilitychange', this.congrats.aoOcultar);
  }
  render() {
    const c = this.ctx, a = this.area, k = this.dpr * this.esc, W = this.data.canvas;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = this.fundo; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(k, 0, 0, k, this.dpr * this.w / 2 - k * a.center_x, this.dpr * this.h / 2 - k * a.center_y);
    c.save(); c.beginPath(); c.rect(0, 0, W.width, W.height); c.clip();
    this.alvos = [];
    this.partsDesenhadas = false;
    this.jogo.desenhar(c);
    if (!this.partsDesenhadas) this.desenharParticulas();
    this.animacoes?.desenharTodas();   // pivotAnim_grpN: por cima de tudo (pecas, ui, particulas), so os parabens ficam acima
    c.globalAlpha = 1; this.congrats.desenhar(c);   // congratulations: a ultima camada, acima ate do pivotAnim
    c.restore(); c.globalAlpha = 1;
    if (this.mostrarColisores) this.desenharColisores();
    if (this.mostrarVersao) this.desenharVersao();
  }

  desenharParticulas() {   // a cena pode chamar no meio do desenhar() para por algo por cima das particulas
    const c = this.ctx; this.partsDesenhadas = true;
    for (const p of this.parts) {
      c.globalAlpha = 1; c.fillStyle = p.cor;   // sem transparencia
      if (p.quad) { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.tam / 2, -p.tam / 3, p.tam, p.tam * 0.66); c.restore(); }
      else { c.beginPath(); c.arc(p.x, p.y, p.tam / 2, 0, 7); c.fill(); }
    }
    c.globalAlpha = 1;
  }

  // Retangulos das areas de toque, com a folga incluida. Rosa = botoes e pecas (a cena informa em colisores());
  // azul = animacoes interativas (cenario sem Loop e pasta animacoes/).
  desenharColisores() {
    const c = this.ctx;
    const anim = this.alvos.map(r => ({ x: r.x - r.w / 2 - TOQUE_PAD, y: r.y - r.h / 2 - TOQUE_PAD, w: r.w + 2 * TOQUE_PAD, h: r.h + 2 * TOQUE_PAD }))
      .concat(this.animacoes?.colisores() || []);
    c.save(); c.lineWidth = 2 / this.esc;
    for (const [cor, lista] of [['#00b7ff', anim], ['#ff00a8', this.jogo?.colisores?.() || []]]) {
      c.strokeStyle = cor;
      for (const r of lista) c.strokeRect(r.x, r.y, r.w, r.h);
    }
    c.restore();
  }

  // etiqueta de versao no canto superior esquerdo (coordenadas de tela, fora da camera)
  desenharVersao() {
    const c = this.ctx, g = this.congrats;
    const linhas = Object.entries(VERSOES).map(([k, v]) => `${k} v${v}`);
    const nomeJogo = this.jogo?.constructor?.name;   // qual motor esta rodando esta cena (Encaixe, AchePar, LiguePontos...)
    if (nomeJogo && nomeJogo !== 'Object') linhas.unshift(`>> cena em uso: ${nomeJogo}`);
    linhas.push(`congrats: ${g.nomes.length ? g.nomes.join(', ') : 'nenhuma carregada'}` +
                '');
    for (const n of g.nomes) { const i = Congrats.registro[n]?.info; if (i) linhas.push(`${n}: ${i}`); }
    for (const f of g.falhas) linhas.push(`FALHOU ${f}`);
    linhas.push(`musicas: ${Object.keys(g.musicas).length}`);
    for (const m of g.avisosMusica) linhas.push(`MUSICA ${m}`);
    if (this.cenaInfo) linhas.push(this.cenaInfo);
    if (this.vozInfo) linhas.push(`voz: ${this.vozInfo}`);
    if (this.animacoes?.info.length) linhas.push(`animacoes: ${this.animacoes.info.join(', ')}`);
    if (typeof Progresso !== 'undefined') linhas.push(`progresso salvo: ${Object.keys(Progresso.todas()).join(', ') || 'nenhuma fase'}`);
    const L = Math.max(30, Math.floor(this.w / 7.5) - 3);   // quebra linhas longas para caber na tela
    const todas = linhas.flatMap(l => l.match(new RegExp('.{1,' + L + '}', 'g')) || ['']);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.font = '12px monospace'; c.textBaseline = 'top';
    const w = Math.max(...todas.map(l => c.measureText(l).width)) + 12, h = todas.length * 15 + 8;
    c.fillStyle = '#000'; c.fillRect(4, 4, w, h);
    c.fillStyle = '#7CFC9A';
    todas.forEach((l, i) => c.fillText(l, 10, 8 + i * 15));
  }
}
