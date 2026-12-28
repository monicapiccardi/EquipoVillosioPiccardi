import { firebaseConfig } from './config.js';
import * as L from './logic.js';
import { seedTasks, seedPrizes, seedRules, seedGoal } from './seed.js';
import { localStore, cloudStore, LS } from './store.js';

const $ = s => document.querySelector(s);
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLORS = ['#c2412f', '#0f7f8c', '#7a4fc0', '#b8620a', '#2f7d3a', '#b23a78', '#3561b8', '#6b6218'];
const today = () => L.ymd(new Date());
const star = n => `<span class="st"><i>★</i> ${Number(n)}</span>`;
const rid = n => { const a = crypto.getRandomValues(new Uint8Array(n)), c = 'abcdefghjkmnpqrstuvwxyz23456789'; return [...a].map(x => c[x % c.length]).join(''); };
const params = new URLSearchParams(location.search);
const emu = params.has('emu') && ['localhost', '127.0.0.1'].includes(location.hostname);

let store, S = null, fid = LS.get('fid'), me = LS.get('me'), tab = 'hoy', view = null, day = today(), month = day.slice(0, 7);
const fam = () => S.fam;
const mem = id => fam().members[id];
const members = () => Object.values(fam().members).sort((a, b) => a.order - b.order);
const kids = () => members().filter(m => m.role === 'kid');
const adult = () => mem(me)?.role === 'adult';
const viewing = () => (adult() && mem(view)) || mem(me);
const av = m => `<span class="av" style="--c:${COLORS[m.order % COLORS.length]}">${h([...m.name][0]?.toUpperCase())}</span>`;

const hash = async pin => {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode((fam()?.salt || '') + pin));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
};
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.className = 'on'; clearTimeout(tt); tt = setTimeout(() => t.className = '', 2800); };
class Oops extends Error { }
const run = async fn => {
  try { await store.tx(fn); return true; }
  catch (e) { if (!(e instanceof Oops)) console.error(e); toast(e instanceof Oops ? e.message : 'No se pudo guardar. Revisá la conexión y probá de nuevo.'); return false; }
};
const editFam = fn => run(async t => { const f = structuredClone(await t.get('fam')); fn(f);
  const old = L.addDays(today(), -40); // limpia fechas y cambios de turno viejos
  for (const k in f.tasks) if (f.tasks[k].freq === 'date' && f.tasks[k].date < old) delete f.tasks[k];
  for (const k in f.swap || {}) if (f.swap[k].date < old) delete f.swap[k];
  t.set('fam', f); });

/* ---------- acciones con estrellas ---------- */
const pay = (f, mid, n, toGoal = true) => {
  const m = f.members[mid]; if (!m) return;
  m.bal += n;
  if (toGoal) { m.earned += n; if (f.goal) f.goal.got = Math.max(0, f.goal.got + n); }
};
const settle = (f, d, sign) => {
  pay(f, d.mid, sign * d.stars);
  const t = f.tasks[d.tid];
  if (t?.freq === 'once') { t.past ||= {}; const k = t.mode === 'each' ? d.mid : '*'; if (sign > 0) t.past[k] = d.date; else delete t.past[k]; }
};
const claim = (tid, mid) => run(async tx => {
  const f = structuredClone(await tx.get('fam')), t = f.tasks[tid];
  if (!t) throw new Oops('Ese quehacer ya no está.');
  const date = today(), id = 'done/' + L.doneId(t, date, mid), old = await tx.get(id);
  if (old && ['wait', 'ok'].includes(old.status)) throw new Oops(old.mid === mid ? 'Ya estaba marcada.' : `Ya la hizo ${f.members[old.mid]?.name}.`);
  const auto = adult();
  const d = { tid, title: t.title, emoji: t.emoji, mid, stars: L.earns(t, f.members[mid], date, f), cover: L.covers(t, f.members[mid], date, f), date, at: Date.now(), status: auto ? 'ok' : 'wait' };
  if (auto) { settle(f, d, 1); tx.set('fam', f); }
  tx.set(id, d);
});
const judge = (id, status) => run(async tx => {
  const d = await tx.get('done/' + id), f = structuredClone(await tx.get('fam'));
  if (!d || d.status === status) return;
  if (d.status === 'ok') settle(f, d, -1);
  if (status === 'ok') settle(f, d, 1);
  if (d.status === 'ok' || status === 'ok') tx.set('fam', f);
  tx.set('done/' + id, { ...d, status });
});
const buy = p => run(async tx => {
  const f = structuredClone(await tx.get('fam'));
  if (f.members[me].bal < p.cost) throw new Oops('Todavía no te alcanzan las estrellas.');
  pay(f, me, -p.cost, false);
  tx.set('fam', f);
  tx.set('red/' + rid(12), { title: p.title, emoji: p.emoji, cost: p.cost, mid: me, date: today(), at: Date.now(), status: 'ask' });
});
const prizeDone = (id, status) => run(async tx => {
  const r = await tx.get('red/' + id), f = structuredClone(await tx.get('fam'));
  if (!r || r.status !== 'ask') return;
  if (status === 'no') { pay(f, r.mid, r.cost, false); tx.set('fam', f); }
  tx.set('red/' + id, { ...r, status });
});

