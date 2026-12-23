// Golden set karşılaştırma mantığı: hem çevrimdışı test (tests/golden.test.js)
// hem de gerçek modelle değerlendirme (scripts/eval-golden.js) bunu kullanır.
import fs from 'node:fs';
import { validateResponse } from '../js/core/ops.js';

export function loadGolden() {
  return JSON.parse(fs.readFileSync(new URL('../tests/golden.json', import.meta.url), 'utf8'));
}

// Bir yanıtın (beklenen ya da modelden gelen) kontrol ölçütlerini sağlayıp sağlamadığını döner.
export function checkCase(c, resp, fixture) {
  const problems = [];
  const v = validateResponse(resp, fixture);
  if (!v.ok) return { schemaOk: false, typeOk: false, linkOk: false, problems: v.errors };

  const ops = resp.ops;
  const createTypes = ops.filter((o) => o.op === 'create').map((o) => o.type).sort();
  const want = [...c.kontrol.createTypes].sort();
  const typeOk = JSON.stringify(createTypes) === JSON.stringify(want);
  if (!typeOk) problems.push(`oluşturulan tipler ${JSON.stringify(createTypes)}, beklenen ${JSON.stringify(want)}`);

  const links = ops.filter((o) => o.op === 'link');
  let linkOk = links.length === c.kontrol.links;
  if (!linkOk) problems.push(`${links.length} bağlantı, beklenen ${c.kontrol.links}`);
  for (const p of c.kontrol.linkPorts || []) {
    if (!links.some((l) => l.from === p)) {
      linkOk = false;
      problems.push(`"${p}" çıkışından bağlantı yok`);
    }
  }
  for (const id of c.kontrol.deletes || []) if (!v.preview.deleted.includes(id)) problems.push(`${id} silinmedi`);
  for (const id of c.kontrol.updates || []) if (!v.preview.changed.includes(id)) problems.push(`${id} güncellenmedi`);
  if (c.kontrol.todoItems) {
    const t = v.preview.state.boxes.find((b) => v.preview.created.includes(b.id) && b.type === 'todo');
    if (!t || t.props.items.length !== c.kontrol.todoItems) problems.push(`yapılacaklar ${t ? t.props.items.length : 0} madde, beklenen ${c.kontrol.todoItems}`);
  }
  return { schemaOk: true, typeOk, linkOk, problems, preview: v.preview };
}
