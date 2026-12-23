// Gerçek modelle golden set değerlendirmesi.
// Kullanım: GEMINI_API_KEY=... npm run eval   (ya da .env dosyası)
// Sonuç: docs/eval-results.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGolden, checkCase } from './golden-lib.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { resolveIntent } = await import('../api/_core.js');
const { providerInfo } = await import('../api/_llm.js');

const g = loadGolden();
const now = Date.parse(g.now);
const info = providerInfo();
if (info.provider === 'none') {
  console.error('Model anahtarı yok. .env dosyasına GEMINI_API_KEY (ya da OPENROUTER_API_KEY) ekle.');
  process.exit(1);
}

const rows = [];
let schema = 0;
let types = 0;
let links = 0;
let full = 0;
let providerFails = 0;
let fallbacks = 0;
const PROVIDER_CODES = new Set(['busy', 'rate_limit', 'provider', 'timeout', 'network']);
let tokIn = 0;
let tokOut = 0;
let totalMs = 0;

for (const c of g.cases) {
  const fixture = g.fixtures[c.fixture];
  const t0 = Date.now();
  let r;
  let note = '';
  let repaired = false;
  let providerFail = false;
  let usedFallback = false;
  try {
    const out = await resolveIntent({ text: c.niyet, state: fixture, selectedId: c.selectedId, now });
    repaired = out.meta.repaired;
    usedFallback = out.meta.fallback;
    if (out.meta.usage) {
      tokIn += out.meta.usage.input;
      tokOut += out.meta.usage.output;
    }
    r = checkCase(c, { message: out.message, ops: out.ops }, fixture);
    note = r.problems.join('; ');
  } catch (e) {
    r = { schemaOk: false, typeOk: false, linkOk: false };
    providerFail = PROVIDER_CODES.has(e.code);
    note = (providerFail ? '[sağlayıcı] ' : '') + e.message + (e.details ? ' — ' + e.details.join('; ') : '');
  }
  const ms = Date.now() - t0;
  totalMs += ms;
  if (r.schemaOk) schema++;
  if (r.typeOk) types++;
  if (r.linkOk) links++;
  const pass = r.schemaOk && r.typeOk && r.linkOk && !note;
  if (pass) full++;
  if (providerFail) providerFails++;
  if (usedFallback) fallbacks++;
  rows.push(`| ${c.id} | ${c.niyet.replace(/\|/g, '/')} | ${r.schemaOk ? '✅' : '❌'} | ${r.typeOk ? '✅' : '❌'} | ${r.linkOk ? '✅' : '❌'} | ${repaired ? 'evet' : '-'}${usedFallback ? ' / yedek model' : ''} | ${ms} | ${note.replace(/\|/g, '/') || '-'} |`);
  console.log(`${pass ? 'GEÇTİ' : 'KALDI'}  ${c.id}  ${ms}ms  ${note}`);
}

const N = g.cases.length;
const pct = (x) => `${x}/${N} (%${Math.round((x / N) * 100)})`;
const md = `# Golden set değerlendirmesi

- Tarih: ${new Date().toISOString()}
- Sağlayıcı / model: ${info.provider} / ${info.model}
- Ayarlar: temperature 0, sabit sistem talimatı, sabit "şu an" (${g.now})

| Ölçüt | Sonuç |
|---|---|
| Şemaya uygun yanıt | ${pct(schema)} |
| Doğru kutu tipi | ${pct(types)} |
| Doğru bağlantılar | ${pct(links)} |
| Tüm kontrollerden geçen | ${pct(full)} |
| Sağlayıcı cevap vermedi (503/429, tekrar denemelere rağmen) | ${providerFails}/${N} |
| Cevap alınan isteklerde doğruluk | ${N - providerFails ? `${full}/${N - providerFails} (%${Math.round((full / (N - providerFails)) * 100)})` : '-'} |
| Yedek modele geçilen istek | ${fallbacks}/${N} |
| Ortalama süre | ${Math.round(totalMs / N)} ms |
| Toplam token (girdi / çıktı) | ${tokIn || '?'} / ${tokOut || '?'} |
| İstek başına ort. token | ${tokIn ? Math.round(tokIn / N) : '?'} / ${tokOut ? Math.round(tokOut / N) : '?'} |

| # | Niyet | Şema | Tip | Bağlantı | Onarım / yedek | ms | Not |
|---|---|---|---|---|---|---|---|
${rows.join('\n')}
`;
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs', 'eval-results.md'), md);
console.log(`\n${pct(full)} tam geçti${providerFails ? ` (${providerFails} istekte sağlayıcı cevap vermedi)` : ''} → docs/eval-results.md`);
