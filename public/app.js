const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const api = async (m, u, b, raw) => { const r = await fetch('/api/' + u, { method: m, headers: { 'x-tesoura': '1' }, body: raw ? b : b && JSON.stringify(b) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Algo deu errado. Tente de novo.'); return j; };
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
const hms = (s, d) => { s = Math.max(0, s); const m = Math.floor(s / 60), h = Math.floor(m / 60), x = d ? (Math.floor(s % 60 * 10) / 10).toFixed(1).padStart(4, '0') : String(Math.floor(s % 60)).padStart(2, '0'); return h ? `${h}:${String(m % 60).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3200); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), clone = o => JSON.parse(JSON.stringify(o));
const vid = $('#vid'), cv = $('#cv'), cx = cv.getContext('2d'), tl = $('#tl'), ov = $('#ov');
let BT = [], P = null, C = null, peaks = [], R = [], G = [], view = [0, 60], sujo = true, jobs = [], hist = [], wordsSujo = false;

/* ---------- tela inicial ---------- */
async function home() {
  if (P) { await salvar(); paraAmostra(); for (const v of [vid, vid2, mus]) { v.pause(); v.removeAttribute('src'); v.load(); } }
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
  for (const j of jobs) if (P && j.type !== 'achar' && j.projectId === P.id && j.partes > (partesOk.get(j.id) || 0)) await receber(j);
  for (const j of jobs) {
    if (j.status === 'rodando' || vistos.has(j.id)) continue; vistos.add(j.id); if (primeira) continue;
    if (j.type === 'importar' && j.status === 'pronto') { if (!P) { await abrir(j.projectId); if (j.warning) toast(j.warning); } }
    if (j.type === 'transcrever' && P?.id === j.projectId) await fimFala(j);
    if (j.type === 'traduzir' && P?.id === j.projectId) { if (j.status === 'pronto') toast('Legenda traduzida.'); else if (j.error) toast(j.error); }
    if (j.type === 'exportar' && P?.id === j.projectId && j.status === 'pronto') await exportados();
    if (j.type === 'achar') await fimBusca(j);
    if (j.type === 'rostos') fimRostos(j);
    if (j.type === 'apoio') await fimApoio(j);
    if (j.type === 'musica') await fimMusica(j);
    if (j.type === 'exportar') toast(j.status === 'pronto' ? 'Vídeo exportado: ' + j.file : j.error || 'Exportação cancelada.');
  }
  primeira = false;
  if (!P) $('#homeJobs').replaceChildren(...jobs.filter(j => j.type === 'importar' && (j.status === 'rodando' || j.status === 'erro')).map(cartao));
  else { const l = jobs.filter(j => j.type === 'exportar' && j.projectId === P.id && j.status !== 'pronto').reverse(); $('#expJobs').replaceChildren(...l.map(cartao)); infoLegenda(); { const a = jobs.find(j => j.type === 'musica' && j.status === 'rodando'); $('#musJobs').replaceChildren(...(a ? [cartao(a)] : [])); $('#bMus').disabled = !!a; } { const a = rodando('achar'); $('#acharJobs').replaceChildren(...(a ? [cartao(a)] : [])); $('#bFind').disabled = !!a; } { const a = rodando('rostos'); $('#rostoJobs').replaceChildren(...(a ? [cartao(a)] : [])); infoRosto(); } $('#apJobs').replaceChildren(...jobs.filter(j => j.type === 'apoio' && j.status === 'rodando').map(cartao)); }
  if (jobs.some(j => j.status === 'rodando')) poll.t = setTimeout(poll, 600);
}

/* ---------- projeto ---------- */
const visual = () => { const s = Render.STYLES.destaque; return { format: '9:16', mode: 'crop', x: .5, y: .5, zoom: 1, cutSilence: false, volume: true, handle: '', cap: { on: true, style: 'destaque', size: s.size, max: s.max, upper: s.upper, color: s.color, hi: s.hi, y: .7 }, hook: { on: false, style: 'box', size: 62, y: .16, secs: 5 } }; };
const novo = o => { const v = clone(P.prefs || visual()); const { gancho, ...r } = o; return { id: Math.random().toString(36).slice(2, 10), ...v, ...r, hook: { ...v.hook, text: gancho || o.title } }; };
async function abrir(id) {
  P = await api('GET', 'projects/' + id); await Render.ready; hist = []; peaks = P.hasAudio ? await fetch(`/media/${id}/peaks.json`).then(r => r.json()).catch(() => []) : [];
  $('#home').hidden = true; $('#ed').hidden = false; $('#pTitle').value = P.title; vid.src = `/media/${id}/video.mp4`;
  P.heard ||= P.captionSource === 'whisper' ? [[0, P.duration]] : []; $('#fLang').value = P.lang; $('#fQual').value = P.quality === 'site' ? 'precisa' : P.quality; C = null; estilos(); exportados(); await listaApoio(); await listaFontes(); await listaMusicas();
  for (const j of jobs) if (j.projectId === id && j.partes && j.type !== 'rostos') partesOk.set(j.id, j.partes); // já veio junto com o projeto
  if (P.clips.length) escolher(P.clips[0]);
  else { // primeira abertura com a legenda do site: ouve e escreve de novo só os cortes achados
    if (comIA()) { escolher(null); await procurar(true); } else { achar(true); await falaDosCortes(); }
  }
  poll();
}
let salvando;
function mudou(rot = true) { if (C) { R = Render.ranges(C, P.words); G = Render.groups(C, palavras(C), R); BT = Efeitos.batidas(palavras(C), C, R); Render.overlay.T = Render.total(R); VM = musicaDe(C) ? Musica.curva(C.musica, R, peaks) : []; infoLegenda(); infoRosto(); $('#silInfo').textContent = C.cutSilence ? `Tira ${(C.end - C.start - Render.total(R)).toFixed(1).replace('.', ',')} s de silêncio deste corte.` : ''; } sujo = true; garanteRostos(); if (rot) { $('#saved').textContent = 'Salvando…'; clearTimeout(salvando); salvando = setTimeout(salvar, 700); } }
async function salvar() { clearTimeout(salvando); if (!P) return; const b = { title: P.title, clips: P.clips, prefs: P.prefs }; if (wordsSujo) Object.assign(b, { words: P.words, heard: P.heard }); wordsSujo = false; try { await api('PUT', 'projects/' + P.id, b); $('#saved').textContent = 'Salvo'; } catch { $('#saved').textContent = 'Não salvou'; } }
let ultimo = 0, ultK = '';
function lembrar(k = '') { const n = Date.now(); if (k && k === ultK && n - ultimo < 900) { ultimo = n; return; } ultK = k; ultimo = n; hist.push(JSON.stringify({ c: P.clips, w: P.words, id: C?.id })); if (hist.length > 60) hist.shift(); }
function desfazer() { const h = hist.pop(); if (!h) return toast('Nada para desfazer.'); const o = JSON.parse(h); P.clips = o.c; P.words = o.w; wordsSujo = true; ultK = ''; escolher(P.clips.find(c => c.id === o.id) || P.clips[0] || null, true); mudou(); }
const falaDosCortes = async () => { if (P.captionSource === 'site' && P.quality !== 'site' && P.hasAudio) try { await salvar(); await escrever(P.clips); } catch (e) { toast(e.message); } };
/* achar cortes: com a IA ligada, pelo assunto; sem ela, pelas regras de highlights.js */
const comIA = () => pasta.ia && P.words.filter(w => w.w).length > 15;
let busca = null; // { id, auto, frases } da procura em andamento
async function procurar(auto) {
  if (!comIA()) return achar(auto); if (busca?.projeto === P.id) return;
  const [min, max] = $('#alvo').value.split(',').map(Number), frases = Achar.frases(P.words), tema = $('#tema').value.trim();
  try { const j = await api('POST', `projects/${P.id}/achar`, { min, max, tema, frases: frases.map(({ s, e, t }) => ({ s, e, t })) }); busca = { id: j.id, projeto: P.id, auto, frases, tema }; poll(); }
  catch (e) { toast(e.message); if (auto) { achar(true); await falaDosCortes(); } }
}
async function fimBusca(j) {
  if (busca?.id !== j.id) return; const b = busca; busca = null; if (P?.id !== b.projeto) return;
  const l = j.status === 'pronto' ? await api('GET', `jobs/${j.id}/partes`) : []; if (P?.id !== b.projeto) return;
  if (l.length) {
    if (P.clips.length) lembrar();
    P.clips = [...P.clips.filter(c => c.manual || c.edit), ...l.map(x => novo({ ...Achar.limites(b.frases[x.a], b.frases[x.b], P.duration), title: x.titulo, gancho: x.gancho, why: x.motivo, score: x.nota, ia: 1 }))];
    escolher(P.clips.find(c => !c.manual && !c.edit)); mudou(); toast(l.length + (l.length === 1 ? ' corte escolhido pela IA.' : ' cortes escolhidos pela IA.'));
  } else {
    toast(j.error || (j.status === 'cancelado' ? 'Procura cancelada.' : b.tema ? 'A IA não achou trechos sobre esse tema.' : 'A IA não achou trechos bons com essa duração. Tente outra.'));
    if (!b.auto) return; achar(true); // na primeira abertura, usa o jeito simples para não ficar sem nada
  }
  if (b.auto) await falaDosCortes();
}
function mostraIA() {
  const l = pasta.ia; $('#tema').hidden = !l; $('#iaTx').replaceChildren(l ? 'Escolhe pelo assunto, com a IA do Google. ' : 'Hoje escolhe por palavras e tom de voz. ', el('button', { type: 'button', textContent: l ? 'Mudar' : 'Ligar a IA que entende o assunto', onclick: () => { $('#iaErr').textContent = ''; $('#iaChave').value = ''; $('#iaTira').hidden = !pasta.ia; $('#iaOk').textContent = pasta.ia ? 'Trocar a chave' : 'Ligar a IA'; $('#dIA').showModal(); } }));
}
$('#iaFora').onclick = () => $('#dIA').close();
$('#iaTira').onclick = async () => { try { mostraPasta(await api('DELETE', 'ia')); $('#dIA').close(); toast('IA desligada. A chave foi apagada deste computador.'); } catch (e) { $('#iaErr').textContent = e.message; } };
$('#fIA').onsubmit = async e => { e.preventDefault(); $('#iaOk').disabled = true; $('#iaErr').textContent = ''; try { mostraPasta(await api('POST', 'ia', { chave: $('#iaChave').value })); $('#iaChave').value = ''; $('#dIA').close(); toast('IA ligada. Clique em Achar cortes.'); } catch (e) { $('#iaErr').textContent = e.message; } finally { $('#iaOk').disabled = false; } };
$('#dIA').addEventListener('keydown', e => e.stopPropagation());
function achar(auto) {
  const [min, max] = $('#alvo').value.split(',').map(Number); let r = Achar.achar({ words: P.words, peaks, duration: P.duration, min, max });
  if (!r.length) { if (!auto) return toast('Não achei trechos com essa duração. Tente uma duração menor.'); r = [{ start: 0, end: Math.min(P.duration, max), title: P.title.slice(0, 60), why: 'início do vídeo' }]; }
  if (P.clips.length) lembrar();
  P.clips = [...P.clips.filter(c => c.manual || c.edit), ...r.map(novo)]; escolher(P.clips.find(c => !c.manual && !c.edit) || P.clips[0]); mudou(); if (!auto) toast(r.length + (r.length === 1 ? ' corte encontrado.' : ' cortes encontrados.'));
}
function escolher(c, parado) {
  C = c; if (c) { c.fx = { ...Efeitos.PADRAO, ...c.fx }; c.cap.anim ||= ''; c.musica = { ...Musica.PADRAO, ...c.musica }; } const [W, H] = Render.FMT[c?.format || '9:16']; cv.width = W / 2; cv.height = H / 2; lista(); controles(); mudou(false); textos();
  if (c && !parado) { vid.pause(); ir(c.start); ver(); vid.addEventListener('seeked', filtros, { once: true }); }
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

/* seguir o rosto: o enquadramento acompanha quem fala e muda junto com a câmera */
const podeSeguir = c => c?.mode === 'crop' || usaOutro(c), segue = c => !!c?.seguir && podeSeguir(c);
const cobreRosto = c => !!c.rosto && c.rosto.s <= c.start + .05 && c.rosto.e >= c.end - .05;
const segsDe = c => segue(c) && cobreRosto(c) ? c.rosto.segs : null;
const falhouRosto = new Map(), pedindoRosto = new Set(); // evita pedir de novo o que falhou ou já está na fila
const chaveR = c => c.start.toFixed(1) + '-' + c.end.toFixed(1);
let tRosto; const garanteRostos = () => { clearTimeout(tRosto); tRosto = setTimeout(async () => {
  if (!P) return; const cs = P.clips.filter(c => segue(c) && !cobreRosto(c) && !pedindoRosto.has(c.id) && falhouRosto.get(c.id) !== chaveR(c)); if (!cs.length) return;
  for (const c of cs) pedindoRosto.add(c.id); // folga de 5 s de cada lado: ajustar um pouco o corte não exige procurar de novo
  try { const j = await api('POST', `projects/${P.id}/rostos`, { trechos: cs.map(c => ({ id: c.id, s: Math.max(0, c.start - 5), e: Math.min(P.duration, c.end + 5) })) }); garanteRostos.ids = { ...garanteRostos.ids, [j.id]: cs }; poll(); }
  catch (e) { for (const c of cs) { pedindoRosto.delete(c.id); falhouRosto.set(c.id, chaveR(c)); } toast(e.message); }
}, 900); };
function fimRostos(j) {
  const cs = garanteRostos.ids?.[j.id] || []; for (const c of cs) { pedindoRosto.delete(c.id); if (!cobreRosto(P?.clips.find(x => x.id === c.id) || c)) falhouRosto.set(c.id, chaveR(c)); }
  if (j.status !== 'pronto' && j.error) toast(j.error); if (j.status === 'cancelado') { for (const c of cs) { const v = P?.clips.find(x => x.id === c.id); if (v && !cobreRosto(v)) v.seguir = false; } if (C) controles(); }
  mudou();
}
function infoRosto() {
  if (!C) return; $('#segueBox').hidden = !podeSeguir(C); const on = segue(C), s = segsDe(C)?.filter(s => s.e > C.start && s.s < C.end), com = s?.filter(s => s.k), f = C.mode === 'crop' || painel !== (C.split?.onde || 'b');
  $('#segueTx').textContent = !on ? 'O quadro acompanha o rosto e muda junto com a câmera.' : !s ? (falhouRosto.has(C.id) && !pedindoRosto.has(C.id) ? 'Não deu certo. Desmarque e marque para tentar de novo.' : 'Procurando os rostos…') : !com.length ? 'Não achei rosto neste corte. Ficou o enquadramento manual.' : `Seguindo o rosto${s.length > 1 ? ` em ${com.length} de ${s.length} cenas` : ''}. ${com.length < s.length ? 'Nas outras, vale a posição ajustada na mão.' : ''}`;
  for (const k of ['x', 'y']) $(`[data-k="${k}"]`).disabled = !!on && f && !!com?.length && com.length === s.length;
}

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
  carregaMus(); { const m = musicaDe(C); $('#musOp').hidden = !m; for (const b of $$('#musicas .nm')) b.classList.toggle('on', b.dataset.v === (m?.id || '')); const i = $('[data-k="musica.ini"]'); i.max = m ? Math.max(0, Math.floor(m.duration - 1)) : 0; i.value = C.musica.ini; $('#musIniTx').textContent = 'Começar em ' + hms(C.musica.ini); }
  carregaV2(); $('#bFonteDel').hidden = !Render.FONTS[C.cap.font]?.minha; { const f = Render.FONTS[C.cap.font] ? C.cap.font : Render.STYLES[C.cap.style].font; for (const b of $('#fontes').children) b.classList.toggle('on', b.dataset.v === f); }
  for (const b of $('#filtros').children) b.classList.toggle('on', b.dataset.v === (C.fx.filtro || '')); $('#forcaL').hidden = !C.fx.filtro; $('#divide').hidden = C.mode !== 'split'; const lado = C.format === '16:9';
  for (const b of $('#painel').children) { b.classList.toggle('on', b.dataset.v === painel); b.textContent = b.dataset.v === 'a' ? (lado ? 'Esquerda' : 'Em cima') : lado ? 'Direita' : 'Embaixo'; }
}
for (const i of $$('[data-k]')) i.addEventListener('input', () => { if (!C) return; const k = i.dataset.k; lembrar(k); poe(k, i.type === 'checkbox' ? i.checked : i.type === 'range' || k === 'hook.secs' ? +i.value : i.value); if (k === 'hook.text' && i.value) { C.hook.on = true; controles(); } if (k === 'seguir') falhouRosto.delete(C.id); mudou(); if (k === 'cutSilence') lista(); if (k === 'musica.ini') $('#musIniTx').textContent = 'Começar em ' + hms(C.musica.ini); if (k === 'split.ini') $('#iniTx').textContent = 'Começar em ' + hms(C.split.ini); });
for (const s of $$('[data-s]')) s.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !C) return; lembrar(); poe(s.dataset.s, b.dataset.v); if (s.dataset.s === 'mode') { if (C.mode === 'split') dividir(); else Object.assign(C, { x: .5, y: .5, zoom: 1 }); if (C.split) alturaLegenda(); } if (s.dataset.s === 'format') { const [W, H] = Render.FMT[C.format]; cv.width = W / 2; cv.height = H / 2; if (C.split) alturaLegenda(); } controles(); mudou(); });
/* fontes da legenda: as que vêm no programa e as do computador da pessoa */
async function listaFontes() {
  for (const f of await api('GET', 'fontes').catch(() => [])) { const k = 'u_' + f.id; if (Render.FONTS[k]) continue; const o = { ...f, css: 'Tu_' + f.id, url: '/fontes-minhas/' + f.file, minha: 1 }; try { await Render.carregaFonte(o); Render.FONTS[k] = o; } catch (e) { console.error(e); } }
  const L = Object.entries(Render.FONTS); $('#fontes').replaceChildren(...[...L.filter(([, f]) => f.minha), ...L.filter(([, f]) => !f.minha)].map(([k, f]) => { const b = el('button', { textContent: f.nome || f.ass.replace(/ (Black|ExtraBold)$|^Permanent /g, ''), title: f.nome || f.ass, onclick: () => { if (!C) return; lembrar(); C.cap.font = k; C.cap.on = true; controles(); mudou(); } }); b.dataset.v = k; b.style.fontFamily = f.css; return b; }));
  if (C) controles();
}
function lerFonte(buf) { // nome e medidas, direto do arquivo .ttf/.otf
  const d = new DataView(buf), T = {}; for (let i = 0; i < d.getUint16(4); i++) { const o = 12 + i * 16; T[String.fromCharCode(...new Uint8Array(buf, o, 4))] = d.getUint32(o + 8); }
  const u = d.getUint16(T.head + 18), O = T['OS/2'], N = T.name; if (!u || !O || !N) throw 0; let nome = ''; const base = N + d.getUint16(N + 4), sub = {};
  for (let i = 0; i < d.getUint16(N + 2); i++) { const o = N + 6 + i * 12, pl = d.getUint16(o), id = d.getUint16(o + 6); if ((pl !== 3 && pl !== 0) || (id !== 1 && id !== 4)) continue; let s = ''; for (let j = 0; j < d.getUint16(o + 8); j += 2) s += String.fromCharCode(d.getUint16(base + d.getUint16(o + 10) + j)); sub[id] ||= s; }
  nome = sub[1]; if (!nome) throw 0; let a = d.getUint16(O + 74), b = d.getUint16(O + 76); if (!(a + b)) { a = d.getInt16(T.hhea + 4); b = -d.getInt16(T.hhea + 6); }
  return { ass: nome, nome: sub[4] || nome, b: d.getUint16(O + 62) >> 5 & 1, asc: a / u, desc: b / u, capOS: d.getUint16(O) >= 2 ? d.getInt16(O + 88) / u : 0 };
}
$('#bFonte').onclick = () => $('#fonteArq').click();
$('#fonteArq').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const buf = await f.arrayBuffer(); let i; try { i = lerFonte(buf); await new FontFace('teste', buf).load(); } catch { throw new Error('Não consegui ler essa fonte. Use um arquivo .ttf ou .otf.'); }
    const x = document.createElement('canvas').getContext('2d'), ff = new FontFace('TsMede', buf); await ff.load(); document.fonts.add(ff); x.font = '200px TsMede'; i.cap = i.capOS || x.measureText('H').actualBoundingBoxAscent / 200 || .7; document.fonts.delete(ff);
    const o = await api('PUT', 'fontes?info=' + encodeURIComponent(JSON.stringify(i)), buf, true); await listaFontes(); if (C && Render.FONTS['u_' + o.id]) { lembrar(); C.cap.font = 'u_' + o.id; controles(); mudou(); } toast('Fonte adicionada.');
  } catch (e) { toast(e.message); }
};
$('#bFonteDel').onclick = async () => { const f = Render.FONTS[C?.cap.font]; if (!f?.minha || !confirm(`Excluir a fonte "${f.nome}"? Os cortes que usam ela voltam para a fonte do estilo.`)) return; await api('DELETE', 'fontes/' + f.id).catch(e => toast(e.message)); delete Render.FONTS[C.cap.font]; C.cap.font = ''; listaFontes(); mudou(); };

/* música de fundo */
const mus = $('#mus'), amostra = new Audio(); let trilhas = [], VM = [], tocandoAm = '';
const musicaDe = c => c?.musica?.id && trilhas.find(m => m.id === c.musica.id) || null;
async function listaMusicas() {
  trilhas = await api('GET', 'musicas').catch(() => trilhas);
  const linha = (id, m) => { const n = el('button', { className: 'nm', onclick: () => usaMusica(id) }, m ? m.title : 'Sem música', ...(m ? [el('small', { textContent: hms(m.duration) })] : [])); n.dataset.v = id; if (m) n.title = m.title;
    const o = m && el('button', { textContent: 'Ouvir', ariaLabel: 'Ouvir ' + m.title, onclick: () => ouvir(m) }); if (o) o.dataset.o = id;
    return el('div', {}, n, ...(o ? [o] : []), ...(m && !m.pronta ? [el('button', { textContent: '×', ariaLabel: 'Excluir ' + m.title, onclick: () => tiraMusica(m) })] : [])); };
  $('#musicas').replaceChildren(linha('', null), ...trilhas.map(m => linha(m.id, m))); if (C) controles();
}
function usaMusica(id) { if (!C) return; lembrar(); C.musica.id = id; C.musica.ini = 0; controles(); mudou(); }
function paraAmostra() { amostra.pause(); tocandoAm = ''; for (const b of $$('[data-o]')) b.textContent = 'Ouvir'; }
function ouvir(m) { const era = tocandoAm; paraAmostra(); if (era === m.id) return; vid.pause(); tocandoAm = m.id; amostra.src = m.url; amostra.volume = .5; amostra.play().catch(() => { paraAmostra(); toast('Não consegui tocar essa música.'); }); $(`[data-o="${m.id}"]`).textContent = 'Parar'; }
amostra.onended = paraAmostra; vid.addEventListener('play', paraAmostra);
async function tiraMusica(m) {
  if (!confirm(`Excluir "${m.title}" da lista? Ela sai dos cortes que usam essa música. Os já exportados não mudam.`)) return; paraAmostra(); mus.removeAttribute('src'); mus.load();
  try { await api('DELETE', 'musicas/' + m.id); for (const c of P.clips) if (c.musica?.id === m.id) c.musica.id = ''; if (P.prefs?.musica?.id === m.id) P.prefs.musica.id = ''; mudou(); } catch (e) { toast(e.message); } listaMusicas();
}
$('#bMus').onclick = () => $('#musArq').click(); const musPara = new Map();
$('#musArq').onchange = async e => { const f = e.target.files[0], c = C; e.target.value = ''; if (!f) return; try { const j = await api('PUT', 'musicas?name=' + encodeURIComponent(f.name), f, true); musPara.set(j.id, c?.id); poll(); } catch (e) { toast(e.message); } };
async function fimMusica(j) {
  if (j.status !== 'pronto') { if (j.error) toast(j.error); return; }
  await listaMusicas(); const c = P?.clips.find(c => c.id === musPara.get(j.id)); if (c) { lembrar(); c.musica = { ...Musica.PADRAO, ...c.musica, id: j.musicaId, ini: 0 }; if (c === C) controles(); mudou(); } toast('Música adicionada.');
}
$('#bMusTodos').onclick = () => { if (!C) return; lembrar(); for (const c of P.clips) c.musica = clone(C.musica); P.prefs = { ...clone(P.prefs || visual()), musica: clone(C.musica) }; mudou(); toast('Música colocada em todos os cortes.'); };
for (const b of $$('[data-site]')) b.onclick = () => window.open(b.dataset.site, '_blank', 'noopener');
function carregaMus() { const m = musicaDe(C), u = m ? m.url : ''; if ((mus.getAttribute('src') || '') === u) return; mus.pause(); if (u) mus.src = u; else { mus.removeAttribute('src'); mus.load(); } }
function acompanhaMus() { // mantém a música no ponto certo do corte, com o volume da curva
  const m = musicaDe(C); if (!m || mus.readyState < 1) return; const t = Render.toOut(vid.currentTime, R), D = mus.duration || m.duration, alvo = ((C.musica.ini || 0) + t) % D, d = Math.abs(mus.currentTime - alvo);
  mus.volume = Math.min(1, Musica.em(VM, t)); if (!mus.seeking && Math.min(d, D - d) > (vid.paused ? .05 : .25)) mus.currentTime = alvo;
  if (vid.paused && !mus.paused) mus.pause(); else if (!vid.paused && mus.paused) mus.play().catch(() => {});
}

/* efeitos */
function filtros() { // miniaturas feitas com a imagem atual do vídeo
  if ($('[data-p=fx]').hidden) return; const base = document.createElement('canvas'); base.width = 168; base.height = 140; const b = base.getContext('2d');
  if (C && vid.readyState > 1) { const k = Math.max(168 / vid.videoWidth, 140 / vid.videoHeight), w = vid.videoWidth * k, h = vid.videoHeight * k; b.drawImage(vid, (168 - w) / 2, (140 - h) / 2, w, h); }
  $('#filtros').replaceChildren(...[['', ['Original']], ...Object.entries(Efeitos.FILTROS)].map(([k, [n, m]]) => { const c = el('canvas', { width: 168, height: 140 }), x = c.getContext('2d'); if (m) { Efeitos.poeMatriz('fxCor', m); x.filter = 'url(#fxCor)'; } x.drawImage(base, 0, 0); const q = el('button', { onclick: () => { if (!C) return; lembrar(); C.fx.filtro = k; controles(); mudou(); } }, c, n); q.dataset.v = k; q.classList.toggle('on', (C?.fx?.filtro || '') === k); return q; }));
}
$('#bFxTira').onclick = () => { if (!C) return; lembrar(); C.fx = { ...Efeitos.PADRAO }; C.cap.anim = ''; controles(); mudou(); };
$('#bFxTodos').onclick = () => { if (!C) return; lembrar(); for (const c of P.clips) c.fx = clone(C.fx); if (P.prefs) P.prefs.fx = clone(C.fx); mudou(); toast('Efeitos aplicados em todos os cortes.'); };

function estilos() {
  $('#styles').replaceChildren(...Object.entries(Render.STYLES).map(([k, s]) => { const c = el('canvas', { width: 280, height: 112 }), x = c.getContext('2d'), t = k === 'palavra' ? ['Corte'] : ['Olha', 'só', 'isso'];
    if (k === 'impacto') t.shift(); const g = { w: t.map(w => ({ t: s.upper ? w.toUpperCase() : w })) }; x.translate(0, -84); Render.paint(x, Render.capPrims(g, t.length - 1, { cap: { ...s, style: k, size: Math.min(s.size, 86) * (k === 'limpa' ? 2.4 : k === 'revela' ? 2.5 : k === 'impacto' ? 1.9 : 1.95), y: .5 } }, 280, 280));
    return el('button', { onclick: () => { if (!C) return; lembrar(); Object.assign(C.cap, { style: k, font: '', on: true, size: s.size, max: s.max, upper: s.upper, color: s.color, hi: s.hi }); controles(); mudou(); } }, c, s.nome); }));
  [...$('#styles').children].forEach((b, i) => b.dataset.v = Object.keys(Render.STYLES)[i]);
}
$('#bApply').onclick = () => { lembrar(); const { format, mode, seguir, split, x, y, zoom, cutSilence, volume, handle, cap, fx, musica } = C, { text, ...hook } = C.hook; P.prefs = clone({ format, mode, seguir, split, x, y, zoom, cutSilence, volume, handle, cap, fx, musica, hook }); for (const c of P.clips) { const t = c.hook.text; Object.assign(c, clone(P.prefs)); c.hook.text = t; } lista(); mudou(); toast('Visual aplicado em todos os cortes.'); };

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
async function receberRostos(j) { // o caminho de cada corte chega assim que fica pronto
  const l = await api('GET', `jobs/${j.id}/partes`), de = partesOk.get(j.id) || 0; partesOk.set(j.id, l.length); if (P?.id !== j.projectId) return;
  for (const x of l.slice(de)) { const c = P.clips.find(c => c.id === x.id); if (c) { c.rosto = { s: x.s, e: x.e, segs: x.segs }; falhouRosto.delete(c.id); } } mudou();
}
async function receber(j) {
  if (j.type === 'rostos') return receberRostos(j);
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
  if (j.inteiro && P.clips.every(c => !c.edit && !c.manual)) await procurar(true); else toast('Fala escrita. Confira na aba Texto.');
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
for (const n of $$('.tabs')) n.onclick = e => { if (e.target.dataset.t) { aba(n.dataset.g, e.target.dataset.t); sujo = true; if (e.target.dataset.t === 'exp') exportados(); if (e.target.dataset.t === 'fx') filtros(); } };
$('#bHome').onclick = home; $('#pTitle').oninput = e => { P.title = e.target.value; mudou(); }; $('#bUndo').onclick = desfazer; $('#bFind').onclick = () => procurar(); $('#bDir').onclick = () => abrirPasta(); $('#bTroca').onclick = () => trocar();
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
  return el('div', { className: 'dirs ' + k }, el('b', { textContent: t }), d, c && apoioDe(c) && !/creative commons/i.test(apoioDe(c).licenca || '') ? ' O segundo vídeo também tem dono: use um seu ou liberado.' : '', c && musicaDe(c) && !musicaDe(c).pronta ? ' Confira também se a música que você colocou é liberada.' : '');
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
const mostraPasta = p => { pasta = p; $('#dirTx').textContent = p.exportDir; $('#bTroca').hidden = !p.podeEscolher; mostraIA(); };
async function trocar() { $('#bTroca').disabled = true; try { const p = await api('POST', 'pasta'); mostraPasta(p); if (!p.cancelou) toast('Os próximos cortes vão para essa pasta.'); return !p.cancelou; } catch (e) { toast(e.message); return false; } finally { $('#bTroca').disabled = false; } }
const temPasta = async () => pasta.escolhida || !pasta.podeEscolher || trocar(); // pergunta só na primeira exportação
const pronto = cs => { const z = cs.find(c => segue(c) && !cobreRosto(c) && pedindoRosto.has(c.id)); if (z) { toast(`Ainda estou procurando os rostos em "${z.title}". Espere terminar e exporte.`); return false; } const s = cs.find(c => usaOutro(c) && !apoioDe(c)); if (s) { toast(`Escolha o segundo vídeo da tela dividida em "${s.title}", na aba Quadro.`); return false; } const mm = cs.find(c => c.musica?.id && !musicaDe(c)); if (mm) { toast(`A música de "${mm.title}" não foi encontrada. Escolha outra na aba Música.`); return false; } const f = cs.find(c => c.cap.on && c.capLang && !c.tr?.[c.capLang] && falaDe(c).length); if (f) toast(`Falta traduzir a legenda de "${f.title}". Espere terminar ou escolha "Igual à fala".`); return !f; };
const exportar = async c => { const r = Render.ranges(c, P.words), [W, H] = Render.FMT[c.format]; await api('POST', `projects/${P.id}/export`, { clipId: c.id, title: c.title, ranges: r, W, H, mode: c.mode, split: c.split, foco: segsDe(c)?.filter(s => s.e > c.start && s.s < c.end), x: c.x, y: c.y, zoom: c.zoom, volume: c.volume, musica: musicaDe(c) ? { id: c.musica.id, ini: c.musica.ini, ganho: Musica.curva(c.musica, r, peaks) } : null, fx: Efeitos.pacote({ ...Efeitos.PADRAO, ...c.fx }, Render.total(r), Efeitos.batidas(palavras(c), c, r), W, H), ass: Render.ass(c, palavras(c), r) }); };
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
  { const sg = segsDe(C)?.find(s => vid.currentTime >= s.s - .001 && vid.currentTime < s.e); if (sg?.k && (C.mode === 'crop' || painel !== (C.split.onde || 'b'))) return toast('O quadro está seguindo o rosto. Para ajustar na mão, desmarque "Seguir o rosto".'); }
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
  acompanha(); acompanhaMus(); if (!sujo) return; sujo = false;
  if (C) { const [W, H] = Render.FMT[C.format]; cx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); Render.frame(cx, vid.readyState > 1 ? vid : null, vid.videoWidth, vid.videoHeight, C, W, H, apoioDe(C) ? vid2 : null, segsDe(C), t); if (vid.readyState > 1) Efeitos.pintar(cv, cx, C.fx, Render.toOut(t, R), Render.total(R), BT, W, H); if (C.mode === 'split' && vid.paused && !$('[data-p=quad]').hidden) { const [X, Y, w, h] = Render.partes(W, H)[painel]; cx.strokeStyle = '#ffc933'; cx.lineWidth = 8; cx.strokeRect(X + 6, Y + 6, w - 12, h - 12); } if (t >= C.start - .05 && t <= C.end + .05) Render.overlay(cx, C, G, Render.toOut(t, R), W, H); $('#tm').textContent = `${hms(Render.toOut(t, R), 1)} / ${hms(Render.total(R), 1)}`; }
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