/* ---------- la constelación ---------- */
const P = [[172, 12], [165, 28], [145, 42], [122, 44], [101, 46], [80, 45], [66, 40], [60, 25], [50, 13], [40, 25], [22, 37], [38, 48], [60, 62], [70, 80], [74, 94], [71, 112], [90, 78], [122, 76], [142, 66], [152, 86], [142, 112]];
const LINES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [13, 14], [14, 15], [13, 16], [16, 17], [17, 18], [18, 2], [18, 19], [19, 20]];
const spark = (x, y, r) => `M${x} ${y - r}Q${x + r * .22} ${y - r * .22} ${x + r} ${y}Q${x + r * .22} ${y + r * .22} ${x} ${y + r}Q${x - r * .22} ${y + r * .22} ${x - r} ${y}Q${x - r * .22} ${y - r * .22} ${x} ${y - r}Z`;
const dog = part => {
  const n = Math.floor(Math.min(1, part) * P.length + 1e-9), on = i => i < n ? ' class="on"' : '';
  return `<svg class="dog" viewBox="8 2 180 118" role="img" aria-label="Constelación con forma de perro: ${n} de ${P.length} estrellas encendidas">` +
    LINES.map(([a, b]) => `<line x1="${P[a][0]}" y1="${P[a][1]}" x2="${P[b][0]}" y2="${P[b][1]}"${on(Math.max(a, b))}/>`).join('') +
    P.map(([x, y], i) => `<path d="${spark(x, y, i < n ? 6.5 : 4)}"${on(i)}/>`).join('') + '</svg>';
};

/* ---------- pantallas ---------- */
const ICON = {
  hoy: '<path d="M4 12l5 5L20 6"/>',
  premios: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-5 0-5-4-3-4s3 4 3 4 1-4 3-4 2 4-3 4"/>',
  calendario: '<path d="M4 6h16v14H4zM4 10.500h16M8 3v4M16 3v4"/>',
  equipo: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M2.5 20c0-7 11-7 11 0M16 14.500c3.500 0 5.500 2 5.500 5"/>',
  adultos: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const waiting = () => [
  ...Object.entries(S.done).filter(([, d]) => d.status === 'wait' && mem(d.mid)).map(([id, d]) => ({ id, ...d })),
].sort((a, b) => a.at - b.at);
const asks = () => Object.entries(S.red).filter(([, r]) => r.status === 'ask' && mem(r.mid)).map(([id, r]) => ({ id, ...r })).sort((a, b) => a.at - b.at);
const when = d => d === today() ? 'hoy' : d === L.addDays(today(), -1) ? 'ayer' : L.fromYmd(d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });

function taskRow({ t, d, owner, can }, m, kind) {
  const s = d?.status, by = d && mem(d.mid);
  const n = d && d.status !== 'redo' ? d.stars : L.earns(t, m, today(), fam());
  let sub = ['day', 'days', 'date'].includes(t.freq) ? t.time || '' : L.FREQ[t.freq];
  if (kind === 'others') sub = d ? `${s === 'wait' ? 'La marcó' : s === 'redo' ? 'A repasar por' : 'La hizo'} ${by?.name ?? 'alguien'}` : owner ? `Le toca a ${mem(owner)?.name}${can && m.role === 'kid' ? '. Cubrir vale doble' : ''}` : sub;
  else if (s === 'wait') sub = 'Esperando que un adulto la apruebe';
  else if (s === 'redo') sub = 'Hay que repasarla. Marcala de nuevo cuando esté';
  else if (t.mode === 'turn' && owner && owner !== m.id && d) sub = `Cubrió a ${mem(owner)?.name}${d.cover ? ', estrellas dobles' : ''}`;
  const mark = { wait: '…', ok: '✓', redo: '↻' }[s] || '';
  if (!t.level) return `<div class="row"><span class="em">${h(t.emoji)}</span><div class="tx"><b>${h(t.title)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</div></div>`;
  const act = kind === 'others'
    ? (can && !d ? `<button class="btn" data-a="claim" data-id="${h(t.id)}">Cubrir</button>` : '')
    : `<button class="chk ${s || ''}" data-a="${!s || s === 'redo' ? 'claim' : 'undo'}" data-id="${h(t.id)}" aria-label="${!s || s === 'redo' ? 'Marcar como hecha' : 'Desmarcar'}: ${h(t.title)}">${mark}</button>`;
  return `<div class="row ${s || ''}"><span class="em">${h(t.emoji)}</span><div class="tx"><b>${h(t.title)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</div>${star(n)}${act}</div>`;
}

function sky(m) {
  const g = fam().goal, end = fam().vacEnd, left = end ? L.dayNo(end) - L.dayNo(today()) : -1;
  return `<div class="sky"><div>
    <div class="top"><button data-a="who" aria-label="Cambiar de persona">${av(mem(me))}</button><h1>${h(m.name)}</h1><span class="bal" aria-label="${m.bal} estrellas"><i>★</i> ${m.bal}</span></div>
    ${g ? dog(g.got / g.target) + `<div class="goal"><span>${g.got >= g.target ? '¡Lo lograron! ' : 'Entre todos: '}${h(g.title)}</span><b>${g.got} de ${g.target}</b></div>` : ''}
    ${left > 0 ? `<p style="font-size:15px;opacity:.9">${left === 1 ? 'Queda 1 día' : `Quedan ${left} días`} de vacaciones</p>` : ''}
    ${adult() ? `<div class="chips">${members().map(x => `<button data-a="view" data-id="${x.id}" aria-pressed="${x.id === m.id}">${h(x.name)}</button>`).join('')}</div>` : ''}
  </div></div>`;
}

