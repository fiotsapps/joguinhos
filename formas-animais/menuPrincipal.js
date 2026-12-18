/* menuPrincipal.js - menu principal.
   PSB: area (camada)
        aprendaBtn (camada ou grupo): pulsa como o btnPlay da home; vai para o menuAprenda
                                      (sem a cena menuAprenda no projeto, vai direto para a aprendaHistoria)
        aprendaTexto_anim_seqLoop (grupo): troca de quadros em loop, mais devagar (TEXTO_LENTO)
        aprendaPersonas (grupo): a cada entrada no menu aparece UM dos filhos (camada ou subgrupo)
        ui (grupo): btnHome volta para a home
        fases (grupo): uma camada por fase, com o nome do joguinho; tocar abre a fase
        estrela (camada): carimbo das fases concluidas (nao aparece na posicao do PSB)
        fasesInterrogacao (camada, opcional): "?" carimbado por cima de cada fase ate ela ser concluida;
                                      quando a estrela aparece, o "?" some (nao aparece na posicao do PSB)
        cenario (grupo): sprites estaticas e com coringas; pivotAnim_grpN opcional
   Sem historia (layout.json com semHistoria, escolha "(nenhuma)" no criador): aprendaBtn, aprendaTexto* e aprendaPersonas nao aparecem.
   Precisa de progresso.js. Sons: audioFX/pecaToque.wav e pecaMatch.wav */
