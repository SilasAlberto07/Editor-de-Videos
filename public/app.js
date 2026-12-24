const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const api = async (m, u, b, raw) => { const r = await fetch('/api/' + u, { method: m, headers: { 'x-tesoura': '1' }, body: raw ? b : b && JSON.stringify(b) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Algo deu errado. Tente de novo.'); return j; };
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
const hms = (s, d) => { s = Math.max(0, s); const m = Math.floor(s / 60), h = Math.floor(m / 60), x = d ? (Math.floor(s % 60 * 10) / 10).toFixed(1).padStart(4, '0') : String(Math.floor(s % 60)).padStart(2, '0'); return h ? `${h}:${String(m % 60).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3200); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), clone = o => JSON.parse(JSON.stringify(o));
const vid = $('#vid'), cv = $('#cv'), cx = cv.getContext('2d'), tl = $('#tl'), ov = $('#ov');
let P = null, C = null, peaks = [], R = [], G = [], view = [0, 60], sujo = true, jobs = [], hist = [], wordsSujo = false;

/* ---------- tela inicial ---------- */
async function home() {
  if (P) { await salvar(); for (const v of [vid, vid2]) { v.pause(); v.removeAttribute('src'); v.load(); } }
  P = C = null; $('#ed').hidden = true; $('#home').hidden = false;
  const { projects, ...pst } = await api('GET', 'state'); mostraPasta(pst); $('#hProj').hidden = !projects.length;
  $('#projs').replaceChildren(...projects.map(p => el('div', { className: 'pj' },
    el('button', { onclick: () => abrir(p.id) }, el('img', { src: `/media/${p.id}/thumb.jpg`, alt: '' }), el('b', { textContent: p.title }), el('small', { textContent: `${hms(p.duration)} · ${p.clips} ${p.clips === 1 ? 'corte' : 'cortes'}` })),
    el('button', { className: 'x', textContent: 'Excluir', onclick: async () => { if (confirm(`Excluir "${p.title}" e os cortes dele? Os vídeos já exportados continuam na pasta.`)) { await api('DELETE', 'projects/' + p.id); home(); } } }))));
}
const erro = e => { $('#homeErr').textContent = e.message || ''; };
$('#fLink').onsubmit = async e => { e.preventDefault(); erro({}); try { await api('POST', 'import', { url: $('#url').value, lang: $('#lang').value, quality: $('#quality').value }); $('#url').value = ''; poll(); } catch (e) { erro(e); } };
$('#bFile').onclick = () => $('#file').click();
const enviar = async f => { if (!f) return; erro({}); toast('Copiando o vídeo…'); try { await api('PUT', `upload?name=${encodeURIComponent(f.name)}&lang=${$('#lang').value}&quality=${$('#quality').value}`, f, true); poll(); } catch (e) { erro(e); } };
$('#file').onchange = e => { enviar(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); if (!P) enviar(e.dataTransfer.files[0]); });

/* ---------- tarefas em andamento ---------- */
const vistos = new Set(), recebidoAntes = new Set(); let primeira = true;
function cartao(j) {
  const roda = j.status === 'rodando', pct = j.progress != null && roda ? Math.round(j.progress * 100) : null;
  const d = el('div', { className: 'job' }, el('div', { className: 'l' }, el('div', {}, el('b', { textContent: j.title || '' }), el('small', { textContent: roda ? j.stage + (pct != null ? ` · ${pct}%` : '') : j.status === 'erro' ? j.error : j.status === 'pronto' ? 'Pronto' : 'Cancelado' })),
    roda ? el('button', { textContent: 'Cancelar', onclick: () => api('POST', `jobs/${j.id}/cancel`) }) : null));
  if (roda) { const i = el('i'); if (pct != null) i.style.width = pct + '%'; d.append(el('div', { className: 'bar' + (pct == null ? ' ind' : '') }, i)); }
  if (j.status === 'erro') d.querySelector('small').style.color = 'var(--er)';
  return d;
}
async function poll() {
  clearTimeout(poll.t); try { jobs = await api('GET', 'jobs'); } catch { poll.t = setTimeout(poll, 2000); return; }
  if (primeira) for (const j of jobs) if (j.status !== 'rodando') recebidoAntes.add(j.id);
  for (const j of jobs) if (P && j.projectId === P.id && j.partes > (partesOk.get(j.id) || 0)) await receber(j);
  for (const j of jobs) {
    if (j.status === 'rodando' || vistos.has(j.id)) continue; vistos.add(j.id); if (primeira) continue;
    if (j.type === 'importar' && j.status === 'pronto') { if (!P) { await abrir(j.projectId); if (j.warning) toast(j.warning); } }
    if (j.type === 'transcrever' && P?.id === j.projectId) await fimFala(j);
    if (j.type === 'traduzir' && P?.id === j.projectId) { if (j.status === 'pronto') toast('Legenda traduzida.'); else if (j.error) toast(j.error); }
    if (j.type === 'exportar' && P?.id === j.projectId && j.status === 'pronto') await exportados();
    if (j.type === 'apoio') await fimApoio(j);
    if (j.type === 'exportar') toast(j.status === 'pronto' ? 'Vídeo exportado: ' + j.file : j.error || 'Exportação cancelada.');
  }
  primeira = false;
  if (!P) $('#homeJobs').replaceChildren(...jobs.filter(j => j.type === 'importar' && (j.status === 'rodando' || j.status === 'erro')).map(cartao));
  else { const l = jobs.filter(j => j.type === 'exportar' && j.projectId === P.id && j.status !== 'pronto').reverse(); $('#expJobs').replaceChildren(...l.map(cartao)); infoLegenda(); $('#apJobs').replaceChildren(...jobs.filter(j => j.type === 'apoio' && j.status === 'rodando').map(cartao)); }
  if (jobs.some(j => j.status === 'rodando')) poll.t = setTimeout(poll, 600);
}

/* ---------- projeto ---------- */
const visual = () => { const s = Render.STYLES.destaque; return { format: '9:16', mode: 'crop', x: .5, y: .5, zoom: 1, cutSilence: false, volume: true, handle: '', cap: { on: true, style: 'destaque', size: s.size, max: s.max, upper: s.upper, color: s.color, hi: s.hi, y: .7 }, hook: { on: false, style: 'box', size: 62, y: .16, secs: 5 } }; };
const novo = o => { const v = clone(P.prefs || visual()); return { id: Math.random().toString(36).slice(2, 10), ...v, ...o, hook: { ...v.hook, text: o.title } }; };
async function abrir(id) {
  P = await api('GET', 'projects/' + id); await Render.ready; hist = []; peaks = P.hasAudio ? await fetch(`/media/${id}/peaks.json`).then(r => r.json()).catch(() => []) : [];
  $('#home').hidden = true; $('#ed').hidden = false; $('#pTitle').value = P.title; vid.src = `/media/${id}/video.mp4`;
  P.heard ||= P.captionSource === 'whisper' ? [[0, P.duration]] : []; $('#fLang').value = P.lang; $('#fQual').value = P.quality === 'site' ? 'precisa' : P.quality; C = null; estilos(); exportados(); await listaApoio();
  for (const j of jobs) if (j.projectId === id && j.partes) partesOk.set(j.id, j.partes); // já veio junto com o projeto
  if (P.clips.length) escolher(P.clips[0]);
  else { // primeira abertura com a legenda do site: ouve e escreve de novo só os cortes achados
    achar(true);
    if (P.captionSource === 'site' && P.quality !== 'site' && P.hasAudio) try { await salvar(); await escrever(P.clips); } catch (e) { toast(e.message); }
  }
  poll();
}
let salvando;
function mudou(rot = true) { if (C) { R = Render.ranges(C, P.words); G = Render.groups(C, palavras(C), R); infoLegenda(); $('#silInfo').textContent = C.cutSilence ? `Tira ${(C.end - C.start - Render.total(R)).toFixed(1).replace('.', ',')} s de silêncio deste corte.` : ''; } sujo = true; if (rot) { $('#saved').textContent = 'Salvando…'; clearTimeout(salvando); salvando = setTimeout(salvar, 700); } }
async function salvar() { clearTimeout(salvando); if (!P) return; const b = { title: P.title, clips: P.clips, prefs: P.prefs }; if (wordsSujo) Object.assign(b, { words: P.words, heard: P.heard }); wordsSujo = false; try { await api('PUT', 'projects/' + P.id, b); $('#saved').textContent = 'Salvo'; } catch { $('#saved').textContent = 'Não salvou'; } }
let ultimo = 0, ultK = '';
function lembrar(k = '') { const n = Date.now(); if (k && k === ultK && n - ultimo < 900) { ultimo = n; return; } ultK = k; ultimo = n; hist.push(JSON.stringify({ c: P.clips, w: P.words, id: C?.id })); if (hist.length > 60) hist.shift(); }
function desfazer() { const h = hist.pop(); if (!h) return toast('Nada para desfazer.'); const o = JSON.parse(h); P.clips = o.c; P.words = o.w; wordsSujo = true; ultK = ''; escolher(P.clips.find(c => c.id === o.id) || P.clips[0] || null, true); mudou(); }
function achar(auto) {
  const [min, max] = $('#alvo').value.split(',').map(Number); let r = Achar.achar({ words: P.words, peaks, duration: P.duration, min, max });
  if (!r.length) { if (!auto) return toast('Não achei trechos com essa duração. Tente uma duração menor.'); r = [{ start: 0, end: Math.min(P.duration, max), title: P.title.slice(0, 60), why: 'início do vídeo' }]; }
  if (P.clips.length) lembrar();
  P.clips = [...P.clips.filter(c => c.manual || c.edit), ...r.map(novo)]; escolher(P.clips.find(c => !c.manual && !c.edit) || P.clips[0]); mudou(); if (!auto) toast(r.length + (r.length === 1 ? ' corte encontrado.' : ' cortes encontrados.'));
}
function escolher(c, parado) {
  C = c; const [W, H] = Render.FMT[c?.format || '9:16']; cv.width = W / 2; cv.height = H / 2; lista(); controles(); mudou(false); textos();
  if (c && !parado) { vid.pause(); ir(c.start); ver(); }
}
const ir = t => { vid.currentTime = clamp(t, 0, P.duration - .02); sujo = true; };
const ver = () => { const d = (C.end - C.start) * .18 + 1; view = [Math.max(0, C.start - d), Math.min(P.duration, C.end + d)]; sujo = true; };
function lista() {
  $('#clips').replaceChildren(...P.clips.map(c => { const r = Render.total(Render.ranges(c, P.words)), d = el('div', { className: 'clip' + (c === C ? ' on' : ''), tabIndex: 0, onclick: () => escolher(c), onkeydown: e => { if (e.key === 'Enter' && e.target === d) escolher(c); } },
    el('b', { textContent: c.title, title: 'Clique duas vezes para renomear', ondblclick: e => { e.stopPropagation(); const i = el('input', { type: 'text', value: c.title, onclick: e => e.stopPropagation(), onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); } }); i.onblur = () => { if (i.value.trim() && i.value !== c.title) { lembrar(); c.title = i.value.trim(); mudou(); } lista(); }; d.firstChild.replaceWith(i); i.select(); } }),
    el('small', { textContent: `${hms(r)} de duração · em ${hms(c.start)}` + (c.score ? ` · nota ${c.score}` : '') }), c.why ? el('small', { textContent: c.why }) : null,
    el('button', { className: 'x', textContent: '×', title: 'Excluir corte', ariaLabel: 'Excluir corte', onclick: e => { e.stopPropagation(); lembrar(); P.clips = P.clips.filter(x => x !== c); if (C === c) escolher(P.clips[0] || null); else lista(); mudou(); } })); return d; }));
  $('#bExp').disabled = $('#bAll').disabled = !P.clips.length; $('.dir').inert = !C;
}
// Na tela dividida, zoom e posição valem para a parte selecionada (a = em cima, b = embaixo).
let painel = 'a';
const quadroDe = () => C.mode === 'split' ? C.split[painel] : C, raiz = k => /^(zoom|x|y)$/.test(k) ? quadroDe() : C;
const pega = k => k.split('.').reduce((o, x) => o?.[x], raiz(k)), poe = (k, v) => { const p = k.split('.'), u = p.pop(); p.reduce((o, x) => o[x], raiz(k))[u] = v; };
const meio = () => ({ a: { x: .5, y: .4, zoom: 1 }, b: { x: .5, y: .5, zoom: 1 } });
const dividir = () => { C.split ||= { fonte: 'outro', onde: 'b', apoio: null, ini: 0, vol: 0, ...meio(), line: true }; };

/* segundo vídeo da tela dividida: lista que serve para todos os projetos */
const vid2 = $('#vid2'); let apoios = [];
const usaOutro = c => c?.mode === 'split' && c.split?.fonte === 'outro', apoioDe = c => usaOutro(c) && apoios.find(a => a.id === c.split.apoio) || null;
async function listaApoio() {
  apoios = await api('GET', 'apoio').catch(() => apoios);
  $('#apoio').replaceChildren(el('option', { value: '', textContent: apoios.length ? 'Escolha um vídeo' : 'Nenhum vídeo ainda' }), ...apoios.map(a => el('option', { value: a.id, textContent: `${a.title} (${hms(a.duration)})` })));
  if (C) controles(); sujo = true;
}
function carregaV2() { // deixa o vídeo certo carregado para a prévia
  const a = apoioDe(C), u = a ? `/apoio/${a.id}/video.mp4` : '';
  if ((vid2.getAttribute('src') || '') === u) return; vid2.pause(); if (u) vid2.src = u; else { vid2.removeAttribute('src'); vid2.load(); }
}
for (const e of ['seeked', 'loadeddata']) vid2.addEventListener(e, () => sujo = true);
function acompanha() { // mantém o segundo vídeo no mesmo ponto do corte
  const a = apoioDe(C); if (!a || vid2.readyState < 1) { if (!vid2.paused) vid2.pause(); return; }
  const alvo = ((C.split.ini || 0) + Render.toOut(vid.currentTime, R)) % a.duration, dif = Math.abs(vid2.currentTime - alvo), v = C.split.vol || 0;
  if (vid2.volume !== v) vid2.volume = v; if (vid2.muted !== !v) vid2.muted = !v;
  if (!vid2.seeking && dif > (vid.paused ? .04 : .3)) vid2.currentTime = alvo;
  if (vid.paused && !vid2.paused) vid2.pause(); else if (!vid.paused && vid2.paused) vid2.play().catch(() => {});
}
const usaApoio = id => { lembrar(); C.split.apoio = id || null; C.split.ini = 0; controles(); mudou(); };
$('#apoio').onchange = e => C?.split && usaApoio(e.target.value);
$('#fonte').onclick = e => { const v = e.target.dataset.v; if (!v || !C?.split || (C.split.fonte || 'mesmo') === v) return; lembrar(); Object.assign(C.split, v === 'outro' ? { onde: 'b', ini: 0, vol: 0, ...meio() } : { a: { x: .08, y: .4, zoom: 1.4 }, b: { x: .92, y: .4, zoom: 1.4 } }, { fonte: v }); controles(); mudou(); };
const paraQuem = new Map(); // tarefa -> corte que pediu o vídeo
const pedeApoio = async f => { const c = C; try { const j = await f(); paraQuem.set(j.id, c?.id); poll(); } catch (e) { toast(e.message); } };
$('#bApArq').onclick = () => $('#apFile').click();
$('#apFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { toast('Copiando o vídeo…'); pedeApoio(() => api('PUT', 'apoio?name=' + encodeURIComponent(f.name), f, true)); } };
$('#fAp').onsubmit = e => { e.preventDefault(); const url = $('#apUrl').value; pedeApoio(async () => { const j = await api('POST', 'apoio', { url }); $('#apUrl').value = ''; return j; }); };
$('#bApDel').onclick = async () => { const a = apoioDe(C); if (!a || !confirm(`Excluir "${a.title}" da lista? Ele sai de todos os cortes que usam esse vídeo. Os já exportados não mudam.`)) return; vid2.removeAttribute('src'); vid2.load(); try { await api('DELETE', 'apoio/' + a.id); C.split.apoio = null; mudou(); } catch (e) { toast(e.message); } listaApoio(); };
async function fimApoio(j) {
  if (j.status !== 'pronto') { if (j.error) toast(j.error); return; }
  await listaApoio(); const c = P?.clips.find(c => c.id === paraQuem.get(j.id)); paraQuem.delete(j.id);
  if (c?.split) { lembrar(); c.split.apoio = j.apoioId; c.split.ini = 0; if (c === C) controles(); mudou(); toast('Segundo vídeo pronto.'); }
}
// Legenda entre as duas pessoas; no 16:9 (lado a lado) fica embaixo para não cobrir os rostos. Não mexe se a pessoa já ajustou.
const alturaLegenda = () => { if (C.cap.y === .5 || C.cap.y === .7) C.cap.y = C.mode === 'split' && C.format !== '16:9' ? .5 : .7; };
$('#painel').onclick = e => { const v = e.target.dataset.v; if (v && C) { painel = v; controles(); sujo = true; } };
$('#bInverte').onclick = () => { if (!C?.split) return; lembrar(); [C.split.a, C.split.b] = [C.split.b, C.split.a]; if (C.split.fonte === 'outro') C.split.onde = C.split.onde === 'a' ? 'b' : 'a'; controles(); mudou(); };
function controles() {
  if (!C) return;
  for (const i of $$('[data-k]')) { const v = pega(i.dataset.k); if (i.type === 'checkbox') i.checked = v; else if (document.activeElement !== i || i.type === 'range') i.value = v; }
  for (const s of $$('[data-s]')) for (const b of s.children) b.classList.toggle('on', pega(s.dataset.s) === b.dataset.v);
  for (const b of $('#styles').children) b.classList.toggle('on', b.dataset.v === C.cap.style);
  if (C.mode === 'split') {
    const o = usaOutro(C), a = apoioDe(C); $('#outroV').hidden = !o; $('#mesmoTx').hidden = o; for (const b of $('#fonte').children) b.classList.toggle('on', (b.dataset.v === 'outro') === o);
    $('#apoio').value = a ? a.id : ''; $('#bApDel').disabled = !a; const i = $('[data-k="split.ini"]'); i.max = a ? Math.max(0, Math.floor(a.duration - 1)) : 0; i.value = C.split.ini || 0; i.disabled = !a; $('[data-k="split.vol"]').value = C.split.vol || 0; $('[data-k="split.vol"]').disabled = !a?.hasAudio;
    $('#iniTx').textContent = 'Começar em ' + hms(C.split.ini || 0);
  }
  carregaV2(); $('#divide').hidden = C.mode !== 'split'; const lado = C.format === '16:9';
  for (const b of $('#painel').children) { b.classList.toggle('on', b.dataset.v === painel); b.textContent = b.dataset.v === 'a' ? (lado ? 'Esquerda' : 'Em cima') : lado ? 'Direita' : 'Embaixo'; }
}
for (const i of $$('[data-k]')) i.addEventListener('input', () => { if (!C) return; const k = i.dataset.k; lembrar(k); poe(k, i.type === 'checkbox' ? i.checked : i.type === 'range' || k === 'hook.secs' ? +i.value : i.value); if (k === 'hook.text' && i.value) { C.hook.on = true; controles(); } mudou(); if (k === 'cutSilence') lista(); if (k === 'split.ini') $('#iniTx').textContent = 'Começar em ' + hms(C.split.ini); });
for (const s of $$('[data-s]')) s.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !C) return; lembrar(); poe(s.dataset.s, b.dataset.v); if (s.dataset.s === 'mode') { if (C.mode === 'split') dividir(); else Object.assign(C, { x: .5, y: .5, zoom: 1 }); if (C.split) alturaLegenda(); } if (s.dataset.s === 'format') { const [W, H] = Render.FMT[C.format]; cv.width = W / 2; cv.height = H / 2; if (C.split) alturaLegenda(); } controles(); mudou(); });
function estilos() {
  $('#styles').replaceChildren(...Object.entries(Render.STYLES).map(([k, s]) => { const c = el('canvas', { width: 280, height: 112 }), x = c.getContext('2d'), t = k === 'palavra' ? ['Corte'] : ['Olha', 'só', 'isso'];
    if (k === 'impacto') t.shift(); const g = { w: t.map(w => ({ t: s.upper ? w.toUpperCase() : w })) }; x.translate(0, -84); Render.paint(x, Render.capPrims(g, t.length - 1, { cap: { ...s, style: k, size: Math.min(s.size, 86) * (k === 'limpa' ? 2.4 : k === 'revela' ? 2.5 : k === 'impacto' ? 1.9 : 1.95), y: .5 } }, 280, 280));
    return el('button', { onclick: () => { if (!C) return; lembrar(); Object.assign(C.cap, { style: k, on: true, size: s.size, max: s.max, upper: s.upper, color: s.color, hi: s.hi }); controles(); mudou(); } }, c, s.nome); }));
  [...$('#styles').children].forEach((b, i) => b.dataset.v = Object.keys(Render.STYLES)[i]);
}
$('#bApply').onclick = () => { lembrar(); const { format, mode, split, x, y, zoom, cutSilence, volume, handle, cap } = C, { text, ...hook } = C.hook; P.prefs = clone({ format, mode, split, x, y, zoom, cutSilence, volume, handle, cap, hook }); for (const c of P.clips) { const t = c.hook.text; Object.assign(c, clone(P.prefs)); c.hook.text = t; } lista(); mudou(); toast('Visual aplicado em todos os cortes.'); };

/* ---------- texto ---------- */
let spans = [];
function textos() {
  $('#noCap').hidden = !C || palavras(C).some(w => w.w && w.e > C.start && w.s < C.end); spans = [];
  if (!C) return $('#words').replaceChildren();
  const a = Math.max(0, C.start - 12), b = C.end + 12, f = document.createDocumentFragment();
  palavras(C).forEach((w, i) => { if (w.e < a || w.s > b) return; const s = el('span', { textContent: w.w || w.old || '(vazio)', className: (w.e <= C.start || w.s >= C.end ? 'out' : '') + (w.w ? '' : ' del') }); s.onclick = () => { vid.pause(); ir(w.s + .01); }; s.ondblclick = () => editar(s, w); spans.push([s, w]); f.append(s, ' '); });
  $('#words').replaceChildren(f);
}
function editar(s, w) { const i = el('input', { value: w.w }); s.replaceWith(i); i.select(); i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { i.value = w.w; i.blur(); } }; i.onblur = () => { const v = i.value.trim(); if (v !== w.w) { lembrar(); if (!v) w.old = w.w; w.w = v; w.ed = 1; wordsSujo = true; mudou(); } textos(); }; }

/* ---------- escrever a fala e traduzir ---------- */
const palavras = c => c.capLang && c.tr?.[c.capLang] ? c.tr[c.capLang].words : P.words;
const falaDe = c => P.words.filter(w => { const m = (w.s + w.e) / 2; return w.w && m >= c.start && m <= c.end; });
const sig = c => falaDe(c).map(w => w.w).join(' ');
const velha = c => !!c.capLang && c.tr?.[c.capLang]?.sig !== sig(c);
const ouvido = c => P.heard.some(([s, e]) => s <= c.start + .4 && e >= c.end - .4);
const rodando = t => jobs.find(j => j.type === t && j.status === 'rodando' && j.projectId === P?.id);
const NOME = { pt: 'português', en: 'inglês', es: 'espanhol', fr: 'francês', it: 'italiano', de: 'alemão' };
const partesOk = new Map();
function infoLegenda() {
  if (!P) return; const f = rodando('transcrever'), t = rodando('traduzir'), tem = C && falaDe(C).length;
  $('#bFala').disabled = !P.hasAudio || !!f || !C; $('#bFalaT').disabled = !P.hasAudio || !!f;
  $('#falaInfo').textContent = !P.hasAudio ? 'Este vídeo não tem áudio.' : !C ? '' : ouvido(C) ? 'A fala deste corte foi escrita pelo programa.' : tem ? 'Este corte ainda usa a legenda pronta. Clique em "Escrever este corte" para o programa ouvir a fala.' : 'Este corte está sem legenda. Clique em "Escrever este corte".';
  if (C) $('#capLang').value = C.capLang || '';
  const v = C && velha(C), l = NOME[C?.capLang];
  $('#bTrad').hidden = !v || !!t || !!f || !tem; $('#bTrad').textContent = C?.tr?.[C.capLang] ? 'Atualizar tradução' : 'Traduzir';
  $('#trInfo').textContent = !C?.capLang ? '' : f && v ? 'A tradução começa quando a fala terminar de ser escrita.' : t && v ? 'Traduzindo…' : !C.tr?.[C.capLang] ? `Falta traduzir para ${l}.` : v ? 'O texto da fala mudou depois da tradução.' : `Legenda em ${l}. Confira o resultado na aba Texto.`;
  const k = [f, t].filter(Boolean).map(j => j.id + j.stage + Math.round((j.progress || 0) * 100)).join();
  if (infoLegenda.k !== k) { infoLegenda.k = k; $('#iaJobs').replaceChildren(...[f, t].filter(Boolean).map(cartao)); }
}
async function escrever(cs) { // cs: cortes; sem cs, o vídeo inteiro
  const lang = $('#fLang').value, quality = $('#fQual').value;
  await api('POST', `projects/${P.id}/transcribe`, { lang, quality, ranges: cs && cs.map(c => [c.start, c.end]), title: !cs ? 'Vídeo inteiro' : cs.length > 1 ? `Fala de ${cs.length} cortes` : cs[0].title });
  P.lang = lang; P.quality = quality; poll();
}
async function receber(j) {
  const id = P.id, l = await api('GET', `jobs/${j.id}/partes`), de = partesOk.get(j.id) || 0; partesOk.set(j.id, l.length);
  if (P?.id !== id || recebidoAntes.has(j.id)) return;
  if (!de) lembrar();
  if (j.type === 'transcrever') {
    for (const x of l.slice(de)) { P.words = [...P.words.filter(w => { const m = (w.s + w.e) / 2; return m < x.s || m > x.e; }), ...x.words].sort((a, b) => a.s - b.s); P.heard.push([x.s, x.e]); }
    wordsSujo = true;
  } else for (const x of l) { const c = P.clips.find(c => c.id === x.clipId); if (c) (c.tr ||= {})[x.to] = x.tr; }
  mudou(); textos(); lista();
}
async function fimFala(j) {
  if (j.status !== 'pronto') { if (j.error) toast(j.error); return; }
  if (j.inteiro && P.clips.every(c => !c.edit && !c.manual)) achar(true); else toast('Fala escrita. Confira na aba Texto.');
  await traduzir(P.clips.filter(velha)).catch(e => toast(e.message));
}
async function traduzir(cs) {
  cs = cs.filter(c => c.capLang && falaDe(c).length); if (!cs.length || rodando('transcrever')) return infoLegenda();
  for (const to of new Set(cs.map(c => c.capLang))) { const g = cs.filter(c => c.capLang === to); await api('POST', `projects/${P.id}/translate`, { from: P.lang, to, title: g.length > 1 ? `Tradução de ${g.length} cortes` : 'Tradução para ' + NOME[to], itens: g.map(c => ({ clipId: c.id, sig: sig(c), words: falaDe(c).map(({ w, s, e }) => ({ w, s, e })) })) }); }
  poll();
}
const corrigido = cs => P.words.some(w => w.ed && (!cs || cs.some(c => w.e > c.start && w.s < c.end)));
const pedir = async cs => { if (corrigido(cs) && !confirm('Escrever de novo apaga as correções que você fez no texto. Continuar?')) return; try { await salvar(); await escrever(cs); } catch (e) { toast(e.message); } };
$('#bFala').onclick = () => C && pedir([C]); $('#bFalaT').onclick = () => pedir();
const poeIdioma = async (cs, l) => { lembrar(); for (const c of cs) c.capLang = l === P.lang ? '' : l; mudou(); textos(); try { await salvar(); await traduzir(cs.filter(velha)); } catch (e) { toast(e.message); } };
$('#capLang').onchange = e => C && poeIdioma([C], e.target.value);
$('#bTrAll').onclick = () => C && poeIdioma(P.clips, C.capLang || '');
$('#bTrad').onclick = async () => { if (C.tr?.[C.capLang]?.words.some(w => w.ed) && !confirm('Traduzir de novo apaga as correções que você fez na tradução. Continuar?')) return; try { await salvar(); await traduzir([C]); } catch (e) { toast(e.message); } };
$('#bSrt').onclick = () => $('#srt').click();
$('#srt').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const { words } = await api('POST', `projects/${P.id}/captions`, await f.text(), true); lembrar(); P.words = words; P.heard = []; wordsSujo = true; mudou(); textos(); toast('Legenda importada.'); } catch (e) { toast(e.message); } };

/* ---------- abas e botões ---------- */
function aba(g, t) { const n = $(`.tabs[data-g=${g}]`); for (const b of n.children) b.classList.toggle('on', b.dataset.t === t); for (const p of n.parentNode.querySelectorAll('[data-p]')) p.hidden = p.dataset.p !== t; }
for (const n of $$('.tabs')) n.onclick = e => { if (e.target.dataset.t) { aba(n.dataset.g, e.target.dataset.t); sujo = true; if (e.target.dataset.t === 'exp') exportados(); } };
$('#bHome').onclick = home; $('#pTitle').oninput = e => { P.title = e.target.value; mudou(); }; $('#bUndo').onclick = desfazer; $('#bFind').onclick = () => achar(); $('#bDir').onclick = () => abrirPasta(); $('#bTroca').onclick = () => trocar();
$('#bNew').onclick = () => { lembrar(); const s = clamp(vid.currentTime, 0, Math.max(0, P.duration - 2)), c = novo({ start: s, end: Math.min(P.duration, s + 30), title: 'Corte em ' + hms(s), manual: true }); P.clips.push(c); escolher(c); mudou(); };
/* pasta onde os cortes são salvos */
let pasta = {};
const abrirPasta = () => api('POST', 'reveal').catch(e => toast(e.message));

/* ---------- mandar para as redes ---------- */
const REDES = [
  ['TikTok', 'https://www.tiktok.com/tiktokstudio/upload'], ['YouTube', 'https://www.youtube.com/upload'],
  ['Instagram', 'https://www.instagram.com/'], ['Facebook', 'https://www.facebook.com/reels/create'],
  ['Kwai', null], ['X', 'https://x.com/compose/post'], // o Kwai publica pelo celular
];
const COMUNS = new Set('que com para por uma uns umas dos das nos nas pelo pela mais mas como quando onde porque isso isto esse essa este esta esses essas aquele aquela aqui ali voce voces ele ela eles elas gente nosso nossa meu minha seu sua dele dela muito muita muitos tudo todo toda todos nada cada outro outra outros sobre entre sem ate depois antes entao tambem ainda agora hoje sempre nunca bem bom boa ser era foi sao esta estava estar tem tinha ter vai vou vamos fazer faz fez falar falando fala dizer disse pode posso quer quero sabe saber coisa coisas pessoa pessoas so ja nao sim qual quem tipo assim the and that this with have from they what your about just like when there para los las una como pero esto este porque muy todo'.split(' '));
const semAcento = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
// Sugestão de texto: a frase do título e hashtags com as palavras que mais aparecem no corte.
function textoPost(c) {
  const ws = palavras(c).filter(w => w.w && w.e > c.start && w.s < c.end), n = {};
  let t = (c.hook.on && c.hook.text.trim() || c.title).replace(/\s+/g, ' ');
  if (/…$/.test(t)) { let f = ''; for (const w of ws) { if ((f + ' ' + w.w).length > 95) break; f += (f ? ' ' : '') + w.w; if (/[.?!…]$/.test(w.w) && f.length > 15) break; } if (f.length > 15) t = f.charAt(0).toUpperCase() + f.slice(1); }
  for (const w of ws) { const k = semAcento(w.w); if (k.length > 4 && !COMUNS.has(k) && !/^\d+$/.test(k)) n[k] = (n[k] || 0) + 1 + (semAcento(t).includes(k) ? 1 : 0); }
  const tags = Object.entries(n).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 4).map(x => '#' + x[0]);
  return `${t}${credito()}\n\n${[...tags, '#cortes'].join(' ')}`;
}

/* aviso de direitos autorais, pela licença que o site informa */
const ehCC = () => /creative commons/i.test(P.licenca || '');
const credito = () => ehCC() ? `\n\nCréditos: ${P.uploader || 'autor original'} (CC BY)\nVídeo original: ${P.url}` : '';
function avisoDireitos(c) {
  const [k, t, d] = !P.url ? ['talvez', 'Não dá para saber', 'O vídeo veio do seu computador. Se não for seu, precisa de autorização.']
    : P.licenca === undefined ? ['talvez', 'Conferindo os direitos autorais…', '']
    : ehCC() ? ['nao', 'Liberado para usar (Creative Commons)', 'Precisa dar o crédito, que já está no texto.']
    : ['sim', 'Tem direitos autorais', `É de ${P.uploader || 'outra pessoa'}. Se não for seu, peça autorização antes de publicar.`];
  return el('div', { className: 'dirs ' + k }, el('b', { textContent: t }), d, c && apoioDe(c) && !/creative commons/i.test(apoioDe(c).licenca || '') ? ' O segundo vídeo também tem dono: use um seu ou liberado.' : '');
}
// Vídeos abertos em versões antigas não têm a licença gravada: pergunta ao site uma vez.
async function buscaLicenca() {
  if (!P?.url || P.licenca !== undefined || buscaLicenca.id === P.id) return; const p = P; buscaLicenca.id = p.id;
  try { p.licenca = (await api('POST', `projects/${p.id}/licenca`)).licenca; } catch { p.licenca = null; }
  if (P === p) exportados();
}
async function mandar(x, c, nome, url, texto, botao) {
  let copiou = true; try { await navigator.clipboard.writeText(texto); } catch { copiou = false; }
  if (url) window.open(url, '_blank', 'noopener');
  setTimeout(() => api('POST', `projects/${P.id}/reveal`, { exp: x.id }).catch(e => toast(e.message)), url ? 1500 : 0); // a pasta abre por cima do navegador
  toast(url ? `${copiou ? 'Texto copiado. ' : ''}Arraste o vídeo da pasta para a página do ${nome}.` : 'O Kwai publica pelo celular. Mande o vídeo da pasta para o seu telefone.');
  if (c) { ((c.enviado ||= {})[x.id] ||= {})[nome] = Date.now(); botao.classList.add('ja'); mudou(); }
}
async function exportados() {
  if (!P) return; buscaLicenca(); const id = P.id, l = (await api('GET', `projects/${id}/exports`).catch(() => [])).reverse(); if (P?.id !== id) return;
  $('#expAjuda').textContent = l.length ? 'Clique na rede. A página de envio e a pasta abrem juntas: arraste o vídeo para a página e cole o texto com Ctrl+V.' : 'Os cortes exportados aparecem aqui, com os botões para mandar para as redes.';
  $('#exps').replaceChildren(...l.map(x => {
    const c = P.clips.find(c => c.id === x.clipId), t = el('textarea', { rows: 4, value: c ? c.post ?? textoPost(c) : x.title + credito() + '\n\n#cortes', ariaLabel: 'Texto da postagem' });
    t.oninput = () => { if (c) { c.post = t.value; mudou(); } };
    return el('div', { className: 'exp' }, el('b', { textContent: x.file.replace(/\.mp4$/, '') }), el('small', { textContent: new Date(x.when).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) }), avisoDireitos(c), t,
      el('div', { className: 'redes' }, ...REDES.map(([nome, url]) => { const b = el('button', { textContent: nome, className: c?.enviado?.[x.id]?.[nome] ? 'ja' : '', onclick: () => mandar(x, c, nome, url, t.value, b) }); return b; })),
      el('div', { className: 'lin' }, el('button', { textContent: 'Copiar texto', onclick: async () => { try { await navigator.clipboard.writeText(t.value); toast('Texto copiado.'); } catch { t.select(); toast('Aperte Ctrl+C para copiar.'); } } }),
        el('button', { textContent: 'Ver na pasta', onclick: () => api('POST', `projects/${P.id}/reveal`, { exp: x.id }).catch(e => toast(e.message)) })));
  }));
}
const mostraPasta = p => { pasta = p; $('#dirTx').textContent = p.exportDir; $('#bTroca').hidden = !p.podeEscolher; };
async function trocar() { $('#bTroca').disabled = true; try { const p = await api('POST', 'pasta'); mostraPasta(p); if (!p.cancelou) toast('Os próximos cortes vão para essa pasta.'); return !p.cancelou; } catch (e) { toast(e.message); return false; } finally { $('#bTroca').disabled = false; } }
const temPasta = async () => pasta.escolhida || !pasta.podeEscolher || trocar(); // pergunta só na primeira exportação
const pronto = cs => { const s = cs.find(c => usaOutro(c) && !apoioDe(c)); if (s) { toast(`Escolha o segundo vídeo da tela dividida em "${s.title}", na aba Quadro.`); return false; } const f = cs.find(c => c.cap.on && c.capLang && !c.tr?.[c.capLang] && falaDe(c).length); if (f) toast(`Falta traduzir a legenda de "${f.title}". Espere terminar ou escolha "Igual à fala".`); return !f; };
const exportar = async c => { const r = Render.ranges(c, P.words), [W, H] = Render.FMT[c.format]; await api('POST', `projects/${P.id}/export`, { clipId: c.id, title: c.title, ranges: r, W, H, mode: c.mode, split: c.split, x: c.x, y: c.y, zoom: c.zoom, volume: c.volume, ass: Render.ass(c, palavras(c), r) }); };
$('#bExp').onclick = async () => { try { if (!pronto([C]) || !await temPasta()) return; await exportar(C); aba('r', 'exp'); poll(); } catch (e) { toast(e.message); } };
$('#bAll').onclick = async () => { try { if (!pronto(P.clips) || !await temPasta()) return; for (const c of P.clips) await exportar(c); aba('r', 'exp'); poll(); } catch (e) { toast(e.message); } };

/* ---------- tocar ---------- */
const tocar = () => { if (!C) return; if (!vid.paused) return vid.pause(); if (vid.currentTime < C.start - .05 || vid.currentTime >= C.end - .08) ir(R[0][0]); vid.play().catch(() => {}); };
$('#bPlay').onclick = tocar; $('#bStart').onclick = () => C && ir(R[0][0]); vid.onplay = vid.onpause = () => { $('#bPlay').textContent = vid.paused ? 'Tocar' : 'Pausar'; sujo = true; }; for (const e of ['seeked', 'loadeddata', 'timeupdate']) vid.addEventListener(e, () => sujo = true);
vid.onerror = () => { if (P && vid.getAttribute('src')) toast('Não consegui mostrar este vídeo.'); };
function borda(q, t) { if (!C) return; lembrar('borda' + q); C.edit = true; if (q === 'start') C.start = clamp(t, 0, C.end - 1); else C.end = clamp(t, C.start + 1, P.duration); mudou(); lista(); textos(); }
$('#bIn').onclick = () => borda('start', vid.currentTime); $('#bOut').onclick = () => borda('end', vid.currentTime);
const zoomTl = (k, m = vid.currentTime) => { const a = view[1] - view[0], n = clamp(a * k, 3, P.duration); m = clamp(m, ...view); const s = clamp(m - (m - view[0]) * n / a, 0, P.duration - n); view = [s, s + n]; sujo = true; };
$('#bZi').onclick = () => zoomTl(.6); $('#bZo').onclick = () => zoomTl(1.7); $('#bFit').onclick = () => C && ver();
addEventListener('keydown', e => {
  if (!P || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return desfazer(); } if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase(); if (k === ' ') { e.preventDefault(); if (e.target.blur) e.target.blur(); tocar(); } else if (k === 'i') borda('start', vid.currentTime); else if (k === 'o') borda('end', vid.currentTime);
  else if ((k === 'arrowleft' || k === 'arrowright') && e.target.type !== 'range') { vid.pause(); ir(vid.currentTime + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)); }
});
addEventListener('keyup', e => { if (e.key === ' ' && P && e.target.tagName === 'BUTTON') e.preventDefault(); });

/* ---------- arrastar o enquadramento ---------- */
cv.onpointerdown = e => { if (!C) return; cv.setPointerCapture(e.pointerId); lembrar(); const b = cv.getBoundingClientRect(), k = cv.width / b.width; let w = cv.width, h = cv.height;
  escolhePainel(e); if (C.mode === 'split') [, , w, h] = Render.partes(w, h)[painel];
  const q = quadroDe(), o = { x: q.x, y: q.y, a: e.clientX, b: e.clientY }, f = usaOutro(C) && painel === (C.split.onde || 'b') && vid2.videoWidth ? vid2 : vid, p = Render.place(q, f.videoWidth, f.videoHeight, w, h, C.mode === 'crop' || C.mode === 'split'), sx = w - p.w, sy = h - p.h;
  cv.onpointermove = e => { if (Math.abs(sx) > 1) q.x = clamp(o.x + (e.clientX - o.a) * k / sx, 0, 1); if (Math.abs(sy) > 1) q.y = clamp(o.y + (e.clientY - o.b) * k / sy, 0, 1); controles(); mudou(); }; };
// Descobre em qual parte da tela dividida o mouse está.
function escolhePainel(e) { if (C.mode !== 'split') return; const b = cv.getBoundingClientRect(), v = (cv.width > cv.height ? (e.clientX - b.left) / b.width : (e.clientY - b.top) / b.height) < .5 ? 'a' : 'b'; if (v !== painel) { painel = v; controles(); sujo = true; } }
cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = null; };
cv.addEventListener('wheel', e => { if (!C) return; e.preventDefault(); lembrar('roda'); escolhePainel(e); const q = quadroDe(); q.zoom = clamp(q.zoom * Math.exp(-e.deltaY / 900), 1, 4); controles(); mudou(); }, { passive: false });

/* ---------- linha do tempo ---------- */
const tX = (t, w) => (t - view[0]) / (view[1] - view[0]) * w, Xt = (x, w) => view[0] + x / w * (view[1] - view[0]);
let arr = null;
const qual = e => { const b = tl.getBoundingClientRect(), x = e.clientX - b.left; if (!C) return ['cab', x, b.width]; const ds = Math.abs(x - tX(C.start, b.width)), de = Math.abs(x - tX(C.end, b.width)); return [Math.min(ds, de) < 9 ? (ds < de ? 'start' : 'end') : 'cab', x, b.width]; };
tl.onpointerdown = e => { if (!P) return; tl.setPointerCapture(e.pointerId); const [q, x, w] = qual(e); arr = q; vid.pause(); if (q === 'cab') ir(Xt(x, w)); };
tl.onpointermove = e => { if (!P) return; const [q, x, w] = qual(e); if (!arr) { tl.style.cursor = q === 'cab' ? 'default' : 'ew-resize'; return; } const t = Xt(clamp(x, 0, w), w); if (arr === 'cab') ir(t); else { borda(arr, t); ir(C[arr] - (arr === 'end' ? .05 : 0)); } };
tl.onpointerup = tl.onpointercancel = () => arr = null;
tl.addEventListener('wheel', e => { if (!P) return; e.preventDefault(); if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const n = view[1] - view[0], s = clamp(view[0] + (e.deltaX || e.deltaY) / 900 * n, 0, P.duration - n); view = [s, s + n]; sujo = true; } else zoomTl(Math.exp(e.deltaY / 500), Xt(e.offsetX, tl.clientWidth)); }, { passive: false });
const ovIr = e => { const b = ov.getBoundingClientRect(), t = clamp((e.clientX - b.left) / b.width, 0, 1) * P.duration, n = view[1] - view[0], s = clamp(t - n / 2, 0, P.duration - n); view = [s, s + n]; vid.pause(); ir(t); };
ov.onpointerdown = e => { ov.setPointerCapture(e.pointerId); const c = P.clips.find(c => { const b = ov.getBoundingClientRect(), t = (e.clientX - b.left) / b.width * P.duration; return t >= c.start && t <= c.end; }); if (c && c !== C) escolher(c); else ovIr(e); }; ov.onpointermove = e => { if (e.buttons) ovIr(e); };
function tela(c) { const r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = w * r; c.height = h * r; } const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); return [x, w, h]; }
function linha() {
  let [x, w, h] = tela(tl); const t = vid.currentTime; x.fillStyle = '#0b1215'; x.fillRect(0, 0, w, h);
  const topo = 18, base = h - 26, mid = (topo + base) / 2, a = view[0], n = view[1] - view[0];
  const passo = [.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800].find(s => s / n * w > 70) || 3600; x.font = '11px Archivo'; x.fillStyle = '#9db2b9';
  for (let s = Math.ceil(a / passo) * passo; s < view[1]; s += passo) { const X = tX(s, w); x.fillText(hms(s, passo < 1), X + 4, 12); x.fillRect(X, 3, 1, 10); }
  if (C) { const s = tX(C.start, w), e = tX(C.end, w); x.fillStyle = '#263a43'; x.fillRect(s, topo, e - s, h - topo); }
  const mx = Math.max(60, ...(peaks.length < 1e5 ? peaks : [255]));
  for (let X = 0; X < w; X += 3) { const T = Xt(X, w), i = Math.floor(T * 20), j = Math.max(i + 1, Math.floor(Xt(X + 3, w) * 20)); let v = 0; for (let k = i; k < j; k++) v = Math.max(v, peaks[k] || 0); const H = Math.max(1, v / mx * (base - topo) * .46), on = R.some(([p, q]) => T >= p && T <= q); x.fillStyle = on ? '#8fd3c7' : '#48606a'; x.fillRect(X, mid - H, 2, H * 2); }
  if (n < 90) { x.font = '12px Archivo'; let lim = -9; for (const q of C ? palavras(C) : P.words) { if (!q.w || q.e < a || q.s > view[1]) continue; const X = tX(q.s, w); if (X < lim) continue; const on = t >= q.s && t < q.e; x.fillStyle = on ? '#ffc933' : '#cfdcdf'; x.fillText(q.w, X, h - 9); lim = X + x.measureText(q.w).width + 5; } }
  if (C) { x.fillStyle = '#ffc933'; for (const [q, d] of [[C.start, 0], [C.end, -5]]) { x.beginPath(); x.roundRect(tX(q, w) + d, topo, 5, h - topo, 2); x.fill(); } }
  const X = tX(t, w); x.fillStyle = '#fff'; x.fillRect(X - 1, 0, 2, h);
  [x, w, h] = tela(ov); const o = t => t / P.duration * w; x.fillStyle = '#0b1215'; x.fillRect(0, 0, w, h);
  for (const c of P.clips) { x.fillStyle = c === C ? '#ffc933' : '#4f7a78'; x.fillRect(o(c.start), 5, Math.max(3, o(c.end) - o(c.start)), h - 10); }
  x.strokeStyle = '#9db2b9'; x.strokeRect(o(view[0]) + .5, .5, Math.max(4, o(view[1]) - o(view[0]) - 1), h - 1); x.fillStyle = '#fff'; x.fillRect(o(t) - 1, 0, 2, h);
}
function quadro() {
  requestAnimationFrame(quadro); if (!P) return; const t = vid.currentTime;
  if (C && !vid.paused) {
    sujo = true; const i = R.findIndex(([, b]) => t < b - .01);
    if (i < 0) { vid.pause(); } else if (t < R[i][0] - .06 && !vid.seeking) vid.currentTime = R[i][0];
    if (t > view[1] || t < view[0]) { const n = view[1] - view[0], s = clamp(t - n * .1, 0, P.duration - n); view = [s, s + n]; }
  }
  acompanha(); if (!sujo) return; sujo = false;
  if (C) { const [W, H] = Render.FMT[C.format]; cx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); Render.frame(cx, vid.readyState > 1 ? vid : null, vid.videoWidth, vid.videoHeight, C, W, H, apoioDe(C) ? vid2 : null); if (C.mode === 'split' && vid.paused && !$('[data-p=quad]').hidden) { const [X, Y, w, h] = Render.partes(W, H)[painel]; cx.strokeStyle = '#ffc933'; cx.lineWidth = 8; cx.strokeRect(X + 6, Y + 6, w - 12, h - 12); } if (t >= C.start - .05 && t <= C.end + .05) Render.overlay(cx, C, G, Render.toOut(t, R), W, H); $('#tm').textContent = `${hms(Render.toOut(t, R), 1)} / ${hms(Render.total(R), 1)}`; }
  else { cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height); $('#tm').textContent = ''; }
  for (const [s, w] of spans) s.classList.toggle('at', t >= w.s && t < w.e); linha();
}
addEventListener('resize', () => sujo = true); addEventListener('beforeunload', () => { if (P) { fetch('/api/projects/' + P.id, { method: 'PUT', keepalive: true, headers: { 'x-tesoura': '1' }, body: JSON.stringify({ title: P.title, clips: P.clips }) }); } });
/* ---------- atualização do programa ---------- */
function mostraAtual(a) {
  $('#ver').textContent = a.versao ? 'Versão ' + a.versao : ''; $('#bVer').hidden = !a.versao || a.estado === 'dev' || a.estado === 'pronta' || a.estado === 'baixando';
  const k = a.estado + a.nova + a.progresso; if (mostraAtual.k === k) return; mostraAtual.k = k;
  for (const u of $$('.upd')) u.replaceChildren(...(a.estado === 'baixando' ? [`Baixando a versão ${a.nova}: ${a.progresso || 0}%`] : a.estado === 'pronta' ? [el('button', { className: 'pri', textContent: `Reiniciar e atualizar para ${a.nova}`, onclick: async () => { try { if (P) await salvar(); await api('POST', 'atualizacao/x/instalar'); toast('Atualizando. O programa fecha e abre de novo sozinho em cerca de 1 minuto.'); } catch (e) { toast(e.message); } } })] : []));
}
async function verAtual() { clearTimeout(verAtual.t); let a = {}; try { a = await api('GET', 'atualizacao'); mostraAtual(a); } catch {} if (a.estado !== 'dev') verAtual.t = setTimeout(verAtual, a.estado === 'baixando' ? 2000 : 15000); }
$('#bVer').onclick = async () => { $('#bVer').disabled = true; try { const a = await api('POST', 'atualizacao'); toast({ atualizado: 'Você já está na versão mais recente.', baixando: `Versão ${a.nova} encontrada. Baixando…`, erro: a.mensagem }[a.estado] || 'Procurando…'); verAtual(); } catch (e) { toast(e.message); } finally { $('#bVer').disabled = false; } };

quadro(); home().then(poll); verAtual();
