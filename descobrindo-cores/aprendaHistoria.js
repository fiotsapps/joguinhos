/* aprendaHistoria.js - historia contada em cenas, uma de cada vez.
   PSB: area (camada)
        ui (grupo): btnVolta (vai para o menuAprenda), btnVoltaCinza (btnVolta travado), btnFrente
        olhos (grupo): sprites de olho FECHADO, piscam o tempo todo (subgrupo = olhos que piscam juntos)
        personas (grupo): estatico
        cenario (grupo): sprites estaticas e com coringas; pivotAnim_grpN opcional
        cenas (grupo): subgrupos 0, 1, 2, 3...  Cada um aparece na sua vez; cada filho direto "salta" com zoom,
                       na ordem das camadas: da de baixo ate a de cima do grupo.
   Vozes: aprendaHistoria/aprenda_0.wav, aprenda_1.wav...  (numero = nome do subgrupo).
   Os _anim_seqLoop desta cena sao mais lentos, cada um com seu ritmo sorteado (LENTO_MIN a LENTO_MAX).
   btnFrente aparece quando a voz termina; no ultimo grupo ele volta ao menuAprenda.
   Sem a cena menuAprenda no projeto, btnFrente (no fim) e btnVolta voltam ao menuPrincipal.
   btnFrente e ancorado so na horizontal (direita).
   btnVolta fica travado ate a historia ser ouvida inteira uma vez (depois disso entra liberado).
   Precisa de progresso.js. Sons: audioFX/pecaToque.wav e pecaMatch.wav */
(() => {
VERSOES.aprendaHistoria = '1.3';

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
    this.cinza = botao('btnvoltacinza', { ancora: true });
    this.frente = botao('btnfrente', { ancora: true, soX: true, acao: () => this.avancar() });

    this.destino = core.existeCena('menuAprenda').then(tem => tem ? CENA_MENU : CENA_SEM_MENU);

    this.noOlhos = achar(core.data.layers, 'olhos');
    this.olhos = new Piscar(core, this.noOlhos);
    this.noPersonas = achar(core.data.layers, 'personas');
    this.noCenas = achar(core.data.layers, 'cenas');
    this.grupos = gruposDe(core);

    const sortearRitmo = lista => { for (const n of lista) if (n.children) {
      if (chave(n.name).includes('_anim_seqloop')) n.fps = SEQ_FPS / (LENTO_MIN + Math.random() * (LENTO_MAX - LENTO_MIN));
      sortearRitmo(n.children);
    } };
    sortearRitmo(core.data.layers);

    this.liberado = Progresso.historiaVista(HISTORIA);   // ja ouviu tudo antes: pode voltar quando quiser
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
      this.liberado = true;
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
    return [this.liberado ? this.volta : null, this.estado === 'pronta' ? this.frente : null].filter(Boolean);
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
  desenharCena() {
    for (const it of this.itens) {
      const t = (this.tempo - it.inicio) / SALTO_SEG;
      if (t <= 0 || !it.sprites.length) continue;
      if (t >= 1) this.core.desenharCenario([it.no]);        // ja no lugar: os coringas de nome passam a valer
      else {                                                 // saltando (de uma sequencia, so o quadro atual)
        const k = EASE.outBack(t);
        this.core.percorrerAnim({ children: [it.no] }, this.core.cenarioAnim, s =>
          this.core.desenhar(s, { cx: it.cx + (s.center_x - it.cx) * k, cy: it.cy + (s.center_y - it.cy) * k, escala: k }));
      }
    }
  }

  desenharNo(no) {
    const c = this.core, nome = chave(no.name).trim();
    if (nome === 'area') return;
    if (no === this.noCenas) { this.desenharCena(); return; }
    if (no === this.noOlhos) { this.olhos.desenhar(); return; }
    if (no === this.noPersonas) { for (const s of no.children ? c.folhas(no) : [no]) c.desenhar(s); return; }
    if ([this.volta?.no, this.cinza?.no, this.frente?.no].includes(no)) return;   // botoes por cima de tudo
    if (no.children && nome === 'ui') { for (const f of no.children) this.desenharNo(f); }
    else c.desenharCenario([no]);
  }

  desenhar() {
    for (const b of [this.volta, this.cinza, this.frente]) if (b?.ancora) this.core.ancorar(b);   // colados na borda da tela
    for (const no of this.core.data.layers) this.desenharNo(no);
    const v = this.liberado ? this.volta : this.cinza || this.volta;
    if (v) this.core.desenharBotao(v, v.k);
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
