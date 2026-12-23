// Kutu kataloğu: her kutu tipinin ayarları (props), girişleri (inputs) ve çıkışları (outputs).
// Bu dosya DOM kullanmaz; hem tarayıcıda hem de Node'da (API, testler) çalışır.
// LLM serbest kod üretmez: sadece buradaki tiplerden seçer ve props'ları doldurur.

const isStr = (v) => typeof v === 'string';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isBool = (v) => typeof v === 'boolean';
const clampStr = (v, max) => (isStr(v) ? v.slice(0, max) : '');
const validDate = (v) => isStr(v) && !Number.isNaN(Date.parse(v));
const safeUrl = (v) => {
  if (!isStr(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};
const round = (n, d = 0) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

export const ISLEMLER = ['topla', 'fark', 'carp', 'bol', 'yuzde', 'enKucuk', 'enBuyuk'];
export const YUVARLAMA = ['yukari', 'asagi', 'yakin', 'yok'];

export const CATALOG = {
  todo: {
    label: 'Yapılacaklar',
    desc: 'İşaretlenebilir madde listesi.',
    defaultSize: { w: 4, h: 4 },
    inputs: [],
    outputs: [
      { name: 'toplam', desc: 'madde sayısı' },
      { name: 'tamamlanan', desc: 'işaretli madde sayısı' },
      { name: 'kalan', desc: 'işaretlenmemiş madde sayısı' },
      { name: 'ilerleme', desc: 'tamamlanma yüzdesi (0-100)' },
    ],
    propsDoc: '{ "items": [{ "text": string, "done": boolean }] } (en fazla 30 madde)',
    normalize(p = {}) {
      if (!Array.isArray(p.items)) throw new Error('todo.items bir dizi olmalı');
      const items = p.items.slice(0, 30).map((it, i) => {
        const text = isStr(it) ? it : it && it.text;
        if (!isStr(text) || !text.trim()) throw new Error(`todo.items[${i}].text boş olamaz`);
        return { text: clampStr(text.trim(), 140), done: !!(it && it.done === true) };
      });
      return { items };
    },
    compute(props) {
      const toplam = props.items.length;
      const tamamlanan = props.items.filter((i) => i.done).length;
      return {
        toplam,
        tamamlanan,
        kalan: toplam - tamamlanan,
        ilerleme: toplam ? round((tamamlanan / toplam) * 100) : 0,
      };
    },
  },

  countdown: {
    label: 'Geri sayım',
    desc: 'Bir tarihe kalan süre, halka şeklinde. "ilerlemeGoster": true ise başlangıçtan hedefe geçen zamanı halkada gösterir; "ilerleme" girişine bağlanırsa halka o değeri gösterir.',
    defaultSize: { w: 2, h: 2 },
    inputs: [{ name: 'ilerleme', desc: 'halkada gösterilecek ilerleme yüzdesi (0-100)' }],
    outputs: [
      { name: 'kalanGun', desc: 'kalan gün (yukarı yuvarlanmış, en az 0)' },
      { name: 'kalanSaat', desc: 'kalan saat (en az 0)' },
      { name: 'gecenYuzde', desc: 'başlangıçtan bu yana geçen sürenin yüzdesi (0-100)' },
    ],
    propsDoc:
      '{ "target": ISO-8601 tarih-saat, örn "2027-01-15T09:00:00+03:00", "ilerlemeGoster": boolean (ilerleme çubuğu/halkası), "baslangic": ISO-8601 (opsiyonel; ilerleme bu andan hedefe ölçülür, verilmezse "şu an" kullan) }',
    normalize(p = {}) {
      if (!validDate(p.target)) throw new Error('countdown.target geçerli bir ISO tarih olmalı');
      const out = { target: p.target, ilerlemeGoster: p.ilerlemeGoster === true };
      if (validDate(p.baslangic)) out.baslangic = p.baslangic;
      return out;
    },
    compute(props, _inputs, ctx) {
      const t = Date.parse(props.target);
      const ms = t - ctx.now;
      let gecenYuzde = 0;
      if (props.baslangic) {
        const b = Date.parse(props.baslangic);
        gecenYuzde = t > b ? Math.min(100, Math.max(0, round(((ctx.now - b) / (t - b)) * 100))) : 100;
      }
      return {
        kalanGun: Math.max(0, Math.ceil(ms / 86400000)),
        kalanSaat: Math.max(0, Math.floor(ms / 3600000)),
        gecenYuzde,
      };
    },
  },

  hesap: {
    label: 'Hesap',
    desc: 'Bağlı iki değerden (a, b) bir sonuç hesaplar. Kutular arası ilişki kurmanın ana yolu.',
    defaultSize: { w: 2, h: 2 },
    inputs: [
      { name: 'a', desc: 'birinci değer' },
      { name: 'b', desc: 'ikinci değer' },
    ],
    outputs: [{ name: 'sonuc', desc: 'hesaplanan değer' }],
    propsDoc:
      '{ "islem": "topla"|"fark"|"carp"|"bol"|"yuzde"|"enKucuk"|"enBuyuk", "yuvarla": "yukari"|"asagi"|"yakin"|"yok", "ondalik": 0-3, "birim": string, "aciklama": string, "a": sayı (opsiyonel, bağlı değilse sabit), "b": sayı (opsiyonel) }  — "yuzde" = a/b*100, "fark" = a-b',
    normalize(p = {}) {
      if (!ISLEMLER.includes(p.islem)) throw new Error(`hesap.islem şunlardan biri olmalı: ${ISLEMLER.join(', ')}`);
      const yuvarla = YUVARLAMA.includes(p.yuvarla) ? p.yuvarla : 'yok';
      const ondalik = isNum(p.ondalik) ? Math.min(3, Math.max(0, Math.round(p.ondalik))) : 1;
      const out = { islem: p.islem, yuvarla, ondalik, birim: clampStr(p.birim, 20), aciklama: clampStr(p.aciklama, 80) };
      if (isNum(p.a)) out.a = p.a;
      if (isNum(p.b)) out.b = p.b;
      return out;
    },
    compute(props, inputs) {
      const a = isNum(inputs.a) ? inputs.a : props.a;
      const b = isNum(inputs.b) ? inputs.b : props.b;
      if (!isNum(a) || !isNum(b)) return { sonuc: null, hata: 'a ve b bağlı değil' };
      let r;
      switch (props.islem) {
        case 'topla': r = a + b; break;
        case 'fark': r = a - b; break;
        case 'carp': r = a * b; break;
        case 'bol': if (b === 0) return { sonuc: null, hata: 'sıfıra bölme' }; r = a / b; break;
        case 'yuzde': if (b === 0) return { sonuc: null, hata: 'sıfıra bölme' }; r = (a / b) * 100; break;
        case 'enKucuk': r = Math.min(a, b); break;
        case 'enBuyuk': r = Math.max(a, b); break;
        default: return { sonuc: null, hata: 'bilinmeyen işlem' };
      }
      if (props.yuvarla === 'yukari') r = Math.ceil(r);
      else if (props.yuvarla === 'asagi') r = Math.floor(r);
      else if (props.yuvarla === 'yakin') r = Math.round(r);
      else r = round(r, props.ondalik);
      return { sonuc: r };
    },
  },

  sayac: {
    label: 'Sayaç',
    desc: '+/- ile artan sayaç (su bardağı, pomodoro, sayfa vb.), hedef verilirse dolum halkası gösterir.',
    defaultSize: { w: 2, h: 2 },
    inputs: [],
    outputs: [
      { name: 'deger', desc: 'sayacın değeri' },
      { name: 'ilerleme', desc: 'hedefe göre yüzde (0-100), hedef yoksa 0' },
    ],
    propsDoc: '{ "deger": sayı, "adim": pozitif sayı, "hedef": sayı|null, "birim": string }',
    normalize(p = {}) {
      return {
        deger: isNum(p.deger) ? p.deger : 0,
        adim: isNum(p.adim) && p.adim > 0 ? p.adim : 1,
        hedef: isNum(p.hedef) && p.hedef > 0 ? p.hedef : null,
        birim: clampStr(p.birim, 20),
      };
    },
    compute(props) {
      return {
        deger: props.deger,
        ilerleme: props.hedef ? Math.min(100, round((props.deger / props.hedef) * 100)) : 0,
      };
    },
  },

  not: {
    label: 'Not',
    desc: 'Serbest metin. Metin içinde {{a}} ve {{b}} yazılırsa bağlı değerler oraya yerleşir.',
    defaultSize: { w: 4, h: 2 },
    inputs: [
      { name: 'a', desc: 'metindeki {{a}} yerine yazılır' },
      { name: 'b', desc: 'metindeki {{b}} yerine yazılır' },
    ],
    outputs: [],
    propsDoc: '{ "metin": string (en fazla 2000 karakter; {{a}}, {{b}} yer tutucu olabilir) }',
    normalize(p = {}) {
      if (!isStr(p.metin)) throw new Error('not.metin metin olmalı');
      return { metin: clampStr(p.metin, 2000) };
    },
    compute() {
      return {};
    },
  },

  link: {
    label: 'Bağlantılar',
    desc: 'Etiketli link listesi.',
    defaultSize: { w: 4, h: 2 },
    inputs: [],
    outputs: [],
    propsDoc: '{ "linkler": [{ "etiket": string, "url": "https://..." }] } (en fazla 12)',
    normalize(p = {}) {
      if (!Array.isArray(p.linkler)) throw new Error('link.linkler bir dizi olmalı');
      const linkler = p.linkler.slice(0, 12).map((l, i) => {
        if (!l || !safeUrl(l.url)) throw new Error(`link.linkler[${i}].url http(s) olmalı`);
        return { etiket: clampStr(l.etiket || l.url, 60), url: l.url };
      });
      return { linkler };
    },
    compute() {
      return {};
    },
  },

  saat: {
    label: 'Saat',
    desc: 'Bir saat dilimindeki güncel saat (analog).',
    defaultSize: { w: 2, h: 2 },
    inputs: [],
    outputs: [{ name: 'saat', desc: 'saat (0-23)' }],
    propsDoc: '{ "saatDilimi": IANA saat dilimi, örn "Europe/Istanbul", "sehirAdi": string }',
    normalize(p = {}) {
      let tz = isStr(p.saatDilimi) ? p.saatDilimi : 'Europe/Istanbul';
      try {
        new Intl.DateTimeFormat('tr-TR', { timeZone: tz });
      } catch {
        throw new Error('saat.saatDilimi geçerli bir IANA saat dilimi olmalı');
      }
      return { saatDilimi: tz, sehirAdi: clampStr(p.sehirAdi, 40) };
    },
    compute(props, _inputs, ctx) {
      const h = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: props.saatDilimi }).format(new Date(ctx.now));
      return { saat: Number(h) % 24 };
    },
  },

  grafik: {
    label: 'Grafik',
    desc: 'En fazla 4 çubuklu grafik. Değerler bağlantıdan (a-d) ya da sabit "degerler" listesinden gelir.',
    defaultSize: { w: 4, h: 2 },
    inputs: [
      { name: 'a', desc: '1. çubuk' },
      { name: 'b', desc: '2. çubuk' },
      { name: 'c', desc: '3. çubuk' },
      { name: 'd', desc: '4. çubuk' },
    ],
    outputs: [{ name: 'toplam', desc: 'çubukların toplamı' }],
    propsDoc: '{ "etiketler": [string] (1-4), "degerler": [sayı] (opsiyonel, bağlantı yoksa kullanılır), "birim": string }',
    normalize(p = {}) {
      if (!Array.isArray(p.etiketler) || p.etiketler.length < 1) throw new Error('grafik.etiketler en az 1 elemanlı dizi olmalı');
      const etiketler = p.etiketler.slice(0, 4).map((e) => clampStr(String(e), 24));
      const degerler = Array.isArray(p.degerler) ? p.degerler.slice(0, 4).map((v) => (isNum(v) ? v : 0)) : [];
      return { etiketler, degerler, birim: clampStr(p.birim, 20) };
    },
    compute(props, inputs) {
      const vals = ['a', 'b', 'c', 'd']
        .slice(0, props.etiketler.length)
        .map((k, i) => (isNum(inputs[k]) ? inputs[k] : isNum(props.degerler[i]) ? props.degerler[i] : 0));
      return { toplam: round(vals.reduce((s, v) => s + v, 0), 2), _vals: vals };
    },
  },

  hava: {
    label: 'Hava durumu',
    desc: 'Bir şehrin anlık hava durumu, sıcaklığı ve yağış ihtimali (Open-Meteo, anahtarsız).',
    defaultSize: { w: 2, h: 2 },
    inputs: [],
    outputs: [
      { name: 'sicaklik', desc: 'anlık sıcaklık (°C)' },
      { name: 'yagis', desc: 'bugünkü en yüksek yağış ihtimali (%)' },
    ],
    propsDoc: '{ "sehir": string, örn "İstanbul" }',
    normalize(p = {}) {
      if (!isStr(p.sehir) || !p.sehir.trim()) throw new Error('hava.sehir boş olamaz');
      return { sehir: clampStr(p.sehir.trim(), 60) };
    },
    compute(_props, _inputs, ctx, box) {
      const w = ctx.runtime && ctx.runtime[box.id];
      if (!w || w.error) return { sicaklik: null, yagis: null };
      return { sicaklik: w.sicaklik, yagis: w.yagis };
    },
  },
};

export const TYPES = Object.keys(CATALOG);

export function portNames(type, dir) {
  const t = CATALOG[type];
  if (!t) return [];
  return (dir === 'in' ? t.inputs : t.outputs).map((p) => p.name);
}