function hoy() {
  const m = viewing(), b = L.board(fam(), S.done, today(), m.id);
  const pet = fam().pet && Object.values(fam().tasks).filter(t => t.slot && L.isActive(t, today(), fam())).sort((a, b) => a.order - b.order);
  const sec = (title, rows, kind, none) => rows.length || none ? `<h2>${title}</h2>${rows.map(r => taskRow(r, m, kind)).join('') || `<p class="empty">${none}</p>`}` : '';
  return sky(m) + `<main>
    ${pet?.length ? `<div class="pet"><b>${h(fam().pet)} hoy</b>${pet.map(t => { const d = S.done[L.doneId(t, today(), '')], y = d && ['ok', 'wait'].includes(d.status); return `<span class="${y ? 'y' : ''}">${y ? '✓' : '○'} ${h(t.slot)}</span>`; }).join('')}</div>` : ''}
    ${m.id === me && adult() ? kidsNow() : ''}
    ${sec(m.id === me ? 'Te toca' : `Le toca a ${h(m.name)}`, b.mine, 'mine', m.role === 'kid' && 'Nada asignado por hoy.')}
    ${sec('Para sumar más', b.free, 'free')}
    ${sec('Del resto del equipo', b.others, 'others')}
  </main>`;
}

// Avance de los chicos, para el perfil de los adultos.
const kidsNow = () => `<h2>Avance de hoy</h2>${kids().map(k => {
  const p = L.progress(fam(), S.done, today(), k.id), wk = L.addDays(today(), -6);
  const w = Object.values(S.done).filter(d => d.mid === k.id && d.status === 'ok' && d.date >= wk).reduce((a, d) => a + d.stars, 0);
  return `<button class="kidp" data-a="view" data-id="${k.id}" style="--c:${COLORS[k.order % COLORS.length]}">${av(k)}<div class="tx"><b>${h(k.name)}<span>${p.made} de ${p.total}</span></b><div class="bar"><i style="width:${p.total ? p.made / p.total * 100 : 0}%"></i></div><small>★ ${p.stars} hoy, ★ ${w} en 7 días${p.wait ? `. ${p.wait} para aprobar` : ''}</small></div></button>`;
}).join('')}`;

const WD = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const cap = s => s[0].toUpperCase() + s.slice(1);
// Lo que tiene una persona en una fecha. Lo semanal y lo suelto va aparte, porque no tiene día fijo.
function dayRows(m, date) {
  const b = L.board(fam(), S.done, date, m.id), fixed = r => ['day', 'days', 'date'].includes(r.t.freq);
  return { fixed: b.mine.filter(fixed), special: [...b.mine, ...b.free].filter(r => ['days', 'date'].includes(r.t.freq)) };
}
function calendario() {
  const [y, mo] = month.split('-').map(Number), first = L.ymd(new Date(y, mo - 1, 1)), n = new Date(y, mo, 0).getDate(), pad = L.weekday(first);
  const people = members().filter(m => m.role === 'kid' || dayRows(m, day).special.length);
  const cells = [...Array(n)].map((_, i) => {
    const d = L.addDays(first, i), dots = kids().filter(k => dayRows(k, d).special.length);
    return `<button data-a="day" data-id="${d}" aria-pressed="${d === day}" class="${d === today() ? 'now' : ''}" aria-label="${h(L.fromYmd(d).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }))}">${i + 1}<span>${dots.map(k => `<i style="background:${COLORS[k.order % COLORS.length]}"></i>`).join('')}</span></button>`;
  });
  const mode = { ok: '✓ Hecha', wait: '… Para aprobar', redo: '↻ A repasar' };
  const row = (r, m) => {
    const t = r.t, edit = adult() && (t.freq === 'date' || t.freq === 'days'), swap = adult() && t.mode === 'turn' && day >= today() && !r.d;
    const sub = [t.time, mode[r.d?.status], t.mode === 'turn' ? 'por turno' : '', t.freq === 'days' ? t.days.map(x => WD[x]).join(', ') : ''].filter(Boolean).join(' · ');
    return `<div class="row"><span class="em">${h(t.emoji)}</span><div class="tx"><b>${h(t.title)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</div>${t.level ? star(r.d?.stars ?? L.earns(t, m, day, fam())) : ''}${swap ? `<button class="btn" data-a="swap" data-id="${h(t.id)}">Cambiar</button>` : edit ? `<button class="btn" data-a="editt" data-id="${h(t.id)}">Editar</button>` : ''}</div>`;
  };
  return `<main style="padding-top:calc(10px + env(safe-area-inset-top))">
    <div class="mon"><button class="btn" data-a="mon" data-id="-1" aria-label="Mes anterior">‹</button><h2>${cap(L.fromYmd(first).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }))}</h2><button class="btn" data-a="mon" data-id="1" aria-label="Mes siguiente">›</button></div>
    <div class="cal">${WD.map(w => `<b>${w}</b>`).join('')}${'<span></span>'.repeat(pad)}${cells.join('')}</div>
    <p class="dim key">${kids().map(k => `<span><i style="background:${COLORS[k.order % COLORS.length]}"></i>${h(k.name)}</span>`).join('')}<span>Días con actividades propias</span></p>
    <h2>${cap(L.fromYmd(day).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
    ${adult() ? '<button class="btn go" data-a="newon">Agregar en este día</button>' : ''}
    ${people.map(m => {
      const r = dayRows(m, day), list = [...r.special.sort((a, b) => (a.t.time || '99').localeCompare(b.t.time || '99')), ...r.fixed.filter(x => !r.special.includes(x))];
      return `<section class="dayp"><header>${av(m)}<h3>${h(m.name)}</h3></header>${list.map(x => row(x, m)).join('') || '<p class="empty">Día libre.</p>'}</section>`;
    }).join('')}
  </main>`;
}

