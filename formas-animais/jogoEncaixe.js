/* jogoEncaixe.js - jogo "encaixe" (fases encaixe01, encaixe02...)
   Grupos no PSB: area (camada), drag, dragSombra, target, origem, desenhoMostrar, desenhoPreview (opcional), cenario, olhos (opcional).
   Pecas numeradas (layer0, layer1...): so encaixa layerN no targetN e revela desenhoMostrar layerN.
   Grupos de pecas: no grupo drag (ou drag_final) o nome pode terminar em _LETRA (layer1_A, layer3_A, layer2_B, layer5_B...). Pecas com a MESMA
          letra encaixam em qualquer target dos numeros do seu grupo (A = target1 e target3). Os targets continuam so com o numero (sem letra).
          Cada target aceita uma peca (ocupado, nao aceita outra). Peca sem letra continua so no target de mesmo numero.
          desenhoMostrar / desenhoPreview / desenhoPreview_alvo seguem o numero do TARGET ocupado, nao o da peca.
   drag_final (no lugar do grupo drag): muda o comportamento. O desenhoMostrar NAO e usado: no match a propria peca vai para o target e
          fica la (nao esconde), desenhada na ordem de empilhamento do grupo drag_final no PSB. O resto (origem, etapas, sombra, preview) igual.
   desenhoPreview_alvo (no lugar do desenhoPreview): igual ao desenhoPreview (sprites visiveis desde o inicio; o sprite N some no match da peca N),
          mas a peca N, ao encaixar, vai para o target e FICA la, desenhada no z do sprite N dentro desse grupo. O desenhoMostrar NAO e usado.
          Pecas sem sprite de mesmo numero ficam por cima de tudo (ou no z do drag_final, se existir).
   desenhoPreview (grupo, opcional): sprites numerados (layer0, layer1...) visiveis desde o inicio, na posicao do PSB; no match da
          peca N, o sprite N some. Sprites sem peca de mesmo numero ficam sempre visiveis.
   origem = slots/etapas (6 drag e 3 origem = 2 etapas). As marcas de origem nao sao desenhadas.
   dragSombra: 1 imagem so (e varias pecas) = sombra compartilhada; mesma quantidade = uma sombra por peca.
   cenario_0, cenario_1... (grupo-marcador): o conteudo vem de fundo/cenario_N.psb do projeto (o que estiver dentro do grupo e ignorado).
   cenario: aceita os coringas de nome (_anim_rot360, _anim_mov, grupos _anim_seq... - lista no topo do core.js); os sem "Loop" so tocam com toque/clique em cima.
   pivotAnim_grpN (camada, opcional): ponto onde entra uma animacao sorteada de animacoes/grupoN (animacoes.js), sempre desenhada POR CIMA de tudo;
          as sem "Loop" ativam com toque/clique (ver tambem ANIM_ATIVAR).
   ui (opcional): botoes. btnVolta = voltar ao menu de onde o jogo foi chamado (jogo.html decide o destino via aoVoltar).
   olhos: sprites de olho FECHADO; piscam so quando o jogo termina. Cada filho direto do grupo e uma
          "cabeca": sprite solto = um olho; subgrupo = olhos que piscam juntos (ex.: os dois olhos de um personagem).
   Pecas paradas balancam de leve e tem sombra clara; a sombra escurece enquanto a peca esta na mao.
   Encaixe: vale a distancia entre o centro da peca e o centro do target (TOL_ENCAIXE, igual para qualquer tamanho).
   Sons (pasta audioFX): pecaToque, pecaMatch, pecaVolta, destaqueDesenho (ao fim do zoom de destaque).
   Voz: core.tocarVoz() junto com o destaque (arquivo definido em audioVoz/vozes.txt, por nome da fase).
   Parabens: core.congrats (pasta congratulations). */

