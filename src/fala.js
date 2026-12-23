// Limpeza da fala escrita pela IA e preparo das frases para tradução.
const norm = w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// Remove créditos que o modelo às vezes inventa em trechos sem fala e repetições em sequência.
function limparFala(words) {
  if (words.length < 16 && /amara\.org|legendas? (pela|por|em) |legendado por|subtitles by|subtítulos (por|realizados)|sous-titres/i.test(words.map(w => w.w).join(' '))) return [];
  const out = words.slice();
  for (let n = 1; n <= 8; n++) {
    const limite = n < 3 ? 4 : 2;
    for (let i = 0; i + n <= out.length; i++) {
      let rep = 1;
      while (i + (rep + 1) * n <= out.length && out.slice(i, i + n).every((w, k) => norm(w.w) && norm(w.w) === norm(out[i + rep * n + k].w))) rep++;
      if (rep > limite) out.splice(i + n, (rep - 1) * n);
    }
  }
  return out;
}
function frasear(words) {
  const f = []; let a = [];
  words.forEach((w, i) => {
    a.push(w); const n = words[i + 1];
    if (!n || /[.?!…]["”']?$/.test(w.w) || n.s - w.e > 0.8 || a.length >= 30 || (a.length > 16 && (/[,;:]$/.test(w.w) || n.s - w.e > 0.3))) { f.push(a); a = []; }
  });
  return f;
}
// Coloca a tradução em cima do ritmo da fala original, palavra por palavra.
function encaixar(texto, orig) {
  const ws = texto.trim().split(/\s+/).filter(Boolean); if (!ws.length) return [];
  const soma = l => l.reduce((a, w) => a + w.length + 1, 0), To = soma(orig.map(w => w.w)), Tt = soma(ws);
  const tempo = (f, fim) => { let c = 0; const alvo = f * To; for (const w of orig) { const n = w.w.length + 1; if (fim ? alvo <= c + n + 1e-6 : alvo < c + n - 1e-6) return w.s + (w.e - w.s) * Math.max(0, alvo - c) / n; c += n; } return orig[orig.length - 1].e; };
  let c = 0; return ws.map(w => { const s = tempo(c / Tt); c += w.length + 1; return { w, s: +s.toFixed(3), e: +Math.max(s + 0.05, tempo(c / Tt, true)).toFixed(3) }; });
}
module.exports = { limparFala, frasear, encaixar };
