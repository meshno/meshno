// Downloads, kept as they are in one folder, and what they are recorded as.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, existsSync, renameSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';

export interface Download {
  url: string;
  path: string;
  /** The day that it was made, if that is known, where it is no archive. Stops if it was cut short. */
  made?: (path: string) => string | null;
}

/** Gets what is missing. A server may cut a download short, so each is tested before it is kept. */
export function fetchMissing({ url, path, made }: Download): void {
  if (existsSync(path)) return;
  const part = `${path}.part`;
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync('curl', ['-fsSL', '-o', part, url]);
      if (made) made(part);
      else execFileSync('unzip', ['-tqq', part]);
      renameSync(part, path);
      return;
    } catch (error) {
      if (attempt === 5) throw new Error(`could not download ${url}`, { cause: error });
    }
  }
}

export async function sha256(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** The lines of one file in an archive, which is never unpacked to the disk. */
export async function* linesIn(archive: string, member?: string): AsyncGenerator<string> {
  const unzip = spawn('unzip', ['-p', archive, ...(member ? [member] : [])], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed = once(unzip, 'close') as Promise<[number | null]>;
  yield* createInterface({ input: unzip.stdout, crlfDelay: Infinity });
  const [code] = await closed;
  if (code !== 0) throw new Error(`unzip ${archive} ended with ${String(code)}`);
}

export async function jsonIn(archive: string): Promise<unknown> {
  const lines: string[] = [];
  for await (const line of linesIn(archive)) lines.push(line);
  return JSON.parse(lines.join('\n').replace(/^\uFEFF/, ''));
}
