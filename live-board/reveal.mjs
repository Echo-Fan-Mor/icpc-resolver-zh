import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { records, runEngine } from './engine.mjs';
import { addMedia } from './media.mjs';

export const revealSample = fileURLToPath(new URL('../samples/event-feed.ndjson', import.meta.url));
export const logoSample = fileURLToPath(new URL('../samples/logo-demo', import.meta.url));
export const defaultPlayback = Object.freeze({ speed: 1, holdMs: 750 });
export const defaultProjection = Object.freeze({ style: 'board', bands: 'off', font: 'system' });

export function revealMode(value) {
  if (value === 'scoreboard' || value === 'ceremony') return value;
  throw new Error('请选择只滚榜或完整颁奖。');
}

function isScoreboardFrame(frame) {
  return frame.type !== 'award' && frame.type !== 'board';
}

function scoreboardData(initial) {
  const rows = initial.rows.map(({ logos, ...row }) => row);
  return { ...initial, rows };
}

export function playbackSettings(values = {}, defaults = defaultPlayback) {
  const speed = values.speed ?? defaults.speed;
  const holdMs = values.holdMs ?? defaults.holdMs;
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new Error('滚动速度须为 0.25–4 倍。');
  if (!Number.isInteger(holdMs) || holdMs < 0 || holdMs > 20_000) throw new Error('停留时间须为 0–20 秒。');
  return { speed, holdMs };
}

export function projectionSettings(values = {}, defaults = defaultProjection) {
  const style = values.style ?? defaults.style;
  const bands = values.bands ?? defaults.bands;
  const font = values.font ?? defaults.font;
  if (!['board', 'board-dark', 'classic'].includes(style) || !['off', 'medals', 'solved', 'both'].includes(bands) ||
    !['system', 'sans', 'serif', 'mono'].includes(font)) {
    throw new Error('请选择支持的投屏风格、底纹及字体。');
  }
  return { style, bands, font };
}

export async function loadResolution(file, engineHome, signal, { mode = 'scoreboard', overrides, logPath, mediaFile = file } = {}) {
  const args = [resolve(file), mode];
  if (overrides) args.push(overrides);
  const output = await runEngine('WebResolver', args, { engineHome, signal, logPath });
  const [initial, ...frames] = records(output);
  if (initial?.type !== 'initial' || frames.at(-1)?.type !== 'finish') throw new Error('Resolver 未生成完整的揭榜序列。');
  return { initial, frames, ...await addMedia(resolve(mediaFile), initial, mode === 'ceremony') };
}

