import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOps, emptyState, sanitizeState, validateShape, patchBoxProps } from '../js/core/ops.js';
import { evaluate, checkLink } from '../js/core/engine.js';
import { parseJsonLoose } from '../api/_llm.js';
import { mockRespond } from '../api/_mock.js';

let n = 0;
const idGen = () => `b${++n}`;
const NOW = Date.parse('2026-12-24T10:00:00+03:00');

function finalCanvas() {
  n = 0;
  const r = applyOps(
    emptyState(),
    [
      { op: 'create', ref: 't', type: 'todo', title: 'Konular', props: { items: ['a', 'b', 'c', 'd'].map((text, i) => ({ text, done: i === 0 })) } },
      { op: 'create', ref: 'c', type: 'countdown', title: 'Final', props: { target: '2026-12-28T10:00:00+03:00' } },
      { op: 'create', ref: 'h', type: 'hesap', title: 'Günlük', props: { islem: 'bol', yuvarla: 'yukari' } },
      { op: 'link', from: 't.kalan', to: 'h.a' },
      { op: 'link', from: 'c.kalanGun', to: 'h.b' },
      { op: 'link', from: 't.ilerleme', to: 'c.ilerleme' },
    ],
    { idGen }
  );
  assert.deepEqual(r.errors, []);
  return r.state;
}

test('zincir: todo → hesap ← countdown, değerler doğru akar', () => {
  const s = finalCanvas();
  const v = evaluate(s, { now: NOW });
  assert.equal(v.b1.outputs.kalan, 3);
  assert.equal(v.b2.outputs.kalanGun, 4);
  assert.equal(v.b3.outputs.sonuc, 1); // ceil(3/4)
  assert.equal(v.b2.inputs.ilerleme, 25);
});

test('bir madde işaretlenince bağlı kutular güncellenir', () => {
  let s = finalCanvas();
  const items = s.boxes[0].props.items.map((it) => ({ ...it, done: true }));
  s = patchBoxProps(s, 'b1', { items });
  const v = evaluate(s, { now: NOW });
  assert.equal(v.b1.outputs.kalan, 0);
  assert.equal(v.b3.outputs.sonuc, 0);
  assert.equal(v.b2.inputs.ilerleme, 100);
});

test('döngü oluşturan bağlantı reddedilir', () => {
  n = 0;
  const r = applyOps(
    emptyState(),
    [
      { op: 'create', ref: 'x', type: 'hesap', props: { islem: 'topla', a: 1, b: 1 } },
      { op: 'create', ref: 'y', type: 'hesap', props: { islem: 'topla', a: 1, b: 1 } },
      { op: 'link', from: 'x.sonuc', to: 'y.a' },
      { op: 'link', from: 'y.sonuc', to: 'x.a' },
    ],
    { idGen }
  );
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /döngü/);
  assert.equal(r.state.links.length, 1);
});

test('var olmayan porta bağlantı reddedilir', () => {
  const s = finalCanvas();
  assert.match(checkLink(s, 'b1.uydurma', 'b3.a'), /çıkışı yok/);
  assert.match(checkLink(s, 'b1.kalan', 'b3.z'), /girişi yok/);
  assert.match(checkLink(s, 'b1.kalan', 'b1.kalan'), /kendine/);
});

test('aynı girişe ikinci bağlantı eskisinin yerine geçer', () => {
  const s = finalCanvas();
  const r = applyOps(s, [{ op: 'link', from: 'b1.tamamlanan', to: 'b3.a' }]);
  assert.deepEqual(r.errors, []);
  assert.equal(r.state.links.filter((l) => l.to === 'b3.a').length, 1);
  assert.equal(evaluate(r.state, { now: NOW }).b3.inputs.a, 1);
});

test('sıfıra bölme çökme yerine hata mesajı verir', () => {
  n = 0;
  const r = applyOps(emptyState(), [{ op: 'create', type: 'hesap', props: { islem: 'bol', a: 5, b: 0 } }], { idGen });
  const v = evaluate(r.state);
  assert.equal(v.b1.outputs.sonuc, null);
  assert.equal(v.b1.error, 'sıfıra bölme');
});

test('kutu silinince bağlantıları da silinir', () => {
  const s = finalCanvas();
  const r = applyOps(s, [{ op: 'delete', id: 'b2' }]);
  assert.deepEqual(r.errors, []);
  assert.equal(r.state.links.length, 1);
  assert.equal(r.state.links[0].from, 'b1.kalan');
});

