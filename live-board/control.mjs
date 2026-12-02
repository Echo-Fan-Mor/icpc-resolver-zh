import { setTimeout as delay } from 'node:timers/promises';
import { createSource } from './sources.mjs';

function describe(connection) {
  if (!connection) return null;
  const { id, kind, value, health, error, updatedAt, data, showRealNames } = connection;
  return {
    id, kind, value, health, error, updatedAt, showRealNames,
    contest: data?.contest ?? null, totals: data?.totals ?? null, notice: data?.notice ?? null,
    teamCount: data?.rows.length ?? 0, problemCount: data?.problems.length ?? 0,
    realNameCount: data?.rows.filter(row => row.realName).length ?? 0,
  };
}

export function publicData(data, showRealNames) {
  const { notice, ...board } = data;
  const names = new Map();
  const rows = board.rows.map(({ realName, ...row }) => {
    if (showRealNames && realName) row.name = realName;
    names.set(row.id, row.name);
    return row;
  });
  const entries = board.queue.entries.map(entry => ({ ...entry, team: names.get(entry.teamId) ?? entry.team }));
  return { ...board, rows, queue: { ...board.queue, entries } };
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
      health: 'connecting', error: null, data: null, showRealNames: false, controller };
    candidate = connection;
    onChange();

    function fail(error) {
      if (signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      if (message === connection.error) return;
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
          receive(await source.load(signal));
          wait = config.interval;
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
    if (!candidate || candidate.id !== id || candidate.health !== 'ready') {
      throw new Error('请先连接比赛并等待数据同步成功');
    }
    if (live && live !== candidate) live.controller.abort();
    live = candidate;
    onChange();
  }

  function setNames(id, enabled) {
    const target = candidate?.id === id ? candidate : live?.id === id ? live : null;
    if (!target || !target.data || typeof enabled !== 'boolean') throw new Error('请先连接比赛并选择显示方式');
    target.showRealNames = enabled;
    onChange();
  }

  function close() {
    candidate?.controller.abort();
    live?.controller.abort();
  }

  return {
    connect, start, setNames, close,
    snapshot: () => ({ candidate: describe(candidate), live: describe(live) }),
    onAir: () => live ? { health: live.health, updatedAt: live.updatedAt, data: publicData(live.data, live.showRealNames) }
      : { health: 'connecting', updatedAt: null, data: null },
  };
}
