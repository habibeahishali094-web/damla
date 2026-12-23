// LLM sağlayıcıları. API anahtarı sadece sunucuda (Vercel ortam değişkeni) durur,
// tarayıcıya hiç gönderilmez.
import { mockRespond } from './_mock.js';

const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 25000);

export function providerInfo() {
  const p = (process.env.LLM_PROVIDER || '').toLowerCase();
  const or = { provider: 'openrouter', model: process.env.OPENROUTER_MODEL || 'openrouter/free' };
  const gm = { provider: 'gemini', model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' };
  if (p === 'mock') return { provider: 'mock', model: 'kural-tabanli-mock' };
  if (p === 'openrouter') return process.env.OPENROUTER_API_KEY ? or : { provider: 'none', model: null };
  if (p === 'gemini') return process.env.GEMINI_API_KEY ? gm : { provider: 'none', model: null };
  if (process.env.OPENROUTER_API_KEY) return or;
  if (process.env.GEMINI_API_KEY) return gm;
  return { provider: 'none', model: null };
}

async function fetchWithTimeout(url, opts) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new LlmError('timeout', `Model ${TIMEOUT_MS / 1000} saniyede yanıt vermedi`);
    throw new LlmError('network', 'Model sunucusuna ulaşılamadı');
  } finally {
    clearTimeout(t);
  }
}

async function upstreamMessage(res) {
  try {
    const j = await res.json();
    return String(j?.error?.message || j?.message || 'bilinmiyor').slice(0, 160);
  } catch {
    return 'bilinmiyor';
  }
}

export class LlmError extends Error {
  constructor(code, message, status, upstream) {
    super(message);
    this.code = code;
    this.status = status;
    this.upstream = upstream; // sağlayıcının döndürdüğü HTTP kodu (varsa)
  }
}

// Model bazen JSON'u ```json ... ``` içine sarar; temizle ve ayrıştır.
export function parseJsonLoose(text) {
  if (typeof text !== 'string') throw new LlmError('bad_output', 'Model boş yanıt döndü');
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1) throw new LlmError('bad_output', 'Model JSON döndürmedi');
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    throw new LlmError('bad_output', 'Model bozuk JSON döndürdü');
  }
}

// Geçici sağlayıcı hataları (yoğunluk 503, kota 429, 500/502/504): tekrar denemeye değer.
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function providerError(status, detail) {
  if (status === 429) return new LlmError('rate_limit', 'Model kotası doldu, biraz sonra tekrar dene', 429, status);
  if (status === 503) return new LlmError('busy', `Model şu an çok yoğun (503). Birkaç saniye sonra tekrar dener misin? (${detail})`, 503, status);
  return new LlmError('provider', `Model hatası (${status}): ${detail}`, 502, status);
}

// Tek bir model çağrısı
async function callOnce(info, { system, messages, userText, state, selectedId }) {
  if (info.provider === 'mock') return { raw: JSON.stringify(mockRespond(userText, state, selectedId)), usage: null };

  if (info.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(info.model)}:generateContent`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw providerError(res.status, await upstreamMessage(res));
    const data = await res.json();
    return {
      raw: data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '',
      usage: data?.usageMetadata ? { input: data.usageMetadata.promptTokenCount, output: data.usageMetadata.candidatesTokenCount } : null,
    };
  }

  if (info.provider === 'openrouter') {
    const res = await fetchWithTimeout('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'X-Title': 'Damla' },
      body: JSON.stringify({
        model: info.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, ...messages],
      }),
    });
    if (!res.ok) throw providerError(res.status, await upstreamMessage(res));
    const data = await res.json();
    return {
      raw: data?.choices?.[0]?.message?.content ?? '',
      usage: data?.usage ? { input: data.usage.prompt_tokens, output: data.usage.completion_tokens } : null,
    };
  }

  throw new LlmError('no_key', 'Sunucuda model anahtarı tanımlı değil (.env içinde GEMINI_API_KEY ya da OPENROUTER_API_KEY)', 503);
}

// Yedek model: ana model yoğunsa denenir. .env ile değiştirilebilir, "none" yazılırsa kapanır.
function fallbackModel(info) {
  const env = info.provider === 'gemini' ? process.env.GEMINI_FALLBACK_MODEL : info.provider === 'openrouter' ? process.env.OPENROUTER_FALLBACK_MODEL : null;
  if (env === 'none') return null;
  const def = info.provider === 'gemini' ? 'gemini-2.5-flash' : info.provider === 'openrouter' ? 'openrouter/free' : null;
  const m = env || def;
  return m && m !== info.model ? m : null;
}

// messages: [{ role: 'user'|'assistant', content }]
// Geçici hatalarda 2 kez bekleyip tekrar dener (0,8 sn ve 1,6 sn), olmazsa yedek modele geçer.
export async function callLLM(args) {
  const info = providerInfo();
  const started = Date.now();
  const RETRIES = Number(process.env.LLM_RETRIES ?? 2);
  let lastErr;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const out = await callOnce(info, args);
      return { ...out, latencyMs: Date.now() - started, ...info, attempts: attempt + 1 };
    } catch (e) {
      lastErr = e;
      if (!RETRYABLE.has(e.upstream) || attempt === RETRIES) break;
      await sleep(800 * (attempt + 1));
    }
  }
  const fb = RETRYABLE.has(lastErr?.upstream) ? fallbackModel(info) : null;
  if (fb) {
    try {
      const out = await callOnce({ ...info, model: fb }, args);
      return { ...out, latencyMs: Date.now() - started, ...info, model: fb, fallback: true, attempts: RETRIES + 2 };
    } catch {
      /* yedek de olmadıysa asıl hatayı göster */
    }
  }
  throw lastErr;
}
