import { watchReveal } from './reveal-view.js';
import { enableHudWindows } from './hud-windows.js';

const byId = id => document.getElementById(id);
const board = byId('board');
const grid = board.parentElement;
const head = byId('board-head');
const body = byId('board-rows');
const chart = byId('problem-chart');
const queue = byId('queue');
const progressBar = byId('contest-progress');
const progressText = byId('contest-progress-text');
const number = new Intl.NumberFormat('zh-CN');
const timeOfDay = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sourceNames = { demo: '内置演练数据', nowcoder: '牛客公开赛时榜单', 'event-feed': 'ICPC Event Feed' };
const phaseNames = { running: '直播中', scheduled: '尚未开始', ended: '比赛结束', frozen: '封榜中' };
const statusNames = { first: '首解', accepted: '通过', rejected: '未通过', pending: '待评测', frozen: '封榜待揭',
  untouched: '未提交', partial: '部分得分' };
const accepted = cell => cell?.status === 'accepted' || cell?.status === 'first';
let current;
let connected = false;
let domRows = new Map();
let oldCells = new Map();
let chartRows = new Map();
let queueRows = new Map();
let columnKey = '';
let problemColumns = new Map();
let selectedRow;
let selectedCell;
let scrollFrame;
let awardKey;
const medals = ['gold', 'silver', 'bronze'];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function setName(node, name) {
  setText(node, name);
  node.title = name;
}

function updateLogo(image, logos) {
  const source = logos?.[document.documentElement.dataset.theme] || '';
  image.hidden = !source;
  if (source && image.getAttribute('src') !== source) image.src = source;
  if (!source) image.removeAttribute('src');
}

function logoImage() {
  const image = element('img', 'team-logo');
  image.alt = '';
  image.hidden = true;
  return image;
}

function refreshContestTime() {
  const contest = current?.data?.contest;
  const now = Date.now();
  const start = contest?.startedAt;
  const end = contest?.endedAt;
  const hasStart = Number.isFinite(start);
  const hasEnd = Number.isFinite(end);
  const ended = contest?.phase === 'ended' || (hasEnd && now >= end);
  const before = !ended && (hasStart ? now < start : contest?.phase === 'scheduled');
  let label = '比赛剩余';
  let value = '--:--:--';
  const target = before ? start : end;
  if (before) label = '距离开赛';
  if (ended) value = '00:00:00';
  else if (Number.isFinite(target)) {
    const seconds = Math.max(0, Math.ceil((target - now) / 1000));
    value = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map(part => String(part).padStart(2, '0')).join(':');
  }
  setText(byId('clock-label'), label);
  setText(byId('clock'), value);

  const percent = ended ? 100 : before ? 0 : hasStart && hasEnd && end > start ? (now - start) * 100 / (end - start) : null;
  const state = !contest ? '等待比赛数据'
    : ended ? phaseNames.ended : before ? phaseNames.scheduled
      : contest.phase === 'frozen' ? phaseNames.frozen : percent === null ? '等待比赛时间' : '比赛进行中';
  if (percent === null) progressBar.removeAttribute('value');
  else if (!progressBar.hasAttribute('value') || progressBar.value !== percent) progressBar.value = percent;
  setText(progressText, percent === null ? state : `${state} · ${number.format(Math.floor(percent * 10) / 10)}%`);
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
  if (!reducedMotion.matches) node.animate([
    { boxShadow: 'inset 0 0 0 2px var(--accepted-flash)' },
    { boxShadow: 'inset 0 0 0 2px transparent' },
  ], 1100);
}

