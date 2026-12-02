const byId = id => document.getElementById(id);
const board = byId('board');
const head = byId('board-head');
const body = byId('board-rows');
const chart = byId('problem-chart');
const queue = byId('queue');
const number = new Intl.NumberFormat('zh-CN');
const timeOfDay = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sourceNames = { demo: '内置演练数据', nowcoder: '牛客公开赛时榜单', 'event-feed': 'ICPC Event Feed' };
const phaseNames = { running: '直播中', scheduled: '尚未开始', ended: '比赛结束', frozen: '封榜中' };
const statusNames = { first: '首解', accepted: '通过', rejected: '未通过', pending: '待评测', frozen: '封榜待揭', untouched: '未提交' };
const accepted = cell => cell?.status === 'accepted' || cell?.status === 'first';
let current;
let connected = false;
let domRows = new Map();
let oldCells = new Map();
let chartRows = new Map();
let oldQueue = new Map();
let columnKey = '';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function refreshClock() {
  const contest = current?.data?.contest;
  let label = '比赛剩余';
  let value = '--:--:--';
  if (contest) {
    const now = Date.now();
    const before = contest.phase === 'scheduled' && now < contest.startedAt;
    const target = before ? contest.startedAt : contest.endedAt;
    if (before) label = '距离开赛';
    if (contest.phase === 'ended') value = '00:00:00';
    else if (target !== null) {
      const seconds = Math.max(0, Math.ceil((target - now) / 1000));
      value = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(part => String(part).padStart(2, '0')).join(':');
    }
  }
  setText(byId('clock-label'), label);
  setText(byId('clock'), value);
}

function renderSignal() {
  const signal = byId('signal');
  const phase = current?.data?.contest.phase;
  let message = '连接中';
  let status = '';
  if (!connected || current?.health === 'stale') {
    status = 'stale';
    message = current?.data ? '数据暂停' : '数据源暂不可用';
  } else if (phase) {
    status = phase === 'running' ? 'ready' : phase;
    message = current.data.source === 'demo' && phase === 'running' ? '演练中' : phaseNames[phase];
  }
  signal.className = ['signal', status].filter(Boolean).join(' ');
  setText(signal.lastElementChild, message);
  const update = current?.updatedAt ? `更新 ${timeOfDay.format(current.updatedAt)}` : '等待同步';
  setText(byId('updated'), update);
}

function renderStats(data) {
  setText(byId('total-solves'), number.format(data.totals.solves));
  setText(byId('total-attempts'), number.format(data.totals.attempts));
  setText(byId('total-pending'), number.format(data.totals.pending));
  setText(byId('attempts-label'), data.source === 'nowcoder' ? '计榜提交' : '总提交');
  const denominator = data.rows.length;
  const nextRows = new Map();
  for (const problem of data.problems) {
    let row = chartRows.get(problem.id);
    if (!row) {
      row = element('li');
      const track = element('div', 'chart-track');
      track.setAttribute('aria-hidden', 'true');
      track.append(element('div', 'chart-bar'));
      row.append(element('span', 'label'), track, element('span', 'value'));
    }
    row.title = `${problem.label} ${problem.name} · ${problem.solved}/${denominator} 队通过`;
    setText(row.firstElementChild, problem.label);
    setText(row.lastElementChild, number.format(problem.solved));
    row.children[1].firstElementChild.style.width = `${denominator ? 100 * problem.solved / denominator : 0}%`;
    nextRows.set(problem.id, row);
  }
  chart.replaceChildren(...nextRows.values());
  chartRows = nextRows;
}

function flash(node) {
  if (!reducedMotion.matches) node.animate([{ boxShadow: 'inset 0 0 0 2px #37a98b' }, { boxShadow: 'inset 0 0 0 2px #37a98b00' }], 1100);
}

function renderQueue(data, animate) {
  const { mode, entries } = data.queue;
  const summary = mode === 'summary';
  setText(byId('queue-mode'), summary ? '按队伍与题汇总' : '最近 40 条');
  const nextQueue = new Map();
  const elements = entries.map(entry => {
    const row = element('li', `queue-row${summary ? ' summary' : ''}`);
    row.dataset.status = entry.status;
    const team = element('span', 'queue-team', entry.team);
    team.title = entry.team;
    if (!summary) row.append(element('span', 'queue-time', `${entry.minute}′`));
    const label = summary ? `${entry.count} 待判` : entry.verdict || statusNames[entry.status];
    const verdict = element('span', 'queue-verdict', label.length > 7 ? statusNames[entry.status] : label);
    verdict.title = label;
    row.append(team, element('span', 'queue-problem', entry.problem), verdict);
    if (!summary) {
      if (animate && entry.status === 'accepted' && oldQueue.has(entry.id) && oldQueue.get(entry.id) !== 'accepted') flash(verdict);
      nextQueue.set(entry.id, entry.status);
    }
    return row;
  });
  queue.replaceChildren(...elements);
  oldQueue = nextQueue;
  const empty = byId('queue-empty');
  empty.hidden = entries.length > 0;
  setText(empty, summary ? '当前没有公开的待评测汇总' : '尚无公开提交');
}

