import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDemo } from '../demo.mjs';
import { EventFeed, parseFeed } from '../feed.mjs';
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

test('Event Feed 按提交时间保留最新 30 条，判决与重判原位更新', () => {
  const feed = new EventFeed();
  const add = (type, data) => feed.apply({ type, data });
  add('contest', { id: 'queue-demo', name: '提交队列演练', duration: '1:00:00' });
  add('teams', { id: 'team' });
  add('problems', { id: 'A' });
  add('judgement-types', { id: 'AC', name: '通过', solved: true });
  add('judgement-types', { id: 'WA', name: '答案错误', penalty: true });
  const submit = number => add('submissions', { id: `s${number}`, team_id: 'team', problem_id: 'A',
    contest_time: `0:00:${String(number).padStart(2, '0')}` });
  const judge = (number, verdict) => add('judgements', { id: `j${number}`, submission_id: `s${number}`,
    judgement_type_id: verdict });
  for (let number = 30; number >= 1; number--) submit(number);
  const original = feed.snapshot().queue.entries;
  const ids = (latest, oldest) => Array.from({ length: latest - oldest + 1 }, (_, index) => `s${latest - index}`);
  assert.deepEqual(original.map(row => row.id), ids(30, 1));
  assert.equal(original.at(-1).status, 'pending');
  judge(1, 'WA');
  judge(29, 'AC');
  const judged = feed.snapshot().queue.entries;
  assert.deepEqual(judged.map(row => row.id), ids(30, 1));
  assert.equal(judged.at(-1).verdict, '答案错误');
  assert.equal(judged[1].verdict, '通过');
  submit(32);
  submit(31);
  judge(1, 'AC');
  judge(29, 'WA');
  const rolled = feed.snapshot();
  assert.deepEqual(rolled.queue.entries.map(row => row.id), ids(32, 3));
  assert.equal(rolled.queue.entries[3].verdict, '答案错误');
  assert.equal(rolled.totals.attempts, 32);
  assert.equal(rolled.totals.solves, 1);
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

test('牛客混排按正式队伍计名次，保留源罚时、打星和真实待判汇总', async () => {
  const requested = [];
  const data = await fetchNowcoder('42', '测试赛', async (id, page) => {
    requested.push([id, page]);
    return nowcoderPage(page);
  }, 201_000);
  assert.deepEqual(requested, [['42', 1], ['42', 2]]);
  assert.equal(data.rows[0].rank, 1);
  assert.equal(data.rows[0].penaltyMinutes, 2);
  assert.equal(data.rows[0].cells[0].status, 'first');
  assert.equal(data.rows[1].rank, null);
  assert.deepEqual(data.totals, { solves: 1, attempts: 3, pending: 1 });
  assert.deepEqual(data.queue, { mode: 'summary', entries: [{ teamId: '2', team: '队伍 2', problem: 'A', status: 'pending', count: 1 }] });
});

test('牛客公开提交按真实 ID 和时间更新，限制访问时保留待评测汇总', async () => {
  const page = number => nowcoderPage(number);
  const info = { name: '队列测试赛', startTime: 1000, endTime: 301_000, settingInfo: {} };
  const submissions = Array.from({ length: 30 }, (_, index) => ({ submissionId: index + 1, userId: 1,
    userName: '队伍 1', problemId: 101, submitTime: 1001 + index * 1000, statusMessage: '正在判题' }));
  let requests = 0;
  const source = createNowcoderSource({ nowcoder: '42' }, async () => info, async (_id, number) => page(number), async () => {
    requests++;
    return { basicInfo: { contestId: 42, pageCurrent: 1 }, data: submissions };
  });
  const saved = submissions.splice(0);
  for (const invalid of [[], [null, { problemId: 999 }]]) {
    submissions.splice(0, submissions.length, ...invalid);
    const empty = await source.load();
    assert.equal(empty.submissionAccess.state, 'unverified');
    assert.match(empty.submissionAccess.message, /榜单已有提交活动/);
    assert.equal(empty.queue.mode, 'summary');
    assert.equal(empty.queue.entries[0].count, 1);
  }
  submissions.splice(0, submissions.length, ...saved);
  const before = await source.load();
  assert.equal(before.submissionAccess.state, 'observed');
  assert.equal(before.queue.mode, 'submissions');
  assert.equal(before.queue.entries[0].id, '30');
  assert.equal(before.queue.entries.at(-1).status, 'pending');
  submissions[0].statusMessage = '编译错误';
  submissions[29].statusMessage = '答案正确';
  const judged = await source.load();
  assert.deepEqual(judged.queue.entries.map(row => row.id), before.queue.entries.map(row => row.id));
  assert.equal(judged.queue.entries.at(-1).verdict, '编译错误');
  assert.equal(judged.queue.entries[0].status, 'accepted');
  submissions.push({ ...submissions[0], submissionId: 31, submitTime: 100_000 },
    { ...submissions[0], submissionId: 32, submitTime: info.endTime });
  const rolled = await source.load();
  assert.equal(rolled.queue.entries.length, 30);
  assert.equal(rolled.queue.entries[0].id, '31');
  assert.equal(rolled.queue.entries.at(-1).id, '2');
  assert.equal(rolled.queue.entries[1].verdict, '答案正确');
  assert.deepEqual(rolled.totals, before.totals);
  info.settingInfo.forceOnlyMyStatusFilter = true;
  assert.equal((await source.load()).queue.mode, 'summary');
  info.settingInfo.forceOnlyMyStatusFilter = false;
  info.settingInfo.needPassword = true;
  assert.equal((await source.load()).queue.mode, 'summary');
  assert.equal(requests, 5);
  info.settingInfo.needPassword = false;
  const unavailable = createNowcoderSource({ nowcoder: '42' }, async () => info, async (_id, number) => page(number), async () => {
    throw new Error('访问受限');
  });
  const fallback = await unavailable.load();
  assert.equal(fallback.queue.mode, 'summary');
  assert.match(fallback.submissionAccess.message, /公开提交列表暂不可用/);
});

test('公开比赛页无法读取时仍同步排名和待判汇总', async () => {
  let requests = 0;
  const source = createNowcoderSource({ nowcoder: '42' }, async () => { throw new Error('HTTP 503'); },
    async (_id, page) => nowcoderPage(page), async () => { requests++; });
  const data = await source.load();
  assert.equal(data.submissionAccess.state, 'unknown');
  assert.equal(data.queue.mode, 'summary');
  assert.equal(data.totals.pending, 1);
  assert.equal(requests, 0);
});

test('牛客逐条队列在冻结期内遮蔽封榜后的判决，解封恢复公开结果', async () => {
  const now = Date.now();
  const startedAt = now - 240_000;
  const endedAt = now - 1000;
  const info = { name: '队列封榜赛', startTime: startedAt, endTime: endedAt,
    settingInfo: { needRankFrozen: true, rankFrozenMillisecond: 100_000, rankEndFrozenMillisecond: 60_000 } };
  const source = createNowcoderSource({ nowcoder: '42' }, async () => info, async (_id, number) => {
    const page = nowcoderPage(number);
    Object.assign(page.basicInfo, { contestBeginTime: startedAt, contestEndTime: endedAt });
    page.isContestFinished = true;
    return page;
  }, async () => ({ basicInfo: { contestId: 42, pageCurrent: 1 }, data: [
    { submissionId: 1, userId: 1, problemId: 101, submitTime: startedAt + 1000, statusMessage: '答案正确' },
    { submissionId: 2, userId: 2, problemId: 101, submitTime: endedAt - 2000, statusMessage: '答案错误' },
  ] }));
  const frozen = (await source.load()).queue.entries;
  assert.deepEqual(frozen.map(row => [row.id, row.status, row.verdict]), [
    ['2', 'frozen', null], ['1', 'accepted', '答案正确'],
  ]);
  info.settingInfo.rankEndFrozenMillisecond = 0;
  const thawed = (await source.load()).queue.entries;
  assert.deepEqual(thawed.map(row => [row.id, row.status, row.verdict]), [
    ['2', 'rejected', '答案错误'], ['1', 'accepted', '答案正确'],
  ]);
});

function assertRankModes(data, officialRanks, combinedRanks) {
  const defaults = publicData(data, false);
  const combined = publicData(data, false, true);
  assert.deepEqual(defaults.rows.map(row => row.rank), officialRanks);
  assert.deepEqual(combined.rows.map(row => row.rank), combinedRanks);
  const withoutRanks = snapshot => ({
    ...snapshot, rows: snapshot.rows.map(({ rank, ...row }) => row),
  });
  assert.deepEqual(withoutRanks(combined), withoutRanks(defaults));
  assert.deepEqual(publicData(data, false, false), defaults);
}

test('Event Feed 用原成绩并列规则为已排序队伍分别计算两种名次', () => {
  const feed = new EventFeed();
  function add(type, data) { feed.apply({ type, data }); }
  add('contest', { id: 'rank-demo', name: '名次演练', duration: '1:00:00' });
  add('problems', { id: 'A' });
  add('judgement-types', { id: 'AC', solved: true });
  const teams = [['star', 1, true], ['a', 2, false], ['b', 2, true], ['c', 2, false], ['d', 3, false]];
  for (const [id, minute, unofficial] of teams) {
    add('teams', { id, name: id, unofficial });
    add('submissions', { id, team_id: id, problem_id: 'A', contest_time: `0:0${minute}:00` });
    add('judgements', { id, submission_id: id, judgement_type_id: 'AC' });
  }
  const data = feed.snapshot();
  assert.deepEqual(data.rows.map(row => row.id), ['star', 'a', 'b', 'c', 'd']);
  assertRankModes(data, [null, 1, null, 1, 3], [1, 2, 2, 2, 5]);
});

test('牛客混排只重算名次并按毫秒区分罚时；纯正式榜沿用源名次', async () => {
  const page = nowcoderPage(1);
  const first = page.rankData[0];
  const results = [[1, 120_001, true], [2, 123_000, false], [2, 123_000, true], [2, 123_000, false], [5, 123_001, false]];
  Object.assign(page.basicInfo, { pageCount: 1, pageSize: 5, rankCount: 5 });
  page.rankData = results.map(([ranking, penaltyTime, unofficial], index) => ({
    ...first, uid: index + 1, ranking, penaltyTime, participationType: unofficial ? 'STAR' : 'OFFICIAL',
  }));
  const data = await fetchNowcoder('42', '测试赛', async () => page);
  assert.deepEqual(data.rows.map(row => row.id), ['1', '2', '3', '4', '5']);
  assert.deepEqual(data.rows.map(row => row.penaltyMinutes), [2, 2, 2, 2, 2]);
  assertRankModes(data, [null, 1, null, 1, 3], [1, 2, 2, 2, 5]);
  page.rankData = page.rankData.filter(row => row.participationType === 'OFFICIAL');
  page.basicInfo.rankCount = page.rankData.length;
  assertRankModes(await fetchNowcoder('42', '测试赛', async () => page), [2, 2, 5], [2, 2, 5]);
});

test('打星计名次按连接保存，预连接设置与在播画面隔离', () => {
  const data = createDemo()();
  const controller = createControl(() => {}, () => ({ stream: publish => publish(data) }));
  try {
    const live = controller.connect({ kind: 'demo' }, true);
    const defaults = controller.onAir().data;
    assert.equal(controller.snapshot().live.includeUnofficialInRanking, false);
    const staged = controller.connect({ kind: 'demo' });
    controller.setRanking(staged, true);
    assert.deepEqual(controller.onAir().data, defaults);
    controller.setRanking(live, true);
    assert.notDeepEqual(controller.onAir().data, defaults);
    controller.setRanking(live, false);
    assert.deepEqual(controller.onAir().data, defaults);
    controller.start(staged);
    assert.equal(controller.snapshot().live.includeUnofficialInRanking, true);
    assert.deepEqual(controller.onAir().data.rows.map(row => row.id), defaults.rows.map(row => row.id));
    const configured = controller.connect({ kind: 'demo', includeUnofficialInRanking: true });
    assert.equal(controller.snapshot().candidate.includeUnofficialInRanking, true);
    controller.start(configured);
    assert.deepEqual(controller.onAir().data, publicData(data, false, true));
  } finally {
    controller.close();
  }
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
  await assert.rejects(fetchNowcoder('42', '', async () => page), /未确认仅包含赛时成绩/);
  page.basicInfo.postContestAppendEnabled = false;
  page.isContestFinished = true;
  await assert.rejects(fetchNowcoder('42', '', async () => page), /未确认仅包含赛时成绩/);
});

test('牛客重现赛在赛中和完赛后都接受明确未开放赛后榜的响应', async () => {
  const page = (number, finished) => {
    const result = nowcoderPage(number);
    result.isContestFinished = finished;
    Object.assign(result.basicInfo, { onlyContestRank: true, onlyContestRankApplied: false,
      postContestRankReason: 'REPLAY_CONTEST', postContestRankEnabled: false, postContestAppendEnabled: false });
    return result;
  };
  for (const finished of [false, true]) {
    const data = await fetchNowcoder('42', '', async (_id, number) => page(number, finished), 201_000);
    assert.equal(data.contest.phase, finished ? 'ended' : 'running');
    assert.deepEqual(data.rows.map(row => row.id), ['1', '2']);
  }
  await assert.rejects(fetchNowcoder('42', '', async (_id, number) => {
    const result = page(number, true);
    if (number === 2) result.basicInfo.postContestAppendEnabled = true;
    return result;
  }), /第 2 页未确认仅包含赛时成绩/);
});

test('未开赛的牛客源显示赛前资料，榜单开放后自动就绪并区分其他业务错误', async t => {
  const start = Date.now() + 120_000;
  const end = start + 300_000;
  const replies = { scheduled: { code: 1, msg: '比赛尚未开始', data: null },
    denied: { code: 7, msg: '没有查看权限', data: null } };
  let phase = 'scheduled';
  t.mock.method(globalThis, 'fetch', async url => {
    if (!url.includes('real-time-rank-data')) {
      return new Response(`<script>window.pageInfo = {"contestId":42,"name":"待开赛重现赛","startTime":${start},"endTime":${end},"settingInfo":{"forceOnlyMyStatusFilter":true}};</script>`);
    }
    if (phase !== 'open') return Response.json(replies[phase]);
    const page = nowcoderPage(Number(new URL(url).searchParams.get('page')));
    Object.assign(page.basicInfo, { contestBeginTime: start, contestEndTime: end, onlyContestRankApplied: false,
      postContestRankReason: 'REPLAY_CONTEST', postContestRankEnabled: false, postContestAppendEnabled: false });
    return Response.json({ code: 0, msg: 'OK', data: page });
  });
  const waiting = Promise.withResolvers();
  const ready = Promise.withResolvers();
  const source = createNowcoderSource({ nowcoder: '42' });
  const controller = createControl(() => {
    const { candidate } = controller.snapshot();
    if (candidate?.health === 'waiting') waiting.resolve(candidate);
    if (candidate?.health === 'ready') ready.resolve(candidate);
  }, () => source);
  try {
    const id = controller.connect({ kind: 'nowcoder', value: '42', interval: 5 });
    const candidate = await waiting.promise;
    assert.equal(candidate.contest.title, '待开赛重现赛');
    assert.equal(candidate.submissionAccess.state, 'restricted');
    assert.equal(candidate.contest.startedAt, start);
    assert.equal(candidate.totals, null);
    assert.equal(candidate.error, null);
    assert.equal(controller.onAir().data, null);
    assert.throws(() => controller.start(id), /比赛尚未开始/);
    phase = 'open';
    assert.equal((await ready.promise).teamCount, 2);
    controller.start(id);
    assert.equal(controller.onAir().data.contest.title, '待开赛重现赛');
  } finally {
    controller.close();
  }
  phase = 'denied';
  await assert.rejects(source.load(), /HTTP 200，业务码 7：没有查看权限/);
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
    const row = raw.rankData[0];
    if (page === 1) {
      row.realName = '  姓名：测试名称甲（学号：2024000777，手机号：01900000000）';
      row.school = '演练学校';
      row.studentNumber = '2024000777';
      row.email = 'sample@example.test';
    } else row.customInfo = { realName: '   ' };
    return raw;
  });
  assert.deepEqual(data.rows.map(row => row.realName), ['测试名称甲', null]);
  data.queue.entries.push({ teamId: '1', team: '队伍 1', problem: 'A', status: 'pending', count: 1, studentNumber: '2024000777' });
  const defaults = publicData(data, false);
  assert.equal(defaults.rows[0].organization, '演练学校');
  assert.ok(!JSON.stringify(defaults).includes('测试名称甲'));
  assert.ok(!JSON.stringify(defaults).includes('realName'));
  const enabled = publicData(data, true);
  assert.deepEqual(enabled.rows.map(row => row.name), ['测试名称甲', '队伍 2']);
  assert.deepEqual(enabled.queue.entries.map(row => row.team), ['队伍 2', '测试名称甲']);
  for (const detail of ['realName', 'studentNumber', '2024000777', '01900000000', 'sample@example.test', '演练学校']) {
    assert.ok(!JSON.stringify(enabled).includes(detail), detail);
  }
  assert.deepEqual(enabled.rows.map(row => row.rank), defaults.rows.map(row => row.rank));
  assert.deepEqual(publicData(data, false), defaults);
});

