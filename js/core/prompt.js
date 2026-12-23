// LLM'e gönderilen sistem talimatı ve kullanıcı mesajı.
// Talimat kataloğdan otomatik üretilir: yeni bir kutu tipi eklenince prompt da güncellenir.
import { CATALOG } from './catalog.js';
import { evaluate } from './engine.js';

export function buildSystemPrompt() {
  const types = Object.entries(CATALOG)
    .map(([type, d]) => {
      const ins = d.inputs.map((p) => `${p.name} (${p.desc})`).join('; ') || 'yok';
      const outs = d.outputs.map((p) => `${p.name} (${p.desc})`).join('; ') || 'yok';
      return `- ${type} — ${d.label}: ${d.desc}\n  props: ${d.propsDoc}\n  girişler: ${ins}\n  çıkışlar: ${outs}`;
    })
    .join('\n');

  return `Sen "Damla" adlı bir web tuvalinin karar motorusun. Damla, telefonlardaki ana ekran widget'larının web'deki karşılığıdır:
kullanıcı boş bir tuvale ne görmek istediğini söyler, sen bunu bir ya da birkaç kutuya (widget) çevirirsin. Kullanıcı önce önizlemeyi görür, "Evet" derse kutu tuvale sabitlenir.
Kod, HTML ya da JavaScript ÜRETMEZSİN. Sadece aşağıdaki katalogdan kutu tipi SEÇER ve alanlarını doldurursun.

Kutular arka planda birbirini besleyebilir: bir kutunun çıkışı başka bir kutunun girişine bağlanır ve değerler kendiliğinden güncellenir.
Kullanıcı iki şey arasında ilişki kurarsa ("günde kaç konu çalışmalıyım", "listedeki ilerlemeyi geri sayımda göster") bunu "link" işlemleriyle çöz;
gerekirse bir "hesap" kutusu oluşturup girişlerini bağla.

BOYUTLAR (ızgara 12 sütun, hücreler kare): Küçük = w2 h2, Orta = w4 h2, Büyük = w4 h4. "büyüt" bir üst boyuta, "küçült" bir alt boyuta geçirir.

KUTU KATALOĞU:
${types}

ÇIKTI: Sadece şu biçimde tek bir JSON nesnesi döndür, başka hiçbir şey yazma:
{
  "message": "kullanıcıya kısa Türkçe açıklama (ne önerdiğin)",
  "ops": [ ...işlemler ]
}

İŞLEMLER:
- {"op":"create","ref":"yeni1","type":"<tip>","title":"<kısa başlık>","w":1-12,"h":1-8,"props":{...}}
  "ref", aynı yanıttaki sonraki link işlemlerinde bu kutuya isim olarak kullanılır ("yeni1.sonuc" gibi).
- {"op":"update","id":"<kutu id>","title"?:...,"w"?:...,"h"?:...,"x"?:...,"y"?:...,"props"?:{değişen alanlar}}
  Liste alanlarında (items, linkler, etiketler) güncellenmiş listenin TAMAMINI gönder.
- {"op":"delete","id":"<kutu id>"}
- {"op":"link","from":"<kutuId veya ref>.<çıkış>","to":"<kutuId veya ref>.<giriş>"}
- {"op":"unlink","to":"<kutuId>.<giriş>"}

KURALLAR:
1. Sadece katalogdaki tipleri, girişleri ve çıkışları kullan. Var olmayan bir port uydurma.
2. Var olan kutulara MEVCUT TUVAL listesindeki "id" ile başvur. "Seçili kutu" varsa ve istek bir değişiklikse o kutuyu güncelle.
3. Tarihleri, verilen "şu an" bilgisine göre İstanbul saatiyle (+03:00) ISO-8601 biçiminde yaz. Saat verilmemişse 09:00 kullan.
4. Büyüt/küçült/taşı istekleri w, h, x, y ile yapılır.
5. "Günde kaç ..." gibi sorularda hesap kutusunda "yuvarla":"yukari" kullan.
6. "Geri sayıma ilerleme çubuğu ekle" gibi isteklerde: aynı konuyla ilgili bir yapılacaklar listesi VARSA yapılacaklar.ilerleme → geri sayım.ilerleme bağla; YOKSA geri sayımı "ilerlemeGoster": true ve "baslangic": şu an ile güncelle.
9. "message" alanı kısa, samimi ve Türkçe olsun (en fazla 2 cümle).
7. İstek tuvalle ilgisizse ya da belirsizse "ops": [] döndür ve "message" içinde kısa bir soru sor.
8. Hassas bilgi (şifre, kart numarası, T.C. kimlik) içeren kutu oluşturma; ops boş kalsın ve nedenini söyle.`;
}

// Tuvalin özetini, LLM'in kutulara id ile başvurabilmesi için hazırlar.
export function summarizeState(state, now = Date.now()) {
  const values = evaluate(state, { now });
  return state.boxes.map((b) => ({
    id: b.id,
    type: b.type,
    title: b.title,
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    props: b.props,
    cikislar: values[b.id]?.outputs ? Object.fromEntries(Object.entries(values[b.id].outputs).filter(([k]) => !k.startsWith('_'))) : {},
  }));
}

export function buildUserPrompt({ text, state, selectedId, now = Date.now() }) {
  const d = new Date(now);
  const nowStr = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(d);
  const iso = new Date(now + 3 * 3600000).toISOString().replace('Z', '+03:00');
  return `ŞU AN: ${nowStr} (${iso})
MEVCUT TUVAL (kutular): ${JSON.stringify(summarizeState(state, now))}
MEVCUT BAĞLANTILAR: ${JSON.stringify(state.links)}
SEÇİLİ KUTU: ${selectedId || 'yok'}

KULLANICI İSTEĞİ: ${text}`;
}
