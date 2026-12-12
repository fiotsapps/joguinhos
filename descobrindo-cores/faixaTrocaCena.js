/* faixaTrocaCena.js - transicao entre cenas: as faixas fecham sobre a cena atual e abrem na seguinte.
   Pasta faixaTrocaCena/ (saida do psb_para_json). PSB: area (camada), faixaCima, faixaBaixa (camada ou grupo)
   e o grupo destaques: cada filho direto e um destaque (camada ou subgrupo).
   Desenhada na mesma proporcao das cenas (pela camada area). A posicao das faixas no PSB = posicao FECHADA. O destaque anda junto com a faixaCima; a cada troca sorteia
   um (o mesmo fecha e abre), usando todos antes de repetir. O empilhamento e o do PSB. */
(() => {
VERSOES.faixaTrocaCena = '1.4';

const FECHA_SEG = 0.45;    // tempo para fechar
const PAUSA_SEG = 0.7;     // tempo minimo fechado (se a proxima cena demorar, espera ela)
const ABRE_SEG = 0.45;     // tempo para abrir

class FaixaTrocaCena {
  constructor() { this.pronta = false; this.p = 0; this.destaque = null; }   // p: 0 = aberta, 1 = fechada

  async carregar(pasta = 'faixaTrocaCena') {
    const bust = '?v=' + Date.now();
    const r = await fetch(`${pasta}/layout.json${bust}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${pasta}/layout.json nao encontrado (${r.status})`);
    const d = await r.json();
    this.imgs = {};
    await Promise.all(d.sprites.map(s => new Promise(ok => {
      const im = new Image(); im.onload = im.onerror = ok; im.src = `${pasta}/${s.file}${bust}`; this.imgs[s.id] = im;
    })));
    const folhas = n => n.children ? n.children.flatMap(folhas) : [n];

    // lista na ordem do PSB (fundo -> topo): { s = sprite, lado = 'cima' | 'baixo', destaque = filho de destaques }
    this.itens = []; const destaques = [];
    const andar = lista => {
      for (const n of lista) {
        const k = chave(n.name).trim();
        if (k === 'area') continue;
        if (k.startsWith('faixacima')) for (const s of folhas(n)) this.itens.push({ s, lado: 'cima' });
        else if (k.startsWith('faixabaix')) for (const s of folhas(n)) this.itens.push({ s, lado: 'baixo' });
        else if (k === 'destaques' && n.children) for (const f of n.children) {
          destaques.push(f); for (const s of folhas(f)) this.itens.push({ s, lado: 'cima', destaque: f });
        } else if (n.children) andar(n.children);
      }
    };
    andar(d.layers);
    if (!this.itens.some(i => !i.destaque && i.lado === 'cima') || !this.itens.some(i => i.lado === 'baixo'))
      throw new Error('faltam as camadas faixaCima e faixaBaixa no layout.json');
    this.sacola = new Sacola(destaques);
    this.area = d.safe_area || { width: d.canvas.width, height: d.canvas.height, center_x: d.canvas.width / 2, center_y: d.canvas.height / 2 };

    const cv = this.cv = document.createElement('canvas');   // por cima de todas as cenas
    cv.style.cssText = 'position:fixed;left:0;top:0;z-index:10;display:none;touch-action:none';
    document.body.append(cv);
    this.pronta = true;
  }

  desenhar() {
    const cv = this.cv, c = cv.getContext('2d'), a = this.area, dpr = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px';
    }
    const esc = Math.min(w / a.width, h / a.height);   // mesma camera das cenas, sem ampliacao extra
    const ativos = this.itens.filter(i => !i.destaque || i.destaque === this.destaque);
    const cima = ativos.filter(i => i.lado === 'cima').map(i => i.s), baixo = ativos.filter(i => i.lado === 'baixo').map(i => i.s);
    const fora = {   // quanto cada lado anda para sumir da tela (o destaque sai junto)
      cima: a.center_y - h / 2 / esc - Math.max(...cima.map(s => s.center_y + s.height / 2)),
      baixo: a.center_y + h / 2 / esc - Math.min(...baixo.map(s => s.center_y - s.height / 2)),
    };
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(dpr * esc, 0, 0, dpr * esc, dpr * (w / 2 - esc * a.center_x), dpr * (h / 2 - esc * a.center_y));
    for (const { s, lado } of ativos) {
      const im = this.imgs[s.id]; if (!im || !im.naturalWidth) continue;
      c.globalAlpha = s.opacity ?? 1; c.globalCompositeOperation = BLEND[s.blend_mode] || 'source-over';
      c.drawImage(im, s.center_x - s.width / 2, s.center_y - s.height / 2 + fora[lado] * (1 - this.p), s.width, s.height);
    }
  }

  mover(de, ate, seg, curva) {
    return new Promise(ok => {
      let t0 = null;
      const passo = t => {
        t0 ??= t;
        const u = Math.min(1, (t - t0) / (seg * 1000));
        this.p = de + (ate - de) * curva(u); this.desenhar();
        if (u < 1) requestAnimationFrame(passo); else ok();
      };
      requestAnimationFrame(passo);
    });
  }

  async fechar() {   // enquanto a faixa esta na tela ela tambem bloqueia os toques
    this.destaque = this.sacola.proxima();
    this.p = 0; this.cv.style.display = 'block'; this.desenhar();
    await this.mover(0, 1, FECHA_SEG, u => u * u * (3 - 2 * u));
    await new Promise(ok => setTimeout(ok, PAUSA_SEG * 1000));
  }
  async abrir() {
    await this.mover(1, 0, ABRE_SEG, u => u * u * (3 - 2 * u));
    this.cv.style.display = 'none';
  }
}

window.FaixaTrocaCena = FaixaTrocaCena;
})();