function premios() {
  const m = mem(me), mine = Object.values(S.red).filter(r => r.mid === me).sort((a, b) => b.at - a.at).slice(0, 8);
  const L2 = { ask: 'Pedido', given: 'Entregado', no: 'Cancelado, estrellas devueltas' };
  return sky(m) + `<main><h2>Canjear estrellas</h2>
    ${Object.values(fam().prizes).sort((a, b) => a.cost - b.cost).map(p => `<div class="row"><span class="em">${h(p.emoji)}</span><div class="tx"><b>${h(p.title)}</b>${m.bal < p.cost ? `<small>Te faltan ${p.cost - m.bal}</small>` : ''}</div>${star(p.cost)}<button class="btn ${m.bal < p.cost ? '' : 'go'}" data-a="buy" data-id="${p.id}" ${m.bal < p.cost ? 'disabled' : ''}>Pedir</button></div>`).join('') || '<p class="empty">Todavía no hay premios cargados.</p>'}
    ${mine.length ? `<h2>Tus pedidos</h2>${mine.map(r => `<div class="row"><span class="em">${h(r.emoji)}</span><div class="tx"><b>${h(r.title)}</b><small>${L2[r.status]}, ${when(r.date)}</small></div>${star(r.cost)}</div>`).join('')}` : ''}
  </main>`;
}

function equipo() {
  const days = [...Array(7)].map((_, i) => L.addDays(today(), i - 6)), ok = Object.values(S.done).filter(d => d.status === 'ok');
  const max = Math.max(1, ...members().flatMap(m => days.map(x => ok.filter(d => d.mid === m.id && d.date === x).reduce((a, d) => a + d.stars, 0))));
  return sky(mem(me)) + `<main><h2>Los últimos 7 días</h2>
    ${members().map(m => {
      const t = ok.filter(d => d.mid === m.id && d.date >= days[0]);
      return `<section class="person" style="--c:${COLORS[m.order % COLORS.length]}"><header>${av(m)}<div><h3>${h(m.name)}</h3><span class="dim">${t.length === 1 ? '1 quehacer' : t.length + ' quehaceres'}, ${m.earned} estrellas desde el comienzo</span></div></header>
      <div class="bars">${days.map(x => { const n = t.filter(d => d.date === x).reduce((a, d) => a + d.stars, 0); return `<div>${n || ''}<i style="height:${n / max * 48}px"></i>${L.fromYmd(x).toLocaleDateString('es-AR', { weekday: 'short' }).slice(0, 2)}</div>`; }).join('')}</div></section>`;
    }).join('')}
  </main>`;
}

function adultos() {
  const w = waiting(), a = asks(), f = fam();
  return `<main style="padding-top:calc(6px + env(safe-area-inset-top))">
    <h2>Para aprobar</h2>
    ${w.map(d => `<div class="row ask"><span class="em">${h(d.emoji)}</span><div class="tx"><b>${h(d.title)}</b><small>${h(mem(d.mid).name)}, ${when(d.date)} · ★ ${d.stars}</small></div><div class="acts"><button class="btn" data-a="redo" data-id="${h(d.id)}">Repasar</button><button class="btn go" data-a="ok" data-id="${h(d.id)}">Aprobar</button></div></div>`).join('')}
    ${a.map(r => `<div class="row ask"><span class="em">${h(r.emoji)}</span><div class="tx"><b>${h(r.title)}</b><small>Premio de ${h(mem(r.mid).name)} · ★ ${r.cost}</small></div><div class="acts"><button class="btn" data-a="rno" data-id="${r.id}">Cancelar</button><button class="btn go" data-a="rok" data-id="${r.id}">Entregado</button></div></div>`).join('')}
    ${w.length + a.length ? '' : '<p class="empty">Está todo al día.</p>'}
    ${w.length > 1 ? '<button class="btn wide" data-a="okall">Aprobar todos los quehaceres</button>' : ''}

    <h2>Familia</h2>
    ${members().map(m => `<button class="row" data-a="editm" data-id="${m.id}">${av(m)}<div class="tx"><b>${h(m.name)}</b><small>${m.role === 'adult' ? 'Adulto' : m.age + ' años'}</small></div>${star(m.bal)}</button>`).join('')}
    <div class="checks" style="margin-top:12px"><button class="btn" data-a="editm">Agregar persona</button><button class="btn" data-a="bonus">Dar o quitar estrellas</button>${store.local ? '' : '<button class="btn" data-a="invite">Sumar otro celular</button>'}<button class="btn" data-a="settings">Meta, vacaciones y ajustes</button></div>

    <h2>Quehaceres</h2>
    <button class="btn" data-a="editt">Agregar quehacer</button>
    ${Object.values(f.tasks).sort((a, b) => a.order - b.order).map(t => {
      const e = L.eligible(t, f);
      return `<button class="row" data-a="editt" data-id="${h(t.id)}"><span class="em" style="${t.off ? 'opacity:.35' : ''}">${h(t.emoji)}</span><div class="tx"><b>${h(t.title)}</b><small>${t.off ? 'En pausa. ' : ''}${L.levelName(t)}, ${t.freq === 'days' ? t.days.map(x => WD[x]).join(' ') : t.freq === 'date' ? when(t.date) : L.FREQ[t.freq].toLowerCase()}, ${L.MODES[t.mode].toLowerCase()}${t.vac ? ', solo en vacaciones' : ''}</small><small>${e.map(m => h(m.name) + (t.level ? ` ★ ${L.starsFor(t, m, f.rules)}` : '')).join(' · ') || 'Nadie puede hacerla'}</small></div></button>`;
    }).join('')}

    <h2>Premios</h2>
    <button class="btn" data-a="editp">Agregar premio</button>
    ${Object.values(f.prizes).sort((a, b) => a.cost - b.cost).map(p => `<button class="row" data-a="editp" data-id="${p.id}"><span class="em">${h(p.emoji)}</span><div class="tx"><b>${h(p.title)}</b></div>${star(p.cost)}</button>`).join('')}
  </main>`;
}

