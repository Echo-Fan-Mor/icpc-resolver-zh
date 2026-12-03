const byId = id => document.getElementById(id);
const input = id => byId(id).value.trim();

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function createOperatorView({ command, feedback, getFile, chooseFile, focusReveal }) {
  const action = (name, payload) => command(name, payload, 'reveal');
  const fileDialog = byId('local-files');
  const list = byId('award-list');
  const medalColors = ['gold', 'silver', 'bronze'];
  const modes = { detail: '队伍详情', pause: '榜单停留', list: '获奖名单', photos: '队伍照片', message: '文案（沿用原数据排期）', ignore: '跳过展示' };
  let pathTarget;
  let browseData;
  let lastJob;
  let selection;
  let awardFile;
  let requestedAwards;
  let savedDraft;
  let teamNames = new Map();

  async function browse(path) {
    const result = await action('files', { path });
    const error = byId('browse-error');
    error.hidden = Boolean(result);
    error.textContent = result ? '' : '打不开此目录，请检查路径和访问权限。';
    if (!result) return;
    browseData = result;
    byId('browse-path').value = result.directory;
    byId('browse-up').disabled = result.directory === result.parent;
    const entries = result.entries.filter(entry => {
      if (entry.folder) return true;
      if (pathTarget === 'avatar-mapping') return /\.tsv$/i.test(entry.name);
      if (pathTarget === 'star-file') return /\.ndjson$/i.test(entry.name);
      return /\.(ndjson|json|xml)$/i.test(entry.name);
    });
    byId('browse-entries').replaceChildren(...entries.map(entry => {
      const row = element('li');
      const button = element('button', entry.name, 'file-entry');
      button.type = 'button';
      if (entry.folder) button.classList.add('file-folder');
      button.onclick = () => entry.folder ? browse(entry.path) : pick(entry.path);
      row.append(button);
      return row;
    }));
  }

  function pick(path) {
    if (pathTarget === 'source-input') chooseFile(path);
    else byId(pathTarget).value = path;
    fileDialog.close();
  }

  document.querySelectorAll('[data-pick]').forEach(button => {
    button.onclick = () => {
      pathTarget = button.dataset.pick;
      byId('browse-select').hidden = pathTarget !== 'source-input';
      fileDialog.showModal();
      void browse(browseData?.directory);
    };
  });
  byId('browse-form').onsubmit = event => { event.preventDefault(); void browse(input('browse-path')); };
  byId('browse-up').onclick = () => browse(browseData?.parent);
  byId('browse-select').onclick = () => { if (browseData) pick(browseData.directory); };
  byId('browse-close').onclick = () => fileDialog.close();

  function withFile(name, fields = {}) {
    const file = getFile();
    if (!file) return feedback('请先选择上方的本机数据文件或比赛包。');
    if (name === 'awards') requestedAwards = file;
    return action(name, { file, ...fields });
  }

  byId('merge-form').onsubmit = event => {
    event.preventDefault();
    void withFile('merge', { starFile: input('star-file'), output: input('merge-output') });
  };
  byId('avatar-form').onsubmit = event => {
    event.preventDefault();
    void withFile('avatars', { mapping: input('avatar-mapping'), output: input('avatar-output') });
  };
  byId('cancel-tools').onclick = () => action('cancel', {});
  function inspect() {
    if (!getFile()) return withFile('awards');
    byId('award-tools').open = true;
    return withFile('awards');
  }
  byId('inspect-contest').onclick = inspect;
  byId('load-awards').onclick = inspect;

  function awardInput(text, node) {
    const label = element('label', text);
    label.append(node);
    return label;
  }

  function awardRow(award) {
    const panel = element('fieldset', '', 'award-entry');
    panel.award = award;
    panel.append(element('legend', award.citation || '自定义奖项'));
    const id = element('input');
    id.value = award.id;
    id.required = true;
    const caption = element('input');
    caption.value = award.citation ?? '';
    caption.required = true;
    const teams = element('input');
    teams.value = award.team_ids.join('，');
    teams.placeholder = '用逗号分隔队伍 ID';
    const display = element('select');
    for (const [value, label] of Object.entries(modes)) {
      display.add(new Option(label, value));
    }
    display.value = award.display_mode;
    panel.inputs = { id, caption, teams, display };
    panel.append(awardInput('奖项 ID', id), awardInput('颁奖文案', caption), awardInput('呈现方式', display),
      awardInput('获奖队伍 ID', teams));
    const names = element('p', '', 'muted small award-names');
    function updateNames() {
      const ids = teams.value.split(/[，,]/).map(value => value.trim()).filter(Boolean);
      names.textContent = ids.map(value => teamNames.get(value) ?? value).join('、');
    }
    updateNames();
    teams.addEventListener('input', updateNames);
    panel.append(names);
    const remove = element('button', '移除', 'button');
    remove.type = 'button';
    remove.onclick = () => panel.remove();
    panel.append(remove);
    return panel;
  }

  function setAwards(data, staged) {
    teamNames = new Map(data.teams.map(team => [team.id, team.name]));
    const metrics = byId('award-metrics');
    metrics.hidden = false;
    metrics.textContent = `${data.title} · ${data.official} 支正式队伍 · ${data.unofficial} 支打星队伍 · ${data.problems} 道题 · 封榜后 ${data.frozen} 条提交 · ${data.awards.length} 个奖项`;
    for (const color of medalColors) {
      const field = byId(`${color}-quota`);
      field.max = data.official;
      field.value = data.awards.filter(award => award.id.endsWith('-medal') && award.id.includes(color))
        .reduce((total, award) => total + award.team_ids.length, 0);
    }
    byId('rank-quota').max = data.official;
    byId('rank-quota').value = '';
    byId('group-quotas').replaceChildren(...data.groups.map(group => {
      const field = element('input');
      field.dataset.group = group.id;
      field.type = 'number';
      field.min = 0;
      field.max = group.eligible;
      field.step = 1;
      field.placeholder = '保持现有';
      return awardInput(`${group.name}（最多 ${group.eligible}）`, field);
    }));
    byId('eligible-teams').replaceChildren(...data.teams.map(team => element('li', `${team.rank}. ${team.name} · ${team.id}`)));
    list.replaceChildren(...data.awards.map(awardRow));
    savedDraft = staged ? null : JSON.stringify(draft(awardFile));
  }

  function draft(file) {
    if (!awardFile || file !== awardFile) return undefined;
    const awards = [...list.children].map(row => {
      const { id, caption, teams, display } = row.inputs;
      return { ...row.award, id: id.value.trim(), citation: caption.value.trim(), display_mode: display.value,
        team_ids: teams.value.split(/[，,]/).map(value => value.trim()).filter(Boolean) };
    });
    return { awards };
  }

  byId('add-award').onclick = () => {
    const row = awardRow({ id: `custom-${Date.now()}`, citation: '', display_mode: 'detail', team_ids: [] });
    list.append(row);
    row.inputs.caption.focus();
  };
  byId('award-rules').onsubmit = event => {
    event.preventDefault();
    const changes = draft(getFile());
    if (!changes) return;
    const rules = Object.fromEntries(medalColors.map(color => [color, byId(`${color}-quota`).valueAsNumber || 0]));
    if (input('rank-quota')) rules.rank = byId('rank-quota').valueAsNumber;
    rules.groups = Object.fromEntries([...byId('group-quotas').querySelectorAll('input')]
      .filter(field => field.value !== '').map(field => [field.dataset.group, field.valueAsNumber]));
    void withFile('awards', { changes: { ...changes, rules } });
  };
  byId('preview-awards').onclick = () => withFile('awards', { changes: draft(getFile()) });
  byId('save-awards-feed').onclick = () => withFile('awards', {
    changes: draft(getFile()), format: 'feed', output: input('award-output'),
  });
  byId('save-awards-package').onclick = () => withFile('awards', {
    changes: draft(getFile()), format: 'package', replace: byId('replace-awards').checked,
  });

  function render(job, available) {
    const busy = job?.status === 'running';
    const message = byId('tools-message');
    message.hidden = !job?.message;
    if (message.textContent !== (job?.message ?? '')) message.textContent = job?.message ?? '';
    message.classList.toggle('success', job?.status === 'done');
    const cancel = byId('cancel-tools');
    cancel.disabled = !available;
    cancel.hidden = !busy || job.action !== 'avatars';
    if (job?.selected && job.selected !== selection) {
      selection = job.selected;
      chooseFile(selection);
      focusReveal();
    }
    if (job?.status === 'done' && job.id !== lastJob) {
      lastJob = job.id;
      if (job.awards) {
        if (getFile() && [requestedAwards, job.file].includes(getFile())) {
          awardFile = getFile();
          setAwards(job.awards, job.draft);
        }
      }
    }
    const ready = available && !busy && Boolean(getFile());
    byId('award-editor').hidden = !awardFile || awardFile !== getFile();
    byId('award-metrics').hidden = byId('award-editor').hidden;
    for (const button of document.querySelectorAll('.data-tools button:not(#cancel-tools)')) button.disabled = !ready;
    byId('pick-source').disabled = !available;
  }

  return { draft(file) {
    const changes = draft(file);
    return JSON.stringify(changes) === savedDraft ? undefined : changes;
  }, render };
}
