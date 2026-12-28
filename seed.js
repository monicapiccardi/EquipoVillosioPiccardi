// Propuesta inicial. Todo se puede cambiar desde la pestaña Adultos.
const T = (title, emoji, cat, level, freq, mode, x = {}) => ({ title, emoji, cat, level, freq, mode, ...x });
export const seedTasks = pet => [
  T('Tender la cama', '🛏️', 'casa', 1, 'day', 'each'),
  T('Dejar el cuarto ordenado', '🧺', 'casa', 1, 'day', 'each'),
  ...(pet ? [
    T(`Darle el desayuno a ${pet}`, '🥣', 'pet', 1, 'day', 'turn', { slot: 'Desayuno' }),
    T(`Cambiarle el agua a ${pet}`, '💧', 'pet', 1, 'day', 'turn', { slot: 'Agua' }),
    T(`Pasear a ${pet}`, '🦮', 'pet', 2, 'day', 'turn', { slot: 'Paseo' }),
    T(`Darle la cena a ${pet}`, '🍖', 'pet', 1, 'day', 'turn', { slot: 'Cena' }),
    T(`Juntar la caca de ${pet}`, '💩', 'pet', 2, 'day', 'turn', { slot: 'Limpieza' }),
    T(`Cepillar a ${pet}`, '🐕', 'pet', 2, 'week', 'free'),
    T(`Bañar a ${pet}`, '🛁', 'pet', 3, 'fort', 'free'),
  ] : []),
  T('Poner la mesa', '🍽️', 'cocina', 1, 'day', 'turn'),
  T('Levantar la mesa', '🧽', 'cocina', 1, 'day', 'turn'),
  T('Lavar los platos', '🫧', 'cocina', 2, 'day', 'turn'),
  T('Barrer la cocina y el comedor', '🧹', 'cocina', 2, 'day', 'turn'),
  T('Sacar la basura', '🗑️', 'casa', 1, 'day', 'turn'),
  T('Ayudar a preparar el almuerzo', '🥗', 'cocina', 2, 'day', 'free', { vac: true }),
  T('Regar las plantas', '🪴', 'afuera', 1, 'day', 'free'),
  T('Colgar o descolgar la ropa', '👕', 'casa', 2, 'day', 'free'),
  T('Guardar la ropa limpia propia', '🧦', 'casa', 1, 'week', 'each'),
  T('Limpiar el baño', '🚿', 'casa', 3, 'week', 'turn'),
  T('Pasar el trapo a los pisos', '🪣', 'casa', 3, 'week', 'turn'),
  T('Cocinar una comida para todos', '🍳', 'cocina', 3, 'week', 'free', { min: 13 }),
  T('Cortar el pasto', '🌱', 'afuera', 3, 'week', 'free', { min: 13 }),
  T('Ordenar el placard a fondo', '🚪', 'casa', 3, 'once', 'each', { vac: true }),
];
export const seedPrizes = [
  ['Elegir el postre', '🍨', 50], ['Elegir la película', '🍿', 60], ['Acostarse una hora más tarde', '🌙', 80],
  ['Una hora extra de pantalla', '🎮', 100], ['Día libre de quehaceres', '🏖️', 180],
  ['Invitar a un amigo a dormir', '⛺', 280], ['Salida a elección', '🎡', 440],
].map(([title, emoji, cost]) => ({ title, emoji, cost }));
export const seedRules = { base: [5, 10, 15], b9: 4, b12: 2 };
export const seedGoal = 2000;

// Datos guardados con los valores de la primera versión: pasa a los nuevos lo que nadie tocó.
export function upgrade(f) {
  if (!f || f.v >= 2) return f;
  f.v = 2;
  if (String(f.rules.base) === '2,4,6') f.rules = structuredClone(seedRules);
  if (f.goal?.target === 800) f.goal.target = seedGoal;
  for (const p of Object.values(f.prizes)) { const n = seedPrizes.find(x => x.title === p.title); if (n && n.cost === p.cost * 2) p.cost = n.cost; }
  return f;
}