function createRow(problems) {
  const row = element('tr');
  const rank = element('td', 'rank');
  rank.append(element('span'));
  const team = element('td');
  team.append(element('span', 'team-name'), element('span', 'team-school'));
  row.append(rank, team, element('td', 'solved'), element('td', 'penalty'));
  for (const problem of problems) {
    const column = element('td');
    column.append(element('span', 'cell'));
    row.append(column);
  }
  return row;
}

function renderBoard(data, animate) {
  const key = JSON.stringify(data.problems.map(p => [p.id, p.label, p.name]));
  if (columnKey !== key) {
    while (head.children.length > 4) head.lastElementChild.remove();
    for (const problem of data.problems) {
      const cell = element('th', '', problem.label);
      cell.scope = 'col';
      cell.title = problem.name;
      head.append(cell);
    }
    domRows = new Map();
    columnKey = key;
    board.parentElement.scrollLeft = 0;
    animate = false;
  }
  const teamTotal = data.rows.length;
  const unofficial = data.rows.filter(row => row.unofficial).length;
  setText(byId('team-count'), `${number.format(teamTotal)} 支队伍${unofficial ? ` · ${unofficial} 支打星` : ''}`);
  board.hidden = teamTotal === 0;
  byId('board-empty').hidden = teamTotal > 0;
  setText(byId('board-empty'), '暂无队伍');
  animate &&= !reducedMotion.matches;
  const before = animate ? new Map([...domRows].map(([id, row]) => [id, row.getBoundingClientRect().top])) : new Map();
  const nextRows = new Map();
  const nextCells = new Map();
  const pulses = [];
  for (const team of data.rows) {
    const row = domRows.get(team.id) || createRow(data.problems);
    row.getAnimations().forEach(animation => animation.cancel());
    row.classList.toggle('leader', team.rank === 1);
    const [rank, name, solved, penalty] = row.children;
    setText(rank.firstElementChild, team.unofficial ? '★' : String(team.rank ?? '—'));
    rank.title = team.unofficial ? '打星队伍' : '';
    setText(name.firstElementChild, team.name);
    name.firstElementChild.title = team.name;
    setText(name.lastElementChild, team.organization);
    name.lastElementChild.hidden = !team.organization;
    setText(solved, number.format(team.solved));
    setText(penalty, number.format(team.penaltyMinutes));
    const cells = new Map(team.cells.map(cell => [cell.problemId, cell]));
    const previous = oldCells.get(team.id);
    data.problems.forEach((problem, index) => {
      const value = cells.get(problem.id);
      const badge = row.children[index + 4].firstElementChild;
      const status = value?.status || 'untouched';
      badge.dataset.status = status;
      const text = accepted(value) ? (value.minute === null ? '✓' : `${value.minute}′`)
        : status === 'pending' ? `?${value.pending > 1 ? value.pending : ''}`
          : status === 'rejected' ? `−${value.wrong}` : '·';
      setText(badge, text);
      badge.title = `${problem.label} ${statusNames[status]}${value?.minute != null ? ` · ${value.minute} 分钟` : ''}`;
      badge.setAttribute('aria-label', badge.title);
      if (animate && previous && accepted(value) && !accepted(previous.get(problem.id))) pulses.push(badge);
    });
    nextRows.set(team.id, row);
    nextCells.set(team.id, cells);
  }
  body.replaceChildren(...nextRows.values());
  if (animate) {
    for (const [id, row] of nextRows) {
      if (!before.has(id)) continue;
      const distance = before.get(id) - row.getBoundingClientRect().top;
      if (Math.abs(distance) > 1) row.animate([{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }],
        { duration: 650, easing: 'cubic-bezier(.22,.71,.28,1)' });
    }
    pulses.forEach(flash);
  }
  domRows = nextRows;
  oldCells = nextCells;
}

const stream = new EventSource('/api/stream');
stream.onmessage = event => {
  const next = JSON.parse(event.data);
  if (next.version !== 1) return;
  const sameContest = current?.data?.contest.id === next.data?.contest.id &&
    current?.data?.contest.startedAt === next.data?.contest.startedAt;
  const needsRender = next.data && (!sameContest || current?.revision !== next.revision);
  const animate = Boolean(current?.data && sameContest && connected && current.health === 'ready' && next.revision > current.revision);
  connected = true;
  current = next;
  if (needsRender) {
    setText(byId('contest-title'), next.data.contest.title);
    document.title = `${next.data.contest.title} · 竞赛直播台`;
    setText(byId('source'), sourceNames[next.data.source] || next.data.source);
    if (!sameContest) {
      board.parentElement.scrollTop = 0;
      queue.scrollTop = 0;
      chart.scrollTop = 0;
    }
    renderStats(next.data);
    renderQueue(next.data, animate);
    renderBoard(next.data, animate);
  }
  renderSignal();
  refreshClock();
};
stream.onerror = () => { connected = false; renderSignal(); };
setInterval(refreshClock, 250);

const fullscreen = byId('fullscreen');
fullscreen.hidden = new URLSearchParams(location.search).get('clean') === '1' || !document.fullscreenEnabled;
fullscreen.onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  const text = document.fullscreenElement ? '退出全屏' : '全屏';
  fullscreen.title = text;
  fullscreen.setAttribute('aria-label', text);
});
