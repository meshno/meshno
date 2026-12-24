// What a review row has and becomes, in words (UI-77).
import { valueOf, type Row } from '../domain/review';
import type { Table } from '../domain/table';
import { existing } from '../text/mesh';

const t = existing;

/** The command that reads what a line sets. */
function readOf(line: string): { command: string; value: string } | null {
  const set = /^set (\S+) (.*)$/.exec(line);
  if (set) return { command: `get ${set[1] ?? ''}`, value: set[2] ?? '' };
  if (line.startsWith('powersaving ')) return { command: 'powersaving', value: line.slice(12) };
  return null;
}

function said(command: string, value: string): string {
  return t.values[command]?.(value) ?? value;
}

function parts(row: Row, values: ReadonlyMap<string, string | null | undefined>): string | null {
  if (row.reads.every(({ command }) => (values.get(command) ?? null) === null)) return null;
  return row.reads
    .flatMap(({ command }) => {
      const value = values.get(command);
      if (value === undefined || value === null) return t.unreadPart[command] ?? [];
      return said(command, value);
    })
    .join(' · ');
}

export interface Shown {
  now: string;
  /** Null where it stays as it is. */
  becomes: string | null;
}

/** `after` is how many regions it would hold for the spot, and how many it keeps. */
export function shownOf(
  row: Row,
  {
    table,
    name,
    after,
    named,
    tunedNow = false,
  }: {
    table: Table | null;
    name: string;
    after: { spot: number; kept: number };
    /** A region by its code, with its name where it is known (UI-77). */
    named: (code: string) => string;
    /** The delays were found and sent just now (MESH-116). */
    tunedNow?: boolean;
  },
): Shown {
  const sending = row.items.filter(({ sends }) => sends).map(({ line }) => line);
  const lineValue = (start: string): string =>
    sending.find((line) => line.startsWith(start))?.slice(start.length) ?? '';
  const changes = row.differs;
  switch (row.id) {
    case 'regions':
      return {
        now: table ? t.regionsNow(table.regions.length) : t.notRead,
        becomes: changes ? t.regionsBecome(after.spot, after.kept) : null,
      };
    case 'defaultRegion': {
      const value = lineValue('region default ');
      return {
        now: table ? (table.default ? named(table.default) : t.noneValue) : t.notRead,
        becomes: changes ? (value === '<null>' ? t.noneValue : named(value)) : null,
      };
    }
    case 'name':
      return { now: name, becomes: changes ? lineValue('set name ') : null };
    case 'adminPassword':
      return { now: t.kept, becomes: changes ? '••••••' : null };
    case 'timing': {
      if (tunedNow && !row.differs) return { now: t.timing.tunedNow, becomes: null };
      // What it has, if all three were read; it becomes what tuning finds, or what was typed.
      const read = row.reads.map(({ reply }) => reply);
      const now = read.every((reply) => reply?.startsWith('> '))
        ? t.timing.shown(...(read.map((reply) => valueOf(reply ?? '')) as [string, string, string]))
        : t.notRead;
      if (!changes) return { now, becomes: null };
      if (sending.length === 0) return { now, becomes: t.timing.tuned };
      return {
        now,
        becomes: t.timing.shown(
          lineValue('set txdelay '),
          lineValue('set direct.txdelay '),
          lineValue('set rxdelay '),
        ),
      };
    }
  }
  const had = new Map(
    row.reads.map(({ command, reply }) => [
      command,
      reply === undefined || reply === null ? reply : valueOf(reply),
    ]),
  );
  const now = parts(row, had) ?? t.notRead;
  if (!changes) return { now, becomes: null };
  const becomes = new Map(had);
  for (const line of sending) {
    const read = readOf(line);
    if (read && becomes.has(read.command)) becomes.set(read.command, read.value);
  }
  return { now, becomes: parts(row, becomes) ?? t.notRead };
}
