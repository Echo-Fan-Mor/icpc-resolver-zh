import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { createControl } from './control.mjs';
import { contestId } from './nowcoder.mjs';

const flags = { port: { type: 'string' }, interval: { type: 'string' }, nowcoder: { type: 'string' },
  title: { type: 'string' }, 'feed-file': { type: 'string' }, 'feed-url': { type: 'string' }, help: { type: 'boolean' } };

function sourceOptions(kind, value) {
  value = typeof value === 'string' ? value.trim() : '';
  if (kind === 'demo') return { kind, value: '', interval: 1000 };
  if (kind === 'nowcoder') {
    const id = contestId(value);
    return { kind, value: id, nowcoder: id, interval: 30_000 };
  }
  if (kind === 'feed-file' && value) return { kind, value, feedFile: value, interval: 2_000 };
  if (kind === 'feed-url') {
    const url = URL.parse(value);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.searchParams.has('since_token')) {
      throw new Error('请输入公开的 HTTP(S) Event Feed 地址');
    }
    return { kind, value, feedUrl: url };
  }
  throw new Error(kind === 'feed-file' ? '请输入本机 NDJSON 文件路径' : '请选择数据源');
}

function readOptions() {
  const { values } = parseArgs({ options: flags });
  if (values.help) {
    console.log(`用法：node live-board/server.mjs [--port 4173]
  无参数                        启动导播控制台和演练画面
  --nowcoder <比赛 ID 或链接>    轮询公开 ICPC 赛时榜单，可用 --title 设置备用标题
  --feed-file <NDJSON 文件>      读取本地 Event Feed，可由本地进程持续更新
  --feed-url <公开 HTTP(S) URL>   订阅直播 Event Feed
  --interval <秒>                自定义轮询周期（牛客默认 30 秒，文件默认 2 秒）`);
    return null;
  }
  const sources = ['nowcoder', 'feed-file', 'feed-url'].filter(key => values[key] !== undefined);
  if (sources.length > 1) throw new Error('请提供一个数据源');
  const kind = sources[0] ?? 'demo';
  const port = Number(values.port ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('--port 必须在 1–65535 之间');
  if (values.title !== undefined && kind !== 'nowcoder') throw new Error('--title 适用于牛客数据源');
  const source = sourceOptions(kind, values[kind]);
  if (values.interval !== undefined) {
    const interval = Number(values.interval);
    const minimum = kind === 'nowcoder' ? 10 : 1;
    if (kind !== 'nowcoder' && kind !== 'feed-file') throw new Error('--interval 适用于牛客和本地文件');
    if (!Number.isInteger(interval) || interval < minimum || interval > 3600) {
      throw new Error('文件轮询周期须为 1–3600 秒，牛客轮询周期须为 10–3600 秒');
    }
    source.interval = interval * 1000;
  }
  return { port, source: { ...source, title: values.title } };
}

function eventStream() {
  const clients = new Set();
  function send(data) {
    const message = `data: ${data}\n\n`;
    for (const client of clients) {
      if (client.writableLength > 1_048_576) client.destroy();
      else client.write(message);
    }
  }
  function connect(req, res, data) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('X-Accel-Buffering', 'no');
    if (req.method === 'HEAD') { res.end(); return; }
    res.write(`retry: 2500\ndata: ${data}\n\n`);
    clients.add(res);
    res.on('close', () => clients.delete(res));
  }
  setInterval(() => { for (const client of clients) client.write(': heartbeat\n\n'); }, 15_000).unref();
  return { send, connect };
}

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
}

async function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw new Error('请求必须使用 JSON');
  if (Number(req.headers['content-length']) > 8192) throw new Error('输入过长');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 8192) chunks.push(chunk);
  }
  if (size > 8192) throw new Error('输入过长');
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('请求格式无效');
  return body;
}

async function run({ port, source }) {
  const files = new Map();
  for (const [file, mime] of [['index.html', 'text/html'], ['app.js', 'text/javascript'], ['styles.css', 'text/css'],
    ['control.html', 'text/html'], ['control.js', 'text/javascript'], ['control.css', 'text/css']]) {
    files.set(`/${file}`, { body: await readFile(new URL(`./public/${file}`, import.meta.url)), mime });
  }
  const airStream = eventStream();
  const controlStream = eventStream();
  let previousData = 'null';
  let revision = 0;
  const empty = { version: 1, revision, health: 'connecting', updatedAt: null, data: null };
  let publicSnapshot = JSON.stringify(empty);
  let controlSnapshot = JSON.stringify({ candidate: null, live: null });
  const control = createControl(() => {
    const air = control.onAir();
    const data = JSON.stringify(air.data);
    if (data !== previousData) revision++;
    previousData = data;
    const nextSnapshot = JSON.stringify({ version: 1, revision, ...air });
    if (nextSnapshot !== publicSnapshot) {
      publicSnapshot = nextSnapshot;
      airStream.send(publicSnapshot);
    }
    const nextControl = JSON.stringify(control.snapshot());
    if (nextControl !== controlSnapshot) {
      controlSnapshot = nextControl;
      controlStream.send(controlSnapshot);
    }
  });

  const mutations = new Map([
    ['/api/control/connect', body => ({ id: control.connect(sourceOptions(body.kind, body.value)) })],
    ['/api/control/start', body => { control.start(body.id); return { url: '/screen/hud' }; }],
    ['/api/control/names', body => { control.setNames(body.id, body.enabled); return { enabled: body.enabled }; }],
  ]);
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!hosts.has(req.headers.host)) { res.writeHead(403).end(); return; }
    const path = req.url.split('?')[0];
    const mutate = mutations.get(path);
    if (req.method === 'POST' && mutate) {
      if (req.headers.origin !== `http://${req.headers.host}`) {
        json(res, { error: '请从本机导播控制台操作' }, 403);
        return;
      }
      try {
        json(res, mutate(await readJson(req)));
      } catch (error) {
        json(res, { error: error.message }, 400);
      }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' || mutate) {
      res.writeHead(405, { Allow: mutate ? 'POST' : 'GET, HEAD' }).end();
      return;
    }
    if (path === '/api/stream') { airStream.connect(req, res, publicSnapshot); return; }
    if (path === '/api/control/stream') { controlStream.connect(req, res, controlSnapshot); return; }
    if (path === '/api/snapshot' || path === '/api/control') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(path === '/api/snapshot' ? publicSnapshot : controlSnapshot);
      return;
    }
    const file = files.get(({ '/': '/control.html', '/control': '/control.html', '/screen/hud': '/index.html' })[path] ?? path);
    if (!file) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': `${file.mime}; charset=utf-8`,
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'none'" }).end(file.body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  server.on('close', control.close);
  console.log(`导播控制台 http://127.0.0.1:${port}/`);
  console.log(`直播画面 http://127.0.0.1:${port}/screen/hud`);
  control.connect(source, true);
}

try {
  const options = readOptions();
  if (options) await run(options);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
