// Reaktif motor: kutular arası bağlantıları (links) takip eder ve değerleri
// Excel mantığıyla, bağımlılık sırasına göre (topolojik sıralama) yeniden hesaplar.
import { CATALOG, portNames } from './catalog.js';

// "kutuId.port" -> { id, port }
export function parsePortRef(ref) {
  if (typeof ref !== 'string') return null;
  const i = ref.lastIndexOf('.');
  if (i <= 0 || i === ref.length - 1) return null;
  return { id: ref.slice(0, i), port: ref.slice(i + 1) };
}

// Bağlantılara göre kutuları sıralar. Döngü varsa { cycle: true } döner.
export function topoOrder(boxes, links) {
  const ids = boxes.map((b) => b.id);
  const indeg = new Map(ids.map((id) => [id, 0]));
  const out = new Map(ids.map((id) => [id, []]));
  for (const l of links) {
    const f = parsePortRef(l.from);
    const t = parsePortRef(l.to);
    if (!f || !t || !indeg.has(f.id) || !indeg.has(t.id)) continue;
    out.get(f.id).push(t.id);
    indeg.set(t.id, indeg.get(t.id) + 1);
  }
  const queue = ids.filter((id) => indeg.get(id) === 0);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const n of out.get(id)) {
      indeg.set(n, indeg.get(n) - 1);
      if (indeg.get(n) === 0) queue.push(n);
    }
  }
  return order.length === ids.length ? { order, cycle: false } : { order, cycle: true };
}

// Yeni bir bağlantının geçerli olup olmadığını kontrol eder.
// Geçerliyse null, değilse Türkçe hata mesajı döner.
export function checkLink(state, from, to) {
  const f = parsePortRef(from);
  const t = parsePortRef(to);
  if (!f || !t) return 'Bağlantı "kutuId.port" biçiminde olmalı';
  const fb = state.boxes.find((b) => b.id === f.id);
  const tb = state.boxes.find((b) => b.id === t.id);
  if (!fb) return `Kaynak kutu bulunamadı: ${f.id}`;
  if (!tb) return `Hedef kutu bulunamadı: ${t.id}`;
  if (fb.id === tb.id) return 'Bir kutu kendine bağlanamaz';
  if (!portNames(fb.type, 'out').includes(f.port))
    return `"${fb.title || fb.type}" kutusunun "${f.port}" diye bir çıkışı yok (var olanlar: ${portNames(fb.type, 'out').join(', ') || 'yok'})`;
  if (!portNames(tb.type, 'in').includes(t.port))
    return `"${tb.title || tb.type}" kutusunun "${t.port}" diye bir girişi yok (var olanlar: ${portNames(tb.type, 'in').join(', ') || 'yok'})`;
  // Aynı girişe gelen eski bağlantı yerine geçer; döngü kontrolünü buna göre yap.
  const links = state.links.filter((l) => l.to !== to).concat([{ from, to }]);
  if (topoOrder(state.boxes, links).cycle) return 'Bu bağlantı bir döngü oluşturuyor (kutular birbirini sonsuza kadar besler)';
  return null;
}

// Tüm kutuların giriş ve çıkış değerlerini hesaplar.
// ctx: { now: ms, runtime: { [boxId]: {...} } }  (runtime: hava durumu gibi dış veriler)
export function evaluate(state, ctx = {}) {
  const c = { now: Date.now(), runtime: {}, ...ctx };
  const byId = new Map(state.boxes.map((b) => [b.id, b]));
  const { order, cycle } = topoOrder(state.boxes, state.links);
  const result = {};
  const inbound = new Map();
  for (const l of state.links) {
    const t = parsePortRef(l.to);
    if (!t) continue;
    if (!inbound.has(t.id)) inbound.set(t.id, []);
    inbound.get(t.id).push(l);
  }
  for (const id of order) {
    const box = byId.get(id);
    const def = CATALOG[box.type];
    const inputs = {};
    for (const l of inbound.get(id) || []) {
      const f = parsePortRef(l.from);
      const t = parsePortRef(l.to);
      const src = result[f.id];
      if (src && src.outputs) inputs[t.port] = src.outputs[f.port] ?? null;
    }
    let outputs = {};
    let error = null;
    try {
      outputs = def ? def.compute(box.props, inputs, c, box) : {};
    } catch (e) {
      error = 'Hesaplama hatası: ' + e.message;
    }
    if (outputs && outputs.hata) error = outputs.hata;
    result[id] = { inputs, outputs, error };
  }
  // Döngüde kalan (sıralanamayan) kutular hata ile işaretlenir; sayfa çökmez.
  if (cycle) {
    for (const b of state.boxes) if (!result[b.id]) result[b.id] = { inputs: {}, outputs: {}, error: 'Döngüsel bağlantı' };
  }
  return result;
}
