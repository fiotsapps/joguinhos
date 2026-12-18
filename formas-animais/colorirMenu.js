/* colorirMenu.js - paleta de cores do joguinho colorir (80 cores, a ultima e o branco), com scroll vertical.
   Pasta colorirMenu/ (saida do psb_para_json). Projeto: colorirMenu/colorirMenu.psb
   PSB: area (camada)
        panel (camada ou grupo): a area do menu. Fica ancorado na borda da tela (do lado em que estiver no PSB: direita),
                como o btnVolta. Tudo que rola e cortado por esta area.
        btnColor (camada ou grupo): o botao; ESTE e o que recebe a cor. Posicione-o no PSB onde fica o 1o botao da lista.
        volume (camada ou grupo): brilho/sombra por cima de cada btnColor. Posicao relativa ao btnColor (como no PSB).
        destaque (camada ou grupo): aparece so no botao escolhido (a posicao tambem e relativa ao btnColor).
        borracha (camada ou grupo): botao extra no FIM da lista, depois do branco. Tocar nele chama aoApagar (apaga tudo que foi
        colorido). Fica centralizado no lugar de um btnColor (nao precisa estar no mesmo ponto do PSB) e nao recebe cor nem destaque.
        O empilhamento de destaque / btnColor / volume e o do PSB. Cada botao fica GAP px abaixo do anterior
        (o passo e a altura do conjunto destaque + btnColor + volume).
   Toque: arrastar o dedo rola (com inercia); um toque sem arrastar escolhe a cor.
   Uso (no jogo):  core.menuCores = await ColorirMenu.carregar(core)  antes de criar a cena;
                   const m = new ColorirMenu(core, core.menuCores, cor => ..., corInicial, () => apagarTudo());
                   m.atualizar(dt) | m.desenhar() | m.aoPressionar(x,y) -> true se o toque e do menu | m.ativo | m.aoMover | m.aoSoltar */
