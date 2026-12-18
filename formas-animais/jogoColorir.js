/* jogoColorir.js - joguinho de colorir. Nome da fase: colorir01, colorir02...
   PSB: area (camada)
        ui (grupo): btnVolta (volta ao menu); aqui entrara a paleta de cores
        olhosToogle (grupo): olhos que piscam trocando de sprite. layer 1 = olho ABERTO, layer 0 = olho FECHADO.
                       Duas formas: layer0/layer1 soltos (uma cabeca) ou um subgrupo por cabeca, cada um com seu layer0 e layer1.
        traco (grupo): contorno do desenho, sempre visivel, desenhado na ordem do PSB (normalmente acima do colorir)
        colorir (grupo): cada filho direto e uma PARTE (camada ou subgrupo). Tocar (ou arrastar o dedo) numa parte pinta ela
                       com a cor atual. O toque so conta onde o PNG tem pixel visivel (nao pela caixa).
        cenario / pivotAnim_grpN / _anim_seqLoop...: normais. Os _anim_seqLoop daqui sao lentos e com ritmo sorteado.
   Leve para Android: so cria uma imagem pintada (do tamanho do PNG) para as partes que foram tocadas; o resto usa o PNG original.
   Ao pintar tudo: zoom de destaque, voz, parabens (pasta congratulations) e btnVolta em destaque, como no jogoEncaixe.
   Para a UI de cores: chame  jogo.definirCor('#rrggbb')  (a cor vale para os proximos toques). */
