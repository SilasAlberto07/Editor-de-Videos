// Procura os trechos com mais cara de corte. Regras simples, sem internet e sem custo.
const Achar = (() => {
  const N = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const GANCHO = /\b(voce sabia|ninguem (te )?(conta|fala)|a verdade|o segredo|segredo|o maior erro|erro que|nunca|jamais|sempre|imagina|olha isso|presta atencao|o problema (e|eh)|o que (acontece|ninguem)|por que|porque que|como (eu|voce|que)|se voce|a primeira vez|descobri|aprendi|mudou (a )?minha vida|vou te (contar|falar|ensinar|mostrar)|sabe (o que|por que|qual)|eu (perdi|ganhei|quebrei|chorei|quase)|did you know|nobody tells|the truth|the secret|biggest mistake|never|imagine|what if|here'?s (why|how)|i learned|la verdad|el secreto|nadie te|sabias que)\b/;
  const FORTE = /\b(dinheiro|milh(ao|oes)|bilh(ao|oes)|mil reais|rico|pobre|medo|morte|morreu|deus|amor|odio|chorei|chorar|chorando|loucura|absurdo|incrivel|impossivel|inacreditavel|polemica|mentira|verdade|errado|proibido|perigo|sucesso|fracasso|sonho|vergonha|raiva|traicao|familia|filho|money|million|crazy|insane|death|love|hate|fear|dinero|miedo|muerte)\b/g;
  const FRACO = /^(e|mas|entao|ai|dai|tipo|ne|assim|que|ou|tambem|porque|pois|isso|ele|ela|eles|and|but|so|because|or|y|pero|entonces)$/;

  function frases(words) {
    const f = []; let a = 0;
    for (let i = 0; i < words.length; i++) {
      const n = words[i + 1], pausa = n ? n.s - words[i].e : 9, tam = i - a + 1;
      if (/[.?!…]["”']?$/.test(words[i].w) || pausa > 0.65 || (tam > 22 && pausa > 0.2) || tam > 34) {
        f.push({ a, b: i, s: words[a].s, e: words[i].e, t: words.slice(a, i + 1).map(w => w.w).join(' '), pausa }); a = i + 1;
      }
    }
    return f;
  }
  function titulo(t) {
    let w = t.trim().split(/\s+/); while (w.length > 4 && FRACO.test(N(w[0]).replace(/\W/g, ''))) w.shift();
    let s = w.slice(0, 9).join(' ').replace(/[,;:.]+$/, ''); if (w.length > 9) s += '…';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function achar({ words, peaks, duration, min, max }) {
    words = words.filter(w => w.w);
    const P = peaks || [], media = P.reduce((a, b) => a + b, 0) / (P.length || 1) || 1, c = [];
    const vol = (s, e) => { const a = Math.floor(s * 20), b = Math.max(a + 1, Math.floor(e * 20)); let t = 0; for (let i = a; i < b; i++) t += P[i] || 0; return t / (b - a) / media; };
    const alvo = (min + max) / 2;
    if (words.length > 15) {
      const F = frases(words);
      for (let i = 0; i < F.length; i++) {
        const g = N(F[i].t + (F[i].b - F[i].a < 5 ? ' ' + (F[i + 1]?.t || '') : '')), p0 = N(F[i].t.split(/\s+/)[0]).replace(/\W/g, '');
        let ini = 0; const por = [];
        if (GANCHO.test(g)) { ini += 26; por.push('começa com gancho'); }
        if (/\?/.test(F[i].t)) { ini += 12; por.push('abre com pergunta'); }
        if (/\d/.test(F[i].t)) ini += 5;
        if (FRACO.test(p0)) ini -= 14;
        if (i && F[i - 1].pausa > 0.5) ini += 6;
        let melhor = null, dentro = 0, fort = 0;
        for (let j = i; j < F.length; j++) {
          const d = F[j].e - F[i].s; dentro += F[j].e - F[j].s; fort += (N(F[j].t).match(FORTE) || []).length;
          if (d > max) break; if (d < min) continue;
          const fala = dentro / d, f = Math.min(20, fort / d * 160), fim = (/[.!?…]$/.test(F[j].t) ? 8 : 0) + Math.min(8, F[j].pausa * 8);
          const s = 34 + ini + f + fim + (fala - 0.8) * 40 + (vol(F[i].s, F[j].e) - 1) * 25 - Math.abs(d - alvo) / alvo * 6;
          if (!melhor || s > melhor.s) melhor = { s, j, f, v: vol(F[i].s, F[j].e) };
        }
        if (!melhor) continue;
        const r = [...por]; if (melhor.f > 9) r.push('palavras fortes'); if (melhor.v > 1.12) r.push('fala animada');
        const e = F[melhor.j];
        c.push({ start: Math.max(0, F[i].s - 0.12), end: Math.min(duration, e.e + Math.min(0.35, e.pausa / 2 + 0.1)), score: Math.round(99 / (1 + Math.exp((62 - melhor.s) / 20))), title: titulo(F[i].t), why: r.join(', ') || 'trecho completo de fala' });
      }
    } else if (duration > min) { // sem fala transcrita: usa os momentos de som mais forte
      const d = Math.min(alvo, duration);
      for (let s = 0; s + d <= duration; s += d / 3) c.push({ start: s, end: s + d, score: Math.round(Math.max(5, Math.min(99, 50 + (vol(s, s + d) - 1) * 60))), title: 'Trecho em ' + Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'), why: 'som mais forte' });
    }
    const max_n = Math.max(3, Math.min(15, Math.round(duration / 150))), out = [];
    for (const x of c.sort((a, b) => b.score - a.score)) {
      if (out.length >= max_n) break;
      if (out.every(o => Math.min(o.end, x.end) - Math.max(o.start, x.start) < 0.15 * (x.end - x.start))) out.push(x);
    }
    return out;
  }
  // Folga no começo e no fim de um corte que vai da frase a até a frase b.
  const limites = (a, b, duration) => ({ start: Math.max(0, a.s - 0.12), end: Math.min(duration, b.e + Math.min(0.35, b.pausa / 2 + 0.1)) });
  return { achar, titulo, frases: ws => frases(ws.filter(w => w.w)), limites };
})();
