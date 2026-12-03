import { nameOnly } from './display-names.mjs';
import { assignDisplayRanks } from './ranking.mjs';

const origin = 'https://ac.nowcoder.com';
const MINUTE = 60_000;

export function contestId(value) {
  value = typeof value === 'string' ? value.trim() : '';
  if (/^[1-9]\d*$/.test(value)) return value;
  const url = URL.parse(value);
  if (!url) throw new Error('请输入牛客比赛 ID 或公开比赛链接');
  const id = /^\/acm\/contest\/([1-9]\d*)(?:\/|$)/.exec(url.pathname)?.[1];
  if (url.origin !== origin || url.username || url.password || !id) throw new Error('请输入牛客比赛 ID 或公开比赛链接');
  return id;
}

function check(condition, message) {
  if (!condition) throw new Error(`牛客榜单：${message}`);
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function extractContestTitle(html, id) {
  const assignment = /<script\b[^>]*>\s*window\.pageInfo\s*=\s*(\{[\s\S]*?)\s*;\s*(?=window\.|<\/script>)/gi;
  for (const match of html.matchAll(assignment)) {
    try {
      const info = JSON.parse(match[1]);
      if (String(info.contestId) === id && text(info.name)) return text(info.name);
    } catch {
      // Other scripts and incomplete bootstrap data do not provide a contest title.
    }
  }
  throw new Error('比赛页面没有可核对的标题');
}

function requestSignal(signal) {
  const timeout = AbortSignal.timeout(12_000);
  return signal ? AbortSignal.any([timeout, signal]) : timeout;
}

async function publicTitle(id, signal) {
  const response = await fetch(`${origin}/acm/contest/${id}`, {
    headers: { Accept: 'text/html' }, cache: 'no-store', signal: requestSignal(signal), redirect: 'error',
  });
  check(response.ok, `比赛页面 HTTP ${response.status}`);
  return extractContestTitle(await response.text(), id);
}

export function createNowcoderSource({ nowcoder: id, title: fallbackTitle }, getTitle = publicTitle, getPage = publicPage) {
  let officialTitle;
  return { async load(signal) {
    const titleRequest = getTitle(id, signal).then(title => ({ title }), () => ({}));
    const [data, titleResult] = await Promise.all([
      fetchNowcoder(id, undefined, (contest, page) => getPage(contest, page, signal)),
      titleRequest,
    ]);
    if (titleResult.title) officialTitle = titleResult.title;
    data.contest.title = officialTitle || fallbackTitle || data.contest.title;
    data.notice = titleResult.title ? null : officialTitle ? '比赛标题暂未更新，当前显示上次同步的标题' : '比赛标题暂不可用，当前显示备用标题';
    return data;
  } };
}

export async function fetchNowcoder(id, title, fetchPage = publicPage, now = Date.now()) {
  const first = await fetchPage(id, 1);
  const info = first?.basicInfo;
  check(info?.rankType === 'ICPC', '当前仅支持 ICPC 罚时赛制');
  const { pageCount, pageSize, rankCount, contestBeginTime, contestEndTime } = info;
  check(count(rankCount) && Number.isInteger(pageSize) && pageSize > 0 &&
    (pageCount === Math.ceil(rankCount / pageSize) || (rankCount === 0 && pageCount === 1)), '分页信息无效');
  check(count(contestBeginTime) && count(contestEndTime) && contestEndTime > contestBeginTime, '比赛时间无效');
  check(Array.isArray(first.problemData) && first.problemData.length > 0, '缺少题目信息');
  const problems = new Map();
  for (const problem of first.problemData) {
    const label = text(problem.index) || text(problem.name);
    check(problem.problemId != null && label, '题目信息无效');
    const id = String(problem.problemId);
    check(!problems.has(id), '题目 ID 重复');
    problems.set(id, { id, label, name: text(problem.title) || text(problem.name) || label, solved: 0, attempts: 0, pending: 0 });
  }
  const problemSignature = page => JSON.stringify(page.problemData?.map(p => [p.problemId, p.index, p.name, p.title]));
  const signature = problemSignature(first);
  const ids = new Set();
  const rows = [];
  const pendingEntries = [];
  let attempts = 0;
  let solves = 0;
  let pending = 0;
  let previousRank = 0;
  function addPage(page, number) {
    const meta = page?.basicInfo;
    // The contest-only filter is redundant when Nowcoder explicitly reports that upsolving is unavailable.
    const runningWithoutUpsolving = page?.isContestFinished === false && meta?.onlyContestRank === true &&
      meta.onlyContestRankApplied === false && meta.postContestRankReason === 'NOT_ENDED' &&
      meta.postContestRankEnabled === false && meta.postContestAppendEnabled === false;
    check(meta && String(meta.contestId) === id && meta.pageCurrent === number &&
      (meta.onlyContestRankApplied === true || runningWithoutUpsolving) &&
      meta.pageCount === pageCount && meta.pageSize === pageSize && meta.rankCount === rankCount &&
      meta.rankType === info.rankType && meta.rankScope === info.rankScope && meta.contestBeginTime === contestBeginTime &&
      meta.contestEndTime === contestEndTime && page.isContestFinished === first.isContestFinished &&
      signature === problemSignature(page), `第 ${number} 页的元数据发生变化`);
    const expected = Math.max(0, Math.min(pageSize, rankCount - (number - 1) * pageSize));
    check(Array.isArray(page.rankData) && page.rankData.length === expected, `第 ${number} 页的行数不完整`);
    for (const row of page.rankData) {
      const teamId = String(row.uid);
      check(row.uid != null && !ids.has(teamId), '分页出现重复或缺失的队伍 ID');
      ids.add(teamId);
      if (row.violation) continue;
      const unofficial = row.participationType === 'STAR' || row.participationType === 'UNOFFICIAL';
      check(unofficial || (count(row.ranking) && row.ranking >= previousRank), '正式队伍排名顺序发生变化');
      if (!unofficial) previousRank = row.ranking;
      const name = text(row.userName) || teamId;
      const realName = nameOnly(row.realName) ?? nameOnly(row.customInfo?.realName);
      check(count(row.acceptedCount) && count(row.penaltyTime) && Array.isArray(row.scoreList) &&
        row.scoreList.length === problems.size, '队伍成绩不完整');
      const cells = [];
      const seenProblems = new Set();
      let teamSolves = 0;
      for (const score of row.scoreList) {
        const problem = problems.get(String(score.problemId));
        const wrong = score.failedCount;
        const waiting = score.waitingJudgeCount;
        check(problem && !seenProblems.has(problem.id) && count(wrong) && count(waiting) &&
          typeof score.accepted === 'boolean', '逐题成绩不完整');
        seenProblems.add(problem.id);
        const accepted = Number(score.accepted);
        const submitted = wrong + waiting + accepted;
        const time = score.acceptedTime - contestBeginTime;
        const minute = accepted && count(time) && time < contestEndTime - contestBeginTime ? Math.floor(time / MINUTE) : null;
        teamSolves += accepted;
        attempts += submitted;
        solves += accepted;
        pending += waiting;
        problem.attempts += submitted;
        problem.pending += waiting;
        problem.solved += accepted;
        if (submitted) {
          const status = accepted ? (score.firstBlood ? 'first' : 'accepted') : waiting ? 'pending' : 'rejected';
          cells.push({ problemId: problem.id, status, wrong, pending: waiting, minute });
        }
        if (waiting) pendingEntries.push({ teamId, team: name, problem: problem.label, status: 'pending', count: waiting });
      }
      check(teamSolves === row.acceptedCount, '逐题过题数与总成绩不一致');
      rows.push({ id: teamId, sourceRank: count(row.ranking) ? row.ranking : null,
        penaltyMs: row.penaltyTime, name, realName, organization: row.school || '', unofficial,
        solved: row.acceptedCount, penaltyMinutes: Math.floor(row.penaltyTime / MINUTE), cells });
    }
  }
  addPage(first, 1);
  for (let start = 2; start <= pageCount; start += 4) {
    const batch = Array.from({ length: Math.min(4, pageCount - start + 1) }, (_, index) => start + index);
    const pages = await Promise.allSettled(batch.map(number => fetchPage(id, number)));
    pages.forEach((result, index) => {
      if (result.status === 'rejected') throw result.reason;
      addPage(result.value, batch[index]);
    });
  }
  check(ids.size === rankCount, '榜单总行数不完整');
  if (rows.some(row => row.unofficial)) {
    // An equal source rank by itself can also describe an unranked exhibition entry.
    assignDisplayRanks(rows, (a, b) => a.sourceRank === b.sourceRank && a.solved === b.solved && a.penaltyMs === b.penaltyMs);
  }
  for (const row of rows) {
    row.rank ??= row.unofficial ? null : row.sourceRank;
    delete row.sourceRank;
    delete row.penaltyMs;
  }
  const phase = first.isContestFinished ? 'ended' : now >= contestBeginTime ? 'running' : 'scheduled';
  return {
    contest: { id: `nowcoder-${id}`, title: title || `牛客比赛 ${id}`, startedAt: contestBeginTime, endedAt: contestEndTime, phase },
    source: 'nowcoder', problems: [...problems.values()], rows, totals: { solves, attempts, pending },
    queue: { mode: 'summary', entries: pendingEntries.slice(0, 40) },
  };
}

async function publicPage(id, page, signal) {
  const search = new URLSearchParams({ id, page: String(page), limit: '0', onlyContestRank: 'true' });
  const response = await fetch(`${origin}/acm-heavy/acm/contest/real-time-rank-data?${search}`, {
    headers: { Referer: `${origin}/acm/contest/${id}`, 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
    signal: requestSignal(signal), redirect: 'error',
  });
  check(response.ok, `第 ${page} 页 HTTP ${response.status}`);
  const envelope = await response.json();
  check(envelope.code === 0 && envelope.data, `第 ${page} 页未返回公开赛时榜单`);
  return envelope.data;
}
