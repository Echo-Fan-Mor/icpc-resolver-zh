import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const portable = fileURLToPath(new URL('../', import.meta.url));
const prefix = 'ZH_WEB\t';

export function records(output) {
  return output.split('\n').filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length)));
}

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

export async function runEngine(name, parameters, { engineHome, signal, progress, logPath, timeout = 120_000 } = {}) {
  const home = engineHome ? resolve(engineHome) : await exists(join(portable, 'launcher.jar'))
    ? portable : join(portable, 'dist', 'ICPC-Resolver-ZH');
  const launcher = join(home, 'launcher.jar');
  if (!await exists(launcher)) throw new Error('找不到 Resolver 引擎，请运行 python3 build.py --unpacked 或指定 --resolver-home。');
  const executable = process.platform === 'win32' ? 'java.exe' : 'java';
  const bundled = [join(home, 'runtime', 'bin', executable), join(home, '..', 'runtime', 'Contents', 'Home', 'bin', executable)];
  let java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', executable) : executable;
  for (const path of bundled) {
    if (await exists(path)) { java = path; break; }
  }
  const args = ['-Djava.awt.headless=true', '-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8',
    '-Dsun.stdout.encoding=UTF-8', '-Dsun.stderr.encoding=UTF-8', '-cp', [launcher, join(home, 'lib', '*')].join(delimiter),
    'org.icpc.tools.resolver.zh.' + name, ...parameters];
  const cwd = logPath ? resolve(logPath, '..') : await mkdtemp(join(tmpdir(), 'resolver-engine-'));
  try {
    return await new Promise((success, failure) => {
      const log = logPath ? createWriteStream(logPath, { flags: 'a', mode: 0o600 }) : null;
      log?.on('error', () => {}); // A missing log does not hide the operation result.
      log?.write(`[${new Date().toISOString()}] ${name} 启动\n`);
      const child = execFile(java, args, { cwd, timeout, maxBuffer: 64 * 1024 * 1024, signal }, (error, stdout, stderr) => {
        const result = resultLine(stdout) ?? (error?.killed ? '操作已停止或超时。' : error ? '操作失败。' : '操作完成。');
        log?.end(result + '\n\n');
        if (error) failure(Object.assign(error, { stdout, stderr }));
        else success(stdout);
      });
      let partial = '';
      child.stdout?.setEncoding('utf8').on('data', chunk => {
        const lines = (partial + chunk).split('\n');
        partial = lines.pop();
        for (const line of lines) {
          if (line.startsWith('ZH_PROGRESS\t')) {
            log?.write(line + '\n');
            progress?.(line.slice(12).trim());
          }
        }
      });
      if (log) child.stderr?.pipe(log, { end: false });
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    const detail = records(error.stdout ?? '').find(record => record.type === 'error')?.message;
    const result = resultLine(error.stdout);
    if (detail || result) throw new Error(detail || result);
    if (error.code === 'ENOENT') throw new Error('找不到 Java 17 或更高版本。');
    if (error.stderr?.includes('ClassNotFoundException')) throw new Error('当前 Resolver 包缺少网页桥接器，请重新构建。');
    if (error.killed) throw new Error('引擎操作超时，请检查比赛文件。');
    throw new Error('Resolver 引擎启动失败，请检查 Java 版本及引擎目录。');
  } finally {
    if (!logPath) await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}

export function resultLine(output) {
  return output?.split('\n').findLast(line => line.startsWith('ZH_RESULT\t'))?.slice(10).trim();
}
