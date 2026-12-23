// Yerel geliştirme sunucusu (bağımlılıksız): statik dosyalar + /api/* fonksiyonları.
// Kullanım: npm run dev   →  http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// .env dosyasını oku (varsa)
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const port = Number(process.env.PORT || 3000);

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    try {
      if (url.pathname.startsWith('/api/')) {
        const name = url.pathname.slice(5).replace(/[^a-z0-9-]/gi, '');
        const file = path.join(root, 'api', `${name}.js`);
        if (!name || name.startsWith('_') || !fs.existsSync(file)) {
          res.statusCode = 404;
          return res.end('{"error":"bulunamadı"}');
        }
        const mod = await import(pathToFileURL(file).href);
        return await mod.default(req, res);
      }
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.normalize(path.join(root, p));
      const blocked = ['/api', '/scripts', '/tests', '/node_modules', '/.env'].some((b) => file.startsWith(path.join(root, b)));
      if (!file.startsWith(root) || blocked || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.statusCode = 404;
        return res.end('Bulunamadı');
      }
      res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      console.error(e);
      res.statusCode = 500;
      res.end('{"error":"sunucu hatası"}');
    }
  })
  .listen(port, () => console.log(`Damla → http://localhost:${port}`));
