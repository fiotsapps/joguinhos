/* home.js - cena inicial.
   PSB: area (camada), btnPlay (camada ou grupo), cenario (grupo com sprites estaticas e com os coringas de nome
   - lista no topo do core.js). pivotAnim_grpN (opcional, solto ou dentro do cenario): animacao de animacoes/grupoN.
   Nomes com Loop (e movMar) rodam sozinhos; sem Loop so com toque/clique em cima.
   O empilhamento na tela e o mesmo do PSB.
   olhos (grupo opcional, solto ou dentro do cenario): sprites de olho FECHADO, que piscam sozinhos (Piscar, no core.js).
   Som do botao: audioFX/pecaToque.wav
   btnHub (opcional, camada ou grupo, solto ou dentro do cenario; ou no PSB do menuParaOsPais): colado na borda da tela
   (ancorado, como o btnStart) e volta para o hub de jogos. No app fecha o jogo (postMessage); no site vai para URL_HUB_WEB.

   MENU PARA OS PAIS (pasta menuParaOsPais/, saida do psb_para_json, mesmo tamanho de canvas da home)
   PSB: area (camada)
        btnStart (camada ou grupo): colado na borda da tela (ancorado, como o btnVolta). Abre o menuTrava
        menuTrava (grupo): panelTrava, btnClose (fecha tudo), btnCadeado (5 cliques abrem o menuOpcoes)
        menuOpcoes (grupo): panelMenuOpcoes, btnClose (fecha tudo), btnSocial_Youtube, btnSocial_site, btnSocial_instagram,
                            btnApoiaSe (abrem as URLS abaixo), btnCreditos (abre o menuCreditos)
        menuCreditos (grupo): panelCreditos, btnClose (volta para o menuOpcoes)
   Com o menu aberto, um veu preto de 50% cobre a home (inclusive o btnStart) e so os botoes do menu respondem.
   Os menus entram com zoom e o veu aparece/some gradualmente. */