const who = () => `<main><h1 class="big">¿Quién sos?</h1><div class="who">${members().map(m => `<button data-a="iam" data-id="${m.id}">${av(m)}${h(m.name)}</button>`).join('')}</div>${window.DEMO_NOTE ? `<p class="note">${h(window.DEMO_NOTE)}</p>` : ''}</main>`;

const setup = () => `<main><h1 class="big">Estrellas de la casa</h1><p style="margin-top:10px">Cada quehacer suma estrellas. Las estrellas se cambian por premios y entre todos se llega a una meta familiar.</p>
  ${store.local ? '<p class="note">Modo prueba: por ahora los datos quedan solo en este celular.</p>' : '<button class="btn wide" data-a="join">Tengo un código familiar</button>'}
  <h2>Crear la familia</h2>
  <form data-f="setup">
    <label>Tu nombre<input name="me" required maxlength="20" autocomplete="off"></label>
    <label>PIN de adultos, 4 números<input name="pin" required inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off"></label>
    <label>Otro adulto, si hay<input name="ad" maxlength="20" autocomplete="off"></label>
    ${[1, 2, 3, 4].map(i => `<div class="kid"><label>${i === 1 ? 'Hijas e hijos' : `Nombre ${i}`}<input name="k${i}" maxlength="20" autocomplete="off" ${i === 1 ? 'required' : ''}></label><label>Edad<input name="a${i}" type="number" min="3" max="25"></label></div>`).join('')}
    <label>Nombre de la mascota, si hay<input name="pet" maxlength="20" autocomplete="off"></label>
    <label>Último día de vacaciones<input name="vac" type="date"></label>
    <p class="err"></p><button class="btn go wide">Crear</button>
  </form></main>`;

