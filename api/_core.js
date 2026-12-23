// Niyet → işlem çözümleyici. HTTP'den bağımsız; hem /api/intent hem de
// scripts/eval-golden.js bunu kullanır.
import { buildSystemPrompt, buildUserPrompt } from '../js/core/prompt.js';
import { validateResponse, sanitizeState } from '../js/core/ops.js';
import { callLLM, parseJsonLoose, LlmError } from './_llm.js';

const SYSTEM = buildSystemPrompt();

export async function resolveIntent({ text, state: rawState, selectedId, now = Date.now() }) {
  if (typeof text !== 'string' || !text.trim()) throw new LlmError('bad_request', 'İstek metni boş', 400);
  if (text.length > 1000) throw new LlmError('bad_request', 'İstek en fazla 1000 karakter olabilir', 400);
  const state = sanitizeState(rawState);
  const sel = state.boxes.some((b) => b.id === selectedId) ? selectedId : null;

  const user = buildUserPrompt({ text: text.trim(), state, selectedId: sel, now });
  const messages = [{ role: 'user', content: user }];
  let totalUsage = { input: 0, output: 0 };
  const addUsage = (u) => {
    if (u) {
      totalUsage.input += u.input || 0;
      totalUsage.output += u.output || 0;
    }
  };

  // 1. deneme
  let r = await callLLM({ system: SYSTEM, messages, userText: text, state, selectedId: sel });
  addUsage(r.usage);
  let parsed;
  let check;
  try {
    parsed = parseJsonLoose(r.raw);
    check = validateResponse(parsed, state);
  } catch (e) {
    check = { ok: false, errors: [e.message] };
  }
  let repaired = false;

  // 2. deneme (onarım): hataları modele geri ver, düzeltmesini iste.
  if (!check.ok) {
    repaired = true;
    messages.push({ role: 'assistant', content: r.raw || '' });
    messages.push({
      role: 'user',
      content: `Yanıtın şemaya uymadı. Hatalar:\n- ${check.errors.join('\n- ')}\nSadece düzeltilmiş JSON nesnesini döndür.`,
    });
    r = await callLLM({ system: SYSTEM, messages, userText: text, state, selectedId: sel });
    addUsage(r.usage);
    try {
      parsed = parseJsonLoose(r.raw);
      check = validateResponse(parsed, state);
    } catch (e) {
      check = { ok: false, errors: [e.message] };
    }
    if (!check.ok) {
      const err = new LlmError('invalid', 'Model geçerli bir kutu tarifi üretemedi. İsteği biraz farklı yazmayı dene.', 422);
      err.details = check.errors.slice(0, 5);
      throw err;
    }
  }

  return {
    message: parsed.message,
    ops: parsed.ops,
    meta: { provider: r.provider, model: r.model, repaired, fallback: !!r.fallback, attempts: r.attempts, usage: totalUsage.input ? totalUsage : null },
  };
}
