// POST /api/intent  { text, state, selectedId }  →  { message, ops, meta }
// Vercel serverless function. API anahtarı burada, ortam değişkeninde kalır.
import { resolveIntent } from './_core.js';

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 200_000) throw Object.assign(new Error('İstek çok büyük'), { status: 413 });
  }
  return data ? JSON.parse(data) : {};
}

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Sadece POST' });
  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(res, e.status || 400, { error: e.status === 413 ? e.message : 'Geçersiz JSON gövdesi' });
  }
  try {
    const out = await resolveIntent({ text: body.text, state: body.state, selectedId: body.selectedId });
    return send(res, 200, out);
  } catch (e) {
    const status = e.status || (e.code === 'timeout' ? 504 : 502);
    if (!e.code) console.error('intent error', e);
    return send(res, status, { error: e.message || 'Beklenmeyen hata', code: e.code || 'unknown', details: e.details });
  }
}
