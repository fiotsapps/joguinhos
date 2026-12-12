/* jogoAchePar.js - jogo "ache o par" (fase achePar01, achePar02...). Mesmo esquema do encaixe (etapas, origem, sombras,
   olhos, btnVolta...), mas UMA peca por vez.
   Grupos no PSB: area (camada), ui, drag, dragSombra, target, origem, desenhoMostrar, cenario (ou cenario_N), olhos (opcional).
   Pecas numeradas (layer0, layer1...): layerN encaixa no targetN e o par dela e o desenhoMostrar layerN.
   Como joga: ao iniciar aparece UM desenhoMostrar (girando, com o som sino). So a pecaDrag desse numero faz match; as outras
   voltam para a origem. No match: pivotAnim_grpN e coringas do cenario sem Loop sao ativados, a peca fica PAUSA_MATCH segundos
   no alvo e some junto com o desenho. Entao aparece o proximo desenho, sorteado entre as pecas que estao na tela (etapa atual).
   Quando o ultimo some: voz da fase (audioVoz/vozes.txt) + parabens (pasta congratulations).
   As pecas ficam na origem levemente inclinadas (ROT_ORIGEM); ao pegar endireitam e, se voltarem, inclinam de novo.
   Sons (audioFX): pecaToque, pecaMatch, pecaVolta, destaqueDesenho, sino.
   cenario_0, cenario_1... (grupo-marcador): o conteudo vem de fundo/cenario_N.psb do projeto (o que estiver dentro do grupo e ignorado). */

