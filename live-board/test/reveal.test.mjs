import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { createSource } from '../sources.mjs';
import { records, runEngine } from '../engine.mjs';
import { createReveal, defaultPlayback, loadResolution, logoSample, playbackSettings, revealSample } from '../reveal.mjs';

const initial = {
  contest: { id: 'a', title: '演练', scoreBased: true },
  problems: [{ id: 'A', label: 'A' }],
  rows: [{ id: 'one', rank: 1, score: 10 }, { id: 'two', rank: 2, score: 0 }],
};
const frames = [
  { type: 'focus', teamId: 'two' },
  { type: 'problem', teamId: 'two', problemId: 'A' },
  { type: 'reveal', teamId: 'two', problemId: 'A', order: ['two', 'one'],
    rows: [{ id: 'two', rank: 1, score: 20 }, { id: 'one', rank: 2 }] },
  { type: 'finish', rows: [] },
];

test('揭榜只公开已播放的步骤，回退能恢复封榜数据', async () => {
  const updates = new EventEmitter();
  const reveal = createReveal(() => updates.emit('update'), async () => ({ initial, frames }));
  try {
    reveal.prepare('sample');
    await once(updates, 'update');
    const frozen = reveal.snapshot();
    assert.equal(frozen.status, 'ready');
    assert.deepEqual(frozen.data.rows, initial.rows);
    assert.equal(Object.hasOwn(frozen, 'frames'), false);

    reveal.command('next');
    assert.equal(reveal.snapshot().focus.teamId, 'two');
    reveal.command('next');
    assert.equal(reveal.snapshot().focus.problemId, 'A');
    assert.equal(reveal.snapshot().revision, frozen.revision);
    assert.deepEqual(reveal.snapshot().data.rows, initial.rows);
    reveal.command('next');
    assert.deepEqual(reveal.snapshot().data.rows.map(row => [row.id, row.rank, row.score]), [['two', 1, 20], ['one', 2, 10]]);

    reveal.command('previous');
    assert.deepEqual(reveal.snapshot().data.rows, initial.rows);
    reveal.command('next');
    reveal.command('next');
    assert.equal(reveal.snapshot().status, 'complete');
    reveal.command('reset');
    assert.equal(reveal.snapshot().position, 0);
    assert.deepEqual(reveal.snapshot().data.rows, initial.rows);
  } finally {
    reveal.close();
  }
});

test('切换揭榜数据会取消旧任务，播放设置独立保留', async () => {
  const loads = new Map();
  const updates = new EventEmitter();
  const reveal = createReveal(() => updates.emit('update'), (file, signal) =>
    new Promise(resolve => loads.set(file, { resolve, signal })));
  try {
    reveal.prepare('early');
    reveal.configure({ speed: 2, holdMs: 250 });
    reveal.prepare('late');
    assert.equal(loads.get('early').signal.aborted, true);
    loads.get('early').resolve({ initial: { ...initial, contest: { title: '旧数据' } }, frames });
    loads.get('late').resolve({ initial, frames });
    await once(updates, 'update');
    assert.equal(reveal.snapshot().data.contest.title, '演练');
    assert.deepEqual(reveal.summary().settings, { speed: 2, holdMs: 250 });
    assert.deepEqual(playbackSettings({ holdMs: 0 }), { ...defaultPlayback, holdMs: 0 });
    assert.throws(() => reveal.configure({ speed: 0 }), /速度/);
    assert.throws(() => reveal.configure({ holdMs: 20_001 }), /停留/);
    assert.deepEqual(reveal.summary().settings, { speed: 2, holdMs: 250 });
  } finally {
    reveal.close();
  }
});

test('Java Resolver 用原榜单生成网页步骤', { skip: !process.env.ICPC_TEST_RESOLVER_HOME }, async () => {
  const plan = await loadResolution(revealSample, process.env.ICPC_TEST_RESOLVER_HOME);
  assert.equal(plan.initial.contest.title, '中文滚榜演练赛');
  assert.equal(plan.initial.rows.length, 4);
  assert.equal(plan.initial.rows.at(-1).id, plan.frames[0].teamId);
  assert.ok(plan.initial.rows.flatMap(row => row.cells).some(cell => cell.status === 'pending'));
  assert.ok(plan.frames.some(frame => frame.type === 'reveal' && frame.order));
  assert.equal(plan.frames.at(-1).type, 'finish');
});

