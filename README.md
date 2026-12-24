# Damla — niyetini söyle, widget'ın damlasın

> Claude telefonlar için ana ekran widget'larını duyurdu: ne görmek istediğini anlatıyorsun, widget ana ekranına yerleşiyor. **Damla bu fikrin web'deki karşılığı.**
>
> **Tuval, durgun bir su yüzeyi; her niyet ona düşen bir damla.** Niyetini yazıyor ya da söylüyorsun; bir damla suya düşüyor, halkalar açılıyor ve widget halkaların ortasından önizleme olarak yükseliyor. "Evet" dersen yerine oturuyor, "Hayır" dersen suya geri karışıyor. Durgun su zamanla sana özel bir sayfaya dönüşüyor.

- **Canlı link:** https://damla-nine.vercel.app
- **Demo videosu (YouTube):** https://youtu.be/R-tjqqFXyhM
- **FDE başvurusu (Kısım 1):** Freya (YC S25), Forward Deployed Engineer, İstanbul. Başvuru ekran kaydı: https://youtu.be/tw1OD_-u1Do

| Giriş | Boş tuval: "Suyun durgun." | Önizleme: "Saklayayım mı?" | Dolu tuval (5 widget) |
|---|---|---|---|
| ![Giriş](docs/screenshots/00-giris.png) | ![Boş tuval](docs/screenshots/01-bos.png) | ![Önizleme](docs/screenshots/03-baglanti-onizleme.png) | ![Dolu tuval](docs/screenshots/04-dolu.png) |

## Fikir

Ödevdeki temel cümle: **"Niyet artık neredeyse doğrudan ürüne dönüşüyor."** Damla bu akışı birebir uyguluyor:

```
boş tuval → niyet (yazı / ses) → widget önizlemesi → "Saklayayım mı?" → pin
          → taşı · S/M/L boyutlandır · "ilerleme çubuğu ekle" diye iyileştir · sil
```

Damla'yı farklı kılan üç şey:

1. **Telefon widget'ı dili, web'de — su altında.** iOS 26'nın Liquid Glass tasarımından esinlenen saydam cam widget'lar; buz mavisi ve mavi tonlarında, yukarıdan ışık hüzmeleri süzülen, baloncukların yükseldiği bir "su altı" arka planı; logoda saydam 3D bir damla; giriş ekranı da aynı dilde: durgun suya düşen damla, zarif, italik Playfair Display yazı tipinde "damla" (logo ve başlıklarda; widget içleri okunaklı sistem yazı tipinde) ve alttaki niyet çubuğuyla aynı cam giriş çubuğu. Widget'lar imlece göre hafifçe eğilir ve üstlerindeki ışık yansıması imleci izler. Kare ızgara. Boyutlar telefondaki gibi **Küçük / Orta / Büyük** (S / M / L). Her widget CSS container query ile kendi boyutuna göre düzenini değiştiriyor: geri sayım S'te halka, M'de halka ve tarih yan yana.
2. **Damla metaforu baştan sona tutarlı.** Boş tuvalde asılı bir damla durgun yüzeye düşüp halkalar açıyor. Yeni widget'ın yerine yukarıdan bir damla düşüyor, suya değdiği yerde halkalar yayılıyor ve widget ortadan yükseliyor. Reddedilen ya da silinen widget suya geri eriyor.
3. **Widget'lar arka planda birbirini besler.** "Günde kaç konu çalışmam lazım?" dediğinde Damla bir *Hesap* widget'ı kurar ve onu arka planda *Yapılacaklar* ve *Geri sayım* widget'larına bağlar. Listede bir maddeyi işaretlediğinde günlük hedef kendiliğinden güncellenir; değer suda yayılır gibi önce kaynak widget'tan, ardından beslenen widget'tan bir dalga halkası yayılır. Kablo görüntüsü yok; tuval sade kalıyor.
4. **AI sadece karar veriyor, kod üretmiyor** (ödevdeki "decision, not generate" ilkesi). Model yalnızca JSON döndürüyor; widget'ları benim yazdığım bileşenler çiziyor.

## Zorunlu özellikler

