import { constants } from 'node:fs';
import { copyFile, link, mkdtemp, open, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { records, resultLine, runEngine } from './engine.mjs';
import { packageDirectory } from './media.mjs';

export function localPath(value, label = '比赛数据路径') {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') || value.length > 4096) {
    throw new Error(`请输入有效的${label}。`);
  }
  return resolve(value.trim());
}

export async function browseFiles(path) {
  const directory = path ? localPath(path, '目录') : process.cwd();
  const entries = await readdir(directory, { withFileTypes: true });
  const visible = entries.filter(entry => !entry.name.startsWith('.') &&
    (entry.isDirectory() || (entry.isFile() && /\.(ndjson|json|xml|tsv)$/i.test(entry.name))));
  visible.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, 'zh-CN'));
  return { directory, parent: dirname(directory), entries: visible.map(entry => ({
    path: join(directory, entry.name), name: entry.name, folder: entry.isDirectory(),
  })) };
}

export function createOperator(onChange, engineHome) {
  let root;
  let current;
  let controller;
  let sequence = 0;
  const folder = () => root ??= mkdtemp(join(tmpdir(), 'resolver-operator-'));
  const log = async () => join(await folder(), 'engine.log');
  const engine = async (name, args, extra) => runEngine(name, args, { engineHome, logPath: await log(), ...extra });
  let selected;

  function start(action, work) {
    if (controller) throw new Error('有一项比赛数据操作正在运行。');
    const task = new AbortController();
    controller = task;
    const id = ++sequence;
    current = { id, action, status: 'running', message: '正在处理比赛数据…' };
    onChange();
    const progress = message => {
      current = { ...current, message };
      onChange();
    };
    void work({ signal: task.signal, progress }).then(result => {
      current = task.signal.aborted ? { id, action, status: 'cancelled', message: '已停止，可重新执行。' }
        : { id, action, status: 'done', ...result };
      if (current.selectPath) selected = current.selectPath;
    }, error => {
      current = { id, action, status: task.signal.aborted ? 'cancelled' : 'error',
        message: task.signal.aborted ? '已停止，可重新执行。' : error.message };
    }).finally(() => { controller = null; onChange(); });
    return { id };
  }

  function merge(body) {
    const official = localPath(body.file, '正式榜路径');
    const stars = localPath(body.starFile, '打星榜路径');
    const destination = localPath(body.output, '合并输出路径');
    if (extname(destination).toLowerCase() !== '.ndjson') throw new Error('合并输出文件须以 .ndjson 结尾。');
    return start('merge', async options => {
      const output = await engine('DualBoardMerge', [official, stars, destination], options);
      return { message: resultLine(output), selectPath: destination };
    });
  }

  function avatars(body) {
    const file = localPath(body.file);
    const output = body.output?.trim() ? localPath(body.output, '头像输出目录') : file;
    const mapping = body.mapping?.trim() ? [localPath(body.mapping, 'TSV 对照表路径')] : [];
    return start('avatars', async options => {
      if (output === file && !(await stat(file)).isDirectory()) throw new Error('从单文件下载头像时，请指定比赛包输出目录。');
      const result = await engine('NowcoderAvatars', [file, output, ...mapping], { ...options, timeout: 30 * 60_000 });
      return { message: resultLine(result), selectPath: output };
    });
  }

  async function inputChanges(changes) {
    if (changes == null) return '';
    const dir = await mkdtemp(join(await folder(), 'awards-input-'));
    const file = join(dir, 'overrides.json');
    await writeFile(file, JSON.stringify(changes), { mode: 0o600 });
    return file;
  }

  function awards(body) {
    const file = localPath(body.file);
    const format = body.format ?? '';
    if (!['', 'feed', 'package'].includes(format)) throw new Error('请选择有效的奖项保存方式。');
    const destination = format === 'feed' ? localPath(body.output, '另存 Event Feed 路径') : null;
    if (destination && extname(destination).toLowerCase() !== '.ndjson') throw new Error('另存文件须以 .ndjson 结尾。');
    return start('awards', async options => {
      const overrides = await inputChanges(body.changes);
      let staging;
      try {
        const packageRoot = format === 'package' ? await packageDirectory(file) : null;
        if (format === 'package' && !packageRoot) throw new Error('请先选择比赛包目录或包内标准 Event Feed。');
        const target = destination ?? (packageRoot && join(packageRoot, 'awards.json'));
        const args = [file, 'awards', overrides];
        if (target) {
          staging = await mkdtemp(join(dirname(target), '.resolver-awards-'));
          args.push(format, join(staging, 'export'));
        }
        const [result] = records(await engine('WebResolver', args, options));
        if (result?.type !== 'awards') throw new Error('未收到奖项检查结果。');
        if (target) {
          if (format === 'package' && body.replace === true) await rename(args.at(-1), target);
          else await link(args.at(-1), target);
        }
        return { awards: result, file, draft: body.changes != null && format !== 'package',
          message: target ? `已保存 ${target}` : '完赛数据检查通过，奖项预览已更新。' };
      } catch (error) {
        if (error.code === 'EEXIST') throw new Error('输出文件已存在，请另选路径或允许更新原 awards.json。');
        throw error;
      } finally {
        if (staging) await rm(staging, { recursive: true, force: true });
        if (overrides) await rm(dirname(overrides), { recursive: true, force: true });
      }
    });
  }

  async function load(file, signal, options, resolvePlan) {
    const overrides = await inputChanges(options.changes);
    let staged;
    try {
      if (options.handoff) {
        staged = await mkdtemp(join(await folder(), 'handoff-'));
        const source = await packageDirectory(file);
        if (source && !overrides) {
          await copyFile(join(source, 'awards.json'), join(staged, 'awards.json')).catch(error => {
            if (error.code !== 'ENOENT') throw error;
          });
        }
        const snapshot = join(staged, basename(file));
        await writeFile(snapshot, options.handoff, { mode: 0o600, signal });
        return await resolvePlan(snapshot, engineHome, signal, { ...options, overrides, logPath: await log(), mediaFile: file });
      }
      return await resolvePlan(file, engineHome, signal, { ...options, overrides, logPath: await log() });
    } finally {
      if (staged) await rm(staged, { recursive: true, force: true });
      if (overrides) await rm(dirname(overrides), { recursive: true, force: true });
    }
  }

  return {
    merge, avatars, awards, load,
    snapshot: () => ({ ...current, selected }),
    cancel() {
      if (current?.action !== 'avatars' || !controller) throw new Error('当前没有可停止的下载。');
      controller.abort();
      return { id: current.id };
    },
    async log() {
      const file = await open(await log(), constants.O_RDONLY);
      try {
        const { size } = await file.stat();
        const bytes = Buffer.alloc(Math.min(size, 256 * 1024));
        await file.read(bytes, 0, bytes.length, size - bytes.length);
        return bytes;
      } finally {
        await file.close();
      }
    },
    close() { controller?.abort(); },
  };
}
