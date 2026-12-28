// Dos formas de guardar con la misma interfaz: Firestore (compartido) o este dispositivo (prueba).
// tx(fn) recibe { get, set } con rutas 'fam', 'done/ID' y 'red/ID'. O se aplica todo, o nada.
import { ymd, addDays } from './logic.js';
import { upgrade } from './seed.js';
const LS = { get(k) { try { return localStorage.getItem(k) } catch { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch {} }, del(k) { try { localStorage.removeItem(k) } catch {} } };
export { LS };

export function localStore(seed) {
  let s = JSON.parse(LS.get('demo') || 'null') || seed || { fam: null, done: {}, red: {} };
  upgrade(s.fam);
  let cb;
  addEventListener('storage', e => { if (e.key === 'demo' && e.newValue) { s = JSON.parse(e.newValue); cb?.(s); } });
  return {
    local: true,
    open(_, f) { cb = f; f(s); },
    async tx(fn) {
      const n = structuredClone(s);
      const at = p => p.split('/');
      const r = await fn({
        get: async p => { const [c, i] = at(p); return i ? n[c][i] : n.fam; },
        set: (p, v) => { const [c, i] = at(p); if (i) n[c][i] = v; else n.fam = v; },
      });
      s = n; LS.set('demo', JSON.stringify(s)); cb?.(s);
      return r;
    },
  };
}

export async function cloudStore(config, emu) {
  const F = await import('./vendor/firebase.js');
  const app = F.initializeApp(config);
  const auth = F.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  if (emu) { F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  await auth.authStateReady();
  if (!auth.currentUser) await F.signInAnonymously(auth);
  let fid, stop = [];
  const ref = p => F.doc(db, 'families', fid, ...(p === 'fam' ? [] : p.split('/')));
  return {
    open(id, cb, fail) {
      stop.forEach(f => f()); fid = id;
      const s = { fam: undefined, done: {}, red: {} };
      const since = addDays(ymd(new Date()), -30);
      const emit = () => s.fam !== undefined && cb(s);
      const col = c => F.onSnapshot(F.query(F.collection(db, 'families', id, c), F.where('date', '>=', since)),
        q => { s[c] = Object.fromEntries(q.docs.map(d => [d.id, d.data()])); emit(); }, fail);
      stop = [F.onSnapshot(F.doc(db, 'families', id), d => {
        if (!d.exists() && d.metadata.fromCache) return;
        s.fam = d.exists() ? d.data() : null; emit();
      }, fail), col('done'), col('red')];
    },
    tx: fn => F.runTransaction(db, t => fn({
      get: async p => { const d = await t.get(ref(p)); return d.exists() ? d.data() : null; },
      set: (p, v) => t.set(ref(p), v),
    })),
  };
}
