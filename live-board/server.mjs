import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { createSource } from './sources.mjs';
import { contestId } from './nowcoder.mjs';

const flags = { port: { type: 'string' }, interval: { type: 'string' }, nowcoder: { type: 'string' },
  title: { type: 'string' }, 'feed-file': { type: 'string' }, 'feed-url': { type: 'string' }, help: { type: 'boolean' } };

function readOptions() {
  const { values } = parseArgs({ options: flags });
  if (values.help) {
    console.log(`用法：node live-board/server.mjs [--port 4173]
  无参数                        启动直播演练
  --nowcoder <比赛 ID 或链接>    轮询公开 ICPC 赛时榜单，可加 --title
  --feed-file <NDJSON 文件>      读取本地 Event Feed，可由本地进程持续更新
  --feed-url <公开 HTTP(S) URL>   订阅直播 Event Feed
  --interval <秒>                自定义轮询周期（牛客默认 30 秒，文件默认 2 秒）`);
    return null;
  }
  const { 'feed-file': feedFile, 'feed-url': inputUrl } = values;
  const usesPoll = values.nowcoder || feedFile;
  const port = Number(values.port ?? 4173);
  const interval = Number(values.interval ?? (values.nowcoder ? 30 : feedFile ? 2 : 1));
  if ([values.nowcoder, feedFile, inputUrl].filter(Boolean).length > 1) throw new Error('请提供一个数据源');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('--port 必须在 1–65535 之间');
  if (values.interval !== undefined && !usesPoll) throw new Error('--interval 适用于牛客和本地文件');
  if (!Number.isInteger(interval) || interval < 1 || interval > 3600 || (values.nowcoder && interval < 10)) {
    throw new Error('文件轮询周期须为 1–3600 秒，牛客轮询周期须为 10–3600 秒');
  }
  if (values.title !== undefined && !values.nowcoder) throw new Error('--title 适用于牛客数据源');
  let feedUrl;
  if (inputUrl) {
    feedUrl = new URL(inputUrl);
    if (!['http:', 'https:'].includes(feedUrl.protocol) || feedUrl.username || feedUrl.password || feedUrl.searchParams.has('since_token')) {
      throw new Error('--feed-url 需为公开的 HTTP(S) Event Feed 地址');
    }
  }
  return { port, interval: interval * 1000, nowcoder: values.nowcoder ? contestId(values.nowcoder) : null,
    title: values.title, feedFile, feedUrl };
}

async function run(options) {
  const files = new Map();
  for (const [file, mime] of [['index.html', 'text/html'], ['app.js', 'text/javascript'], ['styles.css', 'text/css']]) {
    files.set(`/${file}`, { body: await readFile(new URL(`./public/${file}`, import.meta.url)), mime });
  }
  const clients = new Set();
  let state = { version: 1, revision: 0, health: 'connecting', updatedAt: null, data: null };
  let snapshotText = null;
  let serialized = JSON.stringify(state);
  function broadcast() {
    serialized = JSON.stringify(state);
    const message = `data: ${serialized}\n\n`;
    for (const client of clients) {
      if (client.writableLength > 1_048_576) client.destroy();
      else client.write(message);
    }
  }
  function publish(data) {
    const text = JSON.stringify(data);
    const changed = text !== snapshotText;
    snapshotText = text;
    state = { ...state, health: 'ready', revision: state.revision + Number(changed), updatedAt: Date.now(), data };
    broadcast();
  }
  let lastError;
  function fail(error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== lastError || state.health !== 'stale') console.error(`数据源暂不可用 · ${message}`);
    lastError = message;
    if (state.health !== 'stale') {
      state = { ...state, health: 'stale' };
      broadcast();
    }
  }

  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (path === '/api/stream') {
      res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
      if (req.method === 'HEAD') { res.end(); return; }
      res.write(`retry: 2500\ndata: ${serialized}\n\n`);
      clients.add(res);
      res.on('close', () => clients.delete(res));
      return;
    }
    if (path === '/api/snapshot') {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }).end(serialized);
      return;
    }
    const file = files.get(path === '/' || path === '/screen/hud' ? '/index.html' : path);
    if (!file) { res.writeHead(404).end(); return; }
    res.writeHead(200, { ...headers, 'Content-Type': `${file.mime}; charset=utf-8`,
      'Content-Security-Policy': "default-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'" }).end(file.body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', resolve);
  });
  console.log(`直播画面 http://127.0.0.1:${options.port}/screen/hud`);
  setInterval(() => { for (const client of clients) client.write(': heartbeat\n\n'); }, 15_000).unref();
  const source = createSource(options);
  if (source.stream) {
    await source.stream(publish, fail);
    return;
  }
  let wait = options.interval;
  for (;;) {
    try {
      publish(await source.load());
      wait = options.interval;
    } catch (error) {
      fail(error);
      wait = Math.max(options.interval, Math.min(wait * 2, 120_000));
    }
    await delay(wait);
  }
}

try {
  const options = readOptions();
  if (options) await run(options);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