(() => {   // escopo proprio: o index.html carrega todas as cenas juntas
VERSOES.menuPrincipal = '1.10';

const CENA_HOME = 'home.html';
const CENA_APRENDA = 'menuAprenda.html';
const CENA_HISTORIA = 'aprendaHistoria.html';   // usada quando o projeto nao tem menuAprenda
// endereco que abre uma fase: jogo.html le a PASTA em ?fase= e o destino do btnVolta em ?voltar=
const URL_FASE = (fase, voltar) => `jogo.html?fase=fases/${encodeURIComponent(fase)}&voltar=${voltar}`;

const BTN_PAD = 30, BTN_PAD_FASE = 0;   // folga de toque (px)
const BTN_PRESS = 0.9, BTN_ESPERA = 250;
const PULSO_ZOOM = 0.06, PULSO_SEG = 2.4;          // mesmos valores do btnPlay da home
const ESTRELA_X = 18, ESTRELA_Y = 18;              // CENTRO da estrela, a partir do canto superior esquerdo da fase
const TEXTO_LENTO = 8;                             // aprendaTexto: quantas vezes mais lento que os outros seq
const ESTRELA_ZOOM = 1.4;                          // 1a vez: aparece 40% maior
const ESTRELA_ESPERA = 0.6;                        // segundos depois de entrar no menu
const ESTRELA_PAUSA = 0.25, ESTRELA_DESCE = 0.35;  // tempo grande / tempo diminuindo
const ESTRELA_INTERVALO = 0.7;                     // entre uma estrela nova e a proxima
const CHAVE_PERSONAS = 'joguinhos.menuPrincipal.personas';
const NOME_INTERROGACAO = 'fasesinterrogacao';     // camada do PSB carimbada em cada fase ainda nao concluida
// partes do menu Aprenda que somem quando o projeto esta sem historia
const nomeAprenda = no => { const k = chave(no.name).trim(); return k === 'aprendabtn' || k === 'aprendapersonas' || k.startsWith('aprendatexto'); };

function limites(sprites) {
  const x0 = Math.min(...sprites.map(s => s.center_x - s.width / 2)), x1 = Math.max(...sprites.map(s => s.center_x + s.width / 2));
  const y0 = Math.min(...sprites.map(s => s.center_y - s.height / 2)), y1 = Math.max(...sprites.map(s => s.center_y + s.height / 2));
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// sorteia um nome diferente a cada entrada: passa por todos antes de repetir (lembra entre as visitas)
function sortearPersona(nomes) {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(CHAVE_PERSONAS)) || {}; } catch (e) {}
  let saco = (d.saco || []).filter(n => nomes.includes(n));
  if (!saco.length) {
    saco = embaralhar([...nomes]);
    if (saco.length > 1 && saco[saco.length - 1] === d.ult) saco.unshift(saco.pop());
  }
  const ult = saco.pop();
  try { localStorage.setItem(CHAVE_PERSONAS, JSON.stringify({ saco, ult })); } catch (e) {}
  return ult;
}

class MenuPrincipal {
  constructor(core, { voltar = 'menuPrincipal.html' } = {}) {   // voltar: para onde o btnVolta do joguinho retorna
    this.core = core; this.semHistoria = !!core.data.semHistoria; this.travado = false; this.ativo = null; this.tempo = 0;
    this.botoes = new Map();   // no do layout -> botao

    const achar = (lista, k) => { for (const n of lista) {
      if (chave(n.name).trim() === k) return n;
      if (n.children) { const r = achar(n.children, k); if (r) return r; } } return null; };
    const botao = (no, extra) => {
      const sprites = no.children ? core.folhas(no) : [no];
      if (!sprites.length) return null;
      const b = { no, sprites, ...limites(sprites), k: 1, press: false, dentro: false, pad: BTN_PAD, pulsa: false, ...extra };
      this.botoes.set(no, b); return b;
    };
    const ir = url => () => this.irPara(url);

    const lentos = lista => { for (const n of lista) {
      if (n.children) { if (chave(n.name).startsWith('aprendatexto')) n.fps = SEQ_FPS / TEXTO_LENTO; lentos(n.children); } } };
    lentos(core.data.layers);

    const aprenda = achar(core.data.layers, 'aprendabtn');
    if (aprenda && !this.semHistoria) {
      const destino = core.existeCena('menuAprenda').then(tem => tem ? CENA_APRENDA : CENA_HISTORIA);
      botao(aprenda, { pulsa: true, acao: async () => { this.travado = true; this.irPara(await destino); } });
    }
    const ui = achar(core.data.layers, 'ui'), home = ui && achar(ui.children, 'btnhome');
    if (home) botao(home, { ancora: true, acao: ir(CENA_HOME) });

    this.fases = (achar(core.data.layers, 'fases')?.children || [])
      .map(no => { const nome = no.name.trim(); return botao(no, { fase: nome, pad: BTN_PAD_FASE, acao: ir(URL_FASE(nome, voltar)) }); })
      .filter(Boolean);

    const personas = achar(core.data.layers, 'aprendapersonas');
    this.personas = personas; this.persona = null;
    if (personas?.children.length && !this.semHistoria) {
      const nome = sortearPersona(personas.children.map(n => n.name));
      this.persona = personas.children.find(n => n.name === nome);
    }

    this.estrela = achar(core.data.layers, 'estrela');
    if (this.estrela?.children) this.estrela = core.folhas(this.estrela)[0];
    // fasesInterrogacao: um "?" carimbado em cima de cada fase ate ela ser concluida
    this.interrogacao = achar(core.data.layers, NOME_INTERROGACAO);
    if (this.interrogacao?.children) this.interrogacao = core.folhas(this.interrogacao)[0];
    this.prepararEstrelas();

    this.especiais = new Set([...this.botoes.keys(), personas].filter(Boolean));
    // voltou pelo "voltar" do navegador: recarrega para sortear a persona e atualizar as estrelas
    addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  }

  prepararEstrelas() {
    this.estrelas = [];
    this.concluidas = new Set(this.fases.filter(f => Progresso.concluida(f.fase)).map(f => f.fase));
    const e = this.estrela; if (!e) return;
    let novas = 0;
    for (const f of this.fases) {
      if (!Progresso.concluida(f.fase)) continue;
      const nova = !Progresso.estrelaVista(f.fase);
      this.estrelas.push({
        fase: f.fase, cx: f.x0 + ESTRELA_X, cy: f.y0 + ESTRELA_Y,
        k: 1, visivel: !nova, nova, quando: nova ? ESTRELA_ESPERA + ESTRELA_INTERVALO * novas++ : 0, desce: null,
      });
    }
  }

  // o "?" some quando a fase esta concluida; se a estrela e nova, ele some junto com o aparecimento dela
  mostrarInterrogacao(f) {
    if (!this.concluidas.has(f.fase)) return true;
    const e = this.estrelas.find(q => q.fase === f.fase);
    return !!e && !e.visivel;
  }

  atualizar(dt) {
    this.tempo += dt;
    const c = this.core;
    for (const e of this.estrelas) {
      if (!e.nova) continue;
      if (!e.visivel && this.tempo >= e.quando) {        // aparece grande
        e.visivel = true; e.k = ESTRELA_ZOOM; e.desce = this.tempo + ESTRELA_PAUSA;
        Progresso.marcarEstrela(e.fase);                 // so acontece uma vez
        c.ac?.resume();
        c.burst(e.cx, e.cy);                             // particulas junto com o aparecimento
        setTimeout(() => { if (c.ac?.state === 'running') c.som('pecaMatch'); }, 50);   // sem toque ainda, o navegador pode bloquear o som
      } else if (e.visivel && this.tempo >= e.desce) {   // diminui ate o tamanho normal
        e.nova = false;
        c.tween(e, { k: 1 }, ESTRELA_DESCE, 'outQuad');
      }
    }
  }

  dentro(b, x, y) { return x >= b.x0 - b.pad && x <= b.x1 + b.pad && y >= b.y0 - b.pad && y <= b.y1 + b.pad; }

  colisores() {
    return [...this.botoes.values()].map(b => ({ x: b.x0 - b.pad, y: b.y0 - b.pad, w: b.x1 - b.x0 + 2 * b.pad, h: b.y1 - b.y0 + 2 * b.pad }));
  }

  aoPressionar(x, y) {
    if (this.travado || this.ativo) return;
    const b = [...this.botoes.values()].reverse().find(q => this.dentro(q, x, y));
    if (b) {
      this.ativo = b; b.press = b.dentro = true;
      this.core.tween(b, { k: BTN_PRESS }, 0.08); this.core.som('pecaToque'); return;
    }
    this.core.tocarCena(x, y);   // animacoes interativas
  }

  aoMover(x, y) {
    const b = this.ativo; if (!b) return;
    const d = this.dentro(b, x, y);   // saiu de cima = cancela o clique
    if (d !== b.dentro) { b.dentro = d; this.core.tween(b, { k: d ? BTN_PRESS : 1 }, 0.08); }
  }

  aoSoltar(x, y) {
    const b = this.ativo; if (!b) return;
    this.ativo = null; b.press = false; this.core.tween(b, { k: 1 }, 0.15, 'outBack');
    if (this.dentro(b, x, y)) b.acao();
  }

  irPara(url) {
    if (!url) { console.log('menu: destino deste botao ainda nao definido'); return; }
    this.travado = true;
    setTimeout(() => this.core.navegar(url), BTN_ESPERA);
  }

  desenhar() {
    for (const b of this.botoes.values()) if (b.ancora) this.core.ancorar(b);   // botoes colados na borda da tela
    for (const no of this.core.data.layers) this.desenharNo(no);
    if (this.interrogacao)                                                      // "?" por cima de cada fase nao concluida
      for (const f of this.fases)
        if (this.mostrarInterrogacao(f))
          this.core.desenhar(this.interrogacao, { cx: f.cx, cy: f.cy, escala: f.k, alpha: f.alpha ?? 1 });
    this.core.desenharParticulas();   // particulas ficam por baixo das estrelas
    for (const e of this.estrelas)
      if (e.visivel) this.core.desenhar(this.estrela, { cx: e.cx, cy: e.cy, escala: e.k });
  }

  desenharNo(no) {
    const c = this.core, nome = chave(no.name).trim();
    if (nome === 'area' || nome === 'estrela' || nome === NOME_INTERROGACAO) return;
    if (this.semHistoria && nomeAprenda(no)) return;
    if (no === this.personas) { if (this.persona) c.desenharCenario([this.persona]); return; }
    const b = this.botoes.get(no);
    if (b) {
      const k = b.k * (b.pulsa ? 1 + PULSO_ZOOM * (1 - Math.cos(c.tempo / PULSO_SEG * Math.PI * 2)) / 2 : 1);
      c.desenharBotao(b, k, { alpha: b.alpha ?? 1 });
    } else if (no.children && this.temEspecial(no)) {
      for (const f of no.children) this.desenharNo(f);
    } else c.desenharCenario([no]);
  }

  temEspecial(no) {
    return no.children.some(f => this.especiais.has(f) || (this.semHistoria && nomeAprenda(f)) || ['estrela', NOME_INTERROGACAO].includes(chave(f.name).trim()) || (f.children && this.temEspecial(f)));
  }
}

window.MenuPrincipal = MenuPrincipal;
})();