test('bozuk model çıktısı reddedilir (Z9)', () => {
  assert.ok(validateShape(null).length);
  assert.ok(validateShape({ message: 'x', ops: [{ op: 'patlat' }] }).length);
  assert.ok(validateShape({ message: 'x', ops: [{ op: 'create', type: 'iframe' }] }).length);
  const r = applyOps(emptyState(), [{ op: 'create', type: 'link', props: { linkler: [{ etiket: 'x', url: 'javascript:alert(1)' }] } }]);
  assert.equal(r.errors.length, 1);
  const r2 = applyOps(emptyState(), [{ op: 'create', type: 'countdown', props: { target: 'yarın' } }]);
  assert.equal(r2.errors.length, 1);
});

test('kayıttan gelen bozuk durum temizlenir, sayfa çökmez', () => {
  const s = sanitizeState({ boxes: [{ id: 'a', type: 'todo', props: { items: 'bozuk' } }, { id: 'b', type: 'not', props: { metin: 'selam' } }, null], links: [{ from: 'x', to: 'y' }] });
  assert.equal(s.boxes.length, 1);
  assert.equal(s.boxes[0].id, 'b');
  assert.deepEqual(s.links, []);
  assert.deepEqual(sanitizeState('çöp'), emptyState());
});

test('model JSON\'u ```json bloğuna sararsa da ayrıştırılır', () => {
  assert.deepEqual(parseJsonLoose('```json\n{"message":"a","ops":[]}\n```'), { message: 'a', ops: [] });
  assert.throws(() => parseJsonLoose('merhaba'));
});

test('mock model: tipik demo akışı geçerli işlemler üretir', () => {
  let s = emptyState();
  for (const text of ['Final için 10 konum var', "Final 15 Ocak'ta", 'Günde kaç konu çalışmam lazım?']) {
    const resp = mockRespond(text, s, null);
    const r = applyOps(s, resp.ops);
    assert.deepEqual(r.errors, [], text);
    s = r.state;
  }
  assert.equal(s.boxes.length, 3);
  assert.equal(s.links.length, 2);
});

test('geri sayım: ilerleme halkası başlangıçtan hedefe geçen süreyi verir', () => {
  const r = applyOps(emptyState(), [
    { op: 'create', type: 'countdown', props: { target: '2026-12-30T10:00:00+03:00', baslangic: '2026-12-20T10:00:00+03:00', ilerlemeGoster: true } },
  ]);
  assert.deepEqual(r.errors, []);
  const v = evaluate(r.state, { now: NOW }); // 24 Aralık: 10 günün 4'ü geçti
  assert.equal(v[r.created[0]].outputs.gecenYuzde, 40);
  assert.equal(v[r.created[0]].outputs.kalanGun, 6);
});

test('model 503 verirse bekleyip tekrar dener, olmazsa yedek modele geçer', async () => {
  const { callLLM } = await import('../api/_llm.js');
  const realFetch = globalThis.fetch;
  const env = { ...process.env };
  Object.assign(process.env, { LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'test', GEMINI_MODEL: 'ana-model', GEMINI_FALLBACK_MODEL: 'yedek-model' });
  const ok = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  const busy = () => new Response(JSON.stringify({ error: { message: 'high demand' } }), { status: 503 });
  try {
    // 1) iki kez 503, üçüncüde cevap
    let calls = 0;
    globalThis.fetch = async () => (++calls < 3 ? busy() : ok('{"message":"a","ops":[]}'));
    const r1 = await callLLM({ system: 's', messages: [{ role: 'user', content: 'x' }] });
    assert.equal(calls, 3);
    assert.equal(r1.attempts, 3);
    // 2) ana model hep 503 → yedek model
    globalThis.fetch = async (url) => (String(url).includes('yedek-model') ? ok('{"message":"b","ops":[]}') : busy());
    const r2 = await callLLM({ system: 's', messages: [{ role: 'user', content: 'x' }] });
    assert.equal(r2.model, 'yedek-model');
    assert.equal(r2.fallback, true);
    // 3) hepsi 503 → anlaşılır Türkçe hata
    globalThis.fetch = async () => busy();
    await assert.rejects(callLLM({ system: 's', messages: [{ role: 'user', content: 'x' }] }), (e) => e.code === 'busy' && /yoğun/.test(e.message));
  } finally {
    globalThis.fetch = realFetch;
    process.env = env;
  }
});
