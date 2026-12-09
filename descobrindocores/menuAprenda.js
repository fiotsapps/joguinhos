/* menuAprenda.js - menu "aprenda". Reaproveita o menuPrincipal (botoes, fases, estrela, cenario).
   PSB: area (camada)
        ui (grupo): btnVolta volta para o menuPrincipal
        btnPlay (camada ou grupo): pulsa; vai para a cena aprendaHistoria
        fases (grupo): uma camada por fase; transparentes e travadas ate a historia ser vista
        aviso (grupo): aparece ao tocar numa fase travada. Dentro: box (e o que mais quiser) e olho
              (sprites de olho FECHADO, piscam; subgrupo = olhos que piscam juntos)
        estrela (camada): como no menuPrincipal
        cenario (grupo): sprites estaticas e com coringas; pivotAnim_grpN opcional
   Voz do aviso: menuAprenda/aviso.mp3 (ou ogg, wav, m4a, aac). Enquanto ela fala o aviso nao fecha; ao terminar, some.
   Com o aviso aberto so btnPlay e btnVolta respondem (a voz para e a cena troca).
   A cena da historia deve chamar  Progresso.verHistoria('aprendaHistoria')  quando a crianca terminar de ver.
   Sons: audioFX/pecaToque.wav e pecaMatch.wav */
