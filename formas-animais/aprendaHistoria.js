/* aprendaHistoria.js - historia contada em cenas, uma de cada vez.
   PSB: area (camada)
        ui (grupo): btnVolta (vai para o menuAprenda, sempre ativo), btnFrente
        olhos (grupo): sprites de olho FECHADO, piscam o tempo todo (subgrupo = olhos que piscam juntos)
        personas (grupo): estatico
        cenario (grupo): sprites estaticas e com coringas; pivotAnim_grpN opcional
        cenas (grupo): subgrupos 0, 1, 2, 3...  Cada um aparece na sua vez; cada filho direto "salta" com zoom,
                       na ordem das camadas: da de baixo ate a de cima do grupo.
        textos (grupo): uma camada de texto por cena: com o mesmo nome do subgrupo (0, 1, 2, 3...) ou, se os nomes
                        forem outros (texto1, texto2...), a 1a camada pelo numero e a da 1a cena, e assim por diante.
                        So o texto da cena atual aparece, com o mesmo zoom dos itens. A ordem de empilhamento
                        segue a posicao do grupo "textos" no PSB.
   Vozes: aprendaHistoria/aprenda_0.wav, aprenda_1.wav...  (numero = nome do subgrupo).
   Os _anim_seqLoop desta cena sem numero no nome sao mais lentos, cada um com seu ritmo sorteado (LENTO_MIN a LENTO_MAX).
   Com numero no nome (_anim_seqLoop_5) nao sorteia: vale exatamente o numero do PSB (_1 = velocidade normal).
   btnFrente aparece quando a voz termina; no ultimo grupo ele volta ao menuAprenda.
   Sem a cena menuAprenda no projeto, btnFrente (no fim) e btnVolta voltam ao menuPrincipal.
   btnFrente e ancorado so na horizontal (direita).
   btnVolta esta sempre ativo; o progresso (historia ouvida inteira) continua sendo gravado e destrava as fases do menuAprenda.
   Precisa de progresso.js. Sons: audioFX/pecaToque.wav e pecaMatch.wav */
