// Kural tabanlı sahte model (LLM_PROVIDER=mock).
// Gerçek modelin yerini tutmaz; anahtarsız yerel geliştirme ve arayüz testi içindir.

const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const lower = (s) => s.toLocaleLowerCase('tr-TR');

function parseDate(t) {
  const m = lower(t).match(/(\d{1,2})\s+(ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)(?:\s+(\d{4}))?/);
  const now = new Date();
  if (!m) return new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10) + 'T09:00:00+03:00';
  const month = AYLAR.indexOf(m[2]);
  let year = m[3] ? Number(m[3]) : now.getFullYear();
  if (!m[3] && new Date(year, month, Number(m[1])) < now) year += 1;
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}T09:00:00+03:00`;
}

const findType = (state, type) => [...state.boxes].reverse().find((b) => b.type === type);

export function mockRespond(text, state, selectedId) {
  const t = lower(text);
  const sel = state.boxes.find((b) => b.id === selectedId);

  if (/\bsil\b|kaldır/.test(t)) {
    const target = sel || state.boxes.find((b) => t.includes(lower(b.title)));
    if (!target) return { message: 'Hangi kutuyu sileyim? Kutunun üstündeki ✎ ile seçebilirsin.', ops: [] };
    return { message: `"${target.title}" kutusunu siliyorum.`, ops: [{ op: 'delete', id: target.id }] };
  }
  const SZ = [{ w: 2, h: 2 }, { w: 4, h: 2 }, { w: 4, h: 4 }];
  const szIdx = (b) => Math.max(0, SZ.findIndex((z) => z.w === b.w && z.h === b.h));
  if (sel && /büyüt/.test(t)) return { message: 'Bir boy büyütüyorum.', ops: [{ op: 'update', id: sel.id, ...SZ[Math.min(2, szIdx(sel) + 1)] }] };
  if (sel && /küçült/.test(t)) return { message: 'Bir boy küçültüyorum.', ops: [{ op: 'update', id: sel.id, ...SZ[Math.max(0, szIdx(sel) - 1)] }] };

  if (/günde kaç|günlük hedef/.test(t)) {
    const todo = findType(state, 'todo');
    const cd = findType(state, 'countdown');
    if (!todo || !cd) return { message: 'Bunun için önce bir yapılacaklar listesi ve bir geri sayım lazım.', ops: [] };
    return {
      message: 'Kalan madde sayısını kalan güne bölen bir hesap kutusu kurup ikisine bağlıyorum.',
      ops: [
        { op: 'create', ref: 'yeni1', type: 'hesap', title: 'Günlük hedef', w: 2, h: 2, props: { islem: 'bol', yuvarla: 'yukari', birim: 'konu/gün', aciklama: 'kalan konu ÷ kalan gün' } },
        { op: 'link', from: `${todo.id}.kalan`, to: 'yeni1.a' },
        { op: 'link', from: `${cd.id}.kalanGun`, to: 'yeni1.b' },
      ],
    };
  }
  if (/ilerleme/.test(t)) {
    const todo = findType(state, 'todo');
    const cd = (sel && sel.type === 'countdown' && sel) || findType(state, 'countdown');
    if (todo && cd) return { message: 'Listenin ilerlemesini geri sayımın halkasına bağlıyorum.', ops: [{ op: 'link', from: `${todo.id}.ilerleme`, to: `${cd.id}.ilerleme` }] };
    if (cd) return { message: 'Geri sayıma, bugünden sınava geçen zamanı gösteren bir ilerleme halkası ekliyorum.', ops: [{ op: 'update', id: cd.id, props: { ilerlemeGoster: true, baslangic: new Date().toISOString() } }] };
  }
  if (/saati|saat kaç|saat dilimi/.test(t)) {
    const city = /tokyo/.test(t) ? ['Asia/Tokyo', 'Tokyo'] : /londra/.test(t) ? ['Europe/London', 'Londra'] : /new york/.test(t) ? ['America/New_York', 'New York'] : ['Europe/Istanbul', 'İstanbul'];
    return { message: `${city[1]} için bir saat widget'ı öneriyorum.`, ops: [{ op: 'create', type: 'saat', title: city[1], props: { saatDilimi: city[0], sehirAdi: city[1] } }] };
  }
  if (/geri sayım|kaç gün kaldı/.test(t) || /\d{1,2}\s+(ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)/.test(t)) {
    return { message: 'Finaline kalan süreyi gösteren bir geri sayım öneriyorum.', ops: [{ op: 'create', ref: 'yeni1', type: 'countdown', title: /final/.test(t) ? 'Final sınavı' : 'Geri sayım', props: { target: parseDate(text) } }] };
  }
  if (/yapılacak|konu|liste/.test(t)) {
    const n = Number((t.match(/(\d{1,2})\s*(konu|madde|iş)/) || [])[1]);
    const afterColon = text.includes(':') ? text.split(':').slice(1).join(':').split(',').map((s) => s.trim()).filter(Boolean) : [];
    const items = afterColon.length
      ? afterColon
      : /bugün/.test(t) && !n
        ? ['Markete uğra', 'Spor', 'Raporu bitir', 'Annemi ara']
        : Array.from({ length: n || 3 }, (_, i) => `${/konu/.test(t) ? 'Konu' : 'Madde'} ${i + 1}`);
    return { message: 'Bir yapılacaklar listesi öneriyorum.', ops: [{ op: 'create', ref: 'yeni1', type: 'todo', title: /konu/.test(t) ? 'Final konuları' : /bugün/.test(t) ? 'Bugün' : 'Yapılacaklar', props: { items: items.map((x) => ({ text: x, done: false })) } }] };
  }
  if (/hava/.test(t)) {
    const city = (text.match(/([A-ZÇĞİÖŞÜ][a-zçğıöşü]+)/) || [])[1] || 'İstanbul';
    return { message: `${city} için hava durumu kutusu öneriyorum.`, ops: [{ op: 'create', type: 'hava', title: `${city} hava`, props: { sehir: city } }] };
  }
  if (/su|sayaç/.test(t)) {
    return { message: 'Bir sayaç öneriyorum.', ops: [{ op: 'create', type: 'sayac', title: 'Su', w: 2, h: 2, props: { deger: 0, adim: 1, hedef: 8, birim: 'bardak' } }] };
  }
  if (/not/.test(t)) {
    return { message: 'Bir not kutusu öneriyorum.', ops: [{ op: 'create', type: 'not', title: 'Not', props: { metin: text } }] };
  }
  return { message: 'Tam anlayamadım. Ne görmek istediğini biraz daha açar mısın?', ops: [] };
}
