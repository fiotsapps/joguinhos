/* jogoLiguePontos.js - jogo "ligue os pontos" (fases liguePontos01, liguePontos02...)
   Grupos no PSB: area (camada), ui, pontos (ou ponto), drag, olhos (opcional), desenhoPreview, desenhoMostrar, cenario (opcional).
   pontos: todos os pontos a ligar (o grupo pode se chamar pontos ou ponto). A ORDEM e o numero no fim do nome (ponto1, ponto2, ponto3...); se nem todos tiverem numero,
          vale a ordem de empilhamento do PSB (de baixo para cima).
   drag: UM sprite so; e ele que a crianca arrasta. Comeca em cima do PRIMEIRO ponto (a largada; ver PRIMEIRO_PONTO_E_INICIO), onde quer que esteja no PSB.
          Ao chegar perto do PROXIMO ponto a linha e criada, mas o drag continua preso ao dedo; so ao SOLTAR ele vai para o ultimo
          ponto ligado (ou volta para a largada, se ainda nao ligou nenhum).
   Ordem: desenhoPreview < linhas < drag < pontos (o drag fica sempre abaixo dos pontos). Enquanto arrasta, uma linha ao vivo liga o
   ultimo ponto ligado ao drag.
   desenhoPreview: sempre visivel; ao ligar o ultimo ponto, espera CONCLUI_ESPERA (1 s) e entao somem preview, pontos e linhas e aparece o desenhoMostrar (com o zoom do final, como no encaixe).
   cenario / cenario_N: aceita os coringas de nome (lista no topo do core.js). pivotAnim_grpN: animacoes/grupoN, sempre POR CIMA de tudo.
   ui (opcional): btnVolta = voltar ao menu de onde o jogo foi chamado (jogo.html decide o destino via aoVoltar).
   olhos: sprites de olho FECHADO; piscam so quando o jogo termina (cada filho direto = uma "cabeca").
   Sons (pasta audioFX): pecaToque (pegar), pecaMatch (ligar ponto), pecaVolta (soltar longe), destaqueDesenho (fim do zoom).
   Voz: core.tocarVoz() junto com o destaque (audioVoz/vozes.txt, por nome da fase).
   Parabens: core.congrats (pasta congratulations). */

