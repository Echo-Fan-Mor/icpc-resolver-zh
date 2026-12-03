import { assignDisplayRanks } from './ranking.mjs';

const MINUTE = 60_000;
const QUEUE_LIMIT = 30;
const entityTypes = new Set(['problems', 'teams', 'organizations', 'submissions', 'judgements', 'judgement-types']);

function timestamp(value) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : null;
}

export function duration(value) {
  const match = typeof value === 'string' && /^(\d+):([0-5]\d):([0-5]\d(?:\.\d+)?)$/.exec(value);
  return match ? Math.round((Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000) : null;
}

function compareIds(a, b) {
  return String(a).localeCompare(String(b), 'en', { numeric: true });
}

function rankOrder(a, b) {
  return b.solved - a.solved || a.penaltyMinutes - b.penaltyMinutes || a.lastSolve - b.lastSolve;
}

export class EventFeed {
  contest = null;
  state = {};
  token = null;
  objects = new Map([...entityTypes].map(type => [type, new Map()]));
  sequence = 0;

  apply({ type, id, data, token, op }) {
    if (typeof type !== 'string' || (data !== null && (!data || typeof data !== 'object'))) {
      throw new Error('无效的 Event Feed 事件');
    }
    if (op === 'delete') {
      id = data?.id;
      data = null;
    }
    if (type === 'contest') this.contest = data;
    if (type === 'state') this.state = data ?? {};
    const entities = this.objects.get(type);
    if (entities) {
      const clear = Array.isArray(data) || (data === null && id == null);
      const items = Array.isArray(data) ? data : clear ? [] : [data];
      if (items.some(item => !String(item?.id ?? id ?? ''))) throw new Error(`${type} 事件缺少 ID`);
      if (clear) entities.clear();
      for (const item of items) {
        const key = String(item?.id ?? id);
        if (item === null) entities.delete(key);
        else entities.set(key, { ...item, id: key, sequence: ++this.sequence });
      }
    }
    if (typeof token === 'string' && token) this.token = token;
  }

  applyLine(line) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('!')) this.apply(JSON.parse(trimmed));
  }

  snapshot(now = Date.now(), source = 'event-feed') {
    const contest = this.contest;
    const problems = [...this.objects.get('problems').values()].sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0) || compareIds(a.id, b.id));
    if (!contest?.id || !contest.name || !problems.length) return null;
    if (contest.scoreboard_type && !['pass-fail', 'pass_fail'].includes(contest.scoreboard_type)) {
      throw new Error('直播 Event Feed 当前仅支持 ICPC 罚时赛制');
    }
    const startedAt = timestamp(this.state.started) ?? timestamp(contest.start_time);
    const durationMs = duration(contest.duration);
    const endedAt = timestamp(this.state.ended) ?? (startedAt !== null && durationMs !== null ? startedAt + durationMs : null);
    const freezeDuration = duration(contest.scoreboard_freeze_duration);
    const scheduledFreeze = endedAt !== null && freezeDuration > 0 ? endedAt - freezeDuration : Infinity;
    const frozenAt = Math.min(timestamp(this.state.frozen) ?? Infinity, scheduledFreeze);
    const thawedAt = timestamp(this.state.thawed);
    const frozen = now >= frozenAt && (thawedAt === null || thawedAt < frozenAt || thawedAt > now);
    const penalty = Number.isInteger(contest.penalty_time) && contest.penalty_time >= 0 ? contest.penalty_time : 20;

    const organizations = this.objects.get('organizations');
    const standings = new Map();
    for (const team of this.objects.get('teams').values()) {
      if (team.hidden === true) continue;
      const organization = organizations.get(String(team.organization_id));
      standings.set(team.id, {
        id: team.id, name: team.display_name || team.name || team.id, organization: organization?.name || '',
        unofficial: team.unofficial === true, solved: 0, penaltyMinutes: 0, lastSolve: -1, cells: new Map(),
      });
    }
    const problemStats = new Map(problems.map(p => [p.id, {
      id: p.id, label: p.label || p.id, name: p.name || p.label || p.id, solved: 0, attempts: 0, pending: 0,
    }]));
    const types = this.objects.get('judgement-types');
    const judgements = new Map();
    for (const item of this.objects.get('judgements').values()) {
      if (item.current === false) continue;
      const submissionId = String(item.submission_id);
      const started = duration(item.start_contest_time) ?? timestamp(item.start_time) ?? -1;
      const previous = judgements.get(submissionId);
      if (!previous || started > previous.started || (started === previous.started && item.sequence > previous.item.sequence)) {
        judgements.set(submissionId, { started, item });
      }
    }
    const submissions = [];
    for (const item of this.objects.get('submissions').values()) {
      const absolute = timestamp(item.time);
      const time = duration(item.contest_time) ?? (absolute !== null && startedAt !== null ? absolute - startedAt : null);
      if (time === null || time < 0 || (durationMs !== null && time >= durationMs)) continue;
      if (!standings.has(String(item.team_id)) || !problemStats.has(String(item.problem_id))) continue;
      submissions.push({ item, time, absolute });
    }
    submissions.sort((a, b) => a.time - b.time || compareIds(a.item.id, b.item.id));
    const queue = [];
    const firstSolves = new Set();
    const pendingBeforeSolve = new Set();
    let solves = 0;
    let pending = 0;
    for (const { item, time, absolute } of submissions) {
      const team = standings.get(String(item.team_id));
      const problem = problemStats.get(String(item.problem_id));
      const absoluteTime = startedAt === null ? absolute : startedAt + time;
      // If time cannot be placed relative to an active freeze, keep the verdict private.
      const hidden = frozen && (absoluteTime === null || absoluteTime >= frozenAt);
      const judgement = hidden ? null : judgements.get(item.id)?.item;
      const verdictId = judgement?.judgement_type_id ? String(judgement.judgement_type_id) : null;
      const verdict = types.get(verdictId);
      const status = hidden ? 'frozen' : !verdict ? 'pending' : verdict.solved ? 'accepted' : 'rejected';
      const minute = Math.floor(time / MINUTE);
      queue.push({ id: item.id, teamId: team.id, team: team.name, problem: problem.label, status,
        verdict: verdict?.name || (verdict ? verdictId : null), minute });
      problem.attempts++;
      const isPending = status === 'frozen' || status === 'pending';
      if (isPending) {
        pending++;
        problem.pending++;
        if (!firstSolves.has(problem.id)) pendingBeforeSolve.add(problem.id);
      }
      const cell = team.cells.get(problem.id) ?? { problemId: problem.id, status: 'untouched', wrong: 0, pending: 0, minute: null };
      team.cells.set(problem.id, cell);
      if (cell.status === 'accepted' || cell.status === 'first') continue;
      if (status === 'accepted') {
        cell.status = firstSolves.has(problem.id) || pendingBeforeSolve.has(problem.id) ? 'accepted' : 'first';
        firstSolves.add(problem.id);
        cell.minute = minute;
        team.solved++;
        team.penaltyMinutes += minute + cell.wrong * penalty;
        team.lastSolve = Math.max(team.lastSolve, minute);
        problem.solved++;
        solves++;
      } else if (isPending) {
        cell.pending++;
        cell.status = 'pending';
      } else if (verdict.penalty) {
        cell.wrong++;
        if (!cell.pending) cell.status = 'rejected';
      }
    }
    const rows = [...standings.values()].sort((a, b) => rankOrder(a, b) || compareIds(a.id, b.id));
    assignDisplayRanks(rows, (a, b) => rankOrder(a, b) === 0);
    for (const row of rows) {
      row.cells = [...row.cells.values()];
      delete row.lastSolve;
    }
    const phase = frozen ? 'frozen' : endedAt !== null && now >= endedAt ? 'ended' : startedAt !== null && now >= startedAt ? 'running' : 'scheduled';
    const finalized = timestamp(this.state.finalized) !== null;
    const revealReady = finalized && [...this.objects.get('submissions').keys()]
      .every(id => types.has(String(judgements.get(id)?.item.judgement_type_id)));
    return {
      contest: { id: String(contest.id), title: contest.name, startedAt, endedAt, phase }, source,
      revealReady,
      problems: [...problemStats.values()], rows, totals: { solves, attempts: submissions.length, pending },
      queue: { mode: 'submissions', entries: queue.slice(-QUEUE_LIMIT).reverse() },
    };
  }
}

export function parseFeed(text) {
  const feed = new EventFeed();
  for (const line of text.split('\n')) feed.applyLine(line);
  return feed;
}
