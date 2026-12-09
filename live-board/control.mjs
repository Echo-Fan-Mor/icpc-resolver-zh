import { setTimeout as delay } from 'node:timers/promises';
import { createSource } from './sources.mjs';
import { fallbackName, missingName, nameOnly } from './display-names.mjs';

function describe(connection) {
  if (!connection) return null;
  const { id, kind, value, health, error, updatedAt, data, preview, showRealNames, includeUnofficialInRanking } = connection;
  return {
    id, kind, value, health, error, updatedAt, showRealNames, includeUnofficialInRanking,
    submissionAccess: connection.submissionAccess ?? null,
    contest: preview ?? data?.contest ?? null, totals: data?.totals ?? null, notice: data?.notice ?? null,
    revealReady: kind === 'feed-file' && data?.revealReady === true,
    teamCount: data?.rows.length ?? 0, problemCount: data?.problems.length ?? 0,
    realNameCount: data?.rows.filter(row => nameOnly(row.realName)).length ?? 0,
  };
}

function openingPollDelay(startedAt, interval) {
  if (!Number.isFinite(startedAt)) return interval;
  const remaining = startedAt - Date.now();
  if (remaining > 60_000) return Math.min(interval, remaining - 60_000);
  if (remaining > 0) return Math.min(interval, 10_000, remaining);
  return remaining >= -60_000 ? Math.min(interval, 10_000) : interval;
}

export function publicData(data, showRealNames, includeUnofficialInRanking = false) {
  const { notice, revealReady, submissionAccess, ...board } = data;
  const names = new Map();
  const rows = board.rows.map(({ id, rank, combinedRank, name, realName, organization, unofficial, solved, penaltyMinutes, cells }) => {
    const displayName = showRealNames ? nameOnly(realName) ?? fallbackName(name, id) : name;
    names.set(id, displayName);
    return { id, rank: includeUnofficialInRanking ? combinedRank ?? rank : rank, officialLeader: rank === 1,
      name: displayName, organization: showRealNames ? '' : organization, unofficial, solved, penaltyMinutes, cells };
  });
  const { mode } = board.queue;
  const entries = board.queue.entries.map(({ id, teamId, team, problem, status, verdict, minute, count }) => {
    const item = { teamId, team: names.get(teamId) ?? (showRealNames ? missingName : team), problem, status };
    return mode === 'summary' ? { ...item, count } : { ...item, id, verdict, minute };
  });
  return { ...board, rows, queue: { mode, entries } };
}

export function createControl(onChange, makeSource = createSource) {
  let sequence = 0;
  let candidate = null;
  let live = null;

  function connect(config, autoStart = false) {
    const source = makeSource(config);
    if (candidate && candidate !== live) candidate.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const connection = { id: ++sequence, kind: config.kind, value: config.value, updatedAt: null,
      health: 'connecting', error: null, data: null, preview: null, showRealNames: false,
      includeUnofficialInRanking: config.includeUnofficialInRanking === true, controller, source };
    candidate = connection;
    onChange();

    function fail(error) {
      if (signal.aborted) return;
      clearTimeout(deadline);
      const message = error instanceof Error ? error.message : String(error);
      if (message === connection.error && error?.submissionAccess?.message === connection.submissionAccess?.message) return;
      connection.submissionAccess = error?.submissionAccess;
      connection.health = 'stale';
      connection.error = message;
      onChange();
    }

    const deadline = setTimeout(() => fail(new Error('等待比赛数据超时，请检查数据源，后台会继续重试')), 25_000);
    deadline.unref();
    signal.addEventListener('abort', () => clearTimeout(deadline), { once: true });

    function receive(data) {
      if (signal.aborted) return;
      clearTimeout(deadline);
      connection.data = data;
      connection.submissionAccess = data.submissionAccess;
      connection.preview = null;
      connection.health = 'ready';
      connection.error = null;
      connection.updatedAt = Date.now();
      if (autoStart && candidate === connection && !live) live = connection;
      onChange();
    }

    async function run() {
      if (source.stream) {
        await source.stream(receive, fail, signal);
        return;
      }
      let wait = config.interval;
      while (!signal.aborted) {
        try {
          const data = await source.load(signal);
          if (signal.aborted) return;
          if (data.waitingForStart) {
            clearTimeout(deadline);
            connection.submissionAccess = data.submissionAccess;
            connection.preview = data.contest;
            connection.health = 'waiting';
            connection.error = null;
            wait = openingPollDelay(data.contest.startedAt, config.interval);
            onChange();
          } else {
            receive(data);
            wait = config.interval;
          }
        } catch (error) {
          fail(error);
          wait = Math.max(config.interval, Math.min(wait * 2, 120_000));
        }
        await delay(wait, undefined, { signal });
      }
    }

    void run().catch(fail);
    return connection.id;
  }

  function start(id) {
    if (candidate?.id === id && candidate.health === 'waiting') {
      throw new Error('比赛尚未开始，榜单开放后会自动同步');
    }
    if (!candidate || candidate.id !== id || candidate.health !== 'ready') {
      throw new Error('请先连接比赛并等待数据同步成功');
    }
    if (live && live !== candidate) live.controller.abort();
    live = candidate;
    onChange();
  }

  function displayTarget(id, enabled) {
    const target = candidate?.id === id ? candidate : live?.id === id ? live : null;
    if (!target || !target.data || typeof enabled !== 'boolean') throw new Error('请先连接比赛并选择显示方式');
    return target;
  }

  function setNames(id, enabled) {
    displayTarget(id, enabled).showRealNames = enabled;
    onChange();
  }

  function setRanking(id, enabled) {
    displayTarget(id, enabled).includeUnofficialInRanking = enabled;
    onChange();
  }

  function close() {
    candidate?.controller.abort();
    live?.controller.abort();
  }

  return {
    connect, start, setNames, setRanking, close,
    handoff(id) {
      const connection = candidate?.id === id ? candidate : live?.id === id ? live : null;
      const complete = connection?.source.complete?.();
      if (!complete || connection.health !== 'ready') throw new Error('请等待本机 Event Feed 完赛且全部判题完成。');
      return complete;
    },
    snapshot: () => ({ candidate: describe(candidate), live: describe(live) }),
    onAir: () => live ? { health: live.health === 'waiting' ? 'stale' : live.health, updatedAt: live.updatedAt,
      data: publicData(live.data, live.showRealNames, live.includeUnofficialInRanking) }
      : { health: 'connecting', updatedAt: null, data: null },
  };
}
