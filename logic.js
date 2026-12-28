// Reglas del juego: fechas, turnos y estrellas. Sin pantalla ni red, para poder probarlo aparte.
export const LEVELS = ['Fácil', 'Media', 'Difícil'];
export const levelName = t => t.level ? LEVELS[t.level - 1] : 'Actividad sin estrellas';
export const COVER = 2; // cubrir el turno de otro vale el doble
export const FREQ = { day: 'Todos los días', week: 'Una vez por semana', fort: 'Cada 15 días', days: 'Ciertos días de la semana', date: 'En una fecha', once: 'Una sola vez, sin fecha' };
export const MODES = { each: 'Cada uno el suyo', turn: 'Por turnos', free: 'El que quiera' };

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
// Día absoluto (sin problemas de horario de verano). Día 4 = lunes 5/1/1970.
export const dayNo = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const weekNo = s => Math.floor((dayNo(s) - 4) / 7);

export const periodKey = (t, date) =>
  ['day', 'days', 'date'].includes(t.freq) ? date : t.freq === 'week' ? 'w' + weekNo(date) : t.freq === 'fort' ? 'q' + Math.floor(weekNo(date) / 2) : 'once';
// 0 = lunes
export const weekday = s => (dayNo(s) + 3) % 7;
const periodNo = (t, date) => t.freq === 'day' ? dayNo(date) : t.freq === 'days' ? weekNo(date) * t.days.length + t.days.indexOf(weekday(date)) : t.freq === 'week' ? weekNo(date) : t.freq === 'fort' ? Math.floor(weekNo(date) / 2) : 0;

export const isActive = (t, date, fam) => !t.off && !(t.vac && fam.vacEnd && date > fam.vacEnd)
  && (t.freq !== 'date' || t.date === date) && (t.freq !== 'days' || t.days.includes(weekday(date)));

// Quiénes pueden hacer la tarea: los elegidos, con la edad mínima. Si no se eligió a nadie,
// las libres son para toda la familia y las demás para los chicos.
export const eligible = (t, fam) => Object.values(fam.members)
  .filter(m => (t.who?.length ? t.who.includes(m.id) : (t.mode === 'free' || m.role === 'kid')) && (m.role === 'adult' || m.age >= (t.min || 0)))
  .sort((a, b) => a.order - b.order);

export const swapKey = (t, date) => t.id + '_' + periodKey(t, date);
export const turnOf = (t, date, fam) => {
  const e = eligible(t, fam), sw = fam.swap?.[swapKey(t, date)]?.mid; // cambio de turno hecho por un adulto
  if (e.some(m => m.id === sw)) return sw;
  return e.length ? e[(periodNo(t, date) + (t.order || 0)) % e.length].id : null;
};

// Estrellas = base por dificultad + ayuda por edad (el mismo trabajo cuesta más cuando sos más chico).
export const starsFor = (t, m, rules) => {
  if (!t.level) return 0;
  const base = t.pts || rules.base[t.level - 1];
  if (m.role === 'adult') return base;
  return base + (m.age <= 9 ? rules.b9 : m.age <= 12 ? rules.b12 : 0);
};

// Lo que gana esa persona ese día: el doble si es chico y hace el turno de otro.
export const covers = (t, m, date, fam) => t.mode === 'turn' && m.role === 'kid' && turnOf(t, date, fam) !== m.id;
export const earns = (t, m, date, fam) => starsFor(t, m, fam.rules) * (covers(t, m, date, fam) ? COVER : 1);

export const doneId = (t, date, mid) => `${t.id}_${periodKey(t, date)}` + (t.mode === 'each' ? '_' + mid : '');

// Lista del día para una persona: lo suyo, lo libre y lo que les toca a otros.
export function board(fam, done, date, mid) {
  const mine = [], free = [], others = [];
  for (const t of Object.values(fam.tasks).filter(t => isActive(t, date, fam)).sort((a, b) => a.order - b.order)) {
    const e = eligible(t, fam);
    if (!e.length) continue;
    const can = e.some(m => m.id === mid);
    // Las de una sola vez desaparecen al día siguiente de aprobadas.
    const past = t.past?.[t.mode === 'each' ? mid : '*'];
    if (t.freq === 'once' && past && date > past) continue;
    let d = done[doneId(t, date, mid)];
    if (d?.status === 'no') d = undefined;
    const row = { t, d, owner: null, can };
    if (t.mode === 'each') { if (can) mine.push(row); }
    else if (t.mode === 'turn') { row.owner = turnOf(t, date, fam); (row.owner === mid || (d && d.mid === mid) ? mine : others).push(row); }
    else (d && d.mid === mid ? mine : can ? free : others).push(row);
  }
  return { mine, free, others };
}

// Avance del día: solo lo asignado con estrellas (las libres suman aparte).
export function progress(fam, done, date, mid) {
  const rows = board(fam, done, date, mid).mine.filter(r => r.t.level && (r.t.mode !== 'free') && !['week', 'fort', 'once'].includes(r.t.freq));
  const d = Object.values(done).filter(d => d.mid === mid && d.date === date);
  return { total: rows.length, made: rows.filter(r => ['ok', 'wait'].includes(r.d?.status)).length, wait: d.filter(x => x.status === 'wait').length, stars: d.filter(x => x.status === 'ok').reduce((a, x) => a + x.stars, 0) };
}