export function createReveal(onChange, load, defaults = defaultPlayback, display = defaultProjection) {
  let timer;
  let loading;
  let source;
  let plan;
  let frames = [];
  let planMode;
  let data = null;
  let rows;
  let order;
  let position = 0;
  let revision = 0;
  let focus = null;
  let award = null;
  let mode = 'scoreboard';
  let status = 'idle';
  let error = null;
  let settings = { ...defaults };
  let projection = { ...display };

  function resetBoard() {
    rows = new Map(plan.initial.rows.map(row => [row.id, row]));
    order = [...rows.keys()];
    data = { contest: plan.initial.contest, problems: plan.initial.problems, rows: plan.initial.rows };
    if (plan.initial.medalCounts) data.medalCounts = plan.initial.medalCounts;
    position = 0;
    focus = null;
    award = null;
  }

  function apply(frame) {
    if (frame.type === 'award') {
      award = { title: frame.title, photos: frame.photos, teams: frame.teamIds.map(id => {
        const team = rows.get(id);
        return team && { id, name: team.name, organization: team.organization, logos: team.logos,
          photo: frame.photos ? plan.photos?.get(id) : undefined };
      }).filter(Boolean) };
    }
    if (frame.type === 'board' || frame.type === 'finish') award = null;
    focus = frame.teamId ? { teamId: frame.teamId, problemId: frame.problemId ?? null, type: frame.type } : null;
    if (!frame.order && !frame.rows?.length) return;
    for (const row of frame.rows ?? []) rows.set(row.id, { ...rows.get(row.id), ...row });
    if (frame.order) order = frame.order;
    data = { ...data, rows: order.map(id => rows.get(id)) };
  }

  function seek(next) {
    const before = data;
    if (next < position || next === 0) resetBoard();
    while (position < next) apply(frames[position++]);
    if (data !== before) revision++;
  }

  function duration() {
    const movement = 620 / settings.speed;
    if (award) return 3000 + settings.holdMs;
    return settings.holdMs + (focus?.type === 'problem' ? Math.max(140, movement / 2) : movement);
  }

  function schedule(wait) {
    clearTimeout(timer);
    if (status !== 'playing') return;
    timer = setTimeout(() => {
      seek(position + 1);
      if (position >= frames.length) status = 'complete';
      onChange();
      schedule(duration());
    }, wait);
    timer.unref();
  }

  function prepare(file, options = {}) {
    mode = revealMode(options.mode ?? mode);
    source = { file, options };
    clearTimeout(timer);
    loading?.abort();
    const controller = new AbortController();
    loading = controller;
    plan = null;
    frames = [];
    data = null;
    focus = null;
    award = null;
    position = 0;
    revision++;
    status = 'loading';
    error = null;
    onChange();
    void load(file, controller.signal, { ...options, mode }).then(result => {
      if (controller.signal.aborted) return;
      plan = result;
      frames = plan.frames;
      planMode = mode;
      resetBoard();
      revision++;
      status = 'ready';
      onChange();
    }, failure => {
      if (controller.signal.aborted) return;
      status = 'error';
      error = failure.message;
      onChange();
    });
  }

  function command(action) {
    if (!plan) throw new Error('请先准备一场比赛的揭榜。');
    if (action === 'play' && status === 'playing') return;
    if (!['play', 'pause', 'next', 'previous', 'reset'].includes(action)) throw new Error('未知的揭榜操作。');
    clearTimeout(timer);
    switch (action) {
      case 'play':
        if (position >= frames.length) seek(0);
        status = 'playing';
        break;
      case 'pause':
        if (status === 'playing') status = 'paused';
        break;
      case 'next':
        seek(Math.min(position + 1, frames.length));
        status = position >= frames.length ? 'complete' : 'paused';
        break;
      case 'previous':
        seek(Math.max(0, position - 1));
        status = 'paused';
        break;
      case 'reset':
        seek(0);
        status = 'ready';
        break;
    }
    onChange();
    schedule(0);
  }

  function switchMode(nextMode) {
    let played = frames.slice(0, position).filter(isScoreboardFrame).length;
    frames = nextMode === 'ceremony' ? plan.frames : plan.frames.filter(isScoreboardFrame);
    let next = 0;
    while (played > 0 && next < frames.length) {
      if (isScoreboardFrame(frames[next++])) played--;
    }
    resetBoard();
    seek(next);
    revision++;
    mode = nextMode;
  }

  function configure(values) {
    const nextSettings = playbackSettings(values, settings);
    const nextProjection = projectionSettings(values, projection);
    const nextMode = revealMode(values.mode ?? mode);
    function publish() {
      settings = nextSettings;
      projection = nextProjection;
      onChange();
      schedule(duration());
    }

    if (values.mode != null && plan) loading?.abort();
    if (nextMode === mode) return publish();
    if (!plan) {
      settings = nextSettings;
      projection = nextProjection;
      if (source) prepare(source.file, { ...source.options, mode: nextMode });
      else {
        mode = nextMode;
        onChange();
      }
      return;
    }
    if (nextMode === 'scoreboard' || planMode === 'ceremony') {
      switchMode(nextMode);
      return publish();
    }

    const controller = new AbortController();
    loading = controller;
    return load(source.file, controller.signal, { ...source.options, mode: nextMode }).then(result => {
      if (controller.signal.aborted) throw new Error('播放模式切换已取消。');
      if (JSON.stringify(scoreboardData(result.initial)) !== JSON.stringify(scoreboardData(plan.initial))
        || JSON.stringify(result.frames.filter(isScoreboardFrame)) !== JSON.stringify(plan.frames)) {
        throw new Error('比赛数据已变更，请重新准备揭榜后再切换到完整颁奖。');
      }
      plan = result;
      planMode = nextMode;
      switchMode(nextMode);
      publish();
    });
  }

  function summary() {
    return { status, error, settings, projection, mode, focus, position, total: frames.length, contest: data?.contest ?? null };
  }

  return {
    prepare, command, configure, summary, snapshot: () => ({ ...summary(), revision, data, award }),
    asset(id) {
      const asset = plan?.assets?.get(id);
      if (asset && (asset.teamId === null || award?.teams.some(team => team.id === asset.teamId && team.photo))) return asset;
      return null;
    },
    close() { clearTimeout(timer); loading?.abort(); },
  };
}