| # | Özellik | Damla'da |
|---|---|---|
| Z1 | Giriş | Supabase Auth (e-posta + şifre). Supabase ayarlı değilse kullanıcı adıyla yerel oturum. Supabase'de RLS ile herkes yalnızca kendi tuvalini görür (`supabase.sql`). |
| Z2 | Boş tuval | İlk girişte hiç widget yok: "Merhaba …, suyun durgun." yazısı, durgun yüzeye düşen bir damla animasyonu ve ödevdeki örnek niyetlerden hazır öneri düğmeleri. |
| Z3 | Niyetten kutu | Alttaki cam dock'a yaz ya da 🎤 ile söyle (Web Speech API, `tr-TR`). |
| Z4 | "Saklayayım mı?" | Bir damla düşer, halkalar açılır, widget **ÖNİZLEME** olarak yükselir (parlayan çerçeve). **Evet** (ya da Enter, ya da "evet" demek) → kaydedilir. **Hayır** (ya da Esc) → widget suya geri erir ve kaybolur. |
| Z5 | Pin, taşı, boyutlandır | gridstack.js ile sürükle-bırak; köşeden serbest boyutlandırma; seçili widget için tek dokunuşla **S / M / L**. Telefonda widget'lar iOS ana ekranı gibi 4 sütunlu düzende alt alta akar. |
| Z6 | Düzenle ve sil | Widget'a tıkla → "Düzenleniyor" moduna geçer → "ilerleme çubuğu ekle", "büyüt", "başlığı değiştir" gibi isteklerin önizlemesi gelir. ✕ ile sil ("Sileyim mi?"). |
| Z7 | Kalıcılık | Supabase `canvases` tablosu (ya da localStorage). Konum, boyut, içerik ve arka plan bağlantıları korunur. |
| Z8 | Canlı yayın | Vercel (statik site + serverless API). |
| Z9 | Güvenli hata yönetimi | Zaman aşımı, kota (429), model yoğunluğu (503), bozuk JSON, şemaya uymayan çıktı, döngüsel bağlantı, sıfıra bölme, bozuk kayıt: hepsi Türkçe bir mesajla yakalanır, sayfa çökmez. Model yoğunsa (503/429) 2 kez bekleyip tekrar denenir, olmazsa yedek modele geçilir. Model geçersiz çıktı verirse hata listesiyle bir kez otomatik düzeltmesi istenir. |

## Widget kataloğu

| Widget | Görünüm | Arka planda verir | Arka planda alır |
|---|---|---|---|
| `todo` Yapılacaklar | yuvarlak onay kutuları, ilerleme halkası | toplam, tamamlanan, kalan, ilerleme | — |
| `countdown` Geri sayım | halka; "ilerleme çubuğu ekle" ile halka dolar | kalanGun, kalanSaat, gecenYuzde | ilerleme |
| `hesap` Hesap | büyük degrade sayı | sonuc | a, b |
| `sayac` Sayaç | dolum halkası, +/− | deger, ilerleme | — |
| `hava` Hava durumu | koşula göre renk değiştiren kart (güneşli, yağmurlu, gece…) | sicaklik, yagis | — |
| `saat` Saat | analog kadran, gece koyu | saat | — |
| `not` Not | sıcak tonlu cam | — | a, b (`{{a}}` yer tutucu) |
| `grafik` Grafik | degrade çubuklar | toplam | a, b, c, d |
| `link` Bağlantılar | harf ikonlu liste | — | — |

Yeni bir widget tipi eklemek için `js/core/catalog.js` dosyasına bir giriş ve `js/render.js` dosyasına bir çizim eklemek yeterli. Modelin talimatı katalogdan otomatik üretiliyor.

## Mimari

```
Tarayıcı (statik, build adımı yok)             Vercel serverless                 Model
┌───────────────────────────────┐   POST     ┌─────────────────────────────┐    ┌──────────────┐
│ index.html · js/app.js        │ ────────▶  │ /api/intent                 │ ─▶ │ Gemini       │
│  • gridstack cam tuval        │ {niyet,    │  • katalogdan sistem        │    │ 3.5 Flash-   │
│  • önizleme → onay            │  tuval,    │    talimatı                 │ ◀─ │ Lite         │
│  • reaktif motor (arka plan   │  seçili}   │  • JSON ayrıştır            │    └──────────────┘
│    bağlantıları + ışıltı)     │ ◀───────── │  • şema + port + döngü      │
│ Supabase Auth + canvases      │ {mesaj,    │    kontrolü, 1 onarım       │
└───────────────────────────────┘  işlemler} │  • 503'te tekrar + yedek    │
                                             └─────────────────────────────┘
```

- Model `create`, `update`, `delete`, `link`, `unlink` işlemlerinden oluşan bir JSON döndürüyor. Widget tipleri, alanları ve hesap işlemleri (`topla`, `bol`, `yuzde`…) sabit bir katalogdan seçiliyor.
- Bütün metinler HTML-escape ediliyor, linkler sadece `http(s)` olabiliyor. Bu yüzden XSS riski yok.
- Aynı doğrulama kodu (`js/core/`) tarayıcıda, sunucuda ve testlerde çalışıyor.
- API anahtarı yalnızca sunucuda (Vercel ortam değişkeni) duruyor, tarayıcıya hiç gitmiyor.