function renderQueue(data, animate) {
  const { mode, entries } = data.queue;
  const summary = mode === 'summary';
  setText(byId('queue-mode'), summary ? '待评测汇总' : '最近 30 条');
  const nextRows = new Map();
  for (const entry of entries) {
    const key = summary ? JSON.stringify([mode, entry.teamId, entry.problem]) : `submission:${entry.id}`;
    let row = queueRows.get(key);
    if (!row) {
      const node = element('li', `queue-row${summary ? ' summary' : ''}`);
      const time = summary ? null : element('span', 'queue-time');
      const team = element('span', 'queue-team');
      const problem = element('span', 'queue-problem');
      const verdict = element('span', 'queue-verdict');
      if (time) node.append(time);
      node.append(team, problem, verdict);
      row = { node, time, team, problem, verdict };
    }
    const previous = row.node.dataset.status;
    row.node.dataset.status = entry.status;
    setName(row.team, entry.team);
    setText(row.problem, entry.problem);
    if (row.time) setText(row.time, `${entry.minute}′`);
    const label = summary ? `${entry.count} 待判` : entry.verdict || statusNames[entry.status];
    setText(row.verdict, label);
    row.verdict.title = label;
    if (animate && entry.status === 'accepted' && previous && previous !== 'accepted') flash(row.verdict);
    nextRows.set(key, row);
  }
  for (const [key, row] of queueRows) {
    if (!nextRows.has(key)) row.node.remove();
  }
  let position = queue.firstElementChild;
  for (const { node } of nextRows.values()) {
    if (node !== position) queue.insertBefore(node, position);
    position = node.nextElementSibling;
  }
  queueRows = nextRows;
  const empty = byId('queue-empty');
  empty.hidden = entries.length > 0;
  setText(empty, summary ? '当前没有公开的待评测汇总' : '尚无公开提交');
}

function createRow(problems) {
  const row = element('tr');
  const rank = element('td', 'rank');
  rank.append(element('span'));
  const team = element('td', 'team-cell');
  const content = element('div', 'team-content');
  const labels = element('span', 'team-labels');
  labels.append(element('span', 'team-name'), element('span', 'team-school'));
  content.append(logoImage(), labels);
  team.append(content);
  row.append(rank, team, element('td', 'solved'), element('td', 'penalty'));
  for (const problem of problems) {
    const column = element('td');
    column.append(element('span', 'cell'));
    row.append(column);
  }
  return row;
}

function clearBoard() {
  board.hidden = true;
  byId('board-empty').hidden = false;
  setText(byId('board-empty'), '请在导播控制台准备揭榜');
  setText(byId('team-count'), '等待队伍数据');
  byId('partial-legend').hidden = true;
  body.replaceChildren();
  domRows = new Map();
  oldCells = new Map();
  grid.scrollTop = 0;
}

function showFocus(focus, shouldScroll, duration) {
  selectedRow?.classList.remove('reveal-selected');
  selectedCell?.classList.remove('reveal-cell');
  const row = focus && domRows.get(focus.teamId);
  selectedRow = row;
  selectedCell = row?.children[problemColumns.get(focus?.problemId)]?.firstElementChild;
  selectedRow?.classList.add('reveal-selected');
  selectedCell?.classList.add('reveal-cell');
  if (!row || shouldScroll) cancelAnimationFrame(scrollFrame);
  if (!row) {
    if (shouldScroll) grid.scrollTo({ top: 0, left: 0 });
    return;
  }
  if (!shouldScroll) return;
  const start = { top: grid.scrollTop, left: grid.scrollLeft };
  const top = row.offsetTop + row.offsetHeight / 2 - grid.clientHeight / 2;
  const target = { top: Math.min(Math.max(0, top), Math.max(0, grid.scrollHeight - grid.clientHeight)), left: 0 };
  if (selectedCell && grid.scrollWidth > grid.clientWidth) {
    const cell = selectedCell.getBoundingClientRect();
    const view = grid.getBoundingClientRect();
    const pinned = getComputedStyle(row.children[0]).position === 'sticky'
      ? row.children[0].offsetWidth + row.children[1].offsetWidth : 0;
    if (cell.left >= view.left + pinned && cell.right <= view.right) {
      target.left = start.left;
    } else {
      const center = pinned + (grid.clientWidth - pinned) / 2;
      const desired = start.left + cell.left - view.left + cell.width / 2 - center;
      target.left = Math.min(Math.max(0, desired), grid.scrollWidth - grid.clientWidth);
    }
  }
  if (!duration || (Math.abs(target.top - start.top) < 1 && Math.abs(target.left - start.left) < 1)) {
    grid.scrollTo(target);
    return;
  }
  const began = performance.now();
  function move(now) {
    const progress = Math.min(1, (now - began) / duration);
    const easing = progress * progress * (3 - 2 * progress);
    grid.scrollTo({ top: start.top + (target.top - start.top) * easing, left: start.left + (target.left - start.left) * easing });
    if (progress < 1) scrollFrame = requestAnimationFrame(move);
  }
  scrollFrame = requestAnimationFrame(move);
}

