// LLM'in döndürdüğü işlemleri (ops) doğrular ve tuval durumuna uygular.
// Saf fonksiyonlar: girdi durumunu değiştirmez, yeni durum döner.
// Şemaya uymayan her şey reddedilir (Z9: bozuk çıktı sayfayı çökertmez).
import { CATALOG, TYPES } from './catalog.js';
import { checkLink, parsePortRef } from './engine.js';

export const OPS = ['create', 'update', 'delete', 'link', 'unlink'];
export const MAX_BOXES = 40;

export function emptyState() {
  return { version: 1, boxes: [], links: [] };
}

export function newId() {
  return 'k' + Math.random().toString(36).slice(2, 7);
}

const clampInt = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def);

// Yanıtın kabaca biçimini kontrol eder: { message: string, ops: [...] }
export function validateShape(resp) {
  const errors = [];
  if (!resp || typeof resp !== 'object' || Array.isArray(resp)) return ['Yanıt bir JSON nesnesi olmalı'];
  if (typeof resp.message !== 'string') errors.push('"message" metin olmalı');
  if (!Array.isArray(resp.ops)) errors.push('"ops" bir dizi olmalı');
  else {
    if (resp.ops.length > 12) errors.push('En fazla 12 işlem olabilir');
    resp.ops.forEach((op, i) => {
      if (!op || typeof op !== 'object') return errors.push(`ops[${i}] nesne olmalı`);
      if (!OPS.includes(op.op)) errors.push(`ops[${i}].op şunlardan biri olmalı: ${OPS.join(', ')}`);
      if (op.op === 'create' && !TYPES.includes(op.type)) errors.push(`ops[${i}].type şunlardan biri olmalı: ${TYPES.join(', ')}`);
      if ((op.op === 'update' || op.op === 'delete') && typeof op.id !== 'string') errors.push(`ops[${i}].id gerekli`);
      if (op.op === 'link' && (typeof op.from !== 'string' || typeof op.to !== 'string')) errors.push(`ops[${i}] için "from" ve "to" gerekli`);
      if (op.op === 'unlink' && typeof op.to !== 'string') errors.push(`ops[${i}].to gerekli`);
    });
  }
  return errors;
}