function render() {
  if (!S) return;
  const app = $('#app');
  if (!S.fam) { if (!app.querySelector('[data-f=setup]')) app.innerHTML = setup(); return; }
  if (!mem(me)) { app.innerHTML = who(); return; }
  if (tab === 'adultos' && !adult()) tab = 'hoy';
  const n = waiting().length + asks().length, y = scrollY;
  const tabs = [['hoy', 'Hoy'], ['calendario', 'Calendario'], ['premios', 'Premios'], ['equipo', 'Equipo'], ...(adult() ? [['adultos', 'Adultos']] : [])];
  app.innerHTML = { hoy, calendario, premios, equipo, adultos }[tab]() + `<nav>${tabs.map(([k, l]) => `<button data-a="tab" data-id="${k}" ${tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${l}${k === 'adultos' && n ? `<em>${n}</em>` : ''}</button>`).join('')}</nav>`;
  scrollTo(0, y);
}

/* ---------- paneles ---------- */
const sheet = $('#sheet');
const open = html => { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
const opts = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${l}</option>`).join('');
const foot = del => `<p class="err"></p><button class="btn go wide">Guardar</button>${del ? `<button type="button" class="btn txt" data-a="${del[0]}" data-id="${h(del[1])}">${del[2]}</button>` : ''}`;
const emojiIn = v => `<label>Dibujo<input name="emoji" required maxlength="8" value="${h(v)}"></label>`;

const PANEL = {
  pin: id => `<h2>PIN de adultos</h2><form data-f="pin" data-id="${id}"><label>4 números<input name="pin" type="password" inputmode="numeric" maxlength="4" required autocomplete="off"></label><p class="err"></p><button class="btn go wide">Entrar</button></form>`,
  join: () => `<h2>Código familiar</h2><form data-f="join"><label>Pegá el código o el enlace que te pasaron<input name="c" required autocomplete="off"></label><p class="err"></p><button class="btn go wide">Entrar</button></form>`,
  invite: () => { const u = location.origin + location.pathname + '#f=' + fid; return `<h2>Sumar otro celular</h2><p>Mandá este enlace por WhatsApp. Se abre en Chrome y después, desde el menú, se elige “Agregar a la pantalla principal”.</p><label>Enlace de la familia<input readonly value="${h(u)}"></label><p class="note">Este enlace es la llave de la familia: quien lo tenga puede ver y cambiar todo. Compartilo solo en casa.</p><button class="btn go wide" data-a="share">Compartir enlace</button>`; },
  swap: id => { const t = fam().tasks[id], o = L.turnOf(t, day, fam()); return `<h2>${h(t.title)}</h2><p>Quién lo hace ${t.freq === 'day' || t.freq === 'days' || t.freq === 'date' ? 'el ' + L.fromYmd(day).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) : 'en ese período'}.</p><div class="who">${L.eligible(t, fam()).map(m => `<button data-a="swapto" data-id="${h(id)}|${m.id}">${av(m)}${h(m.name)}${m.id === o ? ' ✓' : ''}</button>`).join('')}</div>`; },
  task: (id, on) => {
    const t = fam().tasks[id] || (on && { title: '', emoji: '📅', level: 0, freq: 'date', date: on, mode: 'each' }) || { title: '', emoji: '🧹', level: 1, freq: 'day', mode: 'turn' };
    return `<h2>${id ? 'Editar' : 'Nuevo'} quehacer</h2><form data-f="task" data-id="${h(id || '')}">
    <label>Qué hay que hacer<input name="title" required maxlength="60" value="${h(t.title)}"></label>
    <div class="two">${emojiIn(t.emoji)}<label>Dificultad<select name="level">${opts({ 1: 'Fácil', 2: 'Media', 3: 'Difícil', 0: 'Actividad sin estrellas' }, t.level)}</select></label>
    <label>Cada cuánto<select name="freq">${opts(L.FREQ, t.freq)}</select></label><label>Quién la hace<select name="mode">${opts(L.MODES, t.mode)}</select></label></div>
    <div data-if="date"><label>Fecha<input name="date" type="date" value="${h(t.date || day)}"></label></div>
    <div data-if="days"><span class="lab">Días</span><div class="checks">${WD.map((w, i) => `<label><input type="checkbox" name="days" value="${i}" ${t.days?.includes(i) ? 'checked' : ''}>${w}</label>`).join('')}</div></div>
    <div class="two"><label>Hora, si tiene<input name="time" type="time" value="${h(t.time)}"></label><label>Estrellas propias<input name="pts" type="number" min="1" max="500" placeholder="Según dificultad" value="${t.pts || ''}"></label></div>
    <span class="lab">Participan</span><div class="checks">${members().map(m => `<label><input type="checkbox" name="who" value="${m.id}" ${(t.who?.length ? t.who.includes(m.id) : id ? L.eligible({ ...t, min: 0 }, fam()).includes(m) : m.role === 'kid') ? 'checked' : ''}>${h(m.name)}</label>`).join('')}</div>
    <label>Edad mínima, si hace falta<input name="min" type="number" min="0" max="18" value="${t.min || ''}"></label>
    <label class="tog"><input type="checkbox" name="vac" ${t.vac ? 'checked' : ''}>Solo en vacaciones</label>
    <label class="tog"><input type="checkbox" name="off" ${t.off ? 'checked' : ''}>En pausa</label>
    ${foot(id && ['delt', id, 'Borrar quehacer'])}</form>`;
  },
  prize: id => { const p = fam().prizes[id] || { title: '', emoji: '🎁', cost: 50 }; return `<h2>${id ? 'Editar' : 'Nuevo'} premio</h2><form data-f="prize" data-id="${h(id || '')}"><label>Premio<input name="title" required maxlength="60" value="${h(p.title)}"></label><div class="two">${emojiIn(p.emoji)}<label>Estrellas<input name="cost" type="number" min="1" max="9999" required value="${p.cost}"></label></div>${foot(id && ['delp', id, 'Borrar premio'])}</form>`; },
  member: id => { const m = mem(id) || { name: '', role: 'kid', age: '' }; return `<h2>${id ? h(m.name) : 'Nueva persona'}</h2><form data-f="member" data-id="${h(id || '')}"><label>Nombre<input name="name" required maxlength="20" value="${h(m.name)}"></label><div class="two"><label>Es<select name="role">${opts({ kid: 'Hija o hijo', adult: 'Adulto' }, m.role)}</select></label><label>Edad<input name="age" type="number" min="3" max="99" value="${m.age || ''}"></label></div>${foot(id && id !== me && ['delm', id, 'Quitar de la familia'])}</form>`; },
  bonus: () => `<h2>Dar o quitar estrellas</h2><form data-f="bonus"><label>A quién<select name="m">${members().map(m => `<option value="${m.id}">${h(m.name)}</option>`).join('')}</select></label><label>Cuántas (con menos adelante, resta)<input name="n" type="number" min="-500" max="500" required value="5"></label>${foot()}</form>`,
  settings: () => { const f = fam(), g = f.goal, r = f.rules; return `<h2>Meta, vacaciones y ajustes</h2><form data-f="settings">
    <label>Meta de toda la familia<input name="goal" maxlength="60" value="${h(g?.title)}"></label>
    <div class="two"><label>Estrellas para la meta<input name="target" type="number" min="10" max="99999" value="${g?.target || 800}"></label><label>Fin de vacaciones<input name="vac" type="date" value="${h(f.vacEnd)}"></label></div>
    <label class="tog"><input type="checkbox" name="zero">Empezar la meta de cero</label>
    <h3 style="margin-top:24px">Estrellas por dificultad</h3><div class="two" style="grid-template-columns:repeat(3,1fr)">${L.LEVELS.map((l, i) => `<label>${l}<input name="b${i}" type="number" min="1" max="50" required value="${r.base[i]}"></label>`).join('')}</div>
    <h3 style="margin-top:24px">Estrellas extra por edad</h3><div class="two"><label>Hasta 9 años<input name="b9" type="number" min="0" max="50" required value="${r.b9}"></label><label>De 10 a 12<input name="b12" type="number" min="0" max="50" required value="${r.b12}"></label></div>
    <label>PIN nuevo, si querés cambiarlo<input name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off"></label>${foot()}</form>`; },
};