function renderBoard(data, animate, movement = 650) {
  const scoreBased = data.contest.scoreBased === true;
  const key = JSON.stringify([scoreBased, data.problems.map(p => [p.id, p.label, p.name])]);
  if (columnKey !== key) {
    while (head.children.length > 4) head.lastElementChild.remove();
    setText(head.children[2], scoreBased ? '满分题' : '过题');
    setText(head.children[3], scoreBased ? '总分' : '罚时');
    byId('partial-legend').hidden = !scoreBased;
    problemColumns = new Map(data.problems.map((p, index) => [p.id, index + 4]));
    for (const problem of data.problems) {
      const cell = element('th', '', problem.label);
      cell.scope = 'col';
      cell.title = problem.name;
      head.append(cell);
    }
    domRows = new Map();
    oldCells = new Map();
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
  byId('partial-legend').hidden = !scoreBased;
  animate &&= !reducedMotion.matches;
  const before = new Map();
  let boundary = 0;
  const medalEnds = (data.medalCounts ?? []).map(count => boundary += count);
  if (animate) {
    const view = grid.getBoundingClientRect();
    for (const [id, row] of domRows) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom >= view.top && rect.top <= view.bottom) {
        before.set(id, rect.top);
        row.getAnimations().forEach(animation => animation.cancel());
      }
    }
  }
  const nextRows = new Map();
  const nextCells = new Map();
  const pulses = [];
  let reordered = domRows.size !== data.rows.length;
  const previousOrder = domRows.keys();
  for (const team of data.rows) {
    const row = domRows.get(team.id) || createRow(data.problems);
    if (previousOrder.next().value !== team.id) reordered = true;
    row.classList.toggle('leader', team.officialLeader ?? (team.rank === 1));
    const [rank, name, solved, penalty] = row.children;
    const rankLabel = team.rank == null ? (team.unofficial ? '★' : '—') : `${team.rank}${team.unofficial ? ' ★' : ''}`;
    setText(rank.firstElementChild, rankLabel);
    rank.title = team.unofficial ? (team.rank == null ? '打星队伍' : `第 ${team.rank} 名（打星队伍）`) : '';
    const medal = team.unofficial || team.officialPosition == null || team.officialPosition < 0 ? undefined
      : medals[medalEnds.findIndex(end => team.officialPosition < end)];
    if (medal) rank.dataset.medal = medal;
    else delete rank.dataset.medal;
    const [logo, labels] = name.firstElementChild.children;
    name.logos = team.logos;
    updateLogo(logo, team.logos);
    setName(labels.firstElementChild, team.name);
    setText(labels.lastElementChild, team.organization);
    labels.lastElementChild.hidden = !team.organization;
    name.style.setProperty('--solved-hue', String((200 + team.solved * 137.508) % 360));
    setText(solved, number.format(team.solved));
    setText(penalty, number.format(scoreBased ? team.score : team.penaltyMinutes));
    const cells = new Map(team.cells.map(cell => [cell.problemId, cell]));
    const previous = oldCells.get(team.id);
    data.problems.forEach((problem, index) => {
      const value = cells.get(problem.id);
      const old = previous?.get(problem.id);
      if (previous && value?.status === old?.status && value?.minute === old?.minute && value?.score === old?.score &&
        value?.wrong === old?.wrong && value?.pending === old?.pending) return;
      const badge = row.children[index + 4].firstElementChild;
      const status = value?.status || 'untouched';
      badge.dataset.status = status;
      const text = scoreBased && (accepted(value) || status === 'partial') ? number.format(value.score)
        : accepted(value) ? (value.minute === null ? '✓' : `${value.minute}′`)
        : status === 'pending' ? `?${value.pending > 1 ? value.pending : ''}`
          : status === 'rejected' ? `−${value.wrong}` : '·';
      setText(badge, text);
      badge.title = `${problem.label} ${statusNames[status]}${scoreBased && value?.score > 0 ? ` · ${number.format(value.score)} 分` :
        value?.minute != null ? ` · ${value.minute} 分钟` : ''}`;
      badge.setAttribute('aria-label', badge.title);
      if (animate && previous && ((accepted(value) && !accepted(old)) || (scoreBased && value?.score > (old?.score ?? 0)))) pulses.push(badge);
    });
    nextRows.set(team.id, row);
    nextCells.set(team.id, cells);
  }
  if (reordered) body.replaceChildren(...nextRows.values());
  if (animate) {
    for (const [id, row] of nextRows) {
      if (!before.has(id)) continue;
      const distance = before.get(id) - row.getBoundingClientRect().top;
      if (Math.abs(distance) > 1) row.animate([{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }],
        { duration: movement, easing: 'cubic-bezier(.22,.71,.28,1)' });
    }
    pulses.forEach(flash);
  }
  domRows = nextRows;
  oldCells = nextCells;
}