(() => {   // escopo proprio: o index.html carrega todas as cenas juntas
VERSOES.jogoLiguePontos = '1.5';

const PRIMEIRO_PONTO_E_INICIO = true;       // true: o drag comeca em cima do 1o ponto (a 1a linha vai do 1o ao 2o); false: o drag fica onde esta no PSB e a crianca o leva ate o 1o ponto (sem linha)
const TOL_MIN = 60, TOL_ESC = 0.6;          // distancia do drag ao proximo ponto para ligar: max(TOL_MIN, TOL_ESC * maior lado do ponto)
const DRAG_PULSO_ZOOM = 0.12, DRAG_PULSO_SEG = 1.1;   // drag parado "respira" (cresce ate 12% e volta a cada 1,1 s) para chamar a atencao; em uso fica normal
const DRAG_PAD = 40;                        // area de toque do drag maior que o desenho (px)
const LINHA_COR = '#000000', LINHA_LARG = 10;   // linha entre os pontos
const CONCLUI_ESPERA = 1;                   // segundos entre ligar o ultimo ponto e (somem pontos, linhas e preview) aparecer o desenhoMostrar
const LINHA_SOME_NO_FIM = true;             // true: linhas somem quando o desenhoMostrar aparece
const PONTOS_SOMEM_NO_FIM = true;           // true: os pontos tambem somem nesse momento
const DRAG_SOME_NO_FIM = true;              // true: o drag some no ultimo match
const FIM_SOME_SEG = 0.35;                  // duracao do sumico (linhas e drag) no fim
const MOSTRAR_ENTRA = 0.35;                 // desenhoMostrar aparece com "pop" (de 60% a 100%)
const ZOOM_GRUPO = 1.1;                     // destaque do desenhoMostrar ao completar
const ZOOM_PAUSA = 0.1;                     // segundos no maximo antes de reduzir
const ZOOM_VOLTA = 0.3;                     // duracao da reducao
const DESTAQUE_PARTICULAS = { n: 40, tam: [14, 30] };
const ANIM_ATIVAR = 'nunca';                // animacoes/ : 'peca' = a cada ponto ligado, 'completo' = ao completar, 'nunca'
const BTN_PAD = 30, BTN_PRESS = 0.9;
const VOLTA_PERTO = 90;                     // solta perto de onde vai parar = sem som de "volta"
const VOLTA_ATRASO = 0.8;                   // parabens comecam a sair -> btnVolta em destaque
const PULSO_ZOOM = 0.12, PULSO_SEG = 1.1;
const PARTICULAS_SEG = 0.9;
const PARTICULAS = { n: 14, vel: [150, 450], vida: [0.5, 0.9] };

class LiguePontos {
  // opcoes: fase = nome da fase (grava o progresso), aoVoltar = o que fazer ao tocar no btnVolta
  constructor(core, aoConcluir, { fase = null, aoVoltar = null } = {}) {
    this.core = core; this.aoConcluir = aoConcluir; this.fase = fase; this.aoVoltar = aoVoltar;
    this.seg = null; this.travado = false; this.zoom = null; this.saiu = false;
    // acha grupo pelo nome sem acento/maiuscula e SEM espacos nas pontas ("ponto " do Photoshop tambem vale); aceita varios nomes
    const achaG = (lista, ks) => { for (const n of lista) if (n.type === 'group') {
      if (ks.includes(chave(n.name).trim())) return n;
      const r = achaG(n.children, ks); if (r) return r; } return null; };
    const g = (...nomes) => achaG(core.data.layers, nomes.map(chave));

    // pontos, na ordem de ligacao
    let sp = g('ponto', 'pontos') ? core.folhas(g('ponto', 'pontos')) : [];
    if (sp.length && sp.every(s => numeroDe(s.name) !== null)) sp = [...sp].sort((a, b) => numeroDe(a.name) - numeroDe(b.name));
    this.pontos = sp.map(s => ({ s, cx: s.center_x, cy: s.center_y, pop: 1 }));
    this.pontosA = 1;
    if (!sp.length) console.warn('liguePontos: grupo "pontos" nao encontrado (ou vazio)');
    if (this.pontos.length < 2) console.warn('liguePontos: o grupo "pontos" precisa de pelo menos 2 sprites');

    // drag: um sprite so
    const ds = g('drag') ? core.folhas(g('drag')) : [];
    if (ds.length !== 1) console.warn(`liguePontos: o grupo "drag" deve ter exatamente 1 sprite (achei ${ds.length})`);
    const s = ds[0] || null;
    const ini = PRIMEIRO_PONTO_E_INICIO && this.pontos[0] ? this.pontos[0] : s && { cx: s.center_x, cy: s.center_y };   // largada: em cima do 1o ponto
    this.d = s && { s, cx: ini.cx, cy: ini.cy, rx: ini.cx, ry: ini.cy, escala: 1, alpha: 1, estado: 'parado', pulso: 1 };   // pulso: 1 = parado (respirando), 0 = em uso

    // estado do jogo
    this.ultimo = PRIMEIRO_PONTO_E_INICIO ? 0 : -1;   // indice do ultimo ponto ligado
    this.proximo = PRIMEIRO_PONTO_E_INICIO ? 1 : 0;   // indice do ponto que falta ligar
    this.linhas = [];                                  // { ax, ay, bx, by, t }
    this.linhaA = 1;
    this.previewOn = true; this.mostrarOn = false; this.mostrar = { pop: 0.6 };
    this.mostrarSprites = g('desenhoMostrar') ? core.folhas(g('desenhoMostrar')) : [];

    // olhos fechados (opcional): piscam quando o jogo termina
    this.olhosOn = false;
    this.voltaDestaque = false; this.tempoDestaque = 0; this.proximaParticula = 0;
    this.olhos = new Piscar(core, g('olhos'));

    // camadas na ordem do PSB (fundo -> topo), para manter o z original
    this.camadas = [];
    const walk = lista => {
      for (const no of lista) {
        if (no.type === 'group') {
          const nome = /^cenario_\d+$/.test(chave(no.name).trim()) ? 'cenario' : chave(no.name).trim();   // cenario_N = fundo/cenario_N
          if (['cenario', 'ponto', 'pontos', 'desenhomostrar', 'desenhopreview'].includes(nome)) this.camadas.push({ tipo: nome, no, sprites: nome === 'cenario' ? null : core.folhas(no) });
          else if (!['drag', 'olhos', 'ui'].includes(nome)) walk(no.children);
        }
      }
    };
    walk(core.data.layers);

    // ui: desenhada por cima de tudo; btnVolta (sprite ou grupo) e o botao de voltar
    const gui = g('ui');
    this.ui = gui ? core.folhas(gui) : [];
    const achaNo = (lista, k) => { for (const n of lista) {
      if (chave(n.name) === k) return n;
      if (n.children) { const r = achaNo(n.children, k); if (r) return r; } } return null; };
    const nb = gui && achaNo(gui.children, 'btnvolta');
    this.btn = null;
    if (nb) {
      const sprites = nb.children ? core.folhas(nb) : [nb];
      const x0 = Math.min(...sprites.map(q => q.center_x - q.width / 2)), x1 = Math.max(...sprites.map(q => q.center_x + q.width / 2));
      const y0 = Math.min(...sprites.map(q => q.center_y - q.height / 2)), y1 = Math.max(...sprites.map(q => q.center_y + q.height / 2));
      this.btn = { sprites, x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: 1, press: false, dentro: false };
    }
  }

  infoDebug() {   // aparece no texto de debug (?debug=1): ajuda a ver o que o jogo achou no PSB
    const nomes = this.core.data.layers.filter(n => n.type === 'group').map(n => JSON.stringify(n.name)).join(' ');
    const d = this.d;
    return `liguePontos: pontos=${this.pontos.length} drag=${d ? `(${Math.round(d.cx)},${Math.round(d.cy)})` : 'NAO ACHEI'} ligados=${this.ultimo + 1}/${this.pontos.length} camadas=${this.camadas.map(c => c.tipo).join('/')} | grupos do PSB: ${nomes}`;
  }

  ativarAnimacoes() { this.core.animacoes?.ativar(); this.core.ativarCenario(); }

  dentroBtn(x, y) {
    const b = this.btn;
    return !!b && x >= b.x0 - BTN_PAD && x <= b.x1 + BTN_PAD && y >= b.y0 - BTN_PAD && y <= b.y1 + BTN_PAD;
  }
  voltar() {   // para voz e musica e entrega o resto ao jogo.html (que sabe qual menu chamou)
    if (!this.aoVoltar) return;
    this.travado = this.saiu = true; this.core.sairDaTela(); this.aoVoltar();
  }

  // ------------------------------------------------------------------ ligar os pontos
  tolerancia(q) { return Math.max(TOL_MIN, TOL_ESC * Math.max(q.s.width, q.s.height)); }

  verificar() {   // o drag (ainda preso ao dedo) esta perto do proximo ponto?
    const d = this.d, q = this.pontos[this.proximo];
    if (!d || !q || this.travado) return;
    if (Math.hypot(d.cx - q.cx, d.cy - q.cy) <= this.tolerancia(q)) this.ligar(q);
  }

  ligar(q) {
    const c = this.core, ant = this.ultimo >= 0 ? this.pontos[this.ultimo] : null;
    if (ant) {   // linha do ultimo ponto ligado ate este
      this.linhas.push({ ax: ant.cx, ay: ant.cy, bx: q.cx, by: q.cy });   // a linha ao vivo (ponto -> drag) ja chegava aqui: so fixa
    }
    this.ultimo = this.proximo++;
    q.pop = 0.6; c.tween(q, { pop: 1 }, 0.35, 'outBack');
    c.som('pecaMatch'); c.burst(q.cx, q.cy);
    if (ANIM_ATIVAR === 'peca') this.ativarAnimacoes();
    if (this.proximo >= this.pontos.length) this.completar(q);
  }

  completar(q) {   // ultimo ponto ligado: o drag assenta no ponto; depois de CONCLUI_ESPERA segundos tudo some e o desenho aparece
    const c = this.core, d = this.d;
    this.travado = true; this.seg = null;
    if (this.fase && typeof Progresso !== 'undefined') Progresso.concluir(this.fase);   // salva no disco: fase concluida
    if (d) { d.estado = 'indo'; c.tween(d, { cx: q.cx, cy: q.cy }, 0.14, 'outQuad'); }
    setTimeout(() => this.revelar(), CONCLUI_ESPERA * 1000);
  }

  revelar() {   // preview, pontos, linhas e drag somem; o desenhoMostrar aparece
    const c = this.core, d = this.d;
    this.previewOn = false;
    if (d && DRAG_SOME_NO_FIM) c.tween(d, { alpha: 0 }, FIM_SOME_SEG);
    if (LINHA_SOME_NO_FIM) c.tween(this, { linhaA: 0 }, FIM_SOME_SEG);
    if (PONTOS_SOMEM_NO_FIM) c.tween(this, { pontosA: 0 }, FIM_SOME_SEG);
    this.mostrarOn = true; this.mostrar.pop = 0.6; c.tween(this.mostrar, { pop: 1 }, MOSTRAR_ENTRA, 'outBack');
    setTimeout(() => this.destacar(), 450);   // espera o "pop" assentar
  }

  // zoom leve no desenhoMostrar inteiro, como um grupo, e volta ao normal
  destacar() {
    const ss = this.mostrarSprites.length ? this.mostrarSprites : this.pontos.map(p => p.s);
    const x0 = Math.min(...ss.map(s => s.center_x - s.width / 2)), x1 = Math.max(...ss.map(s => s.center_x + s.width / 2));
    const y0 = Math.min(...ss.map(s => s.center_y - s.height / 2)), y1 = Math.max(...ss.map(s => s.center_y + s.height / 2));
    const c = this.core;
    const z = this.zoom = { gx: (x0 + x1) / 2, gy: (y0 + y1) / 2, k: ZOOM_GRUPO };
    setTimeout(() =>
      c.tween(z, { k: 1 }, ZOOM_VOLTA, 'outQuad', () => {
        this.zoom = null; c.som('destaqueDesenho');
        c.burst(z.gx, z.gy, DESTAQUE_PARTICULAS);
        if (ANIM_ATIVAR === 'completo') this.ativarAnimacoes();
        c.tocarVoz();                                   // voz da fase (audioVoz/vozes.txt)
        this.finalizar();
      }),
      ZOOM_PAUSA * 1000);
  }

  finalizar() {
    this.olhosOn = true;
    this.core.congrats.tocar(() => { this.travado = false; this.aoConcluir?.(); }, () => setTimeout(() => this.destacarVolta(), VOLTA_ATRASO * 1000));
  }

  destacarVolta() {   // btnVolta aparece com zoom, pulsa e solta particulas ate a crianca tocar nele
    const b = this.btn; if (!b || this.voltaDestaque || this.saiu) return;
    this.voltaDestaque = true; this.tempoDestaque = 0; this.proximaParticula = 0;
    b.k = 0.2; this.core.tween(b, { k: 1 }, 0.4, 'outBack');
    if (this.core.ac?.state === 'running') this.core.som('pecaMatch');
  }

  atualizar(dt) {
    this.tempo = (this.tempo || 0) + dt;
    const d = this.d;
    if (d) {   // respira so quando esta parado; ao pegar volta ao normal suavemente (e retoma quando assenta)
      const alvo = d.estado === 'parado' && !this.travado ? 1 : 0;
      d.pulso += (alvo - d.pulso) * Math.min(1, dt * 10);
    }
    if (this.olhosOn) this.olhos.atualizar(dt);
    if (this.voltaDestaque && this.btn) {
      this.tempoDestaque += dt;
      if (this.tempoDestaque >= this.proximaParticula) {
        this.core.burst(this.btn.cx, this.btn.cy, PARTICULAS);
        this.proximaParticula = this.tempoDestaque + PARTICULAS_SEG;
      }
    }
  }

  // ------------------------------------------------------------------ toque
  retanguloDrag() {
    const d = this.d, w = d.s.width * d.escala + 2 * DRAG_PAD, h = d.s.height * d.escala + 2 * DRAG_PAD;
    return { x: d.cx - w / 2, y: d.cy - h / 2, w, h };
  }

  colisores() {   // btnVolta e o drag (mesmos retangulos usados no toque)
    const b = this.btn, out = b ? [{ x: b.x0 - BTN_PAD, y: b.y0 - BTN_PAD, w: b.x1 - b.x0 + 2 * BTN_PAD, h: b.y1 - b.y0 + 2 * BTN_PAD }] : [];
    if (this.d && !this.travado) out.push(this.retanguloDrag());
    return out;
  }

  aoPressionar(x, y) {
    if (this.dentroBtn(x, y)) {        // o botao funciona sempre, ate durante os parabens
      this.btn.press = this.btn.dentro = true; this.core.tween(this.btn, { k: BTN_PRESS }, 0.08);
      this.core.som('pecaToque'); return;
    }
    if (this.seg) return;
    if (this.travado || !this.d) { this.core.tocarCena(x, y); return; }   // fase concluida: a cena continua interativa
    const d = this.d, r = this.retanguloDrag();
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      this.seg = { dx: d.cx - x, dy: d.cy - y }; d.estado = 'arrastando';
      this.core.tweens = this.core.tweens.filter(q => q.obj !== d);     // cancela o "voltando", se estiver em andamento
      this.core.som('pecaToque');
      this.aoMover(x, y); return;
    }
    this.core.tocarCena(x, y);   // nao pegou o drag: toque nas animacoes interativas
  }

  aoMover(x, y) {
    if (this.btn?.press) {             // saiu de cima do botao com o dedo = cancela o toque
      const dentro = this.dentroBtn(x, y);
      if (dentro !== this.btn.dentro) { this.btn.dentro = dentro; this.core.tween(this.btn, { k: dentro ? BTN_PRESS : 1 }, 0.08); }
      return;
    }
    if (!this.seg || !this.d) return;
    this.d.cx = x + this.seg.dx; this.d.cy = y + this.seg.dy;
    this.verificar();                  // perto do proximo ponto = cria a linha (o drag continua preso ao dedo)
  }

  aoSoltar(x, y) {
    if (this.btn?.press) {
      const b = this.btn, dentro = this.dentroBtn(x, y); b.press = false;
      this.core.tween(b, { k: 1 }, 0.15, 'outBack');
      if (dentro) this.voltar();
      return;
    }
    if (!this.seg || !this.d) return;
    this.seg = null;
    if (this.travado) return;          // o ultimo ponto ja foi ligado: o drag ja esta indo para ele
    const d = this.d, c = this.core, q = this.ultimo >= 0 ? this.pontos[this.ultimo] : null;
    const px = q ? q.cx : d.rx, py = q ? q.cy : d.ry;   // vai para o ultimo ponto ligado (ou volta para a largada)
    d.estado = 'voltando';
    if (Math.hypot(d.cx - px, d.cy - py) > VOLTA_PERTO) c.som('pecaVolta');
    c.tween(d, { cx: px, cy: py }, 0.25, 'outQuad', () => { d.estado = 'parado'; });
  }

  // ------------------------------------------------------------------ desenho
  desenharLinhas() {
    if (this.linhaA <= 0.001) return;
    const x = this.core.ctx;
    x.save();
    x.globalAlpha = Math.min(1, this.linhaA); x.strokeStyle = LINHA_COR; x.lineWidth = LINHA_LARG; x.lineCap = x.lineJoin = 'round';
    const seg = (ax, ay, bx, by) => { x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); };
    for (const l of this.linhas) seg(l.ax, l.ay, l.bx, l.by);
    const d = this.d, u = this.ultimo >= 0 ? this.pontos[this.ultimo] : null;
    if (d && u && Math.hypot(d.cx - u.cx, d.cy - u.cy) > 1) seg(u.cx, u.cy, d.cx, d.cy);   // linha ao vivo: ultimo ponto ligado -> drag
    x.restore();
  }

  desenhar() {
    const c = this.core, z = this.zoom;
    if (this.btn) c.ancorar(this.btn);                 // btnVolta colado na borda da tela
    for (const cam of this.camadas) {
      if (cam.tipo === 'cenario') { c.desenharCenario(cam.no); continue; }
      const sprites = cam.sprites;
      if (cam.tipo === 'ponto' || cam.tipo === 'pontos') continue;              // pontos e linhas sao desenhados depois de todas as camadas (por cima do preview)
      if (cam.tipo === 'desenhopreview') {
        if (this.previewOn) for (const s of sprites) c.desenhar(s);
      } else if (cam.tipo === 'desenhomostrar' && this.mostrarOn) {
        for (const s of sprites)
          c.desenhar(s, z
            ? { cx: z.gx + (s.center_x - z.gx) * z.k, cy: z.gy + (s.center_y - z.gy) * z.k, escala: this.mostrar.pop * z.k }
            : { escala: this.mostrar.pop });
      }
    }
    this.desenharLinhas();                             // linhas (fixas e a ao vivo) por baixo do drag
    const d = this.d;                                  // drag sempre ABAIXO dos pontos
    if (d && d.alpha > 0.001) {
      const respira = 1 + DRAG_PULSO_ZOOM * d.pulso * (1 - Math.cos((this.tempo || 0) / DRAG_PULSO_SEG * Math.PI * 2)) / 2;
      c.desenhar(d.s, { cx: d.cx, cy: d.cy, escala: d.escala * respira, alpha: d.alpha });
    }
    if (this.pontosA > 0.001) for (const q of this.pontos) c.desenhar(q.s, { escala: q.pop, alpha: this.pontosA });
    if (this.olhosOn) this.olhos.desenhar();
    if (this.voltaDestaque) c.desenharParticulas();    // particulas por baixo do btnVolta
    const b = this.btn;                                // ui por cima de tudo
    const pulso = this.voltaDestaque ? 1 + PULSO_ZOOM * (1 - Math.cos(this.tempoDestaque / PULSO_SEG * Math.PI * 2)) / 2 : 1;
    for (const s of this.ui)
      if (b && b.sprites.includes(s)) {
        const ox = b.orig.cx, oy = b.orig.cy, e = b.k * b.f * pulso;   // centro original do PSB; f = tamanho fixo
        c.desenhar(s, { cx: b.cx + (s.center_x - ox) * e, cy: b.cy + (s.center_y - oy) * e, escala: e });
      } else c.desenhar(s);
  }
}
LiguePontos.audios = ['pecaMatch', 'pecaToque', 'pecaVolta', 'destaqueDesenho'];

window.LiguePontos = LiguePontos;
})();
