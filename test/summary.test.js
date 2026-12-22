// Tests de la génération du résumé : node test/summary.test.js
const assert = require('assert');
const { buildSummary, formatShare, formatDetail } = require('../src/summary');

const n = (gameTime, tag, gravity, comment = '', player = null) => ({ id: String(Math.random()), gameTime, tag, gravity, comment, player });

// 1. Classement par gravité pondérée
const solo = {
  mode: 'solo', student: 'Kayn0', createdAt: Date.now(), duration: 1834,
  gameInfo: { champion: 'Ahri', result: 'Lose' },
  notes: [
    n(185, 'wave', 2, 'back avec la vague qui crash sous sa tour'),
    n(402, 'wave', 3, 'roam bot en laissant 3 vagues'),
    n(540, 'wave', 1),
    n(610, 'trade', 2, 'trade sans mana'),
    n(1200, 'vision', 3, 'face-check river avant drake'),
    n(1320, 'vision', 1),
    n(1500, 'mental', 1),
  ],
};
const s = buildSummary(solo);
assert.strictEqual(s.length, 3);
assert.ok(s[0].includes('Wave') && s[0].includes('3 erreurs') && s[0].includes('dont 1 grave'), s[0]);
assert.ok(s[0].includes('roam bot'), 'exemple = note la plus grave');
assert.ok(s[1].includes('Vision'), s[1]);
assert.ok(s[2].includes('Trade'), s[2]);
assert.ok(s[0].includes('surtout en early game'), s[0]);

// 2. Moins de 3 tags : on complète proprement
const few = { ...solo, notes: [n(100, 'macro', 2)] };
const s2 = buildSummary(few);
assert.strictEqual(s2.length, 3);
assert.ok(s2[1].startsWith('✅'));
assert.strictEqual(buildSummary({ ...solo, notes: [] }).length, 3);

// 3. Mode équipe : joueur le plus concerné
const team = {
  mode: 'team', createdAt: Date.now(), team: { name: 'Soryna Academy', roster: { mid: 'Lumi', jungle: 'Vex' } },
  notes: [n(800, 'objectifs', 3, 'drake sans prio', 'jungle'), n(900, 'objectifs', 2, '', 'mid'), n(950, 'objectifs', 3, '', 'jungle')],
};
const s3 = buildSummary(team);
assert.ok(s3[0].includes('Vex (Jungle)'), s3[0]);

// 4. Message à copier
const msg = formatShare({ ...solo, summary: s });
assert.ok(msg.includes('Kayn0') && msg.includes('Ahri') && msg.includes('Défaite') && msg.includes('**1.**'));
assert.ok(formatDetail(team).includes('[Vex (Jungle)]'));

console.log('✔ résumé : tous les tests passent\n');
console.log(msg);
