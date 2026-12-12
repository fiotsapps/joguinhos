/* progresso.js - progresso do jogador salvo no aparelho (fases concluidas).
   Chave = nome da fase (o mesmo nome da pasta em fases/ e do audioVoz/vozes.txt), ex.: encaixe01.
   O jogo grava com Progresso.concluir(fase) ao completar todas as pecas; o menu le com Progresso.concluida(fase)
   para mostrar a estrela. Hoje salva em localStorage (sobrevive a fechar e abrir o navegador/app).
   Para o app (Capacitor) basta trocar so as duas funcoes ler/gravar abaixo; jogos e menus nao mudam.
   Atencao: menu e jogos precisam estar no MESMO site (mesmo endereco e porta), senao nao enxergam o mesmo salvo. */
VERSOES.progresso = '1.3';

const Progresso = (() => {
  const CHAVE = 'joguinhos.progresso.descobrindo-cores';
  const ler = () => {
    try { const j = JSON.parse(localStorage.getItem(CHAVE)); if (j && j.fases) return j; } catch (e) {}
    return { v: 1, fases: {} };
  };
  const gravar = d => {
    try { localStorage.setItem(CHAVE, JSON.stringify(d)); return true; }
    catch (e) { console.warn('progresso nao foi salvo:', e); return false; }
  };
  return {
    concluida: fase => !!ler().fases[fase],
    concluir(fase) {                       // grava uma vez; repetir a fase nao muda nada
      const d = ler();
      if (!d.fases[fase]) { d.fases[fase] = { em: Date.now() }; gravar(d); }
    },
    estrelaVista: fase => !!ler().fases[fase]?.estrelaVista,   // o menu ja fez a festa da estrela?
    marcarEstrela(fase) {
      const d = ler();
      if (d.fases[fase]) { d.fases[fase].estrelaVista = true; gravar(d); }
    },
    // historias (menuAprenda): a cena da historia chama verHistoria quando a crianca termina de ver
    historiaVista: nome => !!ler().historias?.[nome],
    verHistoria(nome) {
      const d = ler(); d.historias ??= {};
      if (!d.historias[nome]) { d.historias[nome] = { em: Date.now() }; gravar(d); }
    },
    desbloqueioVisto: nome => !!ler().historias?.[nome]?.desbloqueioVisto,   // ja fez a festa de desbloqueio?
    marcarDesbloqueio(nome) {
      const d = ler();
      if (d.historias?.[nome]) { d.historias[nome].desbloqueioVisto = true; gravar(d); }
    },
    // colorir: cores pintadas de cada fase, uma por parte (null = nao pintada). Separado de fases: guardar cores nao conclui a fase
    cores: fase => ler().cores?.[fase] || null,
    salvarCores(fase, lista) {
      const d = ler(); d.cores ??= {}; d.cores[fase] = lista; gravar(d);
    },
    todas: () => ({ ...ler().fases }),     // { encaixe01: { em: 1733... }, ... }
    apagar() { try { localStorage.removeItem(CHAVE); } catch (e) {} },   // para a opcao "zerar progresso" da UI
  };
})();
