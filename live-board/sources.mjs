import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createDemo } from './demo.mjs';
import { EventFeed, parseFeed } from './feed.mjs';
import { createNowcoderSource } from './nowcoder.mjs';

export function createSource(options) {
  if (options.nowcoder) return createNowcoderSource(options);
  if (options.feedUrl) return { stream: (publish, fail, signal) => streamFeed(options.feedUrl, publish, fail, signal) };
  if (!options.feedFile) {
    const demo = createDemo();
    return { load: () => demo() };
  }

  let feed;
  let lastVersion;
  let completeFeed;
  return { complete: () => completeFeed, async load(signal) {
    let file = options.feedFile;
    let info = await stat(file);
    if (info.isDirectory()) {
      file = join(file, 'event-feed.ndjson');
      info = await stat(file);
    }
    const version = [file, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':');
    if (version !== lastVersion) {
      const text = await readFile(file, { encoding: 'utf8', signal });
      const candidate = parseFeed(text);
      const snapshot = candidate.snapshot();
      if (!snapshot) throw new Error('Event Feed 尚未包含比赛信息及题目');
      feed = candidate;
      lastVersion = version;
      completeFeed = snapshot.revealReady ? { bytes: text, file } : undefined;
      return snapshot;
    }
    return feed.snapshot();
  } };
}

async function streamFeed(baseUrl, publish, fail, signal) {
  let feed = new EventFeed();
  let retry = 3_000;
  while (!signal.aborted) {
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
        headers: { Accept: 'application/x-ndjson' }, signal: AbortSignal.any([controller.signal, signal]), redirect: 'error',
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
      if (!signal.aborted) fail(error);
    } finally {
      controller.abort();
      clearTimeout(timeout);
      clearInterval(timer);
    }
    await delay(retry, undefined, { signal });
    retry = Math.min(retry * 2, 30_000);
  }
}
