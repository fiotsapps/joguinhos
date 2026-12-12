/* personagem01.js - personagem que cruza a cena da esquerda p/ direita soltando particulas do pivotParticle.
   PSB: camada area + tudo o que compoe o personagem: camadas soltas (ex.: congratulationsPersonagem),
   grupos "<nome>_anim_seq" (sprites do grupo viram uma animacao sequencial que toca UMA vez e segura o ultimo quadro)
   ou "<nome>_anim_seqLoop" (a mesma sequencia, em LOOP)
   e o sprite pivotParticula (nao aparece na cena; e o ponto de onde saem as particulas).
   Se existir um GRUPO chamado congratulationsPersonagem, so o que esta dentro dele e usado;
   senao, vale tudo da cena exceto area e pivotParticle.
   Ordem dos quadros: pelo numero no fim do nome (f0, f1...) se todos tiverem; senao pela ordem de empilhamento
   (camada de baixo = 1o quadro). */
(() => {
  VERSOES.personagem01 = '2.3';
  const VEL = 390;               // velocidade do personagem (px da cena por segundo); era 650, agora 40% mais lento
  const USAR_AREA = false;       // false: entra/sai pelas bordas do canvas (esconde na sangria); true: pelas bordas da area segura
  const PART = {
    taxa: 70,                    // particulas por segundo
    vida: [1.6, 2.8], tam: [18, 40], jit: 14,
    vx: [-40, 40], vy: [-260, -110], acel: -60,   // sobem (y negativo)
    cores: ['#ff5d73', '#ffd43b', '#4dd4ac', '#4dabf7', '#b197fc'],
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const folhas = g => { const o = []; const r = l => l.forEach(n => Array.isArray(n.children) ? r(n.children) : o.push(n)); if (g) r(g.children || []); return o; };
  const ehPivot = n => /pivotparticu?l[ea]/.test(chave(n.name) + '|' + chave(n.path || ''));   // pivotParticula (ou pivotParticle): so marca o ponto, nunca e desenhado
  const ehArea = n => chave(n.name) === 'area';

  const A = {
    duracao: 0,

    async carregar(core, pasta) {
      const bust = '?v=' + Date.now();   // dev: nunca usar layout/sprites antigos do cache do navegador
      const r = await fetch(`${pasta}/layout.json${bust}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`${pasta}/layout.json nao encontrado (${r.status})`);
      const d = this.dados = await r.json();
      this.imgs = {};
      await Promise.all(d.sprites.map(s => new Promise(ok => {
        const im = new Image(); im.onload = im.onerror = ok; im.src = `${pasta}/${s.file}${bust}`; this.imgs[s.id] = im;
      })));
      const achar = (l, k) => { for (const n of l) if (n.type === 'group') {
        if (chave(n.name) === k) return n; const r = achar(n.children, k); if (r) return r; } return null; };
      this.g = achar(d.layers, 'congratulationspersonagem') || { children: d.layers };
      // bound do personagem (sem o pivot e sem a area)
      let x0 = Infinity, x1 = -Infinity;
      const visiveis = folhas(this.g).filter(s => !ehPivot(s) && !ehArea(s));
      for (const s of visiveis) { x0 = Math.min(x0, s.center_x - s.width / 2); x1 = Math.max(x1, s.center_x + s.width / 2); }
      if (!isFinite(x0)) throw new Error('nenhum sprite do personagem no layout.json');
      this.x0 = x0; this.x1 = x1;
      // pivot: procura em todo o layout (mesmo fora do personagem) e aceita varios formatos de posicao
      const todas = folhas({ children: d.layers });
      const p = todas.find(ehPivot);
      const f = Number.isFinite;
      const px = !p ? NaN : f(p.center_x) ? p.center_x : f(p.x) && f(p.width) ? p.x + p.width / 2 : NaN;
      const py = !p ? NaN : f(p.center_y) ? p.center_y : f(p.y) && f(p.height) ? p.y + p.height / 2 : NaN;
      if (f(px) && f(py)) { this.pivot = { x: px, y: py }; this.info = `pivot em (${Math.round(px)}, ${Math.round(py)})`; }
      else {
        this.pivot = { x: x0, y: d.canvas.height / 2 };
        this.info = p ? `PIVOT SEM POSICAO (campos: ${Object.keys(p).join(',')})`
          : `PIVOT NAO ENCONTRADO em ${pasta}/layout.json; sprites vistos: ${todas.map(x => x.name).join(', ')}`;
      }
      const cj = core.data.canvas, ca = d.canvas;   // as posicoes so batem se o canvas da animacao for igual ao do jogo
      if (cj.width !== ca.width || cj.height !== ca.height)
        this.info += ` | CANVAS DIFERENTE: anim ${ca.width}x${ca.height}, jogo ${cj.width}x${cj.height}`;
      console.log('pivotParticula:', p || 'nao encontrado', '->', this.info);
    },

    iniciar(core) {
      this.core = core; this.esc = { ativa: true, t0: core.tempo, loopSempre: true };   // personagem comeca ativo
      if (!this.g) { this.duracao = 0; return; }
      const W = core.data.canvas.width, a = core.area;
      const L = USAR_AREA ? a.x : 0, R = USAR_AREA ? a.x + a.width : W;
      this.dx0 = L - this.x1;            // borda direita do personagem encostada na esquerda da cena
      this.dx1 = R - this.x0;            // sai quando a borda esquerda passa da direita da cena
      this.viagem = (this.dx1 - this.dx0) / VEL;
      this.duracao = this.viagem + PART.vida[1];   // sobra o tempo das ultimas particulas
      this.dx = this.dx0; this.parts = []; this.acc = 0;
    },

    atualizar(dt, t) {
      const p = Math.min(1, t / this.viagem);
      this.dx = this.dx0 + (this.dx1 - this.dx0) * p;
      if (t < this.viagem) {
        this.acc += dt * PART.taxa;
        while (this.acc >= 1) {
          this.acc--;
          const x = this.pivot.x + this.dx - VEL * rnd(0, dt);   // espalha entre os frames
          this.parts.push({ x: x + rnd(-PART.jit, PART.jit), y: this.pivot.y + rnd(-PART.jit, PART.jit),
            vx: rnd(...PART.vx), vy: rnd(...PART.vy), t: 0, vida: rnd(...PART.vida), tam: rnd(...PART.tam),
            cor: PART.cores[Math.floor(Math.random() * PART.cores.length)], rot: rnd(0, 6.28), vr: rnd(-6, 6), quad: Math.random() < 0.35 });
        }
      }
      this.parts = this.parts.filter(q => {
        q.t += dt; q.vy += PART.acel * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
        return q.t < q.vida;
      });
    },

    desenhar(c, t) {
      if (!this.g) return;
      c.save();
      for (const q of this.parts) {          // rastro atras do personagem; encolhe em vez de ficar transparente
        const u = q.t / q.vida, s = q.tam * (1 - u * u);   // encolhe devagar no comeco e some no fim
        c.globalAlpha = 1; c.fillStyle = q.cor;
        if (q.quad) { c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.fillRect(-s / 2, -s / 3, s, s * 0.66); c.restore(); }
        else { c.beginPath(); c.arc(q.x, q.y, s / 2, 0, 7); c.fill(); }
      }
      c.restore();
      if (t < this.viagem)   // personagem: coringas de nome (_anim_seq, _anim_rot45Loop...) valem como em qualquer cena
        this.core.percorrerAnim(this.g, this.esc, (s, pose) => {
          if (!ehArea(s) && !ehPivot(s)) this.sprite(c, s, pose);
        }, { seqVolta: false, ox: this.dx });   // _anim_seq: toca uma vez e segura o ultimo quadro
    },

    sprite(c, s, pose) {
      const im = this.imgs[s.id]; if (!im || !im.naturalWidth) return;
      for (const px of pose.dxs) {
        c.save();
        c.globalAlpha = s.opacity ?? 1;
        c.globalCompositeOperation = BLEND[s.blend_mode] || 'source-over';
        c.translate(s.center_x + this.dx + px, s.center_y); if (pose.rot) c.rotate(pose.rot);
        c.drawImage(im, -s.width / 2, -s.height / 2, s.width, s.height);
        c.restore();
      }
    },
  };
  Congrats.registro['personagem01'] = A;
})();
