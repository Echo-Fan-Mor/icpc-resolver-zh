import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDemo } from '../demo.mjs';
import { parseFeed } from '../feed.mjs';
import { createNowcoderSource, extractContestTitle, fetchNowcoder } from '../nowcoder.mjs';
import { createControl, publicData } from '../control.mjs';
import { createSource } from '../sources.mjs';

const sample = new URL('../../samples/event-feed.ndjson', import.meta.url);
const freezeAt = Date.parse('2026-06-06T13:00:00+08:00');

test('公开封榜快照隐藏通过和未通过判决，解冻后同步重排三个面板', async () => {
  const feed = parseFeed(await readFile(sample, 'utf8'));
  const frozen = feed.snapshot(freezeAt);
  assert.equal(frozen.contest.phase, 'frozen');
  assert.deepEqual(frozen.totals, { solves: 4, attempts: 13, pending: 7 });
  assert.equal(frozen.queue.entries.find(row => row.id === 's12').status, 'frozen');
  assert.equal(frozen.queue.entries.find(row => row.id === 's12').verdict, null);
  assert.equal(frozen.rows.find(row => row.id === 't2').cells.find(cell => cell.problemId === 'C').status, 'pending');
  const ended = '2026-06-06T14:00:00+08:00';
  feed.apply({ type: 'state', data: { ...feed.state, thawed: ended } });
  const revealed = feed.snapshot(Date.parse(ended));
  assert.equal(revealed.contest.phase, 'ended');
  assert.equal(revealed.queue.entries.find(row => row.id === 's12').status, 'accepted');
  assert.equal(revealed.totals.pending, 0);
  assert.equal(revealed.totals.solves, revealed.problems.reduce((total, p) => total + p.solved, 0));
  assert.notDeepEqual(revealed.rows.map(row => row.id), frozen.rows.map(row => row.id));
});

test('重判待定时立即撤销旧判决，删除后重新计算；重复事件按 ID 覆盖', async () => {
  const feed = parseFeed(await readFile(sample, 'utf8'));
  const now = Date.parse('2026-06-06T13:40:00+08:00');
  const original = feed.snapshot(now);
  const event = { type: 'judgements', data: { id: 'rejudge', submission_id: 's1', start_contest_time: '0:25:00' } };
  feed.apply(event);
  feed.apply(event);
  assert.equal(feed.snapshot(now).totals.solves, original.totals.solves - 1);
  assert.equal(feed.snapshot(now).queue.entries.find(row => row.id === 's1').status, 'pending');
  feed.apply({ type: 'judgements', id: 'rejudge', data: null });
  assert.deepEqual(feed.snapshot(now), original);
});

test('演练从真实提交待判到通过，并推高队伍名次', () => {
  const now = Date.now();
  const demo = createDemo(now);
  const before = demo(now);
  const after = demo(now + 5_000);
  assert.equal(before.queue.entries[0].status, 'pending');
  assert.equal(after.queue.entries[0].status, 'accepted');
  assert.equal(after.queue.entries[0].id, before.queue.entries[0].id);
  assert.equal(after.totals.solves, before.totals.solves + 1);
  assert.ok(after.rows.find(row => row.id === '2').rank < before.rows.find(row => row.id === '2').rank);
});

