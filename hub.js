const $ = s => document.querySelector(s);
const U = p => new URL(p, location.href).href;        // o hub fica na raiz do escopo
const el = (tag, props, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };
const prefixo = slug => `jogo-${slug}@`;               // um cache por jogo e versao: jogo-<slug>@<versao>
let catalogo = [];
const baixando = {};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
navigator.storage?.persist?.();                        // pede ao Android para nao apagar os jogos

async function instalada(slug) {                       // versao completa guardada, ou null
  for (const k of await caches.keys()) {
    if (k.startsWith(prefixo(slug)) && await (await caches.open(k)).match(U('_ok'))) return k.slice(prefixo(slug).length);
  }
  return null;
}

async function baixar(j, onProgresso) {
  const lista = await (await fetch(U(j.slug + '/arquivos.json'), { cache: 'reload' })).json();
  const alvo = prefixo(j.slug) + j.versao;
  await caches.delete(alvo);
  const c = await caches.open(alvo);
  let i = 0, feitos = 0;
  const trabalhador = async () => {
    while (i < lista.length) {
      const url = U(j.slug + '/' + lista[i++]);
      const r = await fetch(url, { cache: 'reload' });
      if (!r.ok) throw new Error(url);
      await c.put(url, r);
      onProgresso(++feitos / lista.length);
    }
  };
  try { await Promise.all([1, 2, 3, 4].map(trabalhador)); }
  catch (e) { await caches.delete(alvo); throw e; }
  await c.put(U('_ok'), new Response('1'));            // so conta como instalado depois de baixar tudo
  for (const k of await caches.keys()) if (k.startsWith(prefixo(j.slug)) && k !== alvo) await caches.delete(k);
}

async function remover(j) {
  for (const k of await caches.keys()) if (k.startsWith(prefixo(j.slug))) await caches.delete(k);
}

async function iniciar(j) {
  baixando[j.slug] = 0; desenhar();
  try {
    await baixar(j, p => { const b = document.getElementById('b-' + j.slug); if (b) b.textContent = `Baixando ${Math.round(p * 100)}%`; });
    $('#msg').textContent = '';
  } catch (e) {
    $('#msg').textContent = navigator.onLine ? 'Não deu para baixar. Tente de novo.' : 'Sem internet para baixar.';
  }
  delete baixando[j.slug]; desenhar();
}

let fecharJogo = null;
function jogar(j) {
  const w = el('div', { id: 'jogo' });
  const f = el('iframe', { src: U(j.slug + '/' + j.entrada), allow: 'autoplay; fullscreen' });
  const sair = () => { w.remove(); fecharJogo = null; if (document.fullscreenElement) document.exitFullscreen(); };
  fecharJogo = sair;
  const b = el('button', { id: 'voltar', textContent: '⬅', onclick: sair });
  w.append(f, b); document.body.append(w);
  w.requestFullscreen?.().catch(() => {});
}
addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.fiots === 'voltar-hub' && fecharJogo) fecharJogo(); });   // btnHub dentro do jogo

const mb = j => Math.max(1, Math.round(j.bytes / 1048576)) + ' MB';

async function desenhar() {
  const cards = [];
  for (const j of catalogo) {
    const v = await instalada(j.slug);
    const img = j.capa ? el('img', { src: U(j.capa), alt: '', loading: 'lazy' }) : el('span', { className: 'sem-capa', textContent: '🎮' });
    const acoes = el('div', { className: 'linha' });
    if (j.slug in baixando) {
      acoes.append(el('button', { className: 'botao', id: 'b-' + j.slug, disabled: true, textContent: 'Baixando...' }));
    } else if (!v) {
      acoes.append(el('button', { className: 'botao', textContent: `⬇ Baixar (${mb(j)})`, onclick: () => iniciar(j) }));
    } else {
      // versao instalada diferente da do catalogo: o botao principal vira "Atualizar" (e depois do download volta a ser "Jogar")
      if (v !== j.versao) acoes.append(el('button', { className: 'botao', textContent: `⟳ Atualizar (${mb(j)})`, onclick: () => iniciar(j) }));
      else acoes.append(el('button', { className: 'botao', textContent: '▶ Jogar', onclick: () => jogar(j) }));
      acoes.append(el('button', { className: 'botao claro', textContent: '🗑', title: 'Remover', onclick: async () => {
        if (confirm(`Remover "${j.titulo}" deste aparelho?`)) { await remover(j); desenhar(); }
      } }));
    }
    cards.push(el('article', { className: 'cartao-jogo' }, el('div', { className: 'capa-jogo' }, img), el('h3', { textContent: j.titulo }), ...(j.descricao ? [el('p', { textContent: j.descricao })] : []), acoes));
  }
  $('#lista').replaceChildren(...cards);
}

(async () => {
  try { catalogo = await (await fetch(U('catalogo.json'), { cache: 'no-cache' })).json(); }
  catch (e) { $('#msg').textContent = 'Conecte à internet uma vez para carregar os jogos.'; }
  desenhar();
})();