test('颁奖名单和照片随当前播放步骤公开，回退后移除照片访问', async () => {
  const updates = new EventEmitter();
  const plan = { initial, frames: [...frames.slice(0, 3), { type: 'award', title: '获奖名单', photos: true, teamIds: ['two'] },
    { type: 'board' }, frames.at(-1)], photos: new Map([['two', '/media/reveal/photo']]),
    assets: new Map([['photo', { teamId: 'two' }]]) };
  const reveal = createReveal(() => updates.emit('update'), async () => plan);
  try {
    reveal.prepare('sample', { mode: 'ceremony' });
    await once(updates, 'update');
    assert.equal(reveal.asset('photo'), null);
    assert.equal(reveal.snapshot().award, null);
    for (let i = 0; i < 4; i++) reveal.command('next');
    assert.equal(reveal.snapshot().award.teams[0].photo, '/media/reveal/photo');
    assert.ok(reveal.asset('photo'));
    reveal.command('next');
    assert.equal(reveal.asset('photo'), null);
    reveal.command('previous');
    assert.ok(reveal.asset('photo'));
    reveal.command('reset');
    assert.equal(reveal.asset('photo'), null);
    reveal.configure({ bands: 'both', style: 'classic', font: 'serif' });
    assert.deepEqual(reveal.snapshot().projection, { bands: 'both', style: 'classic', font: 'serif' });
  } finally {
    reveal.close();
  }
});

test('在颁奖页切到只滚榜会保留成绩并跳过颁奖步骤', async () => {
  const updates = new EventEmitter();
  const ceremony = { initial, frames: [...frames.slice(0, 3), { type: 'award', title: '金牌', teamIds: ['two'] },
    { type: 'board' }, frames.at(-1)] };
  const reveal = createReveal(() => updates.emit('update'), async () => ceremony);
  try {
    reveal.prepare('sample', { mode: 'ceremony' });
    await once(updates, 'update');
    for (let i = 0; i < 4; i++) reveal.command('next');
    assert.equal(reveal.snapshot().award.title, '金牌');
    const standings = reveal.snapshot().data.rows;

    reveal.configure({ mode: 'scoreboard' });
    const current = reveal.snapshot();
    assert.equal(current.mode, 'scoreboard');
    assert.equal(current.award, null);
    assert.equal(current.status, 'paused');
    assert.equal(current.position, 3);
    assert.equal(current.total, 4);
    assert.deepEqual(current.data.rows, standings);
    reveal.command('next');
    assert.equal(reveal.snapshot().status, 'complete');
    reveal.command('previous');
    assert.equal(reveal.snapshot().award, null);
    assert.deepEqual(reveal.snapshot().data.rows, standings);

    reveal.configure({ mode: 'ceremony' });
    reveal.command('next');
    assert.equal(reveal.snapshot().award.title, '金牌');
  } finally {
    reveal.close();
  }
});

test('只滚榜载入后切换颁奖会沿用原比赛参数和当前步骤', async () => {
  const updates = new EventEmitter();
  const changes = { awards: [] };
  const loads = [];
  const reveal = createReveal(() => updates.emit('update'), async (file, signal, options) => {
    loads.push({ file, options });
    if (options.mode === 'scoreboard') return { initial, frames };
    return { initial, frames: [...frames.slice(0, 3), { type: 'award', title: '金牌', teamIds: ['two'] }, frames.at(-1)] };
  });
  try {
    reveal.prepare('sample', { changes });
    await once(updates, 'update');
    for (let i = 0; i < 3; i++) reveal.command('next');
    await reveal.configure({ mode: 'ceremony', speed: 2 });
    assert.deepEqual(loads.at(-1), { file: 'sample', options: { mode: 'ceremony', changes } });
    assert.equal(reveal.snapshot().position, 3);
    assert.equal(reveal.snapshot().settings.speed, 2);
    assert.equal(reveal.snapshot().data.rows[0].score, 20);
    reveal.command('next');
    assert.equal(reveal.snapshot().award.title, '金牌');
  } finally {
    reveal.close();
  }
});