(() => {   // escopo proprio: o index.html carrega todas as cenas juntas
VERSOES.home = '1.9';

const EM_APP = !!window.FIOTS_APP || location.pathname.startsWith('/_capacitor_file_/');   // dentro do app (jogo.html marca a janela; o endereco do jogo no app e /_capacitor_file_/...)
const URL_HUB_WEB = '../';           // btnHub no site (fora do app): para onde volta (a raiz onde ficam os jogos e o hub)

const CENA_PRINCIPAL = 'menuPrincipal.html';   // para onde o btnPlay vai
const BTN_PAD = 30;            // area de toque do btnPlay maior que o desenho (px)
const BTN_PRESS = 0.9;         // escala do botao enquanto esta pressionado
const PULSO_ZOOM = 0.06;       // btnPlay "respirando": quanto cresce (0.06 = 6%; 0 = parado)
const PULSO_SEG = 2.4;         // segundos de cada crescer + diminuir (maior = mais lento)
const BTN_ESPERA = 250;        // ms entre o clique e a troca de cena (da tempo de ouvir o som)

// ---- menu para os pais
const MENU_PASTA = 'menuParaOsPais';
const URLS = {                 // endereco aberto por cada botao (vazio = nao faz nada)
  youtube: 'https://www.youtube.com/@fiotsoficial',
  site: 'https://fiots.neocities.org/',
  instagram: 'https://www.instagram.com/fiotsoficial/',
  apoiase: 'https://apoia.se/fiots',
};
const CADEADO_CLIQUES = 5;     // cliques no btnCadeado para abrir o menuOpcoes
const VEU_ALPHA = 0.5;         // preto por cima da home (0 a 1)
const VEU_ENTRA = 0.25, VEU_SAI = 0.2;           // segundos do veu aparecer / sumir
const MENU_ENTRA = 0.35, MENU_ZOOM_INICIAL = 0.6; // menu entra com zoom (de 60% ate 100%, com quique)
const MENU_FADE = 0.2;                            // segundos do fade de entrada
const MENU_SAI = 0.15, MENU_ZOOM_FINAL = 0.85;    // menu sai diminuindo ate 85% e sumindo

const acharNo = (lista, k) => { for (const n of lista) {
  if (chave(n.name).trim() === k) return n;
  if (n.children) { const r = acharNo(n.children, k); if (r) return r; } } return null; };

// primeira camada/grupo cujo nome comeca com o prefixo (ex.: 'panel' acha panelTrava, panelMenuOpcoes, PanelCreditos)
const acharPrefixo = (lista, p) => { for (const n of lista) {
  if (chave(n.name).trim().startsWith(p)) return n;
  if (n.children) { const r = acharPrefixo(n.children, p); if (r) return r; } } return null; };

function limites(sprites) {
  const x0 = Math.min(...sprites.map(s => s.center_x - s.width / 2)), x1 = Math.max(...sprites.map(s => s.center_x + s.width / 2));
  const y0 = Math.min(...sprites.map(s => s.center_y - s.height / 2)), y1 = Math.max(...sprites.map(s => s.center_y + s.height / 2));
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

class Home {
  constructor(core) {
    this.core = core; this.travado = false; this.btn = null;
    this.nos = core.data.layers.filter(n => chave(n.name) !== 'area');   // fundo -> topo
    const no = this.achar(core.data.layers, 'btnplay');
    if (no) {
      const sprites = no.children ? core.folhas(no) : [no];
      this.btn = { no, sprites, ...limites(sprites), k: 1, press: false, dentro: false };
    } else console.warn('home: camada btnPlay nao encontrada no layout.json');
    // olhos (opcional): sprites de olho fechado que so aparecem durante a piscada
    this.noOlhos = this.achar(core.data.layers, 'olhos');
    this.olhos = this.noOlhos ? new Piscar(core, this.noOlhos) : null;
    // btnHub: so no app (o jogo.html do app marca window.FIOTS_APP). Sem o app, o no existe no PSB mas nao e desenhado.
    this.noHub = acharNo(core.data.layers, 'btnhub');   // acharNo: ignora espacos no fim do nome, como o menu
    this.hub = null;
    this.hubPais = false;   // true = o btnHub veio do layout do menuParaOsPais (junto do btnStart)
    if (this.noHub) {
      const sprites = this.noHub.children ? core.folhas(this.noHub) : [this.noHub];
      this.hub = { no: this.noHub, sprites, ...limites(sprites), k: 1, press: false, dentro: false, pad: BTN_PAD, ancora: true,
                   acao: () => this.voltarHub() };
    }
    addEventListener('pageshow', () => { this.travado = false; });   // voltou pelo botao "voltar" do navegador

    // menu para os pais (carrega sozinho; ate la a home funciona normal)
    this.pais = null; this.start = null; this.menus = {};
    this.estado = 'fechado';      // fechado | trava | opcoes | creditos | fechando
    this.cur = null;              // menu aberto agora
    this.veu = { a: 0 };
    this.ativo = null;            // botao do menu/btnStart sendo pressionado
    this.cliques = 0;
    this.carregarMenuPais(MENU_PASTA);
  }

  achar(lista, k) {
    for (const n of lista) {
      if (chave(n.name) === k) return n;
      if (n.children) { const r = this.achar(n.children, k); if (r) return r; }
    }
    return null;
  }

  dentroBtn(x, y) {
    const b = this.btn;
    return !!b && x >= b.x0 - BTN_PAD && x <= b.x1 + BTN_PAD && y >= b.y0 - BTN_PAD && y <= b.y1 + BTN_PAD;
  }
  dentro(b, x, y) { const p = b.pad ?? BTN_PAD; return x >= b.x0 - p && x <= b.x1 + p && y >= b.y0 - p && y <= b.y1 + p; }

  // ------------------------------------------------------------------ menu para os pais
  async carregarMenuPais(pasta) {
    try {
      const bust = '?v=' + Date.now();
      const r = await fetch(`${pasta}/layout.json${bust}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`${pasta}/layout.json nao encontrado (${r.status})`);
      const d = await r.json(), imgs = {};
      await Promise.all(d.sprites.map(s => new Promise(ok => {
        const im = new Image(); im.onload = im.onerror = ok; im.src = `${pasta}/${s.file}${bust}`; imgs[s.id] = im;
      })));
      const c = this.core, L = d.layers;
      const nb = acharNo(L, 'btnstart');
      if (nb) {
        const sprites = nb.children ? c.folhas(nb) : [nb];
        this.start = { no: nb, sprites, ...limites(sprites), k: 1, press: false, dentro: false, pad: BTN_PAD, ancora: true,
                       acao: () => this.abrirTrava() };
      } else console.warn(`home: btnStart nao encontrado em ${pasta}`);
      if (!this.hub) {   // btnHub no PSB do menuParaOsPais (ao lado do btnStart): mesmo comportamento do btnStart
        const nh = acharNo(L, 'btnhub');
        if (nh) {
          const sprites = nh.children ? c.folhas(nh) : [nh];
          this.hub = { no: nh, sprites, ...limites(sprites), k: 1, press: false, dentro: false, pad: BTN_PAD, ancora: true,
                       acao: () => this.voltarHub() };
          this.hubPais = true;
        } else console.warn(`home: btnHub nao encontrado nem no layout da home nem em ${pasta}`);
      }
      const T = acharNo(L, 'menutrava'), O = acharNo(L, 'menuopcoes'), C = acharNo(L, 'menucreditos');
      const voltar = () => this.fecharTudo();
      this.menus = {
        trava: T && this.montarMenu(T, { btnclose: voltar, btncadeado: () => this.cliqueCadeado() }),
        opcoes: O && this.montarMenu(O, {
          btnclose: voltar,
          btnsocial_youtube: () => this.abrirUrl(URLS.youtube),
          btnsocial_site: () => this.abrirUrl(URLS.site),
          btnsocial_instagram: () => this.abrirUrl(URLS.instagram),
          btnapoiase: () => this.abrirUrl(URLS.apoiase),
          btncreditos: () => this.trocar(this.menus.opcoes, this.menus.creditos),
        }),
        creditos: C && this.montarMenu(C, { btnclose: () => this.trocar(this.menus.creditos, this.menus.opcoes) }),
      };
      for (const [nome, m] of Object.entries(this.menus)) if (!m) console.warn(`home: menu "${nome}" nao encontrado em ${pasta}`);
      this.pais = { d, imgs };
    } catch (e) { console.warn('home: menu para os pais nao carregou:', e); }
  }

  // defs: { nomeDoBotao(minusculo): acao }. O zoom do menu e em volta do centro do panel.
  montarMenu(no, defs) {
    const c = this.core, sprites = c.folhas(no);
    const painel = acharPrefixo(no.children, 'panel');   // panelTrava, panelMenuOpcoes, panelCreditos...
    const base = painel ? (painel.children ? c.folhas(painel) : [painel]) : sprites;
    const { cx, cy } = limites(base.length ? base : sprites);
    const m = { no, sprites, cx, cy, k: 1, alpha: 0, visivel: false, pronto: false, botoes: [], porSprite: new Map() };
    for (const [nome, acao] of Object.entries(defs)) {
      const nb = acharNo(no.children, nome);
      if (!nb) { console.warn(`home: ${nome} nao encontrado em ${no.name}`); continue; }
      const sp = nb.children ? c.folhas(nb) : [nb];
      if (!sp.length) continue;
      const b = { no: nb, sprites: sp, ...limites(sp), k: 1, press: false, dentro: false, pad: BTN_PAD, acao };
      m.botoes.push(b); for (const s of sp) m.porSprite.set(s, b);
    }
    return m;
  }

  abrirMenu(m) {
    if (!m) return;
    const c = this.core;
    m.visivel = true; m.pronto = false; m.k = MENU_ZOOM_INICIAL; m.alpha = 0;
    c.tween(m, { k: 1 }, MENU_ENTRA, 'outBack', () => { m.pronto = true; });
    c.tween(m, { alpha: 1 }, MENU_FADE, 'outQuad');
  }
  fecharMenu(m, fim) {
    m.pronto = false;
    this.core.tween(m, { k: MENU_ZOOM_FINAL, alpha: 0 }, MENU_SAI, 'outQuad', () => { m.visivel = false; fim?.(); });
  }

  abrirTrava() {
    const m = this.menus.trava; if (!m || this.estado !== 'fechado') return;
    this.estado = 'trava'; this.cur = m; this.cliques = 0;
    this.core.tween(this.veu, { a: VEU_ALPHA }, VEU_ENTRA, 'outQuad');
    this.abrirMenu(m);
  }
  fecharTudo() {
    const m = this.cur; if (!m) return;
    this.estado = 'fechando'; this.cur = null;
    this.fecharMenu(m);
    this.core.tween(this.veu, { a: 0 }, VEU_SAI, 'outQuad', () => { this.estado = 'fechado'; });
  }
  trocar(de, para) {   // fecha um menu e, quando ele some, abre o outro (o veu continua)
    if (!de || !para) return;
    this.cur = para; this.estado = para === this.menus.opcoes ? 'opcoes' : 'creditos';
    this.fecharMenu(de, () => this.abrirMenu(para));
  }
  cliqueCadeado() {
    if (++this.cliques < CADEADO_CLIQUES) return;
    this.cliques = 0; this.core.som('pecaMatch');
    this.trocar(this.menus.trava, this.menus.opcoes);
  }
  abrirUrl(url) {
    if (!url) { console.warn('home: URL deste botao ainda nao definida (URLS no topo do home.js)'); return; }
    window.open(url, '_blank', 'noopener');
  }

  voltarHub() {
    setTimeout(() => {
      if (EM_APP) {
        parent.postMessage({ fiots: 'voltar-hub' }, '*');   // o app (hub) escuta esta mensagem e fecha o jogo
        // APK antigo (sem o listener): o jogo esta no iframe do hub, mesma origem, entao remove o quadro direto.
        // Com o APK novo o hub ja removeu o iframe e este timer nem chega a rodar.
        setTimeout(() => { try { parent.document.getElementById('jogo')?.remove(); } catch (e) {} }, 300);
      }
      else location.href = URL_HUB_WEB;                                 // no site: sai do jogo (nao e uma cena, entao nao usa core.navegar)
    }, BTN_ESPERA);
  }

  atualizar(dt) { this.olhos?.atualizar(dt); }

  // ------------------------------------------------------------------ toque
  colisores() {
    const out = [];
    if (this.estado !== 'fechado') {
      if (this.cur?.pronto) for (const b of this.cur.botoes) out.push({ x: b.x0 - b.pad, y: b.y0 - b.pad, w: b.x1 - b.x0 + 2 * b.pad, h: b.y1 - b.y0 + 2 * b.pad });
      return out;
    }
    const b = this.btn;
    if (b) out.push({ x: b.x0 - BTN_PAD, y: b.y0 - BTN_PAD, w: b.x1 - b.x0 + 2 * BTN_PAD, h: b.y1 - b.y0 + 2 * BTN_PAD });
    const h = this.hub;
    if (h) out.push({ x: h.x0 - h.pad, y: h.y0 - h.pad, w: h.x1 - h.x0 + 2 * h.pad, h: h.y1 - h.y0 + 2 * h.pad });
    const s = this.start;
    if (s) out.push({ x: s.x0 - s.pad, y: s.y0 - s.pad, w: s.x1 - s.x0 + 2 * s.pad, h: s.y1 - s.y0 + 2 * s.pad });
    return out;
  }

  apertar(b) {
    this.ativo = b; b.press = b.dentro = true;
    this.core.tween(b, { k: BTN_PRESS }, 0.08); this.core.som('pecaToque');
  }

  aoPressionar(x, y) {
    if (this.travado || this.ativo) return;
    if (this.estado !== 'fechado') {   // menu aberto: so os botoes dele respondem; o resto da home fica inativo
      const m = this.cur;
      if (!m?.pronto) return;
      const b = [...m.botoes].reverse().find(q => this.dentro(q, x, y));
      if (b) this.apertar(b);
      return;
    }
    if (this.hub && this.dentro(this.hub, x, y)) { this.apertar(this.hub); return; }
    if (this.start && this.dentro(this.start, x, y)) { this.apertar(this.start); return; }
    if (this.dentroBtn(x, y)) {
      this.btn.press = this.btn.dentro = true; this.core.tween(this.btn, { k: BTN_PRESS }, 0.08);
      this.core.som('pecaToque'); return;
    }
    this.core.tocarCena(x, y);   // animacoes interativas
  }

  aoMover(x, y) {
    const a = this.ativo;
    if (a) {
      const d = this.dentro(a, x, y);   // saiu de cima do botao = cancela o clique
      if (d !== a.dentro) { a.dentro = d; this.core.tween(a, { k: d ? BTN_PRESS : 1 }, 0.08); }
      return;
    }
    const b = this.btn; if (!b?.press) return;
    const d = this.dentroBtn(x, y);   // saiu de cima do botao = cancela o clique
    if (d !== b.dentro) { b.dentro = d; this.core.tween(b, { k: d ? BTN_PRESS : 1 }, 0.08); }
  }

  aoSoltar(x, y) {
    const a = this.ativo;
    if (a) {
      this.ativo = null; a.press = false; this.core.tween(a, { k: 1 }, 0.15, 'outBack');
      if (this.dentro(a, x, y)) a.acao();
      return;
    }
    const b = this.btn; if (!b?.press) return;
    b.press = false; this.core.tween(b, { k: 1 }, 0.15, 'outBack');
    if (this.dentroBtn(x, y)) this.jogar();
  }

  jogar() {
    if (!CENA_PRINCIPAL) { console.log('btnPlay: cena principal ainda nao definida (CENA_PRINCIPAL em home.js)'); return; }
    this.travado = true;
    setTimeout(() => this.core.navegar(CENA_PRINCIPAL), BTN_ESPERA);
  }

  // ------------------------------------------------------------------ desenho
  desenhar() {
    if (this.hub && !this.hubPais) this.core.ancorar(this.hub);   // colado na borda da tela, igual ao btnHome/btnVolta do menu (antes de desenhar)
    for (const no of this.nos) this.desenharNo(no);
    if (this.hub && !this.hubPais) this.core.desenharBotao(this.hub, this.hub.k);   // btnHub (so no app): por cima da home, sob o veu dos menus
    this.desenharPais();
  }

  desenharNo(no) {
    const b = this.btn, c = this.core;
    if (this.noHub && no === this.noHub) {
      return;   // o btnHub e desenhado por cima, em desenhar() (e nem isso fora do app)
    } else if (this.noHub && no.children && acharNo(no.children, 'btnhub') === this.noHub) {
      for (const f of no.children) this.desenharNo(f);   // grupo que contem o btnHub
    } else if (this.olhos && no === this.noOlhos) {
      this.olhos.desenhar();   // so os olhos fechados da piscada atual, no mesmo z do PSB
    } else if (this.olhos && no.children && this.achar(no.children, 'olhos') === this.noOlhos) {
      for (const f of no.children) this.desenharNo(f);   // grupo que contem os olhos (ex.: cenario)
    } else if (b && no === b.no) {
      const k = b.k * (1 + PULSO_ZOOM * (1 - Math.cos(c.tempo / PULSO_SEG * Math.PI * 2)) / 2);   // convite para clicar
      for (const s of b.sprites)
        c.desenhar(s, { cx: b.cx + (s.center_x - b.cx) * k, cy: b.cy + (s.center_y - b.cy) * k, escala: k });
    } else if (b && no.children && this.achar(no.children, 'btnplay') === b.no) {
      for (const f of no.children) this.desenharNo(f);   // grupo que contem o botao
    } else c.desenharCenario([no]);
  }

  // btnStart, veu preto e menus: por cima de tudo, usando as imagens do menuParaOsPais
  desenharPais() {
    const p = this.pais; if (!p) return;
    const c = this.core, imgsHome = c.imgs;
    c.imgs = p.imgs;
    try {
      if (this.start) { c.ancorar(this.start); c.desenharBotao(this.start); }
      if (this.hub && this.hubPais) { c.ancorar(this.hub); c.desenharBotao(this.hub, this.hub.k); }
      if (this.veu.a > 0.001) {
        const x = c.ctx, W = c.data.canvas;
        x.save(); x.globalAlpha = Math.min(1, this.veu.a); x.fillStyle = '#000'; x.fillRect(0, 0, W.width, W.height); x.restore();
      }
      for (const m of [this.menus.trava, this.menus.opcoes, this.menus.creditos]) if (m) this.desenharMenu(m);
    } finally { c.imgs = imgsHome; }
  }

  desenharMenu(m) {
    if (!m.visivel || m.alpha <= 0) return;
    const c = this.core, k = m.k;
    for (const s of m.sprites) {
      const b = m.porSprite.get(s);
      if (b) {   // sprite de um botao: aperta/solta em volta do centro do proprio botao
        const bk = k * b.k, bx = m.cx + (b.cx - m.cx) * k, by = m.cy + (b.cy - m.cy) * k;
        c.desenhar(s, { cx: bx + (s.center_x - b.cx) * bk, cy: by + (s.center_y - b.cy) * bk, escala: bk, alpha: m.alpha });
      } else {
        c.desenhar(s, { cx: m.cx + (s.center_x - m.cx) * k, cy: m.cy + (s.center_y - m.cy) * k, escala: k, alpha: m.alpha });
      }
    }
  }
}

window.Home = Home;
})();
