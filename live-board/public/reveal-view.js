export function watchReveal({ renderBoard, showFocus, clearBoard, renderAward, reducedMotion }) {
  const byId = id => document.getElementById(id);
  const clean = document.documentElement.hasAttribute('data-clean');
  const toolbar = byId('screen-playback');
  const play = byId('screen-play');
  const buttons = [...toolbar.querySelectorAll('[data-screen-action]')];
  let state;
  let connected = false;
  let busy = false;
  let actionError = '';

  const stages = { idle: '等待揭榜数据', loading: '生成揭榜步骤', ready: '封榜画面就绪', playing: '揭榜中',
    paused: '揭榜已暂停', complete: '终榜已揭晓', error: '准备失败' };

  function update() {
    const phase = state?.status ?? 'idle';
    const label = !connected ? '正在连接揭榜服务' : stages[phase];
    byId('reveal-stage').textContent = actionError || state?.error || (state?.award ? '颁奖环节' : label);
    byId('reveal-step').textContent = state?.total ? `${state.position} / ${state.total} 步` : '';
    byId('signal').className = ['signal', !connected || phase === 'error' ? 'stale' : phase === 'playing' ? 'ready' : ''].filter(Boolean).join(' ');
    byId('signal').lastElementChild.textContent = label;
    const ready = connected && state?.total > 0 && !busy;
    play.disabled = !ready;
    play.textContent = phase === 'playing' ? '暂停' : phase === 'complete' ? '重新播放' : '开始播放';
    for (const button of buttons) {
      button.disabled = !ready || (button.dataset.screenAction === 'next' ? phase === 'complete' : state.position === 0);
    }
    byId('updated').textContent = state?.settings ? `${state.settings.speed}× · 停留 ${state.settings.holdMs / 1000} 秒` : '';
  }

  async function command(action) {
    busy = true;
    actionError = '';
    update();
    try {
      const response = await fetch('/api/reveal/playback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
      });
      if (!response.ok) throw new Error((await response.json()).error || '揭榜操作失败');
    } catch (error) {
      actionError = error.message;
    } finally {
      busy = false;
      update();
    }
  }

  toolbar.hidden = false;
  if (!clean) {
    play.onclick = () => command(state.status === 'playing' ? 'pause' : 'play');
    for (const button of buttons) button.onclick = () => command(button.dataset.screenAction);
    window.addEventListener('keydown', event => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.target.closest('button,input,a,select,textarea')) return;
      const key = event.key.toLowerCase();
      const target = key === ' ' ? play : buttons.find(button => button.dataset.screenAction ===
        ({ f: 'next', b: 'previous', 0: 'reset' })[key]);
      if (!target || target.disabled) return;
      event.preventDefault();
      target.click();
    });
  }

  const stream = new EventSource('/api/reveal/stream');
  stream.onmessage = event => {
    const next = JSON.parse(event.data);
    const changed = !state || next.revision !== state.revision;
    const duration = reducedMotion.matches ? 0 : 620 / next.settings.speed;
    const animate = connected && Boolean(state?.contest) && next.mode === state.mode && next.position > state.position && duration > 0;
    const shouldScroll = changed || next.focus?.teamId !== state?.focus?.teamId || next.focus?.problemId !== state?.focus?.problemId;
    const projection = next.projection;
    if (projection) {
      const root = document.documentElement;
      root.dataset.projection = projection.style;
      root.dataset.bands = projection.bands;
      root.dataset.projectionFont = projection.font;
      if (projection.style !== state?.projection?.style) {
        window.dispatchEvent(new CustomEvent('icpc-projection-theme', { detail: {
          theme: projection.style === 'board-dark' ? 'dark' : 'light', initial: !state,
        } }));
      }
      byId('medal-legend').hidden = !['medals', 'both'].includes(projection.bands);
      byId('solved-legend').hidden = !['solved', 'both'].includes(projection.bands);
    }
    renderAward(next.award);
    connected = true;
    state = next;
    if (changed && next.data) {
      renderBoard(next.data, animate, duration);
      byId('contest-title').textContent = next.data.contest.title;
      document.title = `${next.data.contest.title} · 网页揭榜`;
      byId('source').textContent = next.data.contest.scoreBased ? '赛后揭榜 · 得分赛' : '赛后揭榜 · 罚时赛';
      byId('board-footer-label').textContent = next.data.contest.scoreBased ? '得分赛' : '罚时单位：分钟';
    } else if (changed && !next.contest) {
      clearBoard();
      byId('contest-title').textContent = '等待比赛数据';
      document.title = '网页揭榜 · 竞赛直播台';
      byId('source').textContent = '从导播控制台准备揭榜';
    }
    const scrollDuration = next.focus?.type === 'problem' && duration ? Math.max(140, duration / 2) : duration;
    if (!next.award) showFocus(next.focus, shouldScroll, next.position === 0 ? 0 : scrollDuration);
    update();
  };
  stream.onerror = () => { connected = false; update(); };
  update();
}
