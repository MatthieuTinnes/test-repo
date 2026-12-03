// Cookie Clicker : un clic sur le gros cookie en produit, les bâtiments en produisent tout seuls.
// Aucune dépendance. La logique (createState, click, cost, buy, tick, serialize, deserialize)
// ne touche pas au DOM : elle est testée dans tests/clicker.test.js.
// Les constantes ci-dessous sont les leviers d'équilibrage.

const SAVE_KEY = 'clicker.save';
const SAVE_VERSION = 1;
const SAVE_INTERVAL = 5; // s, sauvegarde automatique
const MAX_DT = 1; // s, évite qu'un retour d'onglet ajoute une production énorme

const CLICK_VALUE = 1; // cookies rapportés par clic
const COST_GROWTH = 1.15; // le coût est multiplié par cette valeur à chaque bâtiment possédé

// Ordre d'affichage. cps : cookies produits par seconde et par bâtiment possédé.
const BUILDINGS = [
  { id: 'curseur', name: 'Curseur', baseCost: 15, cps: 0.1 },
  { id: 'grandmere', name: 'Grand-mère', baseCost: 100, cps: 1 },
  { id: 'ferme', name: 'Ferme', baseCost: 1100, cps: 8 },
];

// --- Éléments du DOM ---

const cookieBtn = document.getElementById('cookie');
const cookiesEl = document.getElementById('cookies');
const cpsEl = document.getElementById('cps');
const bakedEl = document.getElementById('baked');
const btnReset = document.getElementById('btn-reset');

// --- Logique pure ---

function createState() {
  const owned = {};
  for (const b of BUILDINGS) owned[b.id] = 0;
  return { cookies: 0, totalBaked: 0, owned };
}

function findBuilding(type) {
  return BUILDINGS.find((b) => b.id === type);
}

function click(state) {
  state.cookies += CLICK_VALUE;
  state.totalBaked += CLICK_VALUE;
}

// Coût d'un bâtiment : base × 1,15^owned, arrondi à l'entier inférieur.
function cost(type, owned) {
  return Math.floor(findBuilding(type).baseCost * COST_GROWTH ** owned);
}

// Achète un bâtiment si le solde suffit. Renvoie true si l'achat a eu lieu.
function buy(state, type) {
  const price = cost(type, state.owned[type]);
  if (state.cookies < price) return false;
  state.cookies -= price;
  state.owned[type] += 1;
  return true;
}

function productionPerSecond(state) {
  return BUILDINGS.reduce((sum, b) => sum + b.cps * state.owned[b.id], 0);
}

// Fait avancer la production d'un pas de dt secondes.
function tick(state, dt) {
  const gain = productionPerSecond(state) * dt;
  state.cookies += gain;
  state.totalBaked += gain;
}

// --- Sauvegarde ---

function serialize(state, savedAt = Date.now()) {
  return JSON.stringify({
    version: SAVE_VERSION,
    cookies: state.cookies,
    totalBaked: state.totalBaked,
    owned: { ...state.owned },
    savedAt,
  });
}

function isAmount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

// Renvoie l'état restauré, ou null si le texte est absent, illisible ou d'une autre version.
function deserialize(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return null;
  }
  if (!data || typeof data !== 'object' || data.version !== SAVE_VERSION) return null;
  if (!isAmount(data.cookies) || !isAmount(data.totalBaked)) return null;
  if (!data.owned || typeof data.owned !== 'object') return null;

  const state = createState();
  state.cookies = data.cookies;
  state.totalBaked = data.totalBaked;
  for (const b of BUILDINGS) {
    const n = data.owned[b.id];
    if (!Number.isInteger(n) || n < 0) return null;
    state.owned[b.id] = n;
  }
  return state;
}

// localStorage peut être indisponible (navigation privée, iframe sandbox) : on ne casse pas le jeu.
function readSave() {
  try {
    return deserialize(localStorage.getItem(SAVE_KEY));
  } catch (e) {
    return null;
  }
}

function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
  } catch (e) {
    // Progression conservée en mémoire pour la session.
  }
}

function eraseSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (e) {
    // Rien à effacer si le stockage est indisponible.
  }
}

// --- Actions ---

function buyBuilding(type) {
  buy(state, type);
  updateView();
}

function resetGame() {
  if (!window.confirm('Effacer toute la progression ? Cette action est définitive.')) return;
  state = createState();
  eraseSave();
  updateView();
}

// --- Rendu ---

function formatInt(n) {
  return Math.floor(n).toLocaleString('fr-FR');
}

function formatDecimal(n) {
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}

const buildingEls = BUILDINGS.map((b) => ({
  b,
  button: document.getElementById(`buy-${b.id}`),
  costEl: document.getElementById(`cost-${b.id}`),
  ownedEl: document.getElementById(`owned-${b.id}`),
}));

function updateView() {
  cookiesEl.textContent = formatInt(state.cookies);
  cpsEl.textContent = formatDecimal(productionPerSecond(state));
  bakedEl.textContent = formatInt(state.totalBaked);

  for (const { b, button, costEl, ownedEl } of buildingEls) {
    const price = cost(b.id, state.owned[b.id]);
    costEl.textContent = formatInt(price);
    ownedEl.textContent = formatInt(state.owned[b.id]);
    button.disabled = state.cookies < price;
  }
}

// --- Boucle ---

let state = readSave() || createState();
let lastTime = null;
let saveTimer = 0;

function frame(time) {
  if (lastTime === null) lastTime = time;
  const dt = Math.min((time - lastTime) / 1000, MAX_DT);
  lastTime = time;

  tick(state, dt);

  saveTimer += dt;
  if (saveTimer >= SAVE_INTERVAL) {
    saveTimer = 0;
    saveGame();
  }

  updateView();
  requestAnimationFrame(frame);
}

// --- Entrées ---

for (const b of BUILDINGS) {
  document.getElementById(`cps-${b.id}`).textContent = formatDecimal(b.cps);
  document.getElementById(`buy-${b.id}`).addEventListener('click', () => buyBuilding(b.id));
}

cookieBtn.addEventListener('click', () => click(state));
btnReset.addEventListener('click', resetGame);

document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  // Sur un bouton, Espace et Entrée déclenchent déjà son clic natif : on ne le double pas.
  if (e.target instanceof HTMLButtonElement) return;
  e.preventDefault();
  if (!e.repeat) click(state);
});

window.addEventListener('pagehide', saveGame);
window.addEventListener('beforeunload', saveGame);

updateView();
requestAnimationFrame(frame);
