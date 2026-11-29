// Tests du jeu Cookie Clicker : clic, coût des bâtiments, production, sauvegarde et restauration, sans navigateur.
// Lancer avec : node --test tests/clicker.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGame } = require('./support/loadGame');

const createGame = () => loadGame('clicker/game.js');

// Faux localStorage injecté dans le contexte vm (le sandbox n'en fournit pas).
const FAKE_STORAGE = `(() => {
  const store = {};
  globalThis.localStorage = {
    store,
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
})()`;

test('un clic ajoute 1 cookie et 1 au total cuit', () => {
  const game = createGame();
  const s = game.json(`(() => { const s = createState(); click(s); click(s); return s; })()`);
  assert.equal(s.cookies, 2);
  assert.equal(s.totalBaked, 2);
});

test('le coût suit base × 1,15^n, arrondi à l’entier inférieur', () => {
  const game = createGame();
  assert.equal(game.json(`cost('curseur', 0)`), 15);
  assert.equal(game.json(`cost('curseur', 1)`), 17); // 15 × 1,15 = 17,25
  assert.equal(game.json(`cost('grandmere', 2)`), 132); // 100 × 1,3225 = 132,25
  assert.equal(game.json(`cost('ferme', 1)`), 1265); // 1 100 × 1,15
});

test('un bâtiment ne s’achète que si le solde suffit', () => {
  const game = createGame();
  const result = game.json(`(() => {
    const s = createState();
    s.cookies = 14;
    const ok = buy(s, 'curseur');
    return { ok, cookies: s.cookies, owned: s.owned.curseur };
  })()`);
  assert.deepEqual(result, { ok: false, cookies: 14, owned: 0 });
});

test('l’achat débite le coût et augmente le nombre possédé, ce qui renchérit le suivant', () => {
  const game = createGame();
  const result = game.json(`(() => {
    const s = createState();
    s.cookies = 40;
    const ok = buy(s, 'curseur');
    return { ok, cookies: s.cookies, owned: s.owned.curseur, next: cost('curseur', s.owned.curseur) };
  })()`);
  assert.deepEqual(result, { ok: true, cookies: 25, owned: 1, next: 17 });
});

test('la production par seconde se cumule avec les bâtiments possédés', () => {
  const game = createGame();
  // 10 curseurs × 0,1 + 2 grand-mères × 1 = 3 cookies/s
  const pps = game.json(`(() => {
    const s = createState();
    s.owned.curseur = 10;
    s.owned.grandmere = 2;
    return productionPerSecond(s);
  })()`);
  assert.ok(Math.abs(pps - 3) < 1e-9, `attendu 3, obtenu ${pps}`);
});

test('tick fait croître les cookies et le total cuit selon la production', () => {
  const game = createGame();
  const s = game.json(`(() => {
    const s = createState();
    s.owned.curseur = 10;
    s.owned.grandmere = 2;
    tick(s, 2); // 3 cookies/s pendant 2 s
    return s;
  })()`);
  assert.ok(Math.abs(s.cookies - 6) < 1e-9);
  assert.ok(Math.abs(s.totalBaked - 6) < 1e-9);
});

test('la sauvegarde puis la restauration rendent le même état', () => {
  const game = createGame();
  const restored = game.json(`(() => {
    const s = createState();
    s.cookies = 50.5;
    s.totalBaked = 120;
    s.owned.curseur = 3;
    s.owned.ferme = 1;
    return deserialize(serialize(s, 123));
  })()`);
  assert.deepEqual(restored, {
    cookies: 50.5,
    totalBaked: 120,
    owned: { curseur: 3, grandmere: 0, ferme: 1 },
  });
});

test('la sauvegarde contient la version et l’horodatage', () => {
  const game = createGame();
  const data = game.json(`JSON.parse(serialize(createState(), 999))`);
  assert.equal(data.version, 1);
  assert.equal(data.savedAt, 999);
  assert.equal(data.cookies, 0);
});

test('une donnée absente, illisible ou invalide donne null, sans erreur', () => {
  const game = createGame();
  const invalid = [
    null,
    '',
    'pas du json',
    'null',
    '{"version":2,"cookies":1,"totalBaked":1,"owned":{}}',
    '{"cookies":1,"totalBaked":1,"owned":{}}',
    '{"version":1,"cookies":-5,"totalBaked":1,"owned":{"curseur":0,"grandmere":0,"ferme":0}}',
    '{"version":1,"cookies":"12","totalBaked":1,"owned":{"curseur":0,"grandmere":0,"ferme":0}}',
    '{"version":1,"cookies":1,"totalBaked":1,"owned":{"curseur":1.5,"grandmere":0,"ferme":0}}',
    '{"version":1,"cookies":1,"totalBaked":1,"owned":{"curseur":0,"grandmere":0}}',
  ];
  for (const text of invalid) {
    const result = game.json(`deserialize(${JSON.stringify(text)})`);
    assert.equal(result, null, `devrait être rejeté : ${text}`);
  }
});

test('sans localStorage, la lecture de la sauvegarde ne casse pas le jeu', () => {
  const game = createGame();
  assert.equal(game.json('readSave()'), null);
  game.run(`saveGame()`); // ne doit pas lever d’erreur
});

test('saveGame écrit dans localStorage sous la clé clicker.save et readSave le relit', () => {
  const game = createGame();
  game.run(FAKE_STORAGE);
  game.run(`state.cookies = 42; state.owned.curseur = 2; saveGame();`);

  assert.equal(game.json('SAVE_KEY'), 'clicker.save');
  assert.equal(game.json('localStorage.getItem(SAVE_KEY) !== null'), true);

  const restored = game.json('readSave()');
  assert.equal(restored.cookies, 42);
  assert.equal(restored.owned.curseur, 2);
});

test('une sauvegarde corrompue dans localStorage est ignorée : on repart de zéro', () => {
  const game = createGame();
  game.run(FAKE_STORAGE);
  game.run(`localStorage.setItem(SAVE_KEY, '{corrompu')`);
  assert.equal(game.json('readSave()'), null);
});

test('réinitialiser demande confirmation, puis remet la progression et efface la sauvegarde', () => {
  const game = createGame();
  game.run(FAKE_STORAGE);
  game.run(`state.cookies = 99; state.owned.ferme = 4; saveGame();`);

  // Refus de la confirmation : rien ne change.
  game.run(`window.confirm = () => false; resetGame();`);
  assert.equal(game.json('state.cookies'), 99);
  assert.notEqual(game.json('localStorage.getItem(SAVE_KEY)'), null);

  // Confirmation : état vide et sauvegarde effacée.
  game.run(`window.confirm = () => true; resetGame();`);
  assert.equal(game.json('state.cookies'), 0);
  assert.equal(game.json('state.owned.ferme'), 0);
  assert.equal(game.json('localStorage.getItem(SAVE_KEY)'), null);
});

test('le nombre de cookies est formaté en français avec séparateurs de milliers', () => {
  const game = createGame();
  const text = game.json(`formatInt(1234567.8)`);
  // Le séparateur fr-FR est une espace insécable (U+202F ou U+00A0) selon la version d’ICU.
  assert.match(text, /^1[\s  ]234[\s  ]567$/);
});