(() => {
VERSOES.jogoColorir = '1.5';

const COR_INICIAL = '#ff8a1f';        // laranja
const TINTA = 'cheia';                // 'cheia' = cor lisa no formato da parte | 'multiplicar' = cor x desenho (mantem sombras do PNG)
const ARRASTAR = true;                // true: passar o dedo por cima tambem pinta
const ALPHA_MIN = 16;                 // pixel com alpha acima disso conta como "dentro" da parte (0 a 255)
const LENTO_MIN = 4, LENTO_MAX = 8;   // _anim_seqLoop: cada um sorteia ser de 4 a 8 vezes mais lento (igual ao aprendaHistoria)
const FIM_ESPERA = 400;               // ms depois da ultima pintura ate o destaque do desenho
const ZOOM_GRUPO = 1.1, ZOOM_PAUSA = 0.1, ZOOM_VOLTA = 0.3;   // destaque do desenho pronto (iguais ao jogoEncaixe)
const DESTAQUE_PARTICULAS = { n: 40, tam: [14, 30] };
const VOLTA_ATRASO = 0.8;             // segundos entre os parabens comecarem a sair e o destaque do btnVolta
const PULSO_ZOOM = 0.12, PULSO_SEG = 1.1, PARTICULAS_SEG = 0.9;
const PARTICULAS = { n: 14, vel: [150, 450], vida: [0.5, 0.9] };
const BTN_PAD = 30, BTN_PRESS = 0.9, VOLTA_ESPERA = 250;

const achar = (lista, k) => { for (const n of lista) {
  if (chave(n.name).trim() === k) return n;
  if (n.children) { const r = achar(n.children, k); if (r) return r; } } return null; };

function caixa(sprites) {
  const x0 = Math.min(...sprites.map(s => s.center_x - s.width / 2)), x1 = Math.max(...sprites.map(s => s.center_x + s.width / 2));
  const y0 = Math.min(...sprites.map(s => s.center_y - s.height / 2)), y1 = Math.max(...sprites.map(s => s.center_y + s.height / 2));
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

class Colorir {
  static audios = ['pecaToque', 'pecaMatch', 'destaqueDesenho'];   // o index.html carrega estes sons de audioFX/
  static async preparar(core) {    // o index.html chama antes de criar a cena: carrega a paleta (pasta colorirMenu/)
    core.menuCores = typeof ColorirMenu !== 'undefined' ? await ColorirMenu.carregar(core, 'colorirMenu') : null;
  }

  constructor(core, finalizar, { fase, aoVoltar } = {}) {
    this.core = core; this.fase = fase; this.aoVoltar = aoVoltar;
    this.travado = false; this.ativo = null; this.pintando = false; this.cor = COR_INICIAL;
    const L = core.data.layers;

    // _anim_seqLoop lentos, cada um com ritmo proprio
    const sortearRitmo = lista => { for (const n of lista) if (n.children) {
      if (chave(n.name).includes('_anim_seqloop')) n.fps = SEQ_FPS / (LENTO_MIN + Math.random() * (LENTO_MAX - LENTO_MIN));
      sortearRitmo(n.children);
    } };
    sortearRitmo(L);

    // btnVolta (dentro de ui)
    this.noUi = achar(L, 'ui');
    const nv = achar(this.noUi ? this.noUi.children : L, 'btnvolta');
    if (nv) { const sp = nv.children ? core.folhas(nv) : [nv]; this.volta = { no: nv, sprites: sp, ...caixa(sp), k: 1, dentro: false, ancora: true }; }
    else console.warn('colorir: btnVolta nao encontrado em ui');

    // olhos: Piscar so cuida do tempo; o desenho (aberto x fechado) e daqui
    this.piscar = new Piscar(core, null);
    this.noOlhos = L.length && (achar(L, 'olhostoogle') || achar(L, 'olhostoggle'));
    if (this.noOlhos) {
      const filhos = this.noOlhos.children || [];
      const cabecas = filhos.filter(n => n.children).map(n => core.folhas(n));
      const soltos = filhos.filter(n => !n.children); if (soltos.length) cabecas.push(soltos);
      for (const sp of cabecas) {
        const fechados = sp.filter(s => numeroDe(s.name) === 0), abertos = sp.filter(s => numeroDe(s.name) === 1);
        if (!fechados.length || !abertos.length) { console.warn('colorir: olhosToogle precisa de layer 0 (fechado) e layer 1 (aberto)'); continue; }
        this.piscar.olhos.push({ sprites: fechados, abertos, fechado: false, prox: 0.5 + Math.random() * 2.5, resta: 0, dupla: false });
      }
    } else console.warn('colorir: grupo olhosToogle nao encontrado');

    // partes pintaveis (cada filho direto de colorir)
    this.noColorir = achar(L, 'colorir');
    this.partes = (this.noColorir?.children || []).map(no => {
      const sprites = no.children ? core.folhas(no) : [no];
      return sprites.length ? { no, sprites, ...caixa(sprites), cor: null, tintas: new Map() } : null;
    }).filter(Boolean);   // children[0] = camada de baixo
    if (!this.noColorir) console.warn('colorir: grupo colorir nao encontrado');

    // volta com as cores que a crianca ja pintou (uma por parte, na ordem do PSB)
    const salvas = typeof Progresso !== 'undefined' ? Progresso.cores(fase) : null;
    if (salvas) this.partes.forEach((p, i) => { if (typeof salvas[i] === 'string') this.pintar(p, salvas[i]); });
    this.fim = this.partes.length > 0 && this.partes.every(p => p.cor);   // ja estava completo: nao repete a festa
    this.noTraco = achar(L, 'traco');
    this.zoom = null; this.festejando = false;
    this.voltaDestaque = false; this.tempoDestaque = 0; this.proximaParticula = 0;

    // paleta de cores (colorirMenu/): so existe se a pasta foi carregada
    this.menu = core.menuCores ? new ColorirMenu(core, core.menuCores, cor => this.definirCor(cor), this.cor, () => this.apagarTudo()) : null;
    if (!this.menu?.ok) this.menu = null;

    this.sonda = document.createElement('canvas'); this.sonda.width = this.sonda.height = 1;   // 1 pixel, para ler o alpha do toque
    this.sondaCtx = this.sonda.getContext('2d', { willReadFrequently: true });
  }

  // ------------------------------------------------------------------ cor
  definirCor(cor) { this.cor = cor; }   // para a UI de cores

  apagarTudo() {   // borracha da paleta: volta todas as partes ao PNG original
    for (const p of this.partes) { p.cor = null; p.tintas.clear(); }
    if (typeof Progresso !== 'undefined') Progresso.salvarCores(this.fase, this.partes.map(() => null));
    this.fim = false;   // pode concluir de novo (e a festa toca de novo)
    this.voltaDestaque = false; if (this.volta) this.volta.k = 1;
    this.core.pararVoz(); this.core.congrats.pararMusica();
  }

  pintar(parte, cor) {
    const c = this.core;
    for (const s of parte.sprites) {
      const im = c.imgs[s.id]; if (!im || !im.naturalWidth) continue;
      let t = parte.tintas.get(s);
      if (!t) {
        const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
        t = { cv, x: cv.getContext('2d') }; parte.tintas.set(s, t);
      }
      const { cv, x } = t, w = cv.width, h = cv.height;
      x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); x.drawImage(im, 0, 0);
      x.fillStyle = cor;
      if (TINTA === 'multiplicar') {
        x.globalCompositeOperation = 'multiply'; x.fillRect(0, 0, w, h);
        x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0);
      } else { x.globalCompositeOperation = 'source-in'; x.fillRect(0, 0, w, h); }
    }
    parte.cor = cor;
  }

  // alpha do PNG no ponto do mundo (x, y); le so 1 pixel
  opaco(s, im, x, y) {
    const u = (x - (s.center_x - s.width / 2)) * im.naturalWidth / s.width;
    const v = (y - (s.center_y - s.height / 2)) * im.naturalHeight / s.height;
    if (u < 0 || v < 0 || u >= im.naturalWidth || v >= im.naturalHeight) return false;
    try {
      const k = this.sondaCtx; k.clearRect(0, 0, 1, 1);
      k.drawImage(im, Math.floor(u), Math.floor(v), 1, 1, 0, 0, 1, 1);
      return k.getImageData(0, 0, 1, 1).data[3] > ALPHA_MIN;
    } catch (e) { return true; }   // sem leitura de pixel: vale a caixa
  }

  parteEm(x, y) {   // a de cima primeiro
    for (let i = this.partes.length - 1; i >= 0; i--) {
      const p = this.partes[i];
      if (x < p.x0 || x > p.x1 || y < p.y0 || y > p.y1) continue;
      for (const s of p.sprites) {
        const im = this.core.imgs[s.id];
        if (im && im.naturalWidth && (s.opacity ?? 1) > 0 && this.opaco(s, im, x, y)) return p;
      }
    }
    return null;
  }

  pintarEm(x, y) {   // true se tocou numa parte
    const p = this.parteEm(x, y); if (!p) return false;
    if (p.cor !== this.cor) {
      this.pintar(p, this.cor); this.core.som('pecaToque');
      if (typeof Progresso !== 'undefined') Progresso.salvarCores(this.fase, this.partes.map(q => q.cor));
      this.verificarFim();
    }
    return true;
  }

  verificarFim() {   // todas as partes com alguma cor: conclui a fase e faz a festa (uma vez)
    if (this.fim || !this.partes.every(p => p.cor)) return;
    this.fim = true; this.festejando = true; this.pintando = false;
    if (typeof Progresso !== 'undefined') Progresso.concluir(this.fase);
    setTimeout(() => { if (!this.travado) this.destacar(); }, FIM_ESPERA);
  }

  // zoom leve no desenho inteiro, volta ao normal e comeca os parabens
  destacar() {
    const c = this.core, x0 = Math.min(...this.partes.map(p => p.x0)), x1 = Math.max(...this.partes.map(p => p.x1));
    const y0 = Math.min(...this.partes.map(p => p.y0)), y1 = Math.max(...this.partes.map(p => p.y1));
    const z = this.zoom = { gx: (x0 + x1) / 2, gy: (y0 + y1) / 2, k: ZOOM_GRUPO };
    setTimeout(() =>
      c.tween(z, { k: 1 }, ZOOM_VOLTA, 'outQuad', () => {
        this.zoom = null; if (this.travado) return;
        c.som('destaqueDesenho');
        c.burst(z.gx, z.gy, DESTAQUE_PARTICULAS);
        c.tocarVoz();                                   // a musica dos parabens abaixa enquanto a voz fala
        c.congrats.tocar(() => { this.festejando = false; },
          () => setTimeout(() => this.destacarVolta(), VOLTA_ATRASO * 1000));
      }),
      ZOOM_PAUSA * 1000);
  }

  // parabens comecaram a sair da tela: o btnVolta aparece com zoom, pulsa e solta particulas
  destacarVolta() {
    const b = this.volta; if (!b || this.voltaDestaque || this.travado || !this.fim) return;
    this.voltaDestaque = true; this.tempoDestaque = 0; this.proximaParticula = 0;
    b.k = 0.2; this.core.tween(b, { k: 1 }, 0.4, 'outBack');
    if (this.core.ac?.state === 'running') this.core.som('pecaMatch');
  }

  // ------------------------------------------------------------------ toque
  dentro(b, x, y) { return x >= b.x0 - BTN_PAD && x <= b.x1 + BTN_PAD && y >= b.y0 - BTN_PAD && y <= b.y1 + BTN_PAD; }
  colisores() {
    const r = b => ({ x: b.x0 - BTN_PAD, y: b.y0 - BTN_PAD, w: b.x1 - b.x0 + 2 * BTN_PAD, h: b.y1 - b.y0 + 2 * BTN_PAD });
    return [...(this.volta ? [r(this.volta)] : []), ...(this.menu ? this.menu.colisores() : []),
            ...this.partes.map(p => ({ x: p.x0, y: p.y0, w: p.x1 - p.x0, h: p.y1 - p.y0 }))];
  }

  aoPressionar(x, y) {
    if (this.travado || this.ativo) return;
    const b = this.volta;
    if (b && this.dentro(b, x, y)) {
      this.ativo = b; b.dentro = true; this.core.tween(b, { k: BTN_PRESS }, 0.08); this.core.som('pecaToque'); return;
    }
    if (this.festejando) { this.core.tocarCena(x, y); return; }   // durante a festa: nao pinta nem apaga
    if (this.menu?.aoPressionar(x, y)) return;   // toque na paleta: rola ou escolhe a cor, nao pinta
    this.pintando = true;
    if (!this.pintarEm(x, y)) this.core.tocarCena(x, y);   // fora das partes: animacoes interativas do cenario
  }
  aoMover(x, y) {
    if (this.menu?.ativo) { this.menu.aoMover(x, y); return; }
    const b = this.ativo;
    if (b) {
      const d = this.dentro(b, x, y);
      if (d !== b.dentro) { b.dentro = d; this.core.tween(b, { k: d ? BTN_PRESS : 1 }, 0.08); }
    } else if (ARRASTAR && this.pintando && !this.travado && !this.festejando) this.pintarEm(x, y);
  }
  aoSoltar(x, y) {
    this.pintando = false;
    if (this.menu?.ativo) { this.menu.aoSoltar(x, y); return; }
    const b = this.ativo; if (!b) return;
    this.ativo = null; this.core.tween(b, { k: 1 }, 0.15, 'outBack');
    if (this.dentro(b, x, y)) this.sair();
  }
  sair() { this.travado = true; this.core.sairDaTela(); setTimeout(() => this.aoVoltar?.(), VOLTA_ESPERA); }

  atualizar(dt) {
    this.piscar.atualizar(dt); this.menu?.atualizar(dt);
    if (this.voltaDestaque && this.volta) {
      this.tempoDestaque += dt;
      if (this.tempoDestaque >= this.proximaParticula) {
        this.core.burst(this.volta.cx, this.volta.cy, PARTICULAS);
        this.proximaParticula = this.tempoDestaque + PARTICULAS_SEG;
      }
    }
  }

  // ------------------------------------------------------------------ desenho
  desenharParte(p) {
    const c = this.core, x = c.ctx;
    for (const s of p.sprites) {
      const t = p.cor && p.tintas.get(s);
      if (!t) { c.desenhar(s); continue; }
      x.save();
      x.globalAlpha = Math.max(0, Math.min(1, s.opacity ?? 1));
      x.globalCompositeOperation = BLEND[s.blend_mode] || 'source-over';
      x.drawImage(t.cv, s.center_x - s.width / 2, s.center_y - s.height / 2, s.width, s.height);
      x.restore();
    }
  }

  desenharOlhos() {
    for (const o of this.piscar.olhos) for (const s of (o.fechado ? o.sprites : o.abertos)) this.core.desenhar(s);
  }

  especial(no) { return no === this.noUi || no === this.noOlhos || no === this.noColorir || no === this.noTraco; }
  temEspecial(no) { return no.children.some(f => this.especial(f) || (f.children && this.temEspecial(f))); }

  comZoom(fn) {   // no destaque do fim, o desenho (colorir, traco e olhos) cresce junto
    const z = this.zoom, x = this.core.ctx;
    if (!z) { fn(); return; }
    x.save(); x.translate(z.gx, z.gy); x.scale(z.k, z.k); x.translate(-z.gx, -z.gy);
    fn(); x.restore();
  }

  desenharNo(no) {
    const c = this.core, nome = chave(no.name).trim();
    if (nome === 'area' || no === this.volta?.no) return;   // btnVolta e desenhado por ultimo
    if (no === this.noOlhos) { this.comZoom(() => this.desenharOlhos()); return; }
    if (no === this.noColorir) { this.comZoom(() => { for (const p of this.partes) this.desenharParte(p); }); return; }
    if (no === this.noTraco) { this.comZoom(() => c.desenharCenario([no])); return; }
    if (no === this.noUi) { for (const f of no.children || []) if (f !== this.volta?.no) c.desenharCenario([f]); return; }   // btnVolta vai por cima de tudo
    if (no.children && this.temEspecial(no)) { for (const f of no.children) this.desenharNo(f); return; }
    c.desenharCenario([no]);   // traco, cenario, etc.: ordem do PSB e coringas de nome
  }

  desenhar() {
    if (this.volta) this.core.ancorar(this.volta);   // colado na borda da tela
    for (const no of this.core.data.layers) this.desenharNo(no);
    if (!this.voltaDestaque) this.core.desenharParticulas();
    this.menu?.desenhar();   // paleta por cima do desenho, abaixo do btnVolta
    if (this.voltaDestaque) this.core.desenharParticulas();   // no destaque: particulas por baixo do btnVolta
    const pulso = this.voltaDestaque ? 1 + PULSO_ZOOM * (1 - Math.cos(this.tempoDestaque / PULSO_SEG * Math.PI * 2)) / 2 : 1;
    if (this.volta) this.core.desenharBotao(this.volta, this.volta.k * pulso);
  }
}

window.Colorir = Colorir;
})();
