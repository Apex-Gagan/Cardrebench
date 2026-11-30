// Local preview server that behaves like Netlify for clean URLs: node tools/serve.mjs [port]
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../site/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain', '.json': 'application/json' };
const port = Number(process.argv[2] || 4321);
http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const tries = p.endsWith('/') ? [p + 'index.html'] : [p, p + '.html', p + '/index.html'];
  for (const t of tries) {
    try {
      const f = join(root, t);
      if (!f.startsWith(root) || !(await stat(f)).isFile()) continue;
      res.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' });
      return res.end(await readFile(f));
    } catch {}
  }
  res.writeHead(404, { 'content-type': types['.html'] });
  res.end(await readFile(join(root, '404.html')));
}).listen(port, () => console.log('http://localhost:' + port));
