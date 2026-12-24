// What a country's data is made from (CTRY-24, CTRY-77).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { fetchMissing, sha256, type Download } from './download.ts';

export interface Dataset {
  what: string;
  name: string;
  url: string;
  licence: { name: string; url: string };
  /** The files that hold something of it (CTRY-25). */
  files?: string[];
  downloads: Download[];
}

interface RecordedDownload {
  url: string;
  /** When the publisher made the file. */
  made: string | null;
  fetched: string;
  sha256: string;
}

/** What `data.json` holds. */
export interface DataRecord {
  command: string;
  datasets: (Omit<Dataset, 'downloads'> & { downloads: RecordedDownload[] })[];
}

/** Gets what is missing, and stops if a download is not the one that is recorded. */
export async function record(
  command: string,
  datasets: Dataset[],
  path: string,
): Promise<DataRecord> {
  const before = existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as DataRecord)
    : { datasets: [] };
  const known = new Map(
    before.datasets.flatMap(({ downloads }) => downloads).map((item) => [item.url, item]),
  );
  const recorded: DataRecord = { command, datasets: [] };
  for (const dataset of datasets) {
    const downloads: RecordedDownload[] = [];
    for (const download of dataset.downloads) {
      fetchMissing(download);
      downloads.push(await recordOne(download, known.get(download.url)));
    }
    recorded.datasets.push({ ...dataset, downloads });
  }
  return recorded;
}

async function recordOne(
  { url, path, made }: Download,
  known: RecordedDownload | undefined,
): Promise<RecordedDownload> {
  const sum = await sha256(path);
  checkSame(path, known?.sha256, sum);
  if (known) return known;
  return { url, made: (made ?? newestIn)(path), fetched: dayOf(statSync(path).mtime), sha256: sum };
}

/** The same downloads give the same files (CTRY-77), so a new one is not taken without a word. */
export function checkSame(path: string, recorded: string | undefined, sum: string): void {
  if (recorded === undefined || recorded === sum) return;
  throw new Error(
    `${basename(path)} is not the one recorded. To take a new edition, take it out of the record.`,
  );
}

/** The day of the newest file in an archive. */
function newestIn(archive: string): string {
  const list = execFileSync('unzip', ['-Z', '-T', archive], { encoding: 'utf8' });
  const days = [...list.matchAll(/ (\d{4})(\d{2})(\d{2})\.\d{6} /g)].map(
    ([, year, month, day]) => `${year ?? ''}-${month ?? ''}-${day ?? ''}`,
  );
  return days.sort().at(-1) ?? '';
}

const dayOf = (date: Date): string => date.toISOString().slice(0, 10);