test('本机直播完赛快照可交接，读取到半写数据时不替换已验证文件', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'resolver-handoff-test-'));
  try {
    const file = join(folder, 'event-feed.ndjson');
    const full = await readFile(revealSample, 'utf8');
    const source = createSource({ feedFile: folder });
    await writeFile(file, full.replaceAll('"finalized":', '"finalized_incomplete":'));
    await source.load();
    assert.equal(source.complete(), undefined);
    await writeFile(file, full);
    await source.load();
    assert.deepEqual(source.complete(), { bytes: full, file });
    await writeFile(file, full + '\n{"type":"submissions"');
    await assert.rejects(source.load());
    assert.deepEqual(source.complete(), { bytes: full, file });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('原引擎颁奖、比赛包媒体和零席位奖项可往返', { skip: !process.env.ICPC_TEST_RESOLVER_HOME }, async () => {
  const engineHome = process.env.ICPC_TEST_RESOLVER_HOME;
  const folder = await mkdtemp(join(tmpdir(), 'resolver-package-test-'));
  try {
    const pack = join(folder, 'package');
    await cp(logoSample, pack, { recursive: true });
    const load = (file, options) => loadResolution(file, engineHome, undefined, options);
    const basic = await load(pack, {});
    const ceremony = await load(join(pack, 'event-feed.ndjson'), { mode: 'ceremony' });
    assert.deepEqual(basic.initial.medalCounts, [1, 1, 1]);
    assert.ok(ceremony.frames.some(frame => frame.type === 'award' && frame.title === '金牌'));
    assert.ok(!basic.frames.some(frame => frame.type === 'award'));
    assert.deepEqual(basic.frames.filter(frame => frame.type === 'reveal' || frame.type === 'finish'),
      ceremony.frames.filter(frame => frame.type === 'reveal' || frame.type === 'finish'));
    const logo = ceremony.initial.rows.find(team => team.id === 't1').logos;
    assert.match(ceremony.assets.get(logo.light.split('/').at(-1)).path, /logo\.light\.png$/);
    assert.match(ceremony.assets.get(logo.dark.split('/').at(-1)).path, /logo\.dark\.png$/);

    const changes = join(folder, 'changes.json');
    const args = [pack, 'awards', changes, 'package', join(pack, 'awards.json')];
    await writeFile(changes, JSON.stringify({ awards: [], rules: { gold: 1, silver: 1, bronze: 3 } }));
    await assert.rejects(runEngine('WebResolver', args, { engineHome }), /席位总数/);
    await writeFile(changes, JSON.stringify({ awards: [], rules: { gold: 0, silver: 1, bronze: 0, groups: { main: 1 } } }));
    const [result] = records(await runEngine('WebResolver', args, { engineHome }));
    assert.equal(result.official, 4);
    assert.deepEqual(result.awards.map(award => award.id), ['silver-medal', 'group-winner-main']);
    assert.deepEqual((await load(pack, {})).initial.medalCounts, [0, 1, 0]);
    await writeFile(join(pack, 'awards.json'), '[]');
    assert.deepEqual((await load(pack, {})).initial.medalCounts, [0, 0, 0]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('正式与打星榜可用原工具合并，打星不占奖牌名次', { skip: !process.env.ICPC_TEST_RESOLVER_HOME }, async () => {
  const engineHome = process.env.ICPC_TEST_RESOLVER_HOME;
  const folder = await mkdtemp(join(tmpdir(), 'resolver-merge-test-'));
  const combined = join(folder, 'combined.ndjson');
  try {
    await runEngine('DualBoardMerge', [resolve('samples/nowcoder-141369-formal.ndjson'),
      resolve('samples/nowcoder-141369-star.ndjson'), combined], { engineHome });
    const plan = await loadResolution(combined, engineHome, undefined, { mode: 'ceremony' });
    assert.equal(plan.initial.rows.length, 170);
    assert.equal(plan.initial.rows.filter(team => team.unofficial).length, 88);
    const stars = new Set(plan.initial.rows.filter(team => team.unofficial).map(team => team.id));
    assert.ok(plan.initial.rows.filter(row => row.unofficial).every(row => row.officialPosition === -1 && row.rank === null));
    const awardTeams = plan.frames.filter(frame => frame.type === 'award').flatMap(frame => frame.teamIds);
    assert.ok(awardTeams.length > 0);
    assert.ok(awardTeams.every(id => !stars.has(id)));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('牛客头像复用 TSV 映射并保留已有比赛包照片', { skip: !process.env.ICPC_TEST_RESOLVER_HOME }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'resolver-avatar-test-'));
  try {
    const pack = join(folder, 'package');
    await cp(logoSample, pack, { recursive: true });
    const team = join(pack, 'teams', 't3');
    await mkdir(team, { recursive: true });
    const photo = join(team, 'photo.png');
    const data = await readFile(join(logoSample, 'organizations', 'o3', 'logo.png'));
    await writeFile(photo, data);
    const mapping = join(folder, 'mapping.tsv');
    await writeFile(mapping, 'team_id\tnowcoder_uid\nt3\t123456789\n');
    const output = await runEngine('NowcoderAvatars', [pack, pack, mapping], { engineHome: process.env.ICPC_TEST_RESOLVER_HOME });
    assert.match(output, /已保存 0 张头像，跳过 4 支队伍，未获取 0 张/);
    assert.deepEqual(await readFile(photo), data);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
