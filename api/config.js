// GET /api/config → tarayıcının ihtiyaç duyduğu herkese açık ayarlar.
// Supabase "anon" anahtarı herkese açık olmak üzere tasarlanmıştır; güvenliği
// veritabanındaki satır seviyesi güvenlik (RLS) sağlar. Model anahtarı burada YOK.
import { providerInfo } from './_llm.js';

export default function handler(_req, res) {
  const info = providerInfo();
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      supabaseUrl: process.env.SUPABASE_URL || null,
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY || null,
      llm: info.provider !== 'none',
      provider: info.provider,
      model: info.model,
    })
  );
}