/* ---------- eventos ---------- */
const burst = el => { const r = el.getBoundingClientRect(); for (let i = 0; i < 9; i++) { const s = document.createElement('span'), a = i / 9 * 6.28; s.className = 'fly'; s.textContent = '★'; s.style.cssText = `left:${r.left + r.width / 2 - 12}px;top:${r.top + 4}px;--x:${Math.cos(a) * 90}px;--y:${Math.sin(a) * 90 - 30}px`; document.body.append(s); setTimeout(() => s.remove(), 850); } };
const setMe = id => { me = id; view = null; tab = 'hoy'; LS.set('me', id); sheet.close(); render(); scrollTo(0, 0); };
let armed; // borrar pide un segundo toque
const twice = el => { if (armed === el) return true; armed = el; el.textContent = 'Tocá otra vez para confirmar'; return false; };

const ACT = {
  tab: id => { tab = id; render(); scrollTo(0, 0); },
  who: () => { me = null; LS.del('me'); render(); scrollTo(0, 0); },
  iam: id => mem(id).role === 'adult' ? open(PANEL.pin(id)) : setMe(id),
  view: id => { view = id; render(); },
  day: id => { day = id; render(); },
  mon: id => { const [y, m] = month.split('-').map(Number); month = L.ymd(new Date(y, m - 1 + +id, 1)).slice(0, 7); render(); },
  newon: () => { open(PANEL.task('', day)); shape(); },
  swap: id => open(PANEL.swap(id)),
  swapto: async v => { const [id, mid] = v.split('|'); if (await editFam(f => { f.swap ||= {}; f.swap[L.swapKey(f.tasks[id], day)] = { mid, date: day }; })) { sheet.close(); toast(`Ahora le toca a ${mem(mid).name}.`); } },
  claim: async (id, el) => { const m = viewing(), n = L.earns(fam().tasks[id], m, today(), fam()); burst(el); if (await claim(id, m.id)) toast(adult() ? `+${n} estrellas para ${m.name}` : '¡Bien! Falta que un adulto la apruebe.'); },
  undo: async (id) => {
    const t = fam().tasks[id], did = L.doneId(t, today(), viewing().id), d = S.done[did];
    if (d?.status === 'ok' && !adult()) return toast('Ya está aprobada. Las estrellas son tuyas.');
    if (await judge(did, 'no')) toast('Desmarcada.');
  },
  ok: async id => { if (await judge(id, 'ok')) toast('Aprobada.'); },
  redo: async id => { if (await judge(id, 'redo')) toast('Vuelve a la lista para repasar.'); },
  okall: async () => { for (const d of waiting()) if (!await judge(d.id, 'ok')) return; toast('Todo aprobado.'); },
  rok: id => prizeDone(id, 'given'), rno: id => prizeDone(id, 'no'),
  buy: async (id, el) => { if (await buy(fam().prizes[id])) toast('¡Pedido! Avisale a un adulto.'); },
  join: () => open(PANEL.join()), invite: () => open(PANEL.invite()), bonus: () => open(PANEL.bonus()), settings: () => open(PANEL.settings()),
  editt: id => { open(PANEL.task(id)); shape(); }, editp: id => open(PANEL.prize(id)), editm: id => open(PANEL.member(id)),
  share: async () => { const url = location.origin + location.pathname + '#f=' + fid; try { if (navigator.share) await navigator.share({ title: 'Estrellas de la casa', url }); else { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); } } catch { } },
  delt: async (id, el) => { if (twice(el) && await editFam(f => { delete f.tasks[id]; })) sheet.close(); },
  delp: async (id, el) => { if (twice(el) && await editFam(f => { delete f.prizes[id]; })) sheet.close(); },
  delm: async (id, el) => { if (twice(el) && await editFam(f => { delete f.members[id]; Object.values(f.tasks).forEach(t => { if (t.who) t.who = t.who.filter(x => x !== id); }); })) sheet.close(); },
};
let busy = false;
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || busy) return;
  busy = true; try { await ACT[b.dataset.a]?.(b.dataset.id, b); } finally { busy = false; }
});

// Muestra fecha o días solo cuando corresponde.
const shape = () => { const f = sheet.querySelector('[data-f=task]'); f?.querySelectorAll('[data-if]').forEach(x => x.hidden = x.dataset.if !== f.elements.freq.value); };
document.addEventListener('change', e => { if (e.target.name === 'freq') shape(); });

