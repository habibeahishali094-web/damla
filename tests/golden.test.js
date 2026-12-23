// Golden set (çevrimdışı): her örnek niyetin BEKLENEN yanıtı şemaya uyuyor mu,
// uygulanınca doğru tipte kutu ve doğru bağlantıları üretiyor mu?
// Gerçek modelin aynı yanıtı verip vermediği için: npm run eval
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGolden, checkCase } from '../scripts/golden-lib.js';
import { evaluate } from '../js/core/engine.js';

const g = loadGolden();
const now = Date.parse(g.now);

for (const c of g.cases) {
  test(`${c.id}: ${c.niyet}`, () => {
    const r = checkCase(c, c.beklenen, g.fixtures[c.fixture]);
    assert.equal(r.schemaOk, true, r.problems.join('; '));
    assert.deepEqual(r.problems, []);
  });
}

test('g06: günlük hedef = ceil(kalan konu / kalan gün)', () => {
  const c = g.cases.find((x) => x.id === 'g06');
  const r = checkCase(c, c.beklenen, g.fixtures.final);
  const values = evaluate(r.preview.state, { now });
  const hedefId = r.preview.created[0];
  // 7 konu kaldı; 24 Aralık 10:00 → 15 Ocak 09:00 = 21.96 gün → 22 gün; 7/22 = 0.32 → yukarı: 1
  assert.equal(values.k_todo.outputs.kalan, 7);
  assert.equal(values.k_cd.outputs.kalanGun, 22);
  assert.equal(values[hedefId].outputs.sonuc, 1);
});