(() => {   // escopo proprio: o index.html carrega todas as cenas juntas
VERSOES.jogoAchePar = '1.1';

const TOL_MIN = 100, TOL_ESC = 0.7;        // tolerancia do encaixe (generosa, para criancas)
const SOMBRA_DESLOC = { x: 8, y: 12 };     // usado se a sombra estiver alinhada com a peca (ou for compartilhada)
const ROT_ORIGEM = 5;                      // as pecas ficam na origem giradas ao acaso entre -N e +N graus; ao pegar endireitam, ao voltar para a origem giram de novo (a mesma inclinacao)
const SOMBRA_ALPHA = 0.3;                  // opacidade da sombra
const PAUSA_MATCH = 2;                     // segundos que o desenho (e a peca encaixada) ficam na tela depois do match
const DESENHO_ENTRA = 0.55, DESENHO_GIRO = 360;   // entrada de cada desenho: duracao (s) e giro inicial (graus) enquanto cresce
const DESENHO_SOME = 0.18;                 // duracao do sumico do desenho + peca
const DESTAQUE_PARTICULAS = { n: 40, tam: [14, 30] };   // explosao no centro dos alvos quando o ultimo desenho some
const ETAPA_ATRASO = 0.35;                 // segundos entre encaixar a ultima peca de uma etapa e as novas pecas comecarem a aparecer (era 0.7)
const ETAPA_ENTRADA = 0.2;                 // duracao da animacao de entrada das pecas da nova etapa (era 0.35)
const BTN_PAD = 30;                        // area de toque do btnVolta e maior que o desenho (px)
const BTN_PRESS = 0.9;                     // escala do botao enquanto esta pressionado
const VOLTA_PERTO = 90;                    // solta a esta distancia da origem = sem som de "volta"
// destaque do btnVolta assim que os parabens comecam a sair da tela visivel (igual ao btnFrente do aprendaHistoria)
const VOLTA_ATRASO = 0.8;                  // segundos entre os parabens comecarem a sair e o destaque do btnVolta aparecer
const PULSO_ZOOM = 0.12, PULSO_SEG = 1.1;  // pulsa: quanto cresce / segundos de cada ciclo
const PARTICULAS_SEG = 0.9;                // intervalo das particulas em volta do botao
const PARTICULAS = { n: 14, vel: [150, 450], vida: [0.5, 0.9] };

const achaNoPorNome = (lista, k) => { for (const n of lista) {
  if (chave(n.name).trim() === k) return n;
  if (n.children) { const r = achaNoPorNome(n.children, k); if (r) return r; } } return null; };

class AchePar {
  // opcoes: fase = nome da fase (grava o progresso), aoVoltar = o que fazer ao tocar no btnVolta
  constructor(core, aoConcluir, { fase = null, aoVoltar = null } = {}) {
    this.core = core; this.aoConcluir = aoConcluir; this.fase = fase; this.aoVoltar = aoVoltar; this.seg = null; this.travado = false; this.atual = null; this.fim = false; this.saiu = false;   // atual = peca da vez (a unica que faz match)
    const g = n => core.grupo(n);
    const drag = core.porNumero(g('drag')), sombra = core.porNumero(g('dragSombra')),
          alvo = core.porNumero(g('target')), desenho = core.porNumero(g('desenhoMostrar'));
    const sombrasLista = core.folhas(g('dragSombra'));
    // 1 sombra para varias pecas = a mesma sombra serve para todas
    const sombraUnica = sombrasLista.length === 1 && drag.size > 1 ? sombrasLista[0] : null;
    const origem = [...core.porNumero(g('origem'))].sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const nums = embaralhar([...drag.keys()]);        // mistura quais pecas caem em cada etapa e slot
    const k = origem.length || nums.length;           // pecas por etapa
    this.etapas = Math.ceil(nums.length / k);
    this.pecas = nums.map((n, i) => {
      const s = drag.get(n), o = origem[i % k] || s, sb = sombraUnica || sombra.get(n);
      const rs = Math.min(o.width / s.width, o.height / s.height);   // repouso: tamanho da origem
      let sd = null;
      if (sb) {
        const dx = sb.center_x - s.center_x, dy = sb.center_y - s.center_y;
        sd = sombraUnica || (Math.abs(dx) < 4 && Math.abs(dy) < 4) ? SOMBRA_DESLOC : { x: dx, y: dy };
      }
      return { n, s, sombra: sb, sd, alvo: alvo.get(n), desenho: desenho.get(n),
               etapa: Math.floor(i / k), rx: o.center_x, ry: o.center_y, rs,
               cx: o.center_x, cy: o.center_y, escala: rs, alpha: 0, pop: 1,
               rot0: 0, rot: 0,
               dVis: false, dEsc: 1, dRot: 0, dAlpha: 1, noAlvo: false,   // desenhoMostrar (visivel, escala, giro, alpha) e peca ainda mostrada no alvo
               estado: 'espera', sombraOn: false };
    });
    for (const p of this.pecas) p.rot = p.rot0 = (Math.random() * 2 - 1) * ROT_ORIGEM * Math.PI / 180;   // inclinacao propria de cada peca na origem
    this.mapa = new Map(this.pecas.map(p => [p.n, p]));

    // olhos fechados (opcional): piscam quando o jogo termina (Piscar, no core.js)
    this.olhosOn = false;
    this.voltaDestaque = false; this.tempoDestaque = 0; this.proximaParticula = 0;
    this.olhos = new Piscar(core, g('olhos'));

    // camadas na ordem do PSB (fundo -> topo), para manter o z original
    this.camadas = [];
    const walk = lista => {
      for (const no of lista) {
        if (no.type === 'group') {
          const nome = /^cenario_\d+$/.test(chave(no.name).trim()) ? 'cenario' : chave(no.name);   // cenario_N = fundo/cenario_N (core.carregarFundos)
          if (['cenario', 'target', 'desenhomostrar'].includes(nome)) this.camadas.push({ tipo: nome, sprites: core.folhas(no), no });
          else if (!['drag', 'dragsombra', 'origem', 'olhos', 'ui'].includes(nome)) walk(no.children);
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
      const x0 = Math.min(...sprites.map(s => s.center_x - s.width / 2)), x1 = Math.max(...sprites.map(s => s.center_x + s.width / 2));
      const y0 = Math.min(...sprites.map(s => s.center_y - s.height / 2)), y1 = Math.max(...sprites.map(s => s.center_y + s.height / 2));
      this.btn = { sprites, x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: 1, press: false, dentro: false };
    }

    this.etapa = -1; this.proximaEtapa();
  }

  ativarAnimacoes() { this.core.animacoes?.ativar(); this.core.ativarCenario(); }   // pivotAnim (animacoes/) + coringas sem Loop do cenario

  dentroBtn(x, y) {
    const b = this.btn;
    return !!b && x >= b.x0 - BTN_PAD && x <= b.x1 + BTN_PAD && y >= b.y0 - BTN_PAD && y <= b.y1 + BTN_PAD;
  }
  voltar() {   // para voz e musica e entrega o resto ao jogo.html (que sabe qual menu chamou)
    if (!this.aoVoltar) return;
    this.travado = this.saiu = true; this.core.sairDaTela(); this.aoVoltar();
  }

  proximaEtapa() {
    this.etapa++;
    if (this.etapa >= this.etapas) { this.aoConcluir?.(); return; }   // a festa ja foi feita pelos parabens
    this.pecas.filter(p => p.etapa === this.etapa).forEach(p => {
      p.estado = 'ativa'; p.escala = p.rs * 0.4; p.alpha = 0;
      this.core.tween(p, { escala: p.rs, alpha: 1 }, ETAPA_ENTRADA, 'outBack');
    });
    this.proximaPista();
  }

  // sorteia a proxima peca da vez entre as da etapa atual que ainda faltam; mostra o desenho dela
  proximaPista() {
    const faltam = this.pecas.filter(q => q.etapa === this.etapa && q.estado !== 'encaixada');
    if (!faltam.length) { setTimeout(() => !this.saiu && this.proximaEtapa(), ETAPA_ATRASO * 1000); return; }   // etapa completa
    const p = this.atual = faltam[Math.floor(Math.random() * faltam.length)], c = this.core;
    p.dVis = true; p.dEsc = 0.3; p.dRot = -DESENHO_GIRO * Math.PI / 180; p.dAlpha = 0;
    c.tween(p, { dEsc: 1, dRot: 0, dAlpha: 1 }, DESENHO_ENTRA, 'outBack');
    if (c.ac?.state === 'running') c.som('sino');          // o 1o desenho aparece antes do 1o toque (audio ainda travado: fica mudo)
  }

  colisores() {   // btnVolta e as pecas que podem ser pegas (mesmo retangulo usado no toque)
    const b = this.btn, out = b ? [{ x: b.x0 - BTN_PAD, y: b.y0 - BTN_PAD, w: b.x1 - b.x0 + 2 * BTN_PAD, h: b.y1 - b.y0 + 2 * BTN_PAD }] : [];
    if (!this.travado)
      for (const p of this.pecas) if (p.estado === 'ativa' || p.estado === 'arrastando') {
        const w = p.s.width * p.escala, h = p.s.height * p.escala;
        out.push({ x: p.cx - w / 2, y: p.cy - h / 2, w, h });
      }
    return out;
  }

  aoPressionar(x, y) {
    if (this.dentroBtn(x, y)) {        // o botao funciona sempre, ate durante os parabens
      this.btn.press = this.btn.dentro = true; this.core.tween(this.btn, { k: BTN_PRESS }, 0.08);
      this.core.som('pecaToque'); return;      // clique do btnVolta
    }
    if (this.seg) return;
    if (this.travado) { this.core.tocarCena(x, y); return; }   // fase concluida: a cena continua interativa
    // toque: so uma peca por vez; enquanto outra ainda encaixa/volta, nao pega outra
    if (this.core.tipoPtr === 'touch' &&
        this.pecas.some(q => q.estado === 'arrastando' || q.estado === 'encaixando' || q.estado === 'voltando')) return;
    for (const p of [...this.pecas].reverse()) {
      if (p.estado !== 'ativa') continue;
      const w = p.s.width * p.escala, h = p.s.height * p.escala;
      const u = (x - (p.cx - w / 2)) / w, v = (y - (p.cy - h / 2)) / h;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      this.seg = { p, u, v }; p.estado = 'arrastando'; p.sombraOn = true;
      this.pecas.splice(this.pecas.indexOf(p), 1); this.pecas.push(p);   // fica por cima
      this.core.tween(p, { escala: 1, rot: 0 }, 0.12);                  // tamanho real e reta ao tocar
      this.core.som('pecaToque');
      this.aoMover(x, y); return;
    }
    this.core.tocarCena(x, y);   // nao pegou peca: toque nas animacoes interativas
  }

  aoMover(x, y) {
    if (this.btn?.press) {             // saiu de cima do botao com o dedo = cancela o toque
      const d = this.dentroBtn(x, y);
      if (d !== this.btn.dentro) { this.btn.dentro = d; this.core.tween(this.btn, { k: d ? BTN_PRESS : 1 }, 0.08); }
      return;
    }
    if (!this.seg) return;
    const { p, u, v } = this.seg;
    p.cx = x + (0.5 - u) * p.s.width; p.cy = y + (0.5 - v) * p.s.height;
  }

  aoSoltar(x, y) {
    if (this.btn?.press) {
      const b = this.btn, dentro = this.dentroBtn(x, y); b.press = false;
      this.core.tween(b, { k: 1 }, 0.15, 'outBack');
      if (dentro) this.voltar();
      return;
    }
    if (!this.seg) return;
    const { p } = this.seg; this.seg = null; p.sombraOn = false;     // sombra some ao soltar
    const t = p.alvo, c = this.core;
    const tol = t ? Math.max(TOL_MIN, TOL_ESC * Math.max(t.width, t.height)) : 0;
    if (t && p === this.atual && Math.hypot(p.cx - t.center_x, p.cy - t.center_y) <= tol) {   // as outras pecas nunca encaixam
      p.estado = 'encaixando';
      c.som('pecaMatch');                                         // toca na hora de soltar, sem esperar o deslize
      c.tween(p, { cx: t.center_x, cy: t.center_y, escala: 1, rot: 0 }, 0.14, 'outQuad', () => this.encaixou(p));
    } else {
      p.estado = 'voltando';
      if (Math.hypot(p.cx - p.rx, p.cy - p.ry) > VOLTA_PERTO) c.som('pecaVolta');   // perto da origem: silencio
      c.tween(p, { cx: p.rx, cy: p.ry, escala: p.rs, rot: p.rot0 }, 0.25, 'outQuad', () => { p.estado = 'ativa'; });
    }
  }

  encaixou(p) {
    p.estado = 'encaixada'; p.noAlvo = true; this.atual = null;   // ninguem faz match ate a proxima pista
    this.core.burst(p.alvo.center_x, p.alvo.center_y);
    this.ativarAnimacoes();                            // match: pivotAnim_grpN (animacoes/) e coringas do cenario sem Loop
    if (this.pecas.every(q => q.estado === 'encaixada')) {   // era a ultima peca do jogo
      this.travado = true; this.fim = true;   // a festa final toma a tela quando o desenho sumir
      if (this.fase && typeof Progresso !== 'undefined') Progresso.concluir(this.fase);   // salva no disco: fase concluida
    }
    setTimeout(() => this.esconder(p), PAUSA_MATCH * 1000);
  }

  // some com a peca encaixada e o desenho; depois vem a proxima peca (ou a festa final)
  esconder(p) {
    if (this.saiu) return;
    p.noAlvo = 'saindo';                               // continua desenhado enquanto encolhe
    this.core.tween(p, { dEsc: 0, escala: 0, dAlpha: 0 }, DESENHO_SOME, 'linear', () => {
      p.noAlvo = p.dVis = false;
      if (this.saiu) return;
      if (this.fim) { this.fim = false; this.destacar(); } else this.proximaPista();
    });
  }

  // fim do jogo (todos os desenhos ja sumiram): explosao no centro dos alvos, som, voz da fase e parabens
  destacar() {
    const ps = this.pecas.filter(q => q.alvo), c = this.core;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of ps) {
      const a = q.alvo;
      x0 = Math.min(x0, a.center_x - a.width / 2); x1 = Math.max(x1, a.center_x + a.width / 2);
      y0 = Math.min(y0, a.center_y - a.height / 2); y1 = Math.max(y1, a.center_y + a.height / 2);
    }
    c.som('destaqueDesenho');
    c.burst((x0 + x1) / 2, (y0 + y1) / 2, DESTAQUE_PARTICULAS);
    c.tocarVoz();                                      // voz da fase (audioVoz/vozes.txt); a musica abaixa enquanto fala
    this.finalizar();
  }

  finalizar() {
    this.olhosOn = true;                                        // olhos comecam a piscar
    this.core.congrats.tocar(() => { this.travado = false; this.aoConcluir?.(); }, () => setTimeout(() => this.destacarVolta(), VOLTA_ATRASO * 1000));
  }

  // parabens comecaram a sair da tela: o btnVolta aparece com zoom, pulsa e solta particulas ate a crianca tocar nele
  destacarVolta() {
    const b = this.btn; if (!b || this.voltaDestaque || this.saiu) return;
    this.voltaDestaque = true; this.tempoDestaque = 0; this.proximaParticula = 0;
    b.k = 0.2; this.core.tween(b, { k: 1 }, 0.4, 'outBack');
    if (this.core.ac?.state === 'running') this.core.som('pecaMatch');
  }

  atualizar(dt) {
    if (this.olhosOn) this.olhos.atualizar(dt);
    if (this.voltaDestaque && this.btn) {
      this.tempoDestaque += dt;
      if (this.tempoDestaque >= this.proximaParticula) {
        this.core.burst(this.btn.cx, this.btn.cy, PARTICULAS);
        this.proximaParticula = this.tempoDestaque + PARTICULAS_SEG;
      }
    }
  }

  desenhar() {
    const c = this.core;
    if (this.btn) c.ancorar(this.btn);                 // btnVolta colado na borda da tela
    for (const cam of this.camadas) {
      if (cam.tipo === 'cenario') { c.desenharCenario(cam.no); continue; }
      for (const s of cam.sprites) {
        const p = this.mapa.get(numeroDe(s.name));
        if (!p) continue;
        if (cam.tipo === 'desenhomostrar' && p.dVis)
          c.desenhar(s, { escala: p.dEsc, rot: p.dRot, alpha: p.dAlpha });
      }
    }
    if (this.olhosOn) this.olhos.desenhar();
    for (const p of this.pecas) {                     // pecas sempre por cima
      if (p.estado === 'espera' || (p.estado === 'encaixada' && !p.noAlvo)) continue;   // encaixada so aparece durante a pausa do match
      if (p.sombraOn && p.sombra) {
        const k = p.escala;
        c.desenhar(p.sombra, { cx: p.cx + p.sd.x * k, cy: p.cy + p.sd.y * k, escala: k, rot: p.rot, alpha: p.alpha * SOMBRA_ALPHA });
      }
      c.desenhar(p.s, { cx: p.cx, cy: p.cy, escala: p.escala, rot: p.rot, alpha: p.alpha });
    }
    if (this.voltaDestaque) c.desenharParticulas();     // particulas por baixo do btnVolta
    const b = this.btn;                                // ui por cima de tudo
    const pulso = this.voltaDestaque ? 1 + PULSO_ZOOM * (1 - Math.cos(this.tempoDestaque / PULSO_SEG * Math.PI * 2)) / 2 : 1;
    for (const s of this.ui)
      if (b && b.sprites.includes(s)) {
        const ox = b.orig.cx, oy = b.orig.cy, e = b.k * b.f * pulso;   // centro original do PSB; f = tamanho fixo
        c.desenhar(s, { cx: b.cx + (s.center_x - ox) * e, cy: b.cy + (s.center_y - oy) * e, escala: e });
      } else c.desenhar(s);
  }
}
AchePar.audios = ['pecaMatch', 'pecaToque', 'pecaVolta', 'destaqueDesenho', 'sino'];

window.AchePar = AchePar;
})();