const num = (v, d = 0) => v === '' || v == null ? d : Math.round(+v);
const FORM = {
  async pin(v, id) { if (await hash(v.pin) !== fam().pin) return 'Ese PIN no es.'; setMe(id); },
  async join(v) { const c = (v.c.match(/f=([a-z0-9]{20,40})/) || v.c.trim().toLowerCase().match(/^([a-z0-9]{20,40})$/))?.[1]; if (!c) return 'Ese código no parece completo.'; sheet.close(); enter(c); },
  async setup(v) {
    const mm = {}, add = (name, role, age) => { const id = 'm' + rid(5); mm[id] = { id, name: name.trim(), role, age, bal: 0, earned: 0, order: Object.keys(mm).length }; return id; };
    for (const i of [1, 2, 3, 4]) if (v['k' + i]?.trim() && !v['a' + i]) return `Falta la edad de ${v['k' + i]}.`;
    const my = add(v.me, 'adult', 0);
    if (v.ad?.trim()) add(v.ad, 'adult', 0);
    for (const i of [1, 2, 3, 4]) if (v['k' + i]?.trim()) add(v['k' + i], 'kid', num(v['a' + i]));
    const pet = v.pet.trim(), salt = rid(10);
    S = { ...S, fam: { salt } }; const pin = await hash(v.pin); S.fam = null;
    const map = a => Object.fromEntries(a.map((x, order) => { const id = 'x' + rid(6); return [id, { id, order, ...x }]; }));
    const f = { v: 2, salt, pin, pet, vacEnd: v.vac || '', members: mm, tasks: map(seedTasks(pet)), prizes: map(seedPrizes), rules: structuredClone(seedRules), goal: { title: 'Salida en familia', target: seedGoal, got: 0 } };
    me = my; LS.set('me', my);
    if (!await run(async t => { if (await t.get('fam')) throw new Oops('Esa familia ya existe.'); t.set('fam', f); })) { me = null; LS.del('me'); return 'No se pudo crear.'; }
    scrollTo(0, 0);
  },
  async task(v, id, fd) {
    const who = fd.getAll('who'); if (!who.length) return 'Elegí al menos una persona.';
    const days = fd.getAll('days').map(Number);
    if (v.freq === 'days' && !days.length) return 'Elegí al menos un día.';
    if (v.freq === 'date' && !v.date) return 'Falta la fecha.';
    return await editFam(f => { const k = id || 'x' + rid(6), o = f.tasks[k] || { id: k, cat: 'casa', order: Math.max(-1, ...Object.values(f.tasks).map(t => t.order)) + 1 }; f.tasks[k] = { ...o, title: v.title.trim(), emoji: v.emoji.trim(), level: +v.level, freq: v.freq, mode: v.mode, who, days, date: v.freq === 'date' ? v.date : '', time: v.time, pts: num(v.pts), min: num(v.min), vac: !!v.vac, off: !!v.off }; }) ? sheet.close() : 'No se guardó.';
  },
  prize: async (v, id) => await editFam(f => { const k = id || 'x' + rid(6); f.prizes[k] = { id: k, title: v.title.trim(), emoji: v.emoji.trim(), cost: num(v.cost) }; }) ? sheet.close() : 'No se guardó.',
  async member(v, id) {
    if (v.role === 'kid' && !v.age) return 'Falta la edad.';
    if (id && v.role === 'kid' && mem(id).role === 'adult' && members().filter(m => m.role === 'adult').length < 2) return 'Tiene que quedar al menos un adulto.';
    return await editFam(f => { const k = id || 'm' + rid(5), o = f.members[k] || { id: k, bal: 0, earned: 0, order: Math.max(-1, ...Object.values(f.members).map(m => m.order)) + 1 }; f.members[k] = { ...o, name: v.name.trim(), role: v.role, age: num(v.age) }; }) ? sheet.close() : 'No se guardó.';
  },
  bonus: async v => await editFam(f => pay(f, v.m, num(v.n))) ? sheet.close() : 'No se guardó.',
  async settings(v) {
    const pin = v.pin ? await hash(v.pin) : null;
    return await editFam(f => {
      f.goal = v.goal.trim() ? { title: v.goal.trim(), target: Math.max(1, num(v.target, 800)), got: v.zero ? 0 : f.goal?.got || 0 } : null;
      f.vacEnd = v.vac; f.rules = { base: [num(v.b0), num(v.b1), num(v.b2)], b9: num(v.b9), b12: num(v.b12) }; if (pin) f.pin = pin;
    }) ? sheet.close() : 'No se guardó.';
  },
};
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, fd = new FormData(f), b = f.querySelector('.btn.go');
  b.disabled = true; try { const m = await FORM[f.dataset.f](Object.fromEntries(fd), f.dataset.id, fd); if (m) f.querySelector('.err').textContent = m; } finally { b.disabled = false; }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) render(); });

/* ---------- arranque ---------- */
function enter(id, creating) {
  if (id !== fid) { me = null; LS.del('me'); }
  fid = id;
  store.open(id, s => {
    if (!s.fam && !creating) { S = { ...s, fam: null }; LS.del('fid'); fresh(); return toast('No encontramos esa familia. Revisá el código.'); }
    if (s.fam) { creating = false; LS.set('fid', id); }
    S = s; render();
  }, e => { console.error(e); toast('No se pudo conectar. Probá de nuevo en un rato.'); });
}
const fresh = () => { S = null; fid = null; $('#app').innerHTML = ''; enter(rid(24), true); };
const fromHash = () => { const c = location.hash.match(/^#f=([a-z0-9]{20,40})$/)?.[1]; if (c) history.replaceState(null, '', location.pathname + location.search); return c; };
try {
  if (firebaseConfig || emu) {
    store = await cloudStore(firebaseConfig || { apiKey: 'demo', projectId: 'demo-estrellas' }, emu);
    const c = fromHash() || fid;
    if (c) enter(c); else fresh();
    addEventListener('hashchange', () => { const c = fromHash(); if (c) enter(c); });
  } else {
    store = localStore(window.DEMO_SEED);
    store.open(null, s => { S = s; render(); });
  }
} catch (e) { console.error(e); $('#app').innerHTML = '<p class="boot">No se pudo conectar. Revisá internet y volvé a abrir la app.</p>'; }
if ('serviceWorker' in navigator && !window.DEMO_SEED && !emu) navigator.serviceWorker.register('sw.js').catch(() => { });
