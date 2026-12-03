import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { open, readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { createControl } from './control.mjs';
import { contestId } from './nowcoder.mjs';
import { createReveal, loadResolution, logoSample, playbackSettings, projectionSettings, revealMode, revealSample } from './reveal.mjs';
import { browseFiles, createOperator, localPath } from './operator.mjs';

const flags = { port: { type: 'string' }, interval: { type: 'string' }, nowcoder: { type: 'string' },
  title: { type: 'string' }, 'feed-file': { type: 'string' }, 'feed-url': { type: 'string' },
  'resolver-home': { type: 'string' }, reveal: { type: 'string' }, 'reveal-speed': { type: 'string' },
  'reveal-hold': { type: 'string' }, 'reveal-mode': { type: 'string' }, 'reveal-style': { type: 'string' },
  'reveal-bands': { type: 'string' }, 'reveal-font': { type: 'string' }, 'lan-viewers': { type: 'boolean' },
  'include-unofficial-in-ranking': { type: 'boolean' }, open: { type: 'boolean' }, help: { type: 'boolean' } };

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
  --open                        启动服务后用默认浏览器打开控制台
  --nowcoder <比赛 ID 或链接>    轮询公开 ICPC 赛时榜单，可用 --title 设置备用标题
  --feed-file <NDJSON 文件>      读取本地 Event Feed，可由本地进程持续更新
  --feed-url <公开 HTTP(S) URL>   订阅直播 Event Feed
  --reveal <已完赛文件、比赛包或 demo>  启动时准备网页揭榜
  --resolver-home <引擎目录>      指定包含 launcher.jar 和 lib/ 的目录
  --reveal-speed <倍速>           揭榜速度，默认 1
  --reveal-hold <秒>              每步停留时间，默认 0.75 秒
  --reveal-mode <scoreboard|ceremony>  只滚榜或完整颁奖
  --reveal-style <board|board-dark|classic>   投屏风格
  --reveal-bands <off|medals|solved|both>   榜单底纹
  --reveal-font <system|sans|serif|mono>    投屏字体
  --lan-viewers                   允许同网设备只读投屏，导播仍在本机操作
  --include-unofficial-in-ranking  在启动所连接的比赛中将打星选手计入展示名次
  --interval <秒>                自定义轮询周期（牛客默认 30 秒，文件默认 2 秒）`);
    return null;
  }
  const sources = ['nowcoder', 'feed-file', 'feed-url', 'reveal'].filter(key => values[key] !== undefined);
  if (sources.length > 1) throw new Error('请提供一个数据源');
  const kind = sources[0] ?? 'demo';
  const port = Number(values.port ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('--port 必须在 1–65535 之间');
  if (values.title !== undefined && kind !== 'nowcoder') throw new Error('--title 适用于牛客数据源');
  const source = kind === 'reveal' ? null : sourceOptions(kind, values[kind]);
  if (values.interval !== undefined) {
    const interval = Number(values.interval);
    const minimum = kind === 'nowcoder' ? 10 : 1;
    if (kind !== 'nowcoder' && kind !== 'feed-file') throw new Error('--interval 适用于牛客和本地文件');
    if (!Number.isInteger(interval) || interval < minimum || interval > 3600) {
      throw new Error('文件轮询周期须为 1–3600 秒，牛客轮询周期须为 10–3600 秒');
    }
    source.interval = interval * 1000;
  }
  const playback = playbackSettings({
    speed: values['reveal-speed'] === undefined ? undefined : Number(values['reveal-speed']),
    holdMs: values['reveal-hold'] === undefined ? undefined : Math.round(Number(values['reveal-hold']) * 1000),
  });
  return {
    port, source: source && { ...source, title: values.title, includeUnofficialInRanking: values['include-unofficial-in-ranking'] },
    engineHome: values['resolver-home'], lanViewers: values['lan-viewers'] === true, openConsole: values.open === true, playback,
    mode: revealMode(values['reveal-mode'] ?? 'scoreboard'),
    projection: projectionSettings({ style: values['reveal-style'], bands: values['reveal-bands'], font: values['reveal-font'] }),
    revealFile: kind === 'reveal' ? values.reveal === 'demo' ? revealSample : sourceOptions('feed-file', values.reveal).feedFile : null,
  };
}

function openInBrowser(url) {
  const [command, ...args] = process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler']
    : process.platform === 'darwin' ? ['open'] : ['xdg-open'];
  const browser = spawn(command, [...args, url], { stdio: 'ignore', detached: true, windowsHide: true });
  const showAddress = () => console.error(`未能自动打开浏览器，请访问 ${url}`);
  browser.once('error', showAddress);
  browser.once('exit', code => { if (code !== 0) showAddress(); });
  browser.unref();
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

async function readJson(req, limit) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw new Error('请求必须使用 JSON');
  if (Number(req.headers['content-length']) > limit) throw new Error('输入过长');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  if (size > limit) throw new Error('输入过长');
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('请求格式无效');
  return body;
}

async function run({ port, source, engineHome, revealFile, playback, projection, mode, lanViewers, openConsole }) {
  const files = new Map();
  for (const [file, mime] of [['index.html', 'text/html'], ['app.js', 'text/javascript'], ['styles.css', 'text/css'],
    ['control.html', 'text/html'], ['control.js', 'text/javascript'], ['control.css', 'text/css'],
    ['theme.js', 'text/javascript'], ['theme.css', 'text/css'], ['reveal-view.js', 'text/javascript'], ['hud-windows.js', 'text/javascript'],
    ['operator-view.js', 'text/javascript']]) {
    files.set(`/${file}`, { body: await readFile(new URL(`./public/${file}`, import.meta.url)), mime });
  }
  const airStream = eventStream();
  const controlStream = eventStream();
  const revealStream = eventStream();
  let previousData = 'null';
  let revision = 0;
  const empty = { version: 1, revision, health: 'connecting', updatedAt: null, data: null };
  let publicSnapshot = JSON.stringify(empty);
  let revealRevision = -1;
  let controlSnapshot;
  const tools = createOperator(updateControl, engineHome);
  function revealOnAir() {
    const snapshot = reveal.snapshot();
    if (snapshot.error) snapshot.error = '准备失败，请在本机导播台查看详情。';
    return snapshot;
  }
  const reveal = createReveal(() => {
    const snapshot = revealOnAir();
    const { data, ...progress } = snapshot;
    revealStream.send(JSON.stringify(revealRevision === snapshot.revision ? progress : snapshot));
    revealRevision = snapshot.revision;
    updateControl();
  }, (file, signal, options) => tools.load(file, signal, options, loadResolution), playback, projection);

  function updateControl() {
    const next = JSON.stringify({ ...control.snapshot(), reveal: reveal.summary(), tools: tools.snapshot() });
    if (next !== controlSnapshot) {
      controlSnapshot = next;
      controlStream.send(next);
    }
  }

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
    updateControl();
  });
  updateControl();

  const mutations = new Map([
    ['/api/control/connect', body => ({ id: control.connect(sourceOptions(body.kind, body.value)) })],
    ['/api/control/start', body => { control.start(body.id); return { url: '/screen/hud' }; }],
    ['/api/control/names', body => { control.setNames(body.id, body.enabled); return { enabled: body.enabled }; }],
    ['/api/control/ranking', body => { control.setRanking(body.id, body.enabled); return { enabled: body.enabled }; }],
    ['/api/reveal/files', body => browseFiles(body.path)],
    ['/api/reveal/merge', tools.merge],
    ['/api/reveal/avatars', tools.avatars],
    ['/api/reveal/cancel', tools.cancel],
    ['/api/reveal/awards', tools.awards],
    ['/api/reveal/handoff', body => {
      const { bytes, file } = control.handoff(body.id);
      reveal.prepare(localPath(file), { mode: body.mode, handoff: bytes });
      return { url: '/screen/resolve' };
    }],
    ['/api/reveal/prepare', body => {
      if (!['demo', 'logo', 'feed-file'].includes(body.kind)) throw new Error('请选择完赛的 Event Feed 或比赛包。');
      const file = body.kind === 'logo' ? logoSample : body.kind === 'demo' ? revealSample : localPath(body.value);
      reveal.prepare(file, { mode: body.mode, changes: body.changes });
      if (body.kind !== 'feed-file') return { url: '/screen/resolve', file };
      return { url: '/screen/resolve' };
    }],
    ['/api/reveal/playback', body => { reveal.command(body.action); return reveal.summary(); }],
    ['/api/reveal/settings', async body => { await reveal.configure(body); return reveal.summary(); }],
  ]);
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const screens = new Set(['/screen/hud', '/screen/resolve']);
  const viewerRoutes = new Set(['/api/stream', '/api/snapshot', '/api/reveal', '/api/reveal/stream',
    '/app.js', '/styles.css', '/theme.js', '/theme.css', '/reveal-view.js', '/hud-windows.js']);
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const path = req.url.split('?')[0];
    const operator = req.socket.remoteAddress === '127.0.0.1' && hosts.has(req.headers.host);
    const mediaKey = /^\/media\/reveal\/([a-f0-9-]{36})$/.exec(path)?.[1];
    if (!operator) {
      if (!lanViewers || (req.method !== 'GET' && req.method !== 'HEAD') || (!screens.has(path) && !viewerRoutes.has(path) && !mediaKey)) {
        res.writeHead(403).end();
        return;
      }
      if (screens.has(path)) {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.searchParams.get('clean') !== '1') {
          url.searchParams.set('clean', '1');
          res.writeHead(302, { Location: url.pathname + url.search }).end();
          return;
        }
      }
    }
    const mutate = mutations.get(path);
    if (req.method === 'POST' && mutate) {
      if (req.headers.origin !== `http://${req.headers.host}`) {
        json(res, { error: '请从本机导播控制台操作' }, 403);
        return;
      }
      try {
        const limit = ['/api/reveal/awards', '/api/reveal/prepare'].includes(path) ? 2 * 1024 * 1024 : 8192;
        json(res, await mutate(await readJson(req, limit)));
      } catch (error) {
        json(res, { error: error.message }, 400);
      }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' || mutate) {
      res.writeHead(405, { Allow: mutate ? 'POST' : 'GET, HEAD' }).end();
      return;
    }
    if (mediaKey) {
      const asset = reveal.asset(mediaKey);
      try {
        if (!asset || await realpath(asset.path) !== asset.path) throw new Error();
        const file = await open(asset.path, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          const { size } = await file.stat();
          if (size > 8 * 1024 * 1024) throw new Error();
          const body = req.method === 'HEAD' ? undefined : await file.readFile();
          res.writeHead(200, { 'Content-Type': asset.type, 'Content-Security-Policy': "sandbox; default-src 'none'" }).end(body);
        } finally {
          await file.close();
        }
      } catch {
        if (!res.headersSent) res.writeHead(404).end();
      }
      return;
    }
    if (operator && path === '/api/reveal/log') {
      try {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end(await tools.log());
      } catch {
        res.end('暂无可查看的引擎日志。');
      }
      return;
    }
    if (path === '/api/stream') { airStream.connect(req, res, publicSnapshot); return; }
    if (path === '/api/control/stream') { controlStream.connect(req, res, controlSnapshot); return; }
    if (path === '/api/reveal/stream') { revealStream.connect(req, res, JSON.stringify(revealOnAir())); return; }
    if (path === '/api/reveal') { json(res, revealOnAir()); return; }
    if (path === '/api/snapshot' || path === '/api/control') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(path === '/api/snapshot' ? publicSnapshot : controlSnapshot);
      return;
    }
    const file = files.get(screens.has(path) ? '/index.html' : path === '/' || path === '/control' ? '/control.html' : path);
    if (!file) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': `${file.mime}; charset=utf-8`,
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'none'" }).end(file.body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, lanViewers ? '0.0.0.0' : '127.0.0.1', resolve);
  }).catch(error => {
    if (error.code === 'EADDRINUSE') {
      throw new Error(`端口 ${port} 已被占用。若导播台已经运行，请打开 http://127.0.0.1:${port}/，也可以用 --port 指定其他端口。`);
    }
    throw error;
  });
  server.on('close', () => { control.close(); reveal.close(); tools.close(); });
  const url = `http://127.0.0.1:${port}/`;
  console.log(`导播控制台 ${url}`);
  console.log(`直播画面 ${url}screen/hud`);
  console.log(`网页揭榜 ${url}screen/resolve`);
  if (source) control.connect(source, true);
  if (revealFile) reveal.prepare(revealFile, { mode });
  if (openConsole) openInBrowser(url);
}

try {
  const options = readOptions();
  if (options) await run(options);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