```
api/intent.js        POST /api/intent
api/config.js        GET  /api/config (Supabase URL + anon key; model anahtarı YOK)
api/_core.js         niyet → işlem çözümleyici (onarım denemesi dahil)
api/_llm.js          Gemini / OpenRouter / mock; zaman aşımı, tekrar deneme, yedek model
js/core/catalog.js   widget tipleri, girişler/çıkışlar, hesaplama
js/core/engine.js    reaktif motor: topolojik sıralama, döngü kontrolü
js/core/ops.js       işlem doğrulama ve uygulama (saf fonksiyonlar)
js/core/prompt.js    sistem talimatı ve kullanıcı mesajı
js/render.js         cam widget'ların çizimi
js/app.js            arayüz
tests/               birim testleri + golden set
```

## Forward Deployed Engineer bağlantısı

**Başvuru:** [Freya (YC S25), Forward Deployed Engineer](https://www.ycombinator.com/companies/freya/jobs/crW5Fe8-forward-deployed-engineer-2-openings) ilanına Work at a Startup üzerinden başvurdum; ön yazıda Damla'nın canlı linki, kodu ve demosu var. Başvuru ekran kaydı: https://youtu.be/tw1OD_-u1Do

Ödevin iki kısmı aynı fikrin iki yüzü: FDE, müşterinin niyetini dinleyip onu çalışan bir sisteme çeviren mühendis. Damla da kullanıcının niyetini çalışan bir widget'a çeviriyor. Projede FDE iş döngüsünün dört adımı da var:

| FDE adımı | Damla'da |
|---|---|
| Müşteriyi anla | Niyet önce önizleme olarak gösterilir, kullanıcı "Saklayayım mı?" ile doğrular. |
| Güvenle kur | Model kod üretmez, katalogdan seçer; çıktı şemayla doğrulanır. |
| Canlıya çıkar | Vercel'de canlı link; anahtar sunucuda; Supabase modunda RLS ile kullanıcı verisi ayrık. |
| Ölç | Golden set + `npm run eval`: gerçek modelin doğruluğu, süresi ve maliyeti ölçülüyor. |

## Kurulum

### 1. Yerelde çalıştır

Gerekli: Node.js 22 veya üstü. Bağımlılık yok, `npm install` gerekmez.

```bash
cp .env.example .env      # Windows: copy .env.example .env
# .env içine GEMINI_API_KEY yaz (https://aistudio.google.com/apikey — kişisel Google hesabıyla)
npm run dev               # → http://localhost:3000
```

Not: Okul ya da iş (Workspace) hesabıyla alınan Gemini anahtarlarında ücretsiz katman kapalı olabiliyor (403 "free tier is not available"). Kişisel bir Google hesabı sorunu çözüyor. Alternatif olarak OpenRouter da destekleniyor (`.env.example` içinde).

Anahtarsız denemek için `.env` içine `LLM_PROVIDER=mock` yaz. Kural tabanlı sahte model sadece birkaç kalıp isteği anlar; arayüzü denemek içindir.

### 2. Supabase (opsiyonel: e-postalı giriş)

1. supabase.com'da yeni proje aç.
2. **SQL Editor** → `supabase.sql` dosyasının içeriğini yapıştır → Run.
3. **Authentication → Sign In / Providers → Email**: hızlı test için "Confirm email" ayarını kapat.
4. **Project Settings → API**: `Project URL` ve `anon public` anahtarını al.

Supabase ayarlanmazsa uygulama kullanıcı adıyla yerel oturuma geçer (ödevde Z1 için kabul ediliyor).

### 3. Vercel'e yayınla

1. Repoyu GitHub'a push et (`.env` `.gitignore` içinde, gönderilmez).
2. vercel.com → **Add New Project** → repoyu seç. Framework: **Other**, Build Command boş.
3. **Environment Variables**: `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, (opsiyonel) `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
4. Deploy. Linki README'nin en üstüne yaz.

## Testler

```bash
npm test        # birim testleri + golden set (çevrimdışı, anahtar gerekmez)
npm run eval    # golden set'i GERÇEK modelle çalıştırır → docs/eval-results.md
```

**Determinizm:** `temperature: 0`, sabit model (`gemini-3.5-flash-lite`), katalogdan üretilen sabit sistem talimatı ve golden set'te sabit bir "şu an" (`2026-12-24T10:00+03:00`). Böylece "15 Ocak" gibi tarihler her çalıştırmada aynı yorumlanır.

**Golden set (`tests/golden.json`):** Ödevdeki örnekler dahil 13 niyet. Her biri için başlangıç tuvali, beklenen işlemler ve kontrol ölçütleri var: oluşan widget tipi, bağlantı sayısı ve kaynağı, silinen/güncellenen widget, madde sayısı. Biri hocanın örneği olan "Geri sayıma ilerleme çubuğu ekle"; biri de güvenlik testi: kart numarası istenince widget oluşturulmamalı.

- `npm test` beklenen yanıtların şemaya uyduğunu, reaktif motorun doğru hesapladığını (ör. 7 konu, 22 gün → günde 1 konu; geri sayımda 10 günün 4'ü geçti → %40), döngülerin, sahte portların, `javascript:` linklerin ve bozuk kayıtların reddedildiğini test ediyor. Sağlayıcı 503 verdiğinde tekrar deneme ve yedek modele geçiş de sahte bir sunucuyla test ediliyor. **27/27 geçiyor.**
- `npm run eval` aynı niyetleri gerçek modele soruyor; şema uyumu, tip doğruluğu, bağlantı doğruluğu, süre ve token sayısını `docs/eval-results.md` dosyasına yazıyor.

### Test sonuçları

**Çevrimdışı (`npm test`):** 27/27 ✅

**Gerçek modelle golden set (`npm run eval`)** — `gemini-3.5-flash-lite`, temperature 0, 23 Aralık 2026:

| Ölçüt | Sonuç |
|---|---|
| Şemaya uygun yanıt | 13/13 (%100) |
| Doğru widget tipi | 13/13 (%100) |
| Doğru bağlantılar | 13/13 (%100) |
| Tüm kontrollerden geçen | **13/13 (%100)** |
| Onarım denemesi gereken | 0/13 |
| Ortalama süre | 2,1 sn |
| İstek başına ortalama token (girdi / çıktı) | 2.216 / 142 |

Ayrıntılı tablo: [`docs/eval-results.md`](docs/eval-results.md).

**Gözlem:** İlk çalıştırmada 13 isteğin 4'ü, Google'ın anlık yoğunluk hatası (503 "high demand") yüzünden cevapsız kaldı. Bu 4 istek yanlış cevap değildi; model hiç cevap vermemişti. Cevap gelen 9 isteğin 9'u doğruydu ve uygulama 503'ü çökmeden Türkçe bir mesajla gösterdi (Z9). Bu gözlemden sonra sunucuya **otomatik tekrar deneme ve yedek modele geçiş** eklendi; eval raporu da artık "sağlayıcı cevap vermedi" ile "model yanlış cevap verdi" durumlarını ayrı sayıyor. Tekrar çalıştırmada sonuç 13/13.

## Sorgu başına maliyet

Ölçülen değer (golden set, 13 istek): istek başına ortalama **2.216 girdi + 142 çıktı token'ı**. Girdinin büyük kısmı sabit sistem talimatı (widget kataloğu); tuvaldeki her widget yaklaşık 60–120 token ekliyor.

- **Gemini ücretsiz katman:** 0 TL (dakikalık ve günlük istek kotası var).
- **Ücretli katmanda:** maliyet = 2.216 × girdi fiyatı + 142 × çıktı fiyatı (fiyatlar 1 milyon token başına verilir; güncel değerler için ai.google.dev/pricing). Yani 1.000 istek yaklaşık 2,2 milyon girdi ve 0,14 milyon çıktı token'ı eder. Onarım ya da tekrar deneme gerekirse o istek bir kez daha sayılır.

## Demo videosu senaryosu (1–3 dk)

1. Giriş yap → "Merhaba …, suyun durgun." (damla yüzeye düşüyor)
2. "İstanbul hava durumu" → damla düşer, widget yükselir → **Hayır** → suya geri erir.
3. "Final için 10 konum var" → **Evet**.
4. "Final sınavıma 15 Ocak'ta geri sayım koy" → **Evet**.
5. "Günde kaç konu çalışmam lazım?" → Hesap widget'ı → **Evet**.
6. Geri sayıma tıkla → "ilerleme çubuğu ekle" → **Evet**.
7. Üç maddeyi işaretle → günlük hedef ve geri sayım halkası değişir, widget'lar parlar.
8. Bir widget'ı sürükle, S/M/L ile boyutlandır.
9. Bir widget'ı ✕ ile sil.
10. Sayfayı yenile → her şey yerinde.

## Teknolojiler

Vanilla JS (ES modules, build adımı yok) · gridstack.js 10.3.1 (`vendor/` içinde, MIT) · Playfair Display italik yazı tipi (`vendor/fonts`, SIL OFL) · CSS container queries, backdrop-filter (Liquid Glass), SVG 3D damla, pointer tabanlı 3D eğim · Supabase Auth + Postgres · Vercel Functions · Gemini 3.5 Flash-Lite (yedek model: Gemini 2.5 Flash; alternatif sağlayıcı: OpenRouter) · Open-Meteo · Web Speech API · `node:test`