// İşlemleri sırayla uygular. "create" işlemindeki "ref" (örn "yeni1"),
// aynı yanıttaki sonraki link işlemlerinde kutu kimliği yerine kullanılabilir.
// Döner: { state, created: [id], changed: [id], deleted: [id], errors: [string] }
export function applyOps(state, ops, { idGen = newId } = {}) {
  const s = structuredClone(state);
  const refs = new Map();
  const created = [];
  const changed = [];
  const deleted = [];
  const errors = [];
  const resolveId = (id) => (refs.has(id) ? refs.get(id) : id);
  const resolveRef = (ref) => {
    const p = parsePortRef(ref);
    return p ? `${resolveId(p.id)}.${p.port}` : ref;
  };

  ops.forEach((op, i) => {
    try {
      if (op.op === 'create') {
        if (s.boxes.length >= MAX_BOXES) throw new Error(`Tuvalde en fazla ${MAX_BOXES} kutu olabilir`);
        const def = CATALOG[op.type];
        const props = def.normalize(op.props || {});
        const id = idGen();
        const box = {
          id,
          type: op.type,
          title: String(op.title || def.label).slice(0, 60),
          w: clampInt(op.w, 1, 12, def.defaultSize.w),
          h: clampInt(op.h, 1, 8, def.defaultSize.h),
          props,
        };
        if (Number.isFinite(op.x)) box.x = clampInt(op.x, 0, 11, 0);
        if (Number.isFinite(op.y)) box.y = clampInt(op.y, 0, 200, 0);
        s.boxes.push(box);
        if (typeof op.ref === 'string' && op.ref) refs.set(op.ref, id);
        created.push(id);
      } else if (op.op === 'update') {
        const id = resolveId(op.id);
        const box = s.boxes.find((b) => b.id === id);
        if (!box) throw new Error(`Güncellenecek kutu bulunamadı: ${op.id}`);
        const def = CATALOG[box.type];
        if (op.props && typeof op.props === 'object') box.props = def.normalize({ ...box.props, ...op.props });
        if (typeof op.title === 'string' && op.title.trim()) box.title = op.title.slice(0, 60);
        if (Number.isFinite(op.w)) box.w = clampInt(op.w, 1, 12, box.w);
        if (Number.isFinite(op.h)) box.h = clampInt(op.h, 1, 8, box.h);
        if (Number.isFinite(op.x)) box.x = clampInt(op.x, 0, 11, box.x ?? 0);
        if (Number.isFinite(op.y)) box.y = clampInt(op.y, 0, 200, box.y ?? 0);
        if (!changed.includes(id) && !created.includes(id)) changed.push(id);
      } else if (op.op === 'delete') {
        const id = resolveId(op.id);
        if (!s.boxes.some((b) => b.id === id)) throw new Error(`Silinecek kutu bulunamadı: ${op.id}`);
        s.boxes = s.boxes.filter((b) => b.id !== id);
        s.links = s.links.filter((l) => parsePortRef(l.from)?.id !== id && parsePortRef(l.to)?.id !== id);
        deleted.push(id);
      } else if (op.op === 'link') {
        const from = resolveRef(op.from);
        const to = resolveRef(op.to);
        const err = checkLink(s, from, to);
        if (err) throw new Error(err);
        s.links = s.links.filter((l) => l.to !== to).concat([{ from, to }]);
        const tid = parsePortRef(to).id;
        if (!changed.includes(tid) && !created.includes(tid)) changed.push(tid);
      } else if (op.op === 'unlink') {
        const to = resolveRef(op.to);
        const before = s.links.length;
        s.links = s.links.filter((l) => l.to !== to);
        if (s.links.length === before) throw new Error(`Kaldırılacak bağlantı yok: ${op.to}`);
      }
    } catch (e) {
      errors.push(`ops[${i}] (${op.op}): ${e.message}`);
    }
  });
  return { state: s, created, changed, deleted, errors };
}

// Yanıtı baştan sona kontrol eder. Hata yoksa { ok: true, ... } döner.
export function validateResponse(resp, state) {
  const shapeErrors = validateShape(resp);
  if (shapeErrors.length) return { ok: false, errors: shapeErrors };
  const r = applyOps(state, resp.ops);
  return { ok: r.errors.length === 0, errors: r.errors, preview: r };
}

// Kullanıcının fiziksel etkileşimleri (madde işaretleme, sayaç) için küçük yardımcı.
export function patchBoxProps(state, id, patch) {
  const s = structuredClone(state);
  const box = s.boxes.find((b) => b.id === id);
  if (!box) return state;
  box.props = CATALOG[box.type].normalize({ ...box.props, ...patch });
  return s;
}

// Gelen (kayıttan okunan) durumu temizler; bozuk kayıt sayfayı çökertmesin.
export function sanitizeState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  for (const b of Array.isArray(raw.boxes) ? raw.boxes : []) {
    try {
      const def = CATALOG[b.type];
      if (!def || typeof b.id !== 'string') continue;
      s.boxes.push({
        id: b.id,
        type: b.type,
        title: String(b.title || def.label).slice(0, 60),
        x: clampInt(b.x, 0, 11, 0),
        y: clampInt(b.y, 0, 200, 0),
        w: clampInt(b.w, 1, 12, def.defaultSize.w),
        h: clampInt(b.h, 1, 8, def.defaultSize.h),
        props: def.normalize(b.props || {}),
      });
    } catch {
      /* bozuk kutuyu atla */
    }
  }
  for (const l of Array.isArray(raw.links) ? raw.links : []) {
    if (l && !checkLink(s, l.from, l.to)) s.links = s.links.filter((x) => x.to !== l.to).concat([{ from: l.from, to: l.to }]);
  }
  return s;
}