(() => {   // escopo proprio: o index.html carrega todas as cenas juntas
VERSOES.jogoEncaixe = '2.16';

const TOL_ENCAIXE = 100;                   // distancia maxima (px do PSB) entre o centro da peca e o centro do target; maior = mais facil
const SOMBRA_DESLOC = { x: 8, y: 12 };     // usado se a sombra estiver alinhada com a peca (ou for compartilhada)
const BALANCO_GRAUS = 5;                   // peca parada balanca entre -N e +N graus (0 = parada)
const BALANCO_SEG = 2.6;                   // segundos de um vai e vem
const BALANCO_VARIA = 0.2;                 // cada peca sorteia ate 20% mais lenta ou mais rapida
const SOMBRA_PARADA = 0.16;                // opacidade da sombra com a peca parada (20% mais transparente que os 0.2 anteriores)
const SOMBRA_PEGA = 0.4;                   // opacidade da sombra com a peca na mao
const ZOOM_GRUPO = 1.1;                    // destaque ao completar TODAS as pecas
const ZOOM_PAUSA = 0.1;                    // segundos que o zoom fica no maximo antes de reduzir (0 = reduz na hora)
const DESTAQUE_PARTICULAS = { n: 40, tam: [14, 30] };   // explosao no centro do grupo quando o zoom volta ao normal
const ZOOM_VOLTA = 0.3;                    // duracao da reducao (com movimento)
const ETAPA_ATRASO = 0.35;                 // segundos entre encaixar a ultima peca de uma etapa e as novas pecas comecarem a aparecer (era 0.7)
const ETAPA_ENTRADA = 0.2;                 // duracao da animacao de entrada das pecas da nova etapa (era 0.35)
const ANIM_ATIVAR = 'nunca';               // quando ativar as animacoes de animacoes/: 'peca' = a cada peca que encaixa, 'completo' = ao completar todas (junto com a explosao do destaque), 'nunca'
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

// nome da peca drag: numero no fim, com _LETRA opcional (layer3, layer3_A). Devolve { n, letra } ou null
const nomeDrag = nome => { const m = String(nome).match(/(\d+)(?:_([A-Za-z]+))?\s*$/); return m ? { n: +m[1], letra: m[2] ? m[2].toUpperCase() : null } : null; };
// Map numero -> sprite, aceitando o sufixo _LETRA; letras recebe numero -> letra
const porNumeroLetra = (core, g, letras) => {
  const m = new Map();
  for (const s of core.folhas(g)) { const d = nomeDrag(s.name); if (!d) continue; m.set(d.n, s); if (letras && d.letra) letras.set(d.n, d.letra); }
  return m;
};

class Encaixe {
  // opcoes: fase = nome da fase (grava o progresso), aoVoltar = o que fazer ao tocar no btnVolta
  constructor(core, aoConcluir, { fase = null, aoVoltar = null } = {}) {
    this.core = core; this.aoConcluir = aoConcluir; this.fase = fase; this.aoVoltar = aoVoltar; this.seg = null; this.travado = false; this.zoom = null;
    const g = n => core.grupo(n);
    const gAlvo = g('desenhoPreview_alvo');
    this.dragFinal = !!g('drag_final');
    this.numsAlvoZ = new Set(gAlvo ? [...core.porNumero(gAlvo).keys()] : []);   // numeros que tem sprite em desenhoPreview_alvo (z da peca encaixada)
    this.modoFinal = this.dragFinal || !!gAlvo;        // a peca fica no target (sem desenhoMostrar)
    const letraDe = new Map();   // numero da peca -> letra do grupo (so as que tem _LETRA)
    const drag = porNumeroLetra(core, g(this.dragFinal ? 'drag_final' : 'drag'), letraDe), sombra = porNumeroLetra(core, g('dragSombra')),
          alvo = core.porNumero(g('target')), desenho = this.modoFinal ? new Map() : core.porNumero(g('desenhoMostrar'));
    const sombrasLista = core.folhas(g('dragSombra'));
    // 1 sombra para varias pecas = a mesma sombra serve para todas
    const sombraUnica = sombrasLista.length === 1 && drag.size > 1 ? sombrasLista[0] : null;
    const origem = [...core.porNumero(g('origem'))].sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const grupos = new Map();   // letra -> numeros das pecas do grupo
    for (const [n, l] of letraDe) { if (!grupos.has(l)) grupos.set(l, []); grupos.get(l).push(n); }
    // targets onde a peca pode encaixar: o proprio numero ou, se tem letra, o de todas as pecas da mesma letra
    const alvosDe = n => (letraDe.has(n) ? grupos.get(letraDe.get(n)) : [n]).filter(x => alvo.has(x)).map(x => ({ n: x, s: alvo.get(x) }));
    const nums = embaralhar([...drag.keys()]);        // mistura quais pecas caem em cada etapa e slot
    const k = origem.length || nums.length;           // pecas por etapa
    this.etapas = Math.ceil(nums.length / k);
    this.pecas = nums.map((n, i) => {
      const s = drag.get(n), o = origem[i % k] || s, sb = sombraUnica || sombra.get(n);
      const rs = Math.min(1, o.width / s.width, o.height / s.height);   // repouso: tamanho da origem; so diminui (peca menor que a origem fica no tamanho real)
      let sd = null;
      if (sb) {
        const dx = sb.center_x - s.center_x, dy = sb.center_y - s.center_y;
        sd = sombraUnica || (Math.abs(dx) < 4 && Math.abs(dy) < 4) ? SOMBRA_DESLOC : { x: dx, y: dy };
      }
      return { n, s, sombra: sb, sd, alvos: alvosDe(n), alvo: null, alvoN: null,
               etapa: Math.floor(i / k), rx: o.center_x, ry: o.center_y, rs,
               cx: o.center_x, cy: o.center_y, escala: rs, alpha: 0, pop: 1,
               rot: 0, sombraA: SOMBRA_PARADA,
               seg: BALANCO_SEG * (1 + (Math.random() * 2 - 1) * BALANCO_VARIA), tBal: 0,
               estado: 'espera' };
    });
    for (const p of this.pecas) { p.tBal = Math.random() * p.seg; this.balancar(p, 0); }   // cada peca comeca num ponto do balanco
    this.mapa = new Map(this.pecas.map(p => [p.n, p]));
    this.ocupados = new Map();   // numero do target -> peca que encaixou (ou esta encaixando) nele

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
          if (nome === 'drag_final') { if (this.dragFinal) this.camadas.push({ tipo: 'dragfinal', sprites: core.folhas(no), no }); }
          else if (nome === 'desenhopreview_alvo') this.camadas.push({ tipo: 'previewalvo', sprites: core.folhas(no), no });
          else if (['cenario', 'target', 'desenhomostrar', 'desenhopreview'].includes(nome)) { if (!(this.modoFinal && nome === 'desenhomostrar')) this.camadas.push({ tipo: nome, sprites: core.folhas(no), no }); }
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

  ocup(n) { const p = this.ocupados.get(n); return p?.estado === 'encaixada' ? p : null; }   // peca ja encaixada no target numero n

  ativarAnimacoes() { this.core.animacoes?.ativar(); this.core.ativarCenario(); }   // pivotAnim (animacoes/) + coringas sem Loop do cenario

  dentroBtn(x, y) {
    const b = this.btn;
    return !!b && x >= b.x0 - BTN_PAD && x <= b.x1 + BTN_PAD && y >= b.y0 - BTN_PAD && y <= b.y1 + BTN_PAD;
  }
  voltar() {   // para voz e musica e entrega o resto ao jogo.html (que sabe qual menu chamou)
    if (!this.aoVoltar) return;
    this.travado = this.saiu = true; this.core.sairDaTela(); this.aoVoltar();
  }

  balancar(p, dt) {
    p.tBal += dt;
    p.rot = Math.sin(p.tBal / p.seg * Math.PI * 2) * BALANCO_GRAUS * Math.PI / 180;
  }

  proximaEtapa() {
    this.etapa++;
    if (this.etapa >= this.etapas) { this.aoConcluir?.(); return; }   // a festa ja foi feita pelos parabens
    this.pecas.filter(p => p.etapa === this.etapa).forEach(p => {
      p.estado = 'ativa'; p.escala = p.rs * 0.4; p.alpha = 0;
      this.core.tween(p, { escala: p.rs, alpha: 1 }, ETAPA_ENTRADA, 'outBack');
    });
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
      this.seg = { p, u, v }; p.estado = 'arrastando';
      this.pecas.splice(this.pecas.indexOf(p), 1); this.pecas.push(p);   // fica por cima
      this.core.tween(p, { escala: 1, rot: 0 }, 0.12);                  // tamanho real e reta ao tocar
      this.core.tween(p, { sombraA: SOMBRA_PEGA }, 0.12);              // sombra escurece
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
    const { p } = this.seg; this.seg = null;
    const c = this.core;
    let t = null, dmin = Infinity;   // target livre mais perto entre os que a peca aceita
    for (const a of p.alvos) {
      if (this.ocupados.has(a.n)) continue;
      const d = Math.hypot(p.cx - a.s.center_x, p.cy - a.s.center_y);
      if (d <= TOL_ENCAIXE && d < dmin) { dmin = d; t = a.s; p.alvoN = a.n; }
    }
    if (t) {
      p.alvo = t; this.ocupados.set(p.alvoN, p);   // reserva ja ao soltar
      p.estado = 'encaixando';
      c.som('pecaMatch');                                         // toca na hora de soltar, sem esperar o deslize
      c.tween(p, { cx: t.center_x, cy: t.center_y, escala: 1, rot: 0 }, 0.14, 'outQuad', () => this.encaixou(p));
    } else {
      p.estado = 'voltando';
      if (Math.hypot(p.cx - p.rx, p.cy - p.ry) > VOLTA_PERTO) c.som('pecaVolta');   // perto da origem: silencio
      c.tween(p, { sombraA: SOMBRA_PARADA }, 0.25);
      c.tween(p, { cx: p.rx, cy: p.ry, escala: p.rs, rot: 0 }, 0.25, 'outQuad', () => { p.tBal = 0; p.estado = 'ativa'; });   // o balanco recomeca do zero, sem pulo
    }
  }

  encaixou(p) {
    if (ANIM_ATIVAR === 'peca') this.ativarAnimacoes();           // match: animacoes e coringas do cenario tocam
    p.estado = 'encaixada'; p.pop = 0.6;
    this.core.tween(p, { pop: 1 }, 0.35, 'outBack');
    this.core.burst(p.alvo.center_x, p.alvo.center_y);
    if (this.pecas.filter(q => q.etapa === this.etapa).every(q => q.estado === 'encaixada')) {
      if (this.etapa + 1 >= this.etapas) {             // todas as pecas de todas as etapas
        this.travado = true;   // a festa final toma a tela
        if (this.fase && typeof Progresso !== 'undefined') Progresso.concluir(this.fase);   // salva no disco: fase concluida
        setTimeout(() => this.destacar(), 450);        // espera o "pop" da ultima peca assentar
      } else setTimeout(() => this.proximaEtapa(), ETAPA_ATRASO * 1000);
    }
  }

  // match completo (todas as pecasDrag): zoom leve em todas juntas, como um grupo, e volta ao normal
  destacar() {
    const ps = this.pecas.filter(q => q.alvo);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of ps) {
      const a = q.alvo;
      x0 = Math.min(x0, a.center_x - a.width / 2); x1 = Math.max(x1, a.center_x + a.width / 2);
      y0 = Math.min(y0, a.center_y - a.height / 2); y1 = Math.max(y1, a.center_y + a.height / 2);
    }
    const c = this.core;
    // aumenta "seco" (sem movimento, pula direto para o zoom) e depois reduz com movimento
    const z = this.zoom = { gx: (x0 + x1) / 2, gy: (y0 + y1) / 2, k: ZOOM_GRUPO };
    setTimeout(() =>
      c.tween(z, { k: 1 }, ZOOM_VOLTA, 'outQuad', () => {
        this.zoom = null; c.som('destaqueDesenho');                         // som ao voltar ao normal
        c.burst(z.gx, z.gy, DESTAQUE_PARTICULAS);                          // particulas bem no centro do grupo de desenhos
        if (ANIM_ATIVAR === 'completo') this.ativarAnimacoes();
        c.tocarVoz();                                                      // voz da fase (audioVoz/vozes.txt); a musica abaixa enquanto fala
        this.finalizar();
      }),
      ZOOM_PAUSA * 1000);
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
    for (const p of this.pecas) if (p.estado === 'ativa') this.balancar(p, dt);
    if (this.voltaDestaque && this.btn) {
      this.tempoDestaque += dt;
      if (this.tempoDestaque >= this.proximaParticula) {
        this.core.burst(this.btn.cx, this.btn.cy, PARTICULAS);
        this.proximaParticula = this.tempoDestaque + PARTICULAS_SEG;
      }
    }
  }

  desenharFixa(p) {   // peca encaixada que permanece no target (modo drag_final / desenhoPreview_alvo), com o zoom em grupo do final
    const z = this.zoom;
    this.core.desenhar(p.s, z ? { cx: z.gx + (p.cx - z.gx) * z.k, cy: z.gy + (p.cy - z.gy) * z.k, escala: p.pop * z.k }
                             : { cx: p.cx, cy: p.cy, escala: p.pop });
  }

  desenhar() {
    const c = this.core, z = this.zoom;
    if (this.btn) c.ancorar(this.btn);                 // btnVolta colado na borda da tela
    for (const cam of this.camadas) {
      if (cam.tipo === 'cenario') { c.desenharCenario(cam.no); continue; }
      if (cam.tipo === 'desenhopreview') {   // visivel desde o inicio; some quando a peca de mesmo numero encaixa
        for (const s of cam.sprites) if (!this.ocup(numeroDe(s.name))) c.desenhar(s);
        continue;
      }
      if (cam.tipo === 'dragfinal') {   // peca encaixada fica no target, no z do grupo drag_final
        for (const s of cam.sprites) {
          const d = nomeDrag(s.name), p = d && this.mapa.get(d.n);
          if (p?.estado === 'encaixada' && !this.numsAlvoZ.has(p.alvoN)) this.desenharFixa(p);
        }
        continue;
      }
      if (cam.tipo === 'previewalvo') {     // sprite visivel ate o match; depois a peca ocupa o z dele
        for (const s of cam.sprites) {
          const p = this.ocup(numeroDe(s.name));   // peca que ocupa o target de mesmo numero do sprite
          if (p) this.desenharFixa(p); else c.desenhar(s);
        }
        continue;
      }
      for (const s of cam.sprites) {
        if (cam.tipo !== 'desenhomostrar') continue;
        const p = this.ocup(numeroDe(s.name));   // revela quando o target desse numero foi ocupado (por qualquer peca do grupo)
        if (p) {
          const gz = z;                                       // zoom em grupo ao redor do centro de todas as pecas
          c.desenhar(s, gz
            ? { cx: gz.gx + (s.center_x - gz.gx) * gz.k, cy: gz.gy + (s.center_y - gz.gy) * gz.k, escala: p.pop * gz.k }
            : { escala: p.pop });
        }
      }
    }
    if (this.olhosOn) this.olhos.desenhar();
    const sombra = p => {
      if (!p.sombra) return;
      const k = p.escala;
      c.desenhar(p.sombra, { cx: p.cx + p.sd.x, cy: p.cy + p.sd.y, escala: k, rot: p.rot, alpha: p.alpha * p.sombraA });
    };
    for (const p of this.pecas) if (p.estado === 'ativa' || p.estado === 'voltando') sombra(p);   // sombras paradas: por baixo de todas as pecas
    for (const p of this.pecas) {                     // pecas sempre por cima
      if (p.estado === 'encaixada' && this.modoFinal && !this.dragFinal && !this.numsAlvoZ.has(p.alvoN)) this.desenharFixa(p);   // sem z proprio: fica por cima
      if (p.estado === 'espera' || p.estado === 'encaixada') continue;
      if (p.estado === 'arrastando') sombra(p);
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
Encaixe.audios = ['pecaMatch', 'pecaToque', 'pecaVolta', 'destaqueDesenho'];

window.Encaixe = Encaixe;
})();