test('实名格式含附加资料时提取姓名，无法分离时回退且不会使用原始 ID', async () => {
  const data = await fetchNowcoder('42', '', async (_id, page) => {
    const raw = nowcoderPage(page);
    const row = raw.rankData[0];
    if (page === 1) {
      row.realName = '2024000888';
      row.customInfo = { realName: "J. Anne-Marie O’Neill  S2024000888" };
    } else {
      row.realName = '候选示例 计算机学院';
      row.userName = '候选示例 2024000999';
    }
    return raw;
  });
  assert.deepEqual(data.rows.map(row => row.realName), ["J. Anne-Marie O’Neill", null]);
  const noAlias = { ...data.rows[1], id: '123456789', name: '123456789' };
  const snapshot = { ...data, rows: [...data.rows, noAlias], queue: { mode: 'submissions', entries: [
    { id: '1', teamId: '2', team: '候选示例 2024000999', problem: 'A', status: 'pending', verdict: null, minute: 3 },
    { id: '2', teamId: 'removed', team: '孤立提交 学号 2024000999', problem: 'A', status: 'pending', verdict: null, minute: 3 },
  ] } };
  const enabled = publicData(snapshot, true);
  assert.deepEqual(enabled.rows.map(row => row.name), ["J. Anne-Marie O’Neill", '未提供姓名', '未提供姓名']);
  assert.deepEqual(enabled.queue.entries.map(row => row.team), ['未提供姓名', '未提供姓名']);
  assert.deepEqual(enabled.queue.entries.map(({ id, status, minute }) => [id, status, minute]), [['1', 'pending', 3], ['2', 'pending', 3]]);
  assert.ok(!JSON.stringify(enabled).includes('2024000999'));
  assert.equal(publicData(snapshot, false).rows[2].name, '123456789');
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