function renderAward(award) {
  const key = JSON.stringify(award);
  if (key === awardKey) return;
  awardKey = key;
  const panel = byId('award-slide');
  panel.hidden = !award;
  board.closest('.panel').hidden = Boolean(award);
  if (!award) {
    byId('award-recipients').replaceChildren();
    return;
  }
  setText(byId('award-title'), award.title);
  const recipients = byId('award-recipients');
  recipients.replaceChildren(...award.teams.map(team => {
    const card = element('li', 'award-team');
    if (team.photo) {
      const photo = element('img', 'award-photo');
      photo.alt = `${team.name}的队伍照片`;
      photo.src = team.photo;
      photo.addEventListener('error', () => { photo.hidden = true; }, { once: true });
      card.append(photo);
    }
    const identity = element('div', 'award-identity');
    const logo = logoImage();
    logo.logos = team.logos;
    updateLogo(logo, logo.logos);
    const label = element('div');
    label.append(element('h3', '', team.name));
    if (team.organization) label.append(element('p', '', team.organization));
    identity.append(logo, label);
    card.append(identity);
    return card;
  }));
  panel.scrollTop = 0;
}

window.addEventListener('icpc-theme-change', () => {
  for (const image of document.querySelectorAll('.team-logo')) {
    updateLogo(image, image.logos ?? image.closest('.team-cell')?.logos);
  }
});

function watchLive() {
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
        queue.replaceChildren();
        queueRows.clear();
        queue.scrollTop = 0;
        chart.parentElement.scrollTop = 0;
      }
      renderStats(next.data);
      renderQueue(next.data, animate);
      renderBoard(next.data, animate);
    }
    renderSignal();
    refreshContestTime();
  };
  stream.onerror = () => { connected = false; renderSignal(); };
  setInterval(refreshContestTime, 250);
}

if (document.documentElement.dataset.view === 'resolve') {
  clearBoard();
  watchReveal({ renderBoard, showFocus, clearBoard, renderAward, reducedMotion });
} else {
  enableHudWindows(document.querySelector('.dashboard'));
  watchLive();
}

const fullscreen = byId('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  const text = document.fullscreenElement ? '退出全屏' : '全屏';
  fullscreen.title = text;
  fullscreen.setAttribute('aria-label', text);
});
