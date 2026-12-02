import { readFile, stat } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createDemo } from './demo.mjs';
import { EventFeed, parseFeed } from './feed.mjs';
import { fetchNowcoder } from './nowcoder.mjs';

export function createSource(options) {
  if (options.nowcoder) return { load: () => fetchNowcoder(options.nowcoder, options.title) };
  if (options.feedUrl) return { stream: (publish, fail) => streamFeed(options.feedUrl, publish, fail) };
  if (!options.feedFile) return { load: createDemo() };

  let feed;
  let lastVersion;
  return { async load() {
    const info = await stat(options.feedFile);
    const version = [info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':');
    if (version !== lastVersion) {
      const candidate = parseFeed(await readFile(options.feedFile, 'utf8'));
      const snapshot = candidate.snapshot();
      if (!snapshot) throw new Error('Event Feed 尚未包含比赛信息及题目');
      feed = candidate;
      lastVersion = version;
      return snapshot;
    }
    return feed.snapshot();
  } };
}

async function streamFeed(baseUrl, publish, fail) {
  let feed = new EventFeed();
  let retry = 3_000;
  for (;;) {
    const url = new URL(baseUrl);
    const resuming = feed.token !== null;
    if (resuming) url.searchParams.set('since_token', feed.token);
    else feed = new EventFeed();
    const controller = new AbortController();
    let timeout;
    const resetTimeout = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => controller.abort(), 45_000);
    };
    let lastFlush = 0;
    let dirty = false;
    let active = false;
    const flush = () => {
      if (!active || (!dirty && Date.now() - lastFlush < 5_000)) return;
      try {
        const data = feed.snapshot();
        if (data) {
          publish(data);
          retry = 3_000;
        }
        lastFlush = Date.now();
        dirty = false;
      } catch (error) {
        fail(error);
        controller.abort();
      }
    };
    const timer = setInterval(flush, 350);
    try {
      resetTimeout();
      const response = await fetch(url, {
        headers: { Accept: 'application/x-ndjson' }, signal: controller.signal, redirect: 'error',
      });
      if (!response.ok) {
        if (resuming && [400, 404, 409, 410].includes(response.status)) feed = new EventFeed();
        throw new Error(`Event Feed 返回 HTTP ${response.status}`);
      }
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let buffer = '';
      for await (const bytes of response.body) {
        resetTimeout();
        buffer += decoder.decode(bytes, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) feed.applyLine(line);
        active ||= lines.length > 0;
        dirty ||= lines.length > 0;
      }
      buffer += decoder.decode();
      feed.applyLine(buffer);
      active = true;
      dirty = true;
      flush();
      if (feed.state.end_of_updates) return;
      throw new Error('Event Feed 已断开');
    } catch (error) {
      fail(error);
    } finally {
      controller.abort();
      clearTimeout(timeout);
      clearInterval(timer);
    }
    await delay(retry);
    retry = Math.min(retry * 2, 30_000);
  }
}
