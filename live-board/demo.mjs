import { EventFeed } from './feed.mjs';

const teams = [
  ['青岚', '东川大学'], ['逐光', '海城理工大学'], ['远舟', '云岭大学'], ['山海', '南湖科技大学'],
  ['北斗', '江宁工业大学'], ['像素潮汐', '明州大学'], ['风起时', '岭南信息大学'], ['矩阵漫游', '越山大学'],
  ['未名序列', '滨江理工大学'], ['星河漫游', '青浦科技大学'], ['长风', '东川大学'], ['零点之后', '苏原大学'],
  ['光年以外', '云岭大学'], ['第十三行', '滨江理工大学'],
];
const labels = 'ABCDEFGH'.split('');
const time = seconds => `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function createDemo(now = Date.now()) {
  const feed = new EventFeed();
  const start = now - 101 * 60_000;
  const apply = (type, data) => feed.apply({ type, data });
  const isoStart = new Date(start).toISOString();
  apply('contest', { id: 'live-demo', name: '程序设计竞赛 · 直播演练', start_time: isoStart, duration: '5:00:00', penalty_time: 20 });
  apply('state', { started: isoStart });
  for (const [id, name, solved, penalty] of [['AC', '通过', true, false], ['WA', '答案错误', false, true],
    ['TLE', '超时', false, true], ['CE', '编译错误', false, false]]) {
    apply('judgement-types', { id, name, solved, penalty });
  }
  labels.forEach((label, ordinal) => apply('problems', { id: label, label, ordinal }));
  let serial = 0;
  function submit(teamId, problem, seconds) {
    const id = `s${++serial}`;
    const contest_time = time(seconds);
    apply('submissions', { id, team_id: String(teamId), problem_id: problem, contest_time });
    return verdict => apply('judgements', { id: `j${id}`, submission_id: id, judgement_type_id: verdict, start_contest_time: contest_time });
  }
  const targets = [7, 6, 6, 5, 5, 5, 4, 4, 4, 3, 3, 3, 2, 2];
  const ongoing = [['2', 'C', 'AC'], ['6', 'B', 'AC'], ['8', 'E', 'WA'], ['13', 'F', 'AC']];
  teams.forEach(([name, school], index) => {
    const id = index + 1;
    apply('organizations', { id: school, name: school });
    apply('teams', { id, name, organization_id: school, unofficial: id === 10 });
    const solved = ['A', ...Array.from({ length: 6 }, (_, n) => labels[1 + (n + index * 2) % 7])].slice(0, targets[index]);
    solved.forEach((label, problem) => {
      const at = (12 + problem * 12 + index + (index * 5 + problem * 11) % 9) * 60 + (index * 19) % 60;
      if ((index + problem * 2) % 5 === 1) submit(id, label, at - 240)('WA');
      submit(id, label, at)('AC');
    });
    const unsolved = labels.filter(label => !solved.includes(label));
    submit(id, unsolved[0], (93 + index % 6) * 60 + index * 4)(index % 3 ? 'WA' : 'TLE');
    if (index % 4 === 1) submit(id, unsolved.at(-1), 99 * 60 + index * 3)('WA');
  });
  submit(3, 'H', 100 * 60 + 9)('WA');
  submit(6, 'F', 100 * 60 + 26)('CE');
  submit(10, 'F', 100 * 60 + 34)('AC');
  let judge = submit(2, 'C', 100 * 60 + 49);
  let tick = 0;
  let lastTick = 0;

  return (clock = Date.now()) => {
    const currentTick = Math.max(0, Math.floor((clock - now) / 5_000));
    while (lastTick < currentTick && lastTick < 2_386) {
      lastTick++;
      const [id, problem, verdict] = ongoing[tick % ongoing.length];
      if (lastTick % 2) {
        judge(verdict);
        tick++;
      } else {
        const [nextId, nextProblem] = ongoing[tick % ongoing.length];
        const cycle = Math.floor(tick / ongoing.length);
        judge = submit(cycle ? (Number(nextId) + cycle - 1) % teams.length + 1 : nextId,
          cycle ? labels[(labels.indexOf(nextProblem) + cycle) % labels.length] : nextProblem,
          Math.floor((now - start) / 1000) + lastTick * 5);
      }
    }
    return feed.snapshot(clock, 'demo');
  };
}