test('本地文件临时半写入后仍能恢复，已读快照不被污染', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'icpc-feed-'));
  try {
    const target = join(folder, 'contest.ndjson');
    const content = await readFile(sample, 'utf8');
    const source = createSource({ feedFile: target });
    await writeFile(target, content);
    const before = await source.load();
    await writeFile(target, `${content}{`);
    await assert.rejects(source.load(), SyntaxError);
    await writeFile(target, `${content}${JSON.stringify({ type: 'submissions', id: 's13', data: null })}\n`);
    const after = await source.load();
    assert.equal(after.totals.attempts, before.totals.attempts - 1);
    assert.equal(before.totals.attempts, 13);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

function nowcoderPage(page, uid = page) {
  return {
    basicInfo: { contestId: 42, rankType: 'ICPC', pageCount: 2, rankCount: 2, pageSize: 1, pageCurrent: page,
      onlyContestRankApplied: true, contestBeginTime: 1000, contestEndTime: 301_000, rankScope: 'ALL' },
    isContestFinished: false, problemData: [{ problemId: 101, name: 'A' }],
    rankData: [{ uid, userName: `队伍 ${uid}`, ranking: 3, participationType: page === 2 ? 'STAR' : 'OFFICIAL',
      acceptedCount: Number(page === 1), penaltyTime: 123_000,
      scoreList: [{ problemId: 101, accepted: page === 1, acceptedTime: 124_000,
        failedCount: page - 1, waitingJudgeCount: page - 1, firstBlood: page === 1 }] }],
  };
}

test('牛客保持源排名、罚时和打星，逐题待判汇总不包含伪造的记录 ID 或时间', async () => {
  const requested = [];
  const data = await fetchNowcoder('42', '测试赛', async (id, page) => {
    requested.push([id, page]);
    return nowcoderPage(page);
  }, 201_000);
  assert.deepEqual(requested, [['42', 1], ['42', 2]]);
  assert.equal(data.rows[0].rank, 3);
  assert.equal(data.rows[0].penaltyMinutes, 2);
  assert.equal(data.rows[0].cells[0].status, 'first');
  assert.equal(data.rows[1].rank, null);
  assert.deepEqual(data.totals, { solves: 1, attempts: 3, pending: 1 });
  assert.deepEqual(data.queue, { mode: 'summary', entries: [{ teamId: '2', team: '队伍 2', problem: 'A', status: 'pending', count: 1 }] });
});

test('牛客分页不一致时整轮失败', async () => {
  await assert.rejects(fetchNowcoder('42', '', async (_id, page) => nowcoderPage(page, 1)), /重复/);
  await assert.rejects(fetchNowcoder('42', '', async (_id, page) => {
    const data = nowcoderPage(page);
    if (page === 2) data.basicInfo.onlyContestRankApplied = false;
    return data;
  }), /元数据/);
});

test('牛客未开放赛后补题时可显示赛中榜，包含赛后榜的响应仍被拒绝', async () => {
  const page = nowcoderPage(1);
  Object.assign(page.basicInfo, {
    pageCount: 0, rankCount: 0, onlyContestRank: true, onlyContestRankApplied: false,
    postContestRankEnabled: false, postContestAppendEnabled: false, postContestRankReason: 'NOT_ENDED',
  });
  page.rankData = [];
  const data = await fetchNowcoder('42', '', async () => page, 500);
  assert.equal(data.contest.phase, 'scheduled');
  assert.equal(data.contest.startedAt, 1000);
  assert.equal(data.problems.length, 1);
  assert.deepEqual(data.rows, []);
  assert.deepEqual(data.totals, { solves: 0, attempts: 0, pending: 0 });
  assert.equal((await fetchNowcoder('42', '', async () => page, 1500)).contest.phase, 'running');
  Object.assign(page.basicInfo, { pageCount: 1, rankCount: 1 });
  page.rankData = nowcoderPage(1).rankData;
  const standings = await fetchNowcoder('42', '', async () => page, 1500);
  assert.equal(standings.rows.length, 1);
  assert.equal(standings.totals.solves, 1);
  page.basicInfo.postContestAppendEnabled = true;
  await assert.rejects(fetchNowcoder('42', '', async () => page), /元数据/);
  page.basicInfo.postContestAppendEnabled = false;
  page.isContestFinished = true;
  await assert.rejects(fetchNowcoder('42', '', async () => page), /元数据/);
});

test('牛客标题取比赛页面中的赛事名称，校对比赛 ID 后再同步', async () => {
  const html = '<title>牛客竞赛通用标题</title><script>\nwindow.pageInfo = {"contestId":42,"settings":{"name":"其他字段"},"name":"现场测试 {甲组}"};\nwindow.gioInfo={};\n</script>';
  assert.equal(extractContestTitle(html, '42'), '现场测试 {甲组}');
  assert.throws(() => extractContestTitle(html, '99'), /没有可核对的标题/);

  let upstreamTitle = '发布标题';
  let newProblem = false;
  const loader = createNowcoderSource({ nowcoder: '42', title: '备用标题' }, async () => {
    if (!upstreamTitle) throw new Error('HTTP 503');
    return upstreamTitle;
  }, async (_id, number) => {
    const page = nowcoderPage(number);
    if (newProblem) {
      page.problemData = [{ problemId: 202, index: 'C', name: 'C', title: '新题' }];
      page.rankData[0].scoreList[0].problemId = 202;
    }
    return page;
  });
  const first = await loader.load();
  assert.equal(first.contest.title, '发布标题');
  assert.equal(first.problems[0].label, 'A');
  upstreamTitle = '更新后的标题';
  newProblem = true;
  const changed = await loader.load();
  assert.equal(changed.contest.title, '更新后的标题');
  assert.deepEqual(changed.problems.map(({ id, label, name }) => [id, label, name]), [['202', 'C', '新题']]);
  assert.equal(changed.rows[0].cells[0].problemId, '202');
  assert.equal(changed.queue.entries[0].problem, 'C');
  upstreamTitle = '';
  assert.match((await loader.load()).notice, /上次同步的标题/);
  assert.equal((await loader.load()).contest.title, '更新后的标题');
});

test('实名只在明确开启后出现在投屏名字中，空白实名回退到队伍名', async () => {
  const data = await fetchNowcoder('42', '', async (_id, page) => {
    const raw = nowcoderPage(page);
    if (page === 1) raw.rankData[0].realName = '  测试名称甲  ';
    else raw.rankData[0].customInfo = { realName: '   ' };
    return raw;
  });
  assert.deepEqual(data.rows.map(row => row.realName), ['测试名称甲', null]);
  data.queue.entries.push({ teamId: '1', team: '队伍 1', problem: 'A', status: 'pending', count: 1 });
  const defaults = publicData(data, false);
  assert.ok(!JSON.stringify(defaults).includes('测试名称甲'));
  assert.ok(!JSON.stringify(defaults).includes('realName'));
  const enabled = publicData(data, true);
  assert.deepEqual(enabled.rows.map(row => row.name), ['测试名称甲', '队伍 2']);
  assert.deepEqual(enabled.queue.entries.map(row => row.team), ['队伍 2', '测试名称甲']);
  assert.ok(!JSON.stringify(enabled).includes('realName'));
  assert.deepEqual(publicData(data, false), defaults);
});

test('导播预连接与在播分开，连接失败和迟到数据不会替换现有投屏', () => {
  const sessions = new Map();
  const controller = createControl(() => {}, ({ value }) => ({
    stream: (publish, fail, signal) => sessions.set(value, { publish, fail, signal }),
  }));
  const data = title => ({ contest: { id: title, title }, problems: [],
    totals: { solves: 0 }, rows: [{ id: '1', name: '队伍 1', realName: '测试实名' }], queue: { entries: [] } });
  try {
    const first = controller.connect({ kind: 'nowcoder', value: 'first' }, true);
    sessions.get('first').publish(data('当前比赛'));
    assert.equal(controller.onAir().data.contest.title, '当前比赛');
    controller.setNames(first, true);
    assert.equal(controller.onAir().data.rows[0].name, '测试实名');
    const failed = controller.connect({ kind: 'nowcoder', value: 'failed' });
    sessions.get('failed').fail(new Error('HTTP 503'));
    assert.equal(controller.snapshot().candidate.error, 'HTTP 503');
    assert.throws(() => controller.start(failed), /先连接/);
    const next = controller.connect({ kind: 'nowcoder', value: 'next' });
    assert.ok(sessions.get('failed').signal.aborted);
    sessions.get('failed').publish(data('迟到的连接'));
    sessions.get('next').publish(data('下场比赛'));
    assert.equal(controller.snapshot().candidate.contest.title, '下场比赛');
    assert.equal(controller.onAir().data.contest.title, '当前比赛');
    controller.setNames(first, false);
    assert.equal(controller.onAir().data.rows[0].name, '队伍 1');
    controller.start(next);
    assert.ok(sessions.get('first').signal.aborted);
    assert.equal(controller.onAir().data.contest.title, '下场比赛');
    assert.equal(controller.onAir().data.rows[0].name, '队伍 1');
  } finally {
    controller.close();
  }
});
