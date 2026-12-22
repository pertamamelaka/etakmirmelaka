// Mock penyedia emel (port 8792): menyimpan emel dalam memori. GET /_outbox, POST /_reset, POST /_gagal?n=1 (tolak emel seterusnya).
import http from 'node:http';
const PORT = Number(process.env.MOCK_EMAIL_PORT || 8792);
let outbox = []; let tolak = 0;
http.createServer((req, res) => {
  res.setHeader('Connection', 'close'); // sambungan tidak dikekalkan: elak ralat 'other side closed' pada klien ujian
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => {
    const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.method === 'POST' && req.url === '/emails') {
      if (tolak > 0) { tolak--; return send(422, { error: 'ditolak (ujian)' }); }
      outbox.push({ ...JSON.parse(b), masa: Date.now() }); return send(200, { id: 'm' + outbox.length });
    }
    if (req.url === '/_outbox') return send(200, outbox);
    if (req.method === 'POST' && req.url === '/_reset') { outbox = []; tolak = 0; return send(200, {}); }
    if (req.method === 'POST' && req.url.startsWith('/_gagal')) { tolak = Number(new URL(req.url, 'http://x').searchParams.get('n') || 1); return send(200, {}); }
    res.writeHead(404); res.end();
  });
}).listen(PORT, '127.0.0.1', () => console.log('mock emel on', PORT));
