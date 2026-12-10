import { readSync } from 'node:fs';

/** One console line. Empty when stdin is already closed. Used by init, not by the hook. */
export function readConsoleLine(): string {
  try {
    const fd = process.stdin.fd;
    const buf = Buffer.alloc(1);
    let out = '';
    while (out.length < 200) {
      const n = readSync(fd, buf, 0, 1, null);
      if (n === 0) break;
      const ch = buf.toString('utf8');
      if (ch === '\n') break;
      if (ch !== '\r') out += ch;
    }
    return out;
  } catch {
    return '';
  }
}

/**
 * Read all of stdin. Resolves with whatever has arrived if the stream is still open after
 * `timeoutMs`, so a hook call cannot wait on an agent that never closes the pipe.
 * A pipe that already closed during startup is still read: Node may have buffered it
 * before this function attached its listeners.
 */
export function readStdin(timeoutMs = 2000): Promise<string> {
  const stdin = process.stdin;
  if (stdin.isTTY) return Promise.resolve('');
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let settled = false;
    const take = (): void => {
      let chunk = stdin.read() as Buffer | string | null;
      while (chunk !== null) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        chunk = stdin.read() as Buffer | string | null;
      }
    };
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      take();
      stdin.removeAllListeners('readable');
      stdin.removeAllListeners('end');
      stdin.removeAllListeners('error');
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    const timer = setTimeout(() => {
      stdin.destroy();
      finish();
    }, timeoutMs);
    stdin.on('readable', take);
    stdin.on('end', finish);
    stdin.on('error', finish);
    if (stdin.readableEnded) finish();
  });
}
