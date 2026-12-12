/* animacoes.js - animacoes sorteadas por grupo (jogos, home, menus...), ativadas por evento.
   No PSB do jogo/menu: uma camada chamada  pivotAnim_grp0  marca o ponto onde entra uma animacao sorteada da pasta  animacoes/grupo0/ .
   A animacao e sempre desenhada POR CIMA de tudo na cena (no fim do Core.render, so o congratulations fica acima), nao importa onde o pivot esta no PSB.  (grp1 -> grupo1, e assim por diante;
   texto depois do numero, como pivotAnim_grp0_b, e ignorado: serve para ter varios pivots do mesmo grupo.)

   animacoes/grupo0/index.json            ["borboleta", "passaro"]   <- gerado por gerar_indices.py
   animacoes/grupo0/borboleta/            saida do psb_para_json (layout.json + sprites/)

   animacoes/grupo0/audio.mp3             opcional: toca quando uma animacao do grupo e ativada (aceita ogg, wav, m4a, aac)

   Dentro do PSB de cada animacao valem os coringas de nome (lista completa no topo do core.js):
     grupo nome_anim_seq / nome_anim_seqLoop     sequencia de quadros: uma vez / em loop
     camada nome_anim_rot360, rot360Loop, rot45, rot45Loop, mov, movLoop, movMar
     camada pivot (pequena) -> o ponto dela cai exatamente em cima do pivotAnim da cena (sem ela: centro da animacao)
   Posicao e tamanho vem do PSB: cada sprite (cada quadro, inclusive) e desenhado onde estava no PSB,
   mesmo que o PNG seja so um recorte menor que o canvas. Camadas escondidas no PSB nao aparecem
   (quadros dentro de _anim_seq/_anim_seqLoop sao sempre usados).

   Ativacao (quem usa a animacao decide):
     core.animacoes.ativar()          todas        |  .ativar('grp0')  so o grupo 0  |  .ativar(spritePivot)  uma so
     core.animacoes.parar(...)        para os loops e volta ao 1o quadro
     core.animacoes.toque(x, y)       para a home: ativa a animacao tocada e devolve true se tocou em alguma
   Os Loop e o movMar rodam sozinhos; os sem Loop ficam parados ate o toque/clique. Os sem Loop so ativam de novo depois que o ciclo termina. */
VERSOES.animacoes = '3.7';

const ANIM_LOOP_SEMPRE = true;    // true: os loops (seqLoop, rot360Loop, movLoop, movMar...) rodam desde o inicio, sem precisar ativar
const ANIM_TOQUE_PAD = 20;        // folga (px) ao redor dos sprites para acertar o toque

class Animacoes {
  constructor(core) { this.core = core; this.inst = new Map(); this.sacos = {}; this.info = []; this.audios = {}; this.tocando = {}; }

  ehPivot(s) { return ehPivotAnim(s); }

  async carregar(pasta) {
    const pivots = this.core.folhas({ children: this.core.data.layers }).filter(ehPivotAnim);
    for (const p of pivots) {
      const grupo = grupoDoPivotAnim(p);
      if (!this.sacos[grupo]) {
        this.sacos[grupo] = await this.sacola(pasta, grupo);
        await this.carregarAudio(pasta, grupo);
      }
      const sac = this.sacos[grupo];
      let ok = false;
      for (let i = 0; i < sac.lista.length && !ok; i++) {   // se a sorteada falhar, tenta a proxima
        const nome = sac.proxima();
        try {
          const a = await this.carregarUma(`${pasta}/${grupo}/${nome}`);
          a.p = p; a.grupo = grupo; a.dx = p.center_x - a.anc.x; a.dy = p.center_y - a.anc.y;
          this.inst.set(p.id, a); ok = true;
          this.info.push(`${grupo}=${nome}` + (a.semPivot ? ' (SEM camada pivot: usando o centro)' : ''));
        }
        catch (e) { this.info.push(`FALHOU ${grupo}/${nome}: ${e.message || e}`); console.warn('animacao nao carregou:', grupo, nome, e); }
      }
      if (!sac.lista.length) this.info.push(`${grupo}: sem animacoes (${pasta}/${grupo}/index.json)`);
    }
  }