(() => {
VERSOES.menuAprenda = '1.5';

const CENA_VOLTA = 'menuPrincipal.html';
const CENA_HISTORIA = 'aprendaHistoria.html';
const HISTORIA = 'aprendaHistoria';   // nome gravado no progresso
const ALPHA_TRAVADA = 0.45;           // transparencia das fases travadas
const AVISO_SEG = 3;                  // SEM voz: o aviso some sozinho depois disso (ou com um toque)
const AVISO_FOLGA = 0.3;              // COM voz: segundos que o aviso ainda fica depois que ela termina
const DESBLOQUEIO_ESPERA = 0.6;       // segundos depois de entrar no menu
const DESBLOQUEIO_FADE = 0.5;         // fases ficando opacas
const EXPLOSOES = [[0.25, 0.4], [0.5, 0.25], [0.75, 0.4]];   // posicao das particulas (fracao da area: x, y)
const EXPLOSAO_INTERVALO = 0.2;
// comemoracao das fases destravadas (uma depois da outra): pulam, crescem e balancam
const PULO_SEG = 1.4;                 // duracao em cada fase
const PULO_INTERVALO = 0.18;          // atraso entre uma fase e a proxima
const PULO_ALTURA = 40;               // px da cena
const PULO_ZOOM = 0.18;               // cresce ate 18%
const PULO_GRAUS = 8;                 // balanco para cada lado

class MenuAprenda extends window.MenuPrincipal {
  static async carregarVoz(core) {   // chamado pelo index.html antes de criar a cena
    core.vozInfo = 'aviso sem voz (menuAprenda/aviso.mp3)';
    try {
      const url = core.garantirAC() && await core.congrats.resolverMusica('menuAprenda', 'aviso.mp3');
      if (!url) return;
      const r = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
      core.voz = await core.ac.decodeAudioData(await r.arrayBuffer());
      core.vozInfo = url;
    } catch (e) { core.vozInfo = `FALHOU voz do aviso: ${e.message || e}`; console.warn('voz do aviso nao carregou:', e); }
  }

  constructor(core) {
    super(core, { voltar: 'menuAprenda.html' });
    const achar = (lista, k) => { for (const n of lista) {
      if (chave(n.name).trim() === k) return n;
      if (n.children) { const r = achar(n.children, k); if (r) return r; } } return null; };
    const botao = (no, extra) => {
      if (!no) return;
      const sprites = no.children ? core.folhas(no) : [no];
      if (!sprites.length) return;
      const xs = sprites.flatMap(s => [s.center_x - s.width / 2, s.center_x + s.width / 2]);
      const ys = sprites.flatMap(s => [s.center_y - s.height / 2, s.center_y + s.height / 2]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      this.botoes.set(no, { no, sprites, x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2,
        k: 1, press: false, dentro: false, pad: 30, pulsa: false, ...extra });
    };
    const ui = achar(core.data.layers, 'ui');
    const sair = url => () => {                  // funcionam mesmo com o aviso aberto: param a voz
      this.core.pararVoz();
      if (!url) this.aviso.aberto = false;       // destino ainda nao criado: so fecha o aviso
      this.irPara(url);
    };
    botao(ui && achar(ui.children, 'btnvolta'), { sempre: true, ancora: true, acao: sair(CENA_VOLTA) });
    botao(achar(core.data.layers, 'btnplay'), { sempre: true, pulsa: true, acao: sair(CENA_HISTORIA) });

    // aviso: o olho pisca; o resto e a caixa
    const aviso = this.noAviso = achar(core.data.layers, 'aviso');
    this.aviso = { aberto: false, k: 1, resta: 0 };
    const olho = aviso && (achar(aviso.children, 'olho') || achar(aviso.children, 'olhos'));
    this.piscar = new Piscar(core, olho);
    const doOlho = new Set(!olho ? [] : olho.children ? core.folhas(olho) : [olho]);
    this.caixa = aviso ? core.folhas(aviso).filter(s => !doOlho.has(s)) : [];
    if (this.caixa.length) {
      const media = f => this.caixa.reduce((t, s) => t + f(s), 0) / this.caixa.length;
      this.aviso.cx = media(s => s.center_x); this.aviso.cy = media(s => s.center_y);
    }
    for (const no of [...this.botoes.keys(), aviso]) if (no) this.especiais.add(no);

    // travas: festa = historia ja vista, mas as particulas do desbloqueio ainda nao
    const vista = Progresso.historiaVista(HISTORIA);
    this.festa = vista && !Progresso.desbloqueioVisto(HISTORIA) ? { t: 0, n: 0 } : null;
    this.pulo = null;   // segundos desde o inicio da comemoracao
    this.travadas = !vista;
    for (const f of this.fases) {
      f.alpha = !vista || this.festa ? ALPHA_TRAVADA : 1;
      const abrir = f.acao;
      f.acao = () => this.travadas ? this.abrirAviso() : abrir();
    }
  }

  abrirAviso() {
    if (!this.caixa.length) return;
    const voz = this.core.voz;
    this.aviso.aberto = true; this.aviso.resta = voz ? voz.duration + AVISO_FOLGA : AVISO_SEG; this.aviso.k = 0.5;
    this.core.tocarVoz();
    this.core.tween(this.aviso, { k: 1 }, 0.35, 'outBack');
  }

  // com o aviso aberto, so os botoes "sempre" (btnPlay e btnVolta) respondem
  botoesAtivos() { return [...this.botoes.values()].filter(q => !this.aviso.aberto || q.sempre); }

  colisores() {
    const ativos = new Set(this.botoesAtivos());
    return super.colisores().filter((_, i) => ativos.has([...this.botoes.values()][i]));
  }

  aoPressionar(x, y) {
    if (this.aviso.aberto && !this.botoesAtivos().some(q => this.dentro(q, x, y))) {
      if (!this.core.voz) this.aviso.aberto = false;   // com voz: toque fora dos botoes e ignorado
      return;
    }
    if (this.travado || this.ativo) return;
    if (!this.aviso.aberto) { super.aoPressionar(x, y); return; }
    const b = this.botoesAtivos().reverse().find(q => this.dentro(q, x, y));
    this.ativo = b; b.press = b.dentro = true;
    this.core.tween(b, { k: 0.9 }, 0.08); this.core.som('pecaToque');
  }

  atualizar(dt) {
    super.atualizar(dt);
    if (this.aviso.aberto) {
      this.piscar.atualizar(dt);
      if ((this.aviso.resta -= dt) <= 0) this.aviso.aberto = false;
    }
    if (this.pulo !== null && (this.pulo += dt) > PULO_SEG + PULO_INTERVALO * this.fases.length) this.pulo = null;
    const f = this.festa, c = this.core;
    if (!f) return;
    f.t += dt;
    if (f.n < EXPLOSOES.length && f.t >= DESBLOQUEIO_ESPERA + f.n * EXPLOSAO_INTERVALO) {
      if (f.n === 0) {                                  // 1a explosao: fases ficam opacas
        Progresso.marcarDesbloqueio(HISTORIA);          // so acontece uma vez
        this.pulo = 0;
        for (const fase of this.fases) c.tween(fase, { alpha: 1 }, DESBLOQUEIO_FADE);
        c.ac?.resume();
        setTimeout(() => { if (c.ac?.state === 'running') c.som('pecaMatch'); }, 50);
      }
      const [fx, fy] = EXPLOSOES[f.n++], a = c.area;
      c.burst(a.x !== undefined ? a.x + a.width * fx : a.width * fx, (a.y ?? 0) + a.height * fy);
    }
    if (f.n >= EXPLOSOES.length) this.festa = null;
  }

  desenharNo(no) {
    if (no === this.noAviso) return;   // o aviso e desenhado por cima de tudo, so quando aberto
    const i = this.pulo === null ? -1 : this.fases.findIndex(f => f.no === no);
    if (i >= 0) { this.desenharPulando(this.fases[i], i); return; }
    super.desenharNo(no);
  }

  desenharPulando(b, i) {
    const u = Math.max(0, Math.min(1, (this.pulo - i * PULO_INTERVALO) / PULO_SEG)), resto = 1 - u;
    const k = b.k * (1 + PULO_ZOOM * Math.sin(Math.PI * u));
    const rot = Math.sin(u * Math.PI * 6) * resto * PULO_GRAUS * Math.PI / 180;
    const dy = -Math.abs(Math.sin(u * Math.PI * 3)) * resto * PULO_ALTURA;
    const cos = Math.cos(rot), sen = Math.sin(rot);
    for (const s of b.sprites) {                      // a fase inteira gira em volta do proprio centro
      const x = (s.center_x - b.cx) * k, y = (s.center_y - b.cy) * k;
      this.core.desenhar(s, { cx: b.cx + x * cos - y * sen, cy: b.cy + x * sen + y * cos + dy, escala: k, rot, alpha: b.alpha });
    }
  }

  desenhar() {
    super.desenhar();
    const av = this.aviso;
    if (!av.aberto) return;
    const ajuste = s => ({ cx: av.cx + (s.center_x - av.cx) * av.k, cy: av.cy + (s.center_y - av.cy) * av.k, escala: av.k });
    for (const s of this.caixa) this.core.desenhar(s, ajuste(s));
    this.piscar.desenhar(ajuste);
  }
}

window.MenuAprenda = MenuAprenda;
})();
