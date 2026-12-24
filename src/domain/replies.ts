// What a repeater's reply to a command means, over USB and the mesh (chapter 06, USB-32).

/** `noted` is not on this board, or not needed; the run goes on, as it does after `unexpected`. */
export type Verdict = 'done' | 'noted' | 'refused' | 'unexpected';

/** By the table under USB-32. `again` is a command sent a second time (USB-14, MESH-57). */
export function judge(command: string, reply: string, again = false): Verdict {
  const text = reply.trim();
  if (isDone(command, text)) return 'done';
  if (command.startsWith('time ') && text === '(ERR: clock cannot go backwards)') return 'done';
  if (command === 'clock sync') {
    return text === 'ERR: clock cannot go backwards' ? 'done' : 'noted';
  }
  if (again && command.startsWith('region remove ') && text === 'Err - not found') return 'done';
  if (command === 'gps on' || command.startsWith('gps advert ')) return 'noted';
  if (
    /^set radio\.(fem\.)?rxgain /.test(command) &&
    (text === 'Error: unsupported' || text.startsWith('unknown config: '))
  ) {
    return 'noted';
  }
  if (/^(err|error|unknown)/i.test(text)) return 'refused';
  return 'unexpected';
}

function isDone(command: string, text: string): boolean {
  return (
    text.startsWith('OK') ||
    text.startsWith('ok') ||
    (/^powersaving( |$)/.test(command) && /^(on|off)( - .*)?$/.test(text)) ||
    text.startsWith('default scope is now ') ||
    text.startsWith('password now: ') ||
    (command.startsWith('region def ') && text.startsWith('*'))
  );
}
