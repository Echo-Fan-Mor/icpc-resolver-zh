import { createOperatorView } from './operator-view.js';

const byId = id => document.getElementById(id);
const kind = byId('source-kind');
const input = byId('source-input');
const names = byId('names');
const rankUnofficial = byId('rank-unofficial');
const rankLiveUnofficial = byId('rank-live-unofficial');
const obsUrl = byId('obs-url');
const revealModeInput = byId('reveal-mode');
const revealModeLabels = { scoreboard: '只滚榜', ceremony: '完整颁奖' };
const kinds = { nowcoder: '牛客公开赛时榜单', 'feed-url': 'HTTP Event Feed', 'feed-file': '本机文件', demo: '内置演练' };
const fields = {
  nowcoder: ['比赛 ID 或链接', '例如 145315', '可直接粘贴牛客公开比赛页链接。'],
  'feed-url': ['Event Feed 地址', 'https://…/event-feed', '使用赛事方提供的公开 HTTP(S) 接口。'],
  'feed-file': ['本机数据路径', '例如 ./samples/event-feed.ndjson', '直播使用 NDJSON。揭榜也支持 JSON、XML 和比赛包目录。'],
};
const displayTime = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hourCycle: 'h23' });
const displayStart = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' });
const count = new Intl.NumberFormat('zh-CN');
let state = { candidate: null, live: null };
let connected = false;
let initialized = false;
let busy = false;
let playbackFormState;
let projectionFormState;
let preparedMode;

const getFile = () => kind.value === 'feed-file' ? input.value.trim() : '';
function chooseFile(path) {
  kind.value = 'feed-file';
  input.value = path;
  renderInput();
  render();
}
const focusReveal = () => byId('web-resolver').scrollIntoView({ block: 'start' });
const operator = createOperatorView({ command, feedback, getFile, chooseFile, focusReveal });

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
  byId('pick-source').hidden = kind.value !== 'feed-file';
  if (!field) return;
  text('value-label', field[0]);
  input.placeholder = field[1];
  text('source-help', field[2]);
}

function render() {
  const { candidate, live } = state;
  const ready = candidate?.health === 'ready';
  const waiting = candidate?.health === 'waiting';
  const hasData = Boolean(candidate?.totals) && !waiting;
  const same = candidate && candidate.id === live?.id;
  const pending = candidate?.health === 'connecting' && kind.value === candidate.kind &&
    (kind.value === 'demo' || input.value.trim() === candidate.value);
  pill('service', connected ? '本机服务在线' : initialized ? '服务已断开，正在重连' : '正在连接本机服务',
    connected ? 'ready' : initialized ? 'error' : 'connecting');
  byId('connect').disabled = !connected || busy || pending;
  text('connect', pending ? '连接中…' : '一键连接');
  byId('prepare-reveal').hidden = !['feed-file', 'demo'].includes(kind.value);
  byId('prepare-reveal').disabled = !connected || busy;
  byId('start').disabled = !connected || busy || !ready;
  text('start', same ? '打开直播画面' : '一键开播');
  pill('connection-state', ready ? '已连接' : waiting ? '等待开赛' : candidate?.health === 'connecting' ? '连接中'
    : candidate ? (hasData ? '同步中断' : '连接失败') : '等待连接',
    ready ? 'ready' : waiting || candidate?.health === 'connecting' ? 'connecting' : candidate ? (hasData ? 'stale' : 'failed') : '');
  text('candidate-title', candidate?.contest?.title || (candidate ? '等待比赛数据' : '暂无比赛'));
  text('candidate-source', candidate ? kinds[candidate.kind] + (candidate.kind === 'nowcoder' ? ` · ${candidate.value}` : '') : '');
  note('connection-message', candidate?.error);
  const starts = candidate?.contest?.startedAt;
  const schedule = starts > Date.now() ? `预计 ${displayStart.format(starts)} 开赛。` : '';
  note('connection-wait', waiting ? `${schedule}牛客榜单开放后将自动同步。` : '');
  note('submission-access', candidate?.submissionAccess?.message);
  note('air-submission-access', same ? '' : live?.submissionAccess?.message);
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
    text('names-help', available ? `${available} 支队伍提供可展示的姓名。开启后隐藏学校等资料，缺少姓名时使用可展示的队伍名。`
      : '牛客当前未提供可展示的姓名。开启后隐藏学校等资料，使用可展示的队伍名或姓名占位。');
  }
  byId('ranking-option').hidden = !hasData;
  rankUnofficial.disabled = !connected || busy;
  rankUnofficial.checked = candidate?.includeUnofficialInRanking === true;

  pill('air-state', live ? (live.health === 'ready' ? '已开播' : '数据暂停') : '未开播',
    live ? live.health : '');
  text('air-contest', live?.contest?.title || '暂无投屏画面');
  text('air-updated', live?.updatedAt ? `最近同步 ${displayTime.format(live.updatedAt)}${live.showRealNames ? ' · 已开启实名' : ''}` : '');
  note('air-error', live?.error);
  const hideNames = byId('hide-live-names');
  hideNames.hidden = !live?.showRealNames || same;
  hideNames.disabled = !connected || busy;
  byId('live-ranking-option').hidden = !live || same;
  rankLiveUnofficial.disabled = !connected || busy;
  rankLiveUnofficial.checked = live?.includeUnofficialInRanking === true;
  text('air-help', same ? '当前连接已在投屏。' : live && candidate ? '新比赛开播前，投屏会继续显示当前比赛。'
    : waiting ? '首份榜单同步成功后即可开播。' : '连接成功即可开播。');
  byId('output').hidden = !live;
  byId('live-handoff').hidden = !live?.revealReady;
  byId('live-handoff').disabled = !connected || busy || live?.health !== 'ready';
  renderReveal();
  operator.render(state.tools, connected && !busy);
}