(() => {
VERSOES.aprendaHistoria = '1.11';

const CENA_MENU = 'menuAprenda.html';
const CENA_SEM_MENU = 'menuPrincipal.html';   // usada quando o projeto nao tem menuAprenda
const HISTORIA = 'aprendaHistoria';   // nome gravado no progresso (o mesmo que o menuAprenda confere)
const INICIO_SEG = 0.6;               // espera a transicao antes de comecar
const SALTO_SEG = 0.45;               // duracao do zoom de cada item
const SALTO_INTERVALO = 0.2;          // entre um item e o proximo
const LENTO_MIN = 4, LENTO_MAX = 8;   // _anim_seqLoop daqui: cada um sorteia ser de 4 a 8 vezes mais lento
const SEM_VOZ_SEG = 2;                // sem o arquivo de voz, o btnFrente aparece depois disso
const PULSO_ZOOM = 0.12, PULSO_SEG = 1.1;     // destaque do btnFrente
const PARTICULAS_SEG = 0.9;                   // intervalo das particulas do btnFrente
const PARTICULAS = { n: 14, vel: [150, 450], vida: [0.5, 0.9] };
const BTN_PAD = 30;

const achar = (lista, k) => { for (const n of lista) {
  if (chave(n.name).trim() === k) return n;
  if (n.children) { const r = achar(n.children, k); if (r) return r; } } return null; };

function caixa(sprites) {
  const x0 = Math.min(...sprites.map(s => s.center_x - s.width / 2)), x1 = Math.max(...sprites.map(s => s.center_x + s.width / 2));
  const y0 = Math.min(...sprites.map(s => s.center_y - s.height / 2)), y1 = Math.max(...sprites.map(s => s.center_y + s.height / 2));
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// numeros dos grupos de "cenas", em ordem
const gruposDe = core => (achar(core.data.layers, 'cenas')?.children || [])
  .filter(n => n.children && /^\d+$/.test(n.name.trim()))
  .sort((a, b) => a.name.trim() - b.name.trim());

class AprendaHistoria {
  static async carregarVozes(core) {   // chamado pelo index.html antes de criar a cena
    core.vozesHistoria = {};
    if (!core.garantirAC()) return;
    await Promise.all(gruposDe(core).map(async g => {
      const n = g.name.trim();
      try {
        const url = await core.congrats.resolverMusica('aprendaHistoria', `aprenda_${n}.wav`);
        if (!url) return;
        const r = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
        core.vozesHistoria[n] = await core.ac.decodeAudioData(await r.arrayBuffer());
      } catch (e) { console.warn('voz da historia nao carregou:', n, e); }
    }));
    core.vozInfo = `historia: ${Object.keys(core.vozesHistoria).length} vozes de ${gruposDe(core).length} cenas`;
  }

  constructor(core) {
    this.core = core; this.travado = false; this.ativo = null; this.tempo = 0;
    const ui = achar(core.data.layers, 'ui');
    const botao = (nome, extra) => {
      const no = achar(ui ? ui.children : core.data.layers, nome);
      if (!no) { console.warn('aprendaHistoria: nao achei', nome); return null; }
      const sprites = no.children ? core.folhas(no) : [no];
      return { no, sprites, ...caixa(sprites), k: 1, press: false, dentro: false, ...extra };
    };
    this.volta = botao('btnvolta', { ancora: true, acao: () => this.sair() });
    this.frente = botao('btnfrente', { ancora: true, soX: true, acao: () => this.avancar() });

    this.destino = core.existeCena('menuAprenda').then(tem => tem ? CENA_MENU : CENA_SEM_MENU);

    this.noOlhos = achar(core.data.layers, 'olhos');
    this.olhos = new Piscar(core, this.noOlhos);
    this.noPersonas = achar(core.data.layers, 'personas');
    this.noCenas = achar(core.data.layers, 'cenas');
    this.noTextos = achar(core.data.layers, 'textos');
    this.texto = null;   // texto da cena atual
    this.grupos = gruposDe(core);

    const sortearRitmo = lista => { for (const n of lista) if (n.children) {
      const k = chave(n.name);   // com numero no nome (_anim_seqLoop_5) vale exatamente o do PSB (o core divide por ele); sem numero, sorteia
      if (k.includes('_anim_seqloop') && !/_anim_seqloop_\d/.test(k)) n.fps = SEQ_FPS / (LENTO_MIN + Math.random() * (LENTO_MAX - LENTO_MIN));
      sortearRitmo(n.children);
    } };
    sortearRitmo(core.data.layers);

    this.indice = 0; this.itens = []; this.estado = 'esperando'; this.fimEm = 0;
    addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  }

  // mostra o grupo atual: itens saltam de baixo para cima (ordem das camadas) e a voz comeca
  comecarCena() {
    const g = this.grupos[this.indice], c = this.core;
    this.itens = g.children.map((no, i) => {
      const sprites = no.children ? c.folhas(no) : [no];
      return { no, sprites, ...(sprites.length ? caixa(sprites) : {}), inicio: this.tempo + i * SALTO_INTERVALO };   // children[0] = camada de baixo
    });

    // texto da cena: camada do grupo "textos" com o mesmo nome do subgrupo
    this.texto = null;
    // 1o: camada com o mesmo nome da cena (0, 1, 2...); senao pela ordem do numero no nome (texto1, texto2... = 1a, 2a... cena)
    const lista = this.noTextos?.children || [], num = n => parseInt((n.name.match(/\d+/) || [])[0]);
    const tn = lista.find(n => chave(n.name).trim() === chave(g.name).trim()) ||
      lista.filter(n => !isNaN(num(n))).sort((a, b) => num(a) - num(b))[this.indice];
    if (tn) {
      const sprites = tn.children ? c.folhas(tn) : [tn];
      if (sprites.length) this.texto = { no: tn, sprites, ...caixa(sprites), inicio: this.tempo };
      if (!sprites.some(s => c.imgs[s.id]?.naturalWidth))   // diagnostico (F12 > Console)
        console.warn(`aprendaHistoria: o texto "${tn.name}" nao tem imagem (sem "file" no layout.json?)`, sprites.map(s => ({ id: s.id, type: s.type, file: s.file })));
    } else if (this.noTextos)
      console.warn(`aprendaHistoria: nao achei o texto da cena "${g.name}" no grupo textos; la tem:`, (this.noTextos.children || []).map(n => n.name));
    else console.warn('aprendaHistoria: nao achei o grupo "textos" (precisa estar no nivel de cima, ao lado de cenas)');

    c.voz = c.vozesHistoria?.[g.name.trim()] || null;
    const saltos = Math.max(0, this.itens.length - 1) * SALTO_INTERVALO + SALTO_SEG;
    this.fimEm = this.tempo + Math.max(c.voz ? c.voz.duration : SEM_VOZ_SEG, saltos);
    this.estado = 'contando';
    c.tocarVoz();
  }

  terminouCena() {
    this.estado = 'pronta';
    if (this.indice === this.grupos.length - 1) {      // ouviu a historia inteira
      Progresso.verHistoria(HISTORIA);                 // destrava as fases do menuAprenda
    }
    const f = this.frente; if (!f) return;
    f.k = 0.2; this.core.tween(f, { k: 1 }, 0.4, 'outBack');
    this.proximaParticula = this.tempo;
    if (this.core.ac?.state === 'running') this.core.som('pecaMatch');
  }

  avancar() {
    this.core.pararVoz();
    if (this.indice >= this.grupos.length - 1) { this.sair(); return; }
    this.indice++; this.comecarCena();
  }

  sair() {
    this.core.pararVoz(); this.travado = true;
    setTimeout(async () => this.core.navegar(await this.destino), 250);
  }

  atualizar(dt) {
    this.tempo += dt;
    this.olhos.atualizar(dt);
    const c = this.core;
    if (this.travado || !this.grupos.length) return;
    // so comeca depois da transicao e com o audio liberado (ao abrir a pagina direto, espera um toque)
    if (this.estado === 'esperando' && this.tempo >= INICIO_SEG) {
      if (!c.ac || c.ac.state === 'running') this.comecarCena(); else c.ac.resume();
    } else if (this.estado === 'contando' && this.tempo >= this.fimEm) this.terminouCena();
    else if (this.estado === 'pronta' && this.frente && this.tempo >= this.proximaParticula) {
      c.burst(this.frente.cx, this.frente.cy, PARTICULAS);
      this.proximaParticula = this.tempo + PARTICULAS_SEG;
    }
  }

  botoesAtivos() {
    return [this.volta, this.estado === 'pronta' ? this.frente : null].filter(Boolean);
  }
  dentro(b, x, y) { return x >= b.x0 - BTN_PAD && x <= b.x1 + BTN_PAD && y >= b.y0 - BTN_PAD && y <= b.y1 + BTN_PAD; }
  colisores() {
    return this.botoesAtivos().map(b => ({ x: b.x0 - BTN_PAD, y: b.y0 - BTN_PAD, w: b.x1 - b.x0 + 2 * BTN_PAD, h: b.y1 - b.y0 + 2 * BTN_PAD }));
  }

  aoPressionar(x, y) {
    if (this.travado || this.ativo) return;
    const b = this.botoesAtivos().find(q => this.dentro(q, x, y));
    if (b) {
      this.ativo = b; b.press = b.dentro = true;
      this.core.tween(b, { k: 0.9 }, 0.08); this.core.som('pecaToque'); return;
    }
    this.core.tocarCena(x, y);   // animacoes interativas
  }
  aoMover(x, y) {
    const b = this.ativo; if (!b) return;
    const d = this.dentro(b, x, y);
    if (d !== b.dentro) { b.dentro = d; this.core.tween(b, { k: d ? 0.9 : 1 }, 0.08); }
  }
  aoSoltar(x, y) {
    const b = this.ativo; if (!b) return;
    this.ativo = null; b.press = false; this.core.tween(b, { k: 1 }, 0.15, 'outBack');
    if (this.dentro(b, x, y)) b.acao();
  }

  // ------------------------------------------------------------------ desenho
  // um item (da cena ou o texto) saltando com zoom e depois parado no lugar
  desenharItem(it) {
    const t = (this.tempo - it.inicio) / SALTO_SEG;
    if (t <= 0 || !it.sprites.length) return;
    if (t >= 1) {                                          // ja no lugar: os coringas de nome passam a valer
      if (!it.animou) { it.animou = true; this.iniciarAnims(it.no); }
      this.core.desenharCenario([it.no]);
    } else {                                               // saltando (de uma sequencia, so o quadro atual)
      const k = EASE.outBack(t);
      this.core.percorrerAnim({ children: [it.no] }, this.core.cenarioAnim, (s, pose) => {
        if (this.semLoop(s)) pose = { rot: 0, dxs: [0], dy: 0, sx: 1, sy: 1, alpha: 1 };   // rot360/rot45/mov so comecam quando o zoom termina: no zoom ficam na posicao do PSB
        for (const px of pose.dxs)   // a pose (rot, mov, amassado) ja vale durante o zoom: sem pulo quando ele termina
          this.core.desenhar(s, { cx: it.cx + (s.center_x + px - it.cx) * k, cy: it.cy + (s.center_y + pose.dy - it.cy) * k,
                                  escala: k, rot: pose.rot, sx: pose.sx, sy: pose.sy, alpha: pose.alpha ?? 1 });
      });
    }
  }

  // rot360 / rot45 / mov (sem Loop) de um item: o relogio comeca quando o zoom termina (e nao na abertura da cena)
  semLoop(s) { const tok = coringaDe(s.name); return tok === 'rot360' || tok === 'rot45' || tok === 'mov'; }
  iniciarAnims(no) {
    if (no.children) for (const f of no.children) this.iniciarAnims(f);
    else if (this.semLoop(no)) this.core.cenarioAnim.toques.set(no, this.core.tempo);
  }

  desenharCena() { for (const it of this.itens) this.desenharItem(it); }

  desenharNo(no) {
    const c = this.core, nome = chave(no.name).trim();
    if (nome === 'area') return;
    if (no === this.noCenas) { this.desenharCena(); return; }
    if (no === this.noTextos) { if (this.texto) this.desenharItem(this.texto); return; }   // so o texto da cena atual
    if (no === this.noOlhos) { this.olhos.desenhar(); return; }
    if (no === this.noPersonas) { for (const s of no.children ? c.folhas(no) : [no]) c.desenhar(s); return; }
    if ([this.volta?.no, this.frente?.no].includes(no)) return;   // botoes por cima de tudo
    if (no.children && nome === 'ui') { for (const f of no.children) this.desenharNo(f); }
    else c.desenharCenario([no]);
  }

  desenhar() {
    for (const b of [this.volta, this.frente]) if (b?.ancora) this.core.ancorar(b);   // colados na borda da tela
    for (const no of this.core.data.layers) this.desenharNo(no);
    if (this.volta) this.core.desenharBotao(this.volta, this.volta.k);
    this.core.desenharParticulas();   // particulas por baixo do btnFrente
    const f = this.frente;
    if (f && this.estado === 'pronta') {
      const pulso = 1 + PULSO_ZOOM * (1 - Math.cos(this.tempo / PULSO_SEG * Math.PI * 2)) / 2;
      this.core.desenharBotao(f, f.k * pulso);
    }
  }
}

window.AprendaHistoria = AprendaHistoria;
})();
