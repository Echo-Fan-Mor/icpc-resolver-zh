const byId = id => document.getElementById(id);
const kind = byId('source-kind');
const input = byId('source-input');
const names = byId('names');
const obsUrl = byId('obs-url');
const kinds = { nowcoder: '牛客公开赛时榜单', 'feed-url': 'HTTP Event Feed', 'feed-file': '本机 NDJSON 文件', demo: '内置演练' };
const fields = {
  nowcoder: ['比赛 ID 或链接', '例如 145315', '可直接粘贴牛客公开比赛页链接。'],
  'feed-url': ['Event Feed 地址', 'https://…/event-feed', '使用赛事方提供的公开 HTTP(S) 接口。'],
  'feed-file': ['本机文件路径', '例如 ./samples/event-feed.ndjson', '可填写绝对路径或相对启动目录的路径。'],
};
const displayTime = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hourCycle: 'h23' });
const count = new Intl.NumberFormat('zh-CN');
let state = { candidate: null, live: null };
let connected = false;
let initialized = false;
let busy = false;

function text(id, value) {
  const node = byId(id);
  if (node.textContent !== value) node.textContent = value;
}

function note(id, value) {
  const node = byId(id);
  node.hidden = !value;
  text(id, value || '');
}

function pill(id, value, color) {
  byId(id).dataset.state = color;
  text(id, value);
}

function renderInput() {
  const field = fields[kind.value];
  byId('source-value').hidden = !field;
  input.disabled = !field;
  input.required = Boolean(field);
  if (!field) return;
  text('value-label', field[0]);
  input.placeholder = field[1];
  text('source-help', field[2]);
}

function render() {
  const { candidate, live } = state;
  const ready = candidate?.health === 'ready';
  const hasData = Boolean(candidate?.contest);
  const same = candidate && candidate.id === live?.id;
  const pending = candidate?.health === 'connecting' && kind.value === candidate.kind &&
    (kind.value === 'demo' || input.value.trim() === candidate.value);
  pill('service', connected ? '本机服务在线' : initialized ? '服务已断开，正在重连' : '正在连接本机服务',
    connected ? 'ready' : initialized ? 'error' : 'connecting');
  byId('connect').disabled = !connected || busy || pending;
  text('connect', pending ? '连接中…' : '一键连接');
  byId('start').disabled = !connected || busy || !ready;
  text('start', same ? '打开直播画面' : '一键开播');
  pill('connection-state', ready ? '已连接' : candidate?.health === 'connecting' ? '连接中'
    : candidate ? (hasData ? '同步中断' : '连接失败') : '等待连接',
    ready ? 'ready' : candidate?.health === 'connecting' ? 'connecting' : candidate ? (hasData ? 'stale' : 'failed') : '');
  text('candidate-title', candidate?.contest?.title || (candidate ? '等待比赛数据' : '暂无比赛'));
  text('candidate-source', candidate ? kinds[candidate.kind] + (candidate.kind === 'nowcoder' ? ` · ${candidate.value}` : '') : '');
  note('connection-message', candidate?.error);
  note('title-notice', candidate?.notice);
  byId('candidate-metrics').hidden = !hasData;
  if (hasData) {
    text('team-total', count.format(candidate.teamCount));
    text('problem-total', count.format(candidate.problemCount));
    text('solve-total', count.format(candidate.totals.solves));
  }
  byId('name-options').hidden = !hasData || candidate.kind !== 'nowcoder';
  names.disabled = !connected || busy;
  names.checked = candidate?.showRealNames || false;
  if (hasData && candidate.kind === 'nowcoder') {
    const available = candidate.realNameCount;
    text('names-help', available ? `${available} 支队伍提供实名。开启后缺少实名的队伍仍显示队伍名。`
      : '牛客当前未提供实名，画面会显示队伍名。');
  }

  pill('air-state', live ? (live.health === 'ready' ? '已开播' : '数据暂停') : '未开播',
    live ? live.health : '');
  text('air-contest', live?.contest?.title || '暂无投屏画面');
  text('air-updated', live?.updatedAt ? `最近同步 ${displayTime.format(live.updatedAt)}${live.showRealNames ? ' · 已开启实名' : ''}` : '');
  note('air-error', live?.error);
  const hideNames = byId('hide-live-names');
  hideNames.hidden = !live?.showRealNames || same;
  hideNames.disabled = !connected || busy;
  text('air-help', same ? '当前连接已在投屏。' : live && candidate ? '新比赛开播前，投屏会继续显示当前比赛。' : '连接成功即可开播。');
  byId('output').hidden = !live;
}

function feedback(message, success = false) {
  note('feedback', message);
  byId('feedback').classList.toggle('success', success);
}

async function command(action, body) {
  busy = true;
  feedback('');
  render();
  try {
    const response = await fetch(`/api/control/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '操作失败，请重试');
    return result;
  } catch (error) {
    feedback(error.message);
    return null;
  } finally {
    busy = false;
    render();
  }
}

kind.onchange = () => { input.value = ''; renderInput(); render(); };
input.oninput = render;
byId('connect-form').onsubmit = async event => {
  event.preventDefault();
  const value = input.value.trim();
  if (kind.value !== 'demo' && !value) {
    feedback('请输入有效的比赛信息');
    return;
  }
  await command('connect', { kind: kind.value, value });
};
byId('start').onclick = async () => {
  const { id } = state.candidate;
  const target = window.open('/screen/hud', 'icpc-hud');
  const response = await command('start', { id });
  if (response) {
    if (target) {
      feedback('直播画面已打开。', true);
    } else {
      feedback('已开播。浏览器拦截了新窗口，可点击「打开当前画面」。');
    }
  }
};
names.onchange = () => command('names', { id: state.candidate.id, enabled: names.checked });
byId('hide-live-names').onclick = () => command('names', { id: state.live.id, enabled: false });
obsUrl.value = new URL('/screen/hud?clean=1', location.origin).href;
byId('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(obsUrl.value);
    feedback('OBS 地址已复制。', true);
  } catch {
    obsUrl.select();
    feedback('无法自动复制，可手动复制已选中的地址。');
  }
};
const stream = new EventSource('/api/control/stream');
stream.onmessage = event => {
  state = JSON.parse(event.data);
  connected = true;
  if (!initialized) {
    const candidate = state.candidate;
    if (candidate && candidate.kind !== 'demo') {
      kind.value = candidate.kind;
      input.value = candidate.value;
    }
    initialized = true;
    renderInput();
  }
  render();
};
stream.onerror = () => { connected = false; render(); };
renderInput();
render();