function renderReveal() {
  const reveal = state.reveal;
  const status = reveal?.status ?? 'idle';
  const labels = { idle: '等待准备', loading: '生成揭榜步骤', ready: '封榜画面就绪', playing: '播放中', paused: '已暂停',
    complete: '终榜已揭晓', error: '准备失败' };
  const color = { loading: 'connecting', ready: 'ready', playing: 'ready', complete: 'ready', error: 'failed' };
  const available = connected && !busy;
  const prepared = Boolean(reveal?.contest);
  pill('reveal-state', labels[status], color[status] ?? '');
  text('reveal-contest', reveal?.contest?.title ?? '');
  text('reveal-progress', prepared ? `${reveal.position} / ${reveal.total} 步` : '');
  note('reveal-error', reveal?.error);
  byId('reveal-sample').disabled = !available;
  byId('logo-sample').disabled = !available;
  byId('save-reveal-settings').disabled = !available;
  byId('reveal-play').disabled = !available || !prepared;
  text('reveal-play', status === 'playing' ? '暂停' : status === 'complete' ? '重新播放' : '开始播放');
  for (const button of document.querySelectorAll('[data-reveal-action]')) {
    button.disabled = !available || !prepared || (button.dataset.revealAction === 'next' ? status === 'complete' : reveal.position === 0);
  }
  const settings = reveal?.settings;
  if (settings && (settings.speed !== playbackFormState?.speed || settings.holdMs !== playbackFormState?.holdMs)) {
    playbackFormState = settings;
    byId('reveal-speed').value = settings.speed;
    byId('reveal-hold').value = settings.holdMs / 1000;
  }
  const projection = reveal?.projection;
  if (projection && JSON.stringify(projection) !== projectionFormState) {
    projectionFormState = JSON.stringify(projection);
    byId('reveal-style').value = projection.style;
    byId('reveal-bands').value = projection.bands;
    byId('reveal-font').value = projection.font;
  }
  if (reveal?.mode && reveal.mode !== preparedMode) {
    preparedMode = reveal.mode;
    revealModeInput.value = reveal.mode;
  }
  revealModeInput.disabled = !available;
  const applied = revealModeLabels[preparedMode];
  const pending = applied && revealModeInput.value !== preparedMode;
  text('reveal-mode-status', pending ? `当前模式为「${applied}」。点击「应用播放设置」切换，已揭晓的成绩会保留。`
    : applied ? `当前模式为「${applied}」。` : '');
}

function feedback(message, success = false) {
  note('feedback', message);
  byId('feedback').classList.toggle('success', success);
}

async function command(action, body, service = 'control') {
  busy = true;
  feedback('');
  render();
  try {
    const response = await fetch(`/api/${service}/${action}`, {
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
rankUnofficial.onchange = () => command('ranking', { id: state.candidate.id, enabled: rankUnofficial.checked });
rankLiveUnofficial.onchange = () => command('ranking', { id: state.live.id, enabled: rankLiveUnofficial.checked });
byId('prepare-reveal').onclick = () => {
  if (kind.value === 'feed-file' && !input.reportValidity()) return;
  void command('prepare', { kind: kind.value, value: input.value, mode: revealModeInput.value,
    changes: operator.draft(getFile()) }, 'reveal');
  focusReveal();
};
async function sample(kind) {
  const result = await command('prepare', { kind, mode: revealModeInput.value }, 'reveal');
  if (result?.file) chooseFile(result.file);
}
byId('reveal-sample').onclick = () => sample('demo');
byId('logo-sample').onclick = () => sample('logo');
byId('live-handoff').onclick = () => {
  void command('handoff', { id: state.live.id, mode: revealModeInput.value }, 'reveal');
  focusReveal();
};
byId('reveal-play').onclick = () => command('playback', { action: state.reveal.status === 'playing' ? 'pause' : 'play' }, 'reveal');
for (const button of document.querySelectorAll('[data-reveal-action]')) {
  button.onclick = () => command('playback', { action: button.dataset.revealAction }, 'reveal');
}
revealModeInput.onchange = renderReveal;
byId('reveal-settings').onsubmit = async event => {
  event.preventDefault();
  const result = await command('settings', { mode: revealModeInput.value, speed: byId('reveal-speed').valueAsNumber,
    holdMs: Math.round(byId('reveal-hold').valueAsNumber * 1000), style: byId('reveal-style').value,
    bands: byId('reveal-bands').value, font: byId('reveal-font').value }, 'reveal');
  if (result) feedback('播放设置已应用。', true);
};
function updateObsUrl() {
  const url = new URL('/screen/hud?clean=1', location.origin);
  url.searchParams.set('theme', document.documentElement.dataset.theme ?? 'light');
  obsUrl.value = url.href;
}
window.addEventListener('icpc-theme-change', updateObsUrl);
updateObsUrl();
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
