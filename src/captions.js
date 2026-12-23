// Lê legendas (json3 do YouTube, .srt, .vtt) e devolve palavras: { w, s, e } em segundos.
const r2 = n => Math.round(n * 1000) / 1000;

// Distribui o tempo de uma frase entre as palavras, proporcional ao tamanho delas.
function espalhar(texto, s, e) {
  const ws = texto.split(/\s+/).filter(Boolean);
  const total = ws.reduce((a, w) => a + w.length + 1, 0);
  let t = s;
  return ws.map(w => { const d = (e - s) * (w.length + 1) / total; const o = { w, s: r2(t), e: r2(t + d) }; t += d; return o; });
}
function arrumar(words) {
  words = words.filter(x => x.w && !/^[\[(♪].*[\])♪]$|^♪+$/.test(x.w)).sort((a, b) => a.s - b.s);
  for (let i = 0; i < words.length; i++) {
    const n = words[i + 1];
    words[i].e = Math.min(words[i].e, r2(words[i].s + 1.5));
    if (n && words[i].e > n.s) words[i].e = n.s;
    if (words[i].e - words[i].s < 0.05) words[i].e = r2(words[i].s + 0.05);
  }
  return words;
}
function json3(txt) {
  const out = [];
  for (const ev of JSON.parse(txt).events || []) {
    if (!ev.segs || ev.aAppend) continue;
    const s = ev.tStartMs / 1000, e = s + (ev.dDurationMs || 2000) / 1000;
    if (ev.segs.some(x => x.tOffsetMs)) {
      const seg = ev.segs.filter(x => x.utf8.trim());
      seg.forEach((g, i) => {
        const a = s + (g.tOffsetMs || 0) / 1000;
        const b = i + 1 < seg.length ? s + (seg[i + 1].tOffsetMs || 0) / 1000 : Math.min(e, a + 0.7);
        out.push(...espalhar(g.utf8.replace(/^>+\s*/, ''), a, Math.min(b, a + 1.1)));
      });
    } else out.push(...espalhar(ev.segs.map(x => x.utf8).join('').replace(/\n/g, ' '), s, e));
  }
  return arrumar(out);
}
function srt(txt) {
  const T = '(?:(\\d+):)?(\\d{1,2}):(\\d{2})[.,](\\d{1,3})';
  const re = new RegExp(T + '\\s*-->\\s*' + T);
  const sec = (h, m, s, ms) => (+h || 0) * 3600 + +m * 60 + +s + +ms.padEnd(3, '0') / 1000;
  const out = [];
  for (const b of txt.replace(/\r/g, '').split(/\n\s*\n/)) {
    const ls = b.split('\n'), i = ls.findIndex(l => re.test(l));
    if (i < 0) continue;
    const m = ls[i].match(re);
    const t = ls.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
    if (t) out.push(...espalhar(t, sec(...m.slice(1, 5)), sec(...m.slice(5, 9))));
  }
  return arrumar(out);
}
const parse = txt => { txt = txt.replace(/^\uFEFF/, ''); return /^\s*\{/.test(txt) ? json3(txt) : srt(txt); };
module.exports = { parse, arrumar };