(() => {
VERSOES.colorirMenu = '1.5';

const CORES = [   // 80 cores: 12 familias de cor (6 tons cada, do claro ao escuro), tons de pele/marrom, cinzas, preto e o branco por ultimo
  '#fabdbd', '#f58484', '#f53d3d', '#e21212', '#a51212', '#6b0f0f',
  '#fad9bd', '#f5b984', '#ff8a1f', '#e27312', '#a55712', '#6b3a0f',
  '#faeebd', '#f5df84', '#f5d03d', '#e2b912', '#a58812', '#6b590f',
  '#e5fabd', '#cff584', '#b8f53d', '#9de212', '#74a512', '#4c6b0f',
  '#bdfac7', '#84f597', '#3df55c', '#12e235', '#12a52b', '#0f6b1f',
  '#bdfaea', '#84f5d9', '#3df5c7', '#12e2ae', '#12a581', '#0f6b54',
  '#bdf0fa', '#84e2f5', '#3dd6f5', '#12c0e2', '#128da5', '#0f5c6b',
  '#bdd6fa', '#84b3f5', '#3d8af5', '#1269e2', '#1250a5', '#0f366b',
  '#ccbdfa', '#a184f5', '#6b3df5', '#4612e2', '#3712a5', '#260f6b',
  '#e5bdfa', '#cf84f5', '#b83df5', '#9d12e2', '#7412a5', '#4d0f6b',
  '#fabdea', '#f584d9', '#f53dc7', '#e212ae', '#a51281', '#6b0f54',
  '#fabdd1', '#f584aa', '#f53d7a', '#e21258', '#a51243', '#6b0f2e',
  '#ffe0c2', '#e0a97a', '#a9683a', '#5c3a21',
  '#ced4da', '#868e96', '#212529', '#ffffff',
];

const GAP = 10;              // px (da cena) entre um botao e o proximo
const TINTA = 'multiplicar'; // 'multiplicar' = cor x desenho do btnColor (mantem contorno e sombras; o PNG do btnColor deve ser BRANCO) | 'cheia' = cor lisa no formato dele
const DRAG_MIN = 12;         // px que o dedo precisa andar para virar scroll (menos que isso = toque)
const ATRITO = 4;            // inercia: maior = para mais rapido
const VEL_MAX = 4000;        // px/s
const TOQUE_PAD = 6;         // folga lateral para acertar o botao
const MASCARA = 8;           // px a menos no topo e na base do panel: a lista rola cortada por esta area menor
const POP_INICIAL = 0.6;     // o destaque entra crescendo a partir disso

const caixa = sprites => {
  const x0 = Math.min(...sprites.map(s => s.center_x - s.width / 2)), x1 = Math.max(...sprites.map(s => s.center_x + s.width / 2));
  const y0 = Math.min(...sprites.map(s => s.center_y - s.height / 2)), y1 = Math.max(...sprites.map(s => s.center_y + s.height / 2));
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
};

function tingir(im, cor) {   // cria a imagem do botao ja com a cor (so quando o botao aparece pela 1a vez)
  const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
  const x = cv.getContext('2d'), w = cv.width, h = cv.height;
  x.drawImage(im, 0, 0); x.fillStyle = cor;
  if (TINTA === 'multiplicar') {
    x.globalCompositeOperation = 'multiply'; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0);
  } else { x.globalCompositeOperation = 'source-in'; x.fillRect(0, 0, w, h); }
  return cv;
}

class ColorirMenu {
  static CORES = CORES;

  static async carregar(core, pasta = 'colorirMenu') {   // devolve { d, imgs } ou null (sem a pasta, o jogo segue sem paleta)
    try {
      const bust = '?v=' + Date.now();
      const r = await fetch(`${pasta}/layout.json${bust}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`${pasta}/layout.json nao encontrado (${r.status})`);
      const d = await r.json(), imgs = {};
      await Promise.all(d.sprites.filter(s => s.file).map(s => new Promise(ok => {
        const im = new Image(); im.onload = im.onerror = ok; im.src = `${pasta}/${s.file}${bust}`; imgs[s.id] = im;
      })));
      return { d, imgs };
    } catch (e) { console.warn('colorirMenu nao carregou (o jogo segue sem paleta):', e); return null; }
  }

  constructor(core, dados, aoEscolher, corAtual, aoApagar) {
    this.core = core; this.aoApagar = aoApagar; this.borracha = null; this.popB = { k: 1 }; this.imgs = dados.imgs; this.aoEscolher = aoEscolher;
    this.ativo = null; this.r = 0; this.vel = 0; this.pop = { k: 1 }; this.tintas = new Map(); this.ok = false;
    this.sel = Math.max(0, CORES.indexOf(String(corAtual || '').toLowerCase()));

    // canvas do PSB do menu diferente do da cena: fica centralizado (igual aos fundos)
    const W = core.data.canvas, D = dados.d.canvas, ox = Math.round((W.width - D.width) / 2), oy = Math.round((W.height - D.height) / 2);
    const mover = s => ({ ...s, center_x: s.center_x + ox, center_y: s.center_y + oy });
    const folhas = n => (n.children ? core.folhas(n) : [n]).map(mover);

    this.camadas = [];   // destaque / btnColor / volume, na ordem do PSB (fundo -> topo)
    let painel = [];
    for (const n of dados.d.layers) {
      const k = chave(n.name).trim();
      if (k === 'area') continue;
      if (k.startsWith('panel')) painel = painel.concat(folhas(n));
      else if (k === 'destaque' || k === 'volume') this.camadas.push({ tipo: k, sprites: folhas(n) });
      else if (k === 'borracha') this.borracha = { sprites: folhas(n), dx: 0, dy: 0 };
      else if (/^btncor(es)?$|^btncolor(s)?$/.test(k)) this.camadas.push({ tipo: 'btn', sprites: folhas(n) });
      else console.warn('colorirMenu: camada ignorada:', n.name);
    }
    const itens = this.camadas.flatMap(c => c.sprites);
    if (!painel.length || !this.camadas.some(c => c.tipo === 'btn')) { console.warn('colorirMenu: precisa de panel e btnColor'); return; }

    this.painel = { sprites: painel, ...caixa(painel) };
    this.u = caixa(itens);                         // conjunto de um botao (destaque + btnColor + volume)
    this.uH = this.u.y1 - this.u.y0; this.passo = this.uH + GAP;
    this.n = CORES.length + (this.borracha ? 1 : 0);   // cores + borracha no fim
    if (this.borracha) {   // centraliza a borracha no espaco de um btnColor
      const b = caixa(this.camadas.filter(c => c.tipo === 'btn').flatMap(c => c.sprites)), r = caixa(this.borracha.sprites);
      this.borracha.dx = b.cx - r.cx; this.borracha.dy = b.cy - r.cy;
    }
    const topo = Math.max(0, this.u.y0 - this.cortes().y0), alturaPainel = this.cortes().y1 - this.cortes().y0;
    this.max = Math.max(0, 2 * topo + this.n * this.uH + (this.n - 1) * GAP - alturaPainel);
    this.r = Math.max(0, Math.min(this.max, this.sel * this.passo - (alturaPainel - this.uH) / 2));   // abre mostrando a cor escolhida
    this.ok = true;
  }

  // ------------------------------------------------------------------ rolagem e toque
  get dx() { return this.painel.dx ?? 0; }
  get dy() { return this.painel.dy ?? 0; }
  cortes() { const p = this.painel; return { y0: p.y0 + MASCARA, y1: p.y1 - MASCARA }; }   // area visivel (mascara) da lista
  limitar(v) { return Math.max(0, Math.min(this.max, v)); }
  dentroPainel(x, y) { const p = this.painel; return x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1; }

  itemEm(x, y) {   // indice do botao tocado ou -1
    const q = this.cortes(); if (y < q.y0 || y > q.y1) return -1;   // fora da mascara nao toca
    if (x < this.u.x0 + this.dx - TOQUE_PAD || x > this.u.x1 + this.dx + TOQUE_PAD) return -1;
    const rel = y - (this.u.y0 + this.dy) + this.r, i = Math.floor(rel / this.passo);
    return i >= 0 && i < this.n && rel - i * this.passo <= this.uH ? i : -1;
  }

  colisores() { return this.ok ? [{ x: this.painel.x0, y: this.painel.y0, w: this.painel.x1 - this.painel.x0, h: this.painel.y1 - this.painel.y0 }] : []; }

  aoPressionar(x, y) {   // true = o toque e do menu (o jogo nao pinta)
    if (!this.ok || !this.dentroPainel(x, y)) return false;
    this.ativo = { x0: x, y0: y, r0: this.r, ult: y, t: performance.now(), arrastou: false, vel: 0 };
    this.vel = 0;
    return true;
  }
  aoMover(x, y) {
    const a = this.ativo; if (!a) return;
    if (!a.arrastou && Math.abs(y - a.y0) > DRAG_MIN) a.arrastou = true;
    if (!a.arrastou) return;
    const agora = performance.now(), dt = (agora - a.t) / 1000;
    if (dt > 0) a.vel = 0.7 * a.vel + 0.3 * ((a.ult - y) / dt);
    a.ult = y; a.t = agora;
    this.r = this.limitar(a.r0 + (a.y0 - y));
  }
  aoSoltar(x, y) {
    const a = this.ativo; if (!a) return;
    this.ativo = null;
    if (!a.arrastou) { const i = this.itemEm(a.x0, a.y0); if (i >= 0) this.escolher(i); return; }
    this.vel = performance.now() - a.t < 100 ? Math.max(-VEL_MAX, Math.min(VEL_MAX, a.vel)) : 0;   // parou antes de soltar: sem inercia
  }

  escolher(i) {
    if (i === CORES.length) {   // borracha: nao muda a cor escolhida, so apaga tudo
      this.popB.k = 0.85; this.core.tween(this.popB, { k: 1 }, 0.3, 'outBack');
      this.core.som('pecaToque'); this.aoApagar?.();
      return;
    }
    if (i === this.sel) return;
    this.sel = i; this.pop.k = POP_INICIAL; this.core.tween(this.pop, { k: 1 }, 0.3, 'outBack');
    this.core.som('pecaToque');
    this.aoEscolher?.(CORES[i]);
  }

  atualizar(dt) {
    if (!this.ok || this.ativo || Math.abs(this.vel) < 5) { if (!this.ativo) this.vel = 0; return; }
    const novo = this.limitar(this.r + this.vel * dt);
    if (novo === this.r) this.vel = 0; else { this.r = novo; this.vel *= Math.exp(-ATRITO * dt); }
  }

  // ------------------------------------------------------------------ desenho
  sprite(s, cx, cy, escala = 1, fonte = this.imgs[s.id]) {
    if (!fonte || !(fonte.naturalWidth || fonte.width)) return;
    const c = this.core.ctx;
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, s.opacity ?? 1));
    c.globalCompositeOperation = BLEND[s.blend_mode] || 'source-over';
    c.translate(cx, cy); if (escala !== 1) c.scale(escala, escala);
    c.drawImage(fonte, -s.width / 2, -s.height / 2, s.width, s.height);
    c.restore();
  }

  imagemDoBotao(i, k, s) {   // btnColor ja pintado com a cor i (criado so quando aparece e guardado)
    const chaveT = i + ':' + k;
    let cv = this.tintas.get(chaveT);
    if (!cv) {
      const im = this.imgs[s.id]; if (!im || !im.naturalWidth) return null;
      cv = tingir(im, CORES[i]); this.tintas.set(chaveT, cv);
    }
    return cv;
  }

  desenhar() {
    if (!this.ok) return;
    const c = this.core, ctx = c.ctx, p = this.painel;
    c.ancorar(p);                                  // colado na borda da tela, como o btnVolta
    const dx = this.dx, dy = this.dy;
    for (const s of p.sprites) this.sprite(s, s.center_x + dx, s.center_y + dy);
    const q = this.cortes();
    ctx.save(); ctx.beginPath(); ctx.rect(p.x0, q.y0, p.x1 - p.x0, q.y1 - q.y0); ctx.clip();   // o que rola nao passa do panel
    const primeiro = Math.max(0, Math.floor((this.r - this.uH) / this.passo)), ultimo = Math.min(this.n - 1, Math.ceil((this.r + q.y1 - q.y0) / this.passo));
    for (let i = primeiro; i <= ultimo; i++) {
      const oy = dy + i * this.passo - this.r;
      if (this.u.y1 + oy < q.y0 || this.u.y0 + oy > q.y1) continue;
      if (i === CORES.length) {   // borracha (depois do branco)
        for (const s of this.borracha.sprites) this.sprite(s, s.center_x + dx + this.borracha.dx, s.center_y + oy + this.borracha.dy, this.popB.k);
        continue;
      }
      for (const cam of this.camadas) {
        if (cam.tipo === 'destaque' && i !== this.sel) continue;
        cam.sprites.forEach((s, k) => {
          const cx = s.center_x + dx, cy = s.center_y + oy;
          if (cam.tipo === 'btn') this.sprite(s, cx, cy, 1, this.imagemDoBotao(i, k, s));
          else this.sprite(s, cx, cy, cam.tipo === 'destaque' ? this.pop.k : 1);
        });
      }
    }
    ctx.restore();
  }
}

window.ColorirMenu = ColorirMenu;
})();