  async sacola(pasta, grupo) {
    try {
      const r = await fetch(`${pasta}/${grupo}/index.json?v=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      return new Sacola(Array.isArray(j) ? j : (j.animacoes || []));
    } catch (e) { return new Sacola([]); }
  }

  async carregarAudio(pasta, grupo) {   // sem arquivo = grupo sem som
    try {
      const url = await this.core.congrats.resolverMusica(`${pasta}/${grupo}`, 'audio.mp3');
      if (!url || !this.core.garantirAC()) return;
      const r = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
      this.audios[grupo] = await this.core.ac.decodeAudioData(await r.arrayBuffer());
      this.info.push(`${grupo} com audio`);
    } catch (e) { this.info.push(`FALHOU audio de ${grupo}: ${e.message || e}`); console.warn('audio da animacao nao carregou:', grupo, e); }
  }

  tocarAudios(anims) {   // uma vez por grupo, mesmo com varios pivots; ativar de novo recomeca o som
    for (const g of new Set(anims.map(a => a.grupo))) {
      const buf = this.audios[g], ac = this.core.ac; if (!buf) continue;
      this.pararAudio(g);
      if (ac.state !== 'running') ac.resume();
      const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); src.start(0);
      this.tocando[g] = src;
    }
  }
  pararAudio(g) { try { this.tocando[g]?.stop(); } catch (e) {} delete this.tocando[g]; }
  pararAudios() { Object.keys(this.tocando).forEach(g => this.pararAudio(g)); }

  async carregarUma(pasta) {
    const bust = '?v=' + Date.now();   // dev: nunca usar layout/sprites antigos do cache
    const r = await fetch(`${pasta}/layout.json${bust}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${pasta}/layout.json nao encontrado (${r.status})`);
    const d = await r.json(), imgs = {};
    await Promise.all(d.sprites.map(s => new Promise(ok => {
      const im = new Image(); im.onload = im.onerror = ok; im.src = `${pasta}/${s.file}${bust}`; imgs[s.id] = im;
    })));
    const folhas = this.core.folhas({ children: d.layers });
    const ancora = folhas.find(s => chave(s.name) === 'pivot');
    const vis = folhas.filter(s => chave(s.name) !== 'pivot' && chave(s.name) !== 'area');
    if (!vis.length) throw new Error('animacao sem sprites');
    const x0 = Math.min(...vis.map(s => s.center_x - s.width / 2)), x1 = Math.max(...vis.map(s => s.center_x + s.width / 2));
    const y0 = Math.min(...vis.map(s => s.center_y - s.height / 2)), y1 = Math.max(...vis.map(s => s.center_y + s.height / 2));
    return { d, imgs, ativa: false, t0: 0, loopSempre: ANIM_LOOP_SEMPRE, loopGlobal: ANIM_LOOP_SEMPRE, semPivot: !ancora,
             anc: ancora ? { x: ancora.center_x, y: ancora.center_y } : { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } };
  }

  // ---------------------------------------------------------------- ativacao
  alvo(quem) {   // quem: undefined = todas | 'grp0' / 'grupo0' / 0 = um grupo | sprite pivotAnim = uma animacao
    const todas = [...this.inst.values()];
    if (quem === undefined || quem === null) return todas;
    if (typeof quem === 'object') return todas.filter(a => a.p === quem || a.p.id === quem.id);
    const g = /^\d+$/.test(String(quem)) ? `grupo${quem}` : String(quem).replace(/^grp/i, 'grupo');
    return todas.filter(a => a.grupo === g);
  }
  ativar(quem) { this.ligar(this.alvo(quem)); }
  ligar(anims) { for (const a of anims) { a.ativa = true; a.t0 = this.core.tempo; } this.tocarAudios(anims); }
  parar(quem) { for (const a of this.alvo(quem)) { a.ativa = false; this.pararAudio(a.grupo); } }

  toque(x, y) {   // home: ativa a(s) animacao(oes) tocada(s); devolve true se acertou alguma
    const tocadas = [];
    for (const a of this.inst.values()) {
      const dentro = this.areas(a).some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
      if (dentro) tocadas.push(a);
    }
    this.ligar(tocadas.filter(a => !a.ativa || this.core.tempo - a.t0 >= this.duracao(a)));   // ciclo em andamento: ignora
    return tocadas.length > 0;
  }

  areas(a) {   // retangulos de toque de uma animacao, onde ela esta agora
    const out = [];
    this.percorrer(a, (s, pose) => {
      for (const px of pose.dxs)
        out.push({ x: s.center_x + a.dx + px - s.width / 2 - ANIM_TOQUE_PAD, y: s.center_y + a.dy - s.height / 2 - ANIM_TOQUE_PAD,
                   w: s.width + 2 * ANIM_TOQUE_PAD, h: s.height + 2 * ANIM_TOQUE_PAD });
    });
    return out;
  }
  colisores() { return [...this.inst.values()].flatMap(a => this.areas(a)); }

  duracao(a) {   // ciclo mais longo entre as partes sem Loop; so com Loop = espera o audio acabar
    const maior = lista => Math.max(0, ...lista.map(n => Math.max(this.core.duracaoAnim(n, false), n.children ? maior(n.children) : 0)));
    return maior(a.d.layers) || this.audios[a.grupo]?.duration || 0;
  }

  // ------------------------------------------------------------------ desenho
  percorrer(a, fn) {   // sprites que aparecem agora (coringas aplicados), sem as camadas pivot e area
    this.core.percorrerAnim({ children: a.d.layers }, a, (s, pose) => {
      const k = chave(s.name);
      if (k !== 'pivot' && k !== 'area') fn(s, pose);
    }, { visivel: true, ox: a.dx });
  }

  desenharTodas() {   // chamado pelo Core.render depois de tudo: ordem do PSB entre as animacoes, todas acima da cena
    for (const a of this.inst.values()) this.desenhar(a.p);
  }

  desenhar(p) {   // uma animacao (quem chama e o desenharTodas)
    const a = this.inst.get(p.id); if (!a) return;
    this.percorrer(a, (s, pose) => this.sprite(a, s, pose));
  }

  sprite(a, s, pose) {
    const im = a.imgs[s.id]; if (!im || !im.naturalWidth) return;
    const c = this.core.ctx;
    for (const px of pose.dxs) {
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, s.opacity ?? 1));
      c.globalCompositeOperation = BLEND[s.blend_mode] || 'source-over';
      c.translate(s.center_x + a.dx + px, s.center_y + a.dy + pose.dy); if (pose.rot) c.rotate(pose.rot);
      c.scale(pose.sx, pose.sy);
      c.drawImage(im, -s.width / 2, -s.height / 2, s.width, s.height);
      c.restore();
    }
  }
}
