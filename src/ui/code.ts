// The code to scan, made in the browser (CHAN-45, CHAN-46).
import { generate } from 'lean-qr/nano';

/** Light modules around it (CHAN-45). */
export const MARGIN = 4;

export interface Code {
  /** In modules, with the margin. */
  size: number;
  /** The dark modules, one run of a row at a time. */
  path: string;
}

export function codeOf(text: string): Code {
  const code = generate(text);
  let path = '';
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) {
      if (!code.get(x, y) || code.get(x - 1, y)) continue;
      let run = 1;
      while (code.get(x + run, y)) run++;
      path += `M${String(x + MARGIN)} ${String(y + MARGIN)}h${String(run)}v1h-${String(run)}z`;
    }
  }
  return { size: code.size + 2 * MARGIN, path };
}
