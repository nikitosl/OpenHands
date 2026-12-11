/**
 * Console output for the agent-canvas launcher that never waits for the terminal.
 *
 * On macOS, Node writes to a TTY synchronously. When the terminal stops
 * reading (Terminal.app napping in the background, a paused window), every
 * write blocks the launcher's event loop; it then stops draining the
 * services' stdout pipes, and the Agent Server blocks on its next log line.
 * Writes are therefore made non-blocking, and lines are skipped while too
 * much output is pending. The full log still goes to the file logger.
 */

const DEFAULT_MAX_PENDING = 1 << 20;

/**
 * @param {{ writableLength: number, write: (chunk: string) => unknown, _handle?: { setBlocking?: (blocking: boolean) => void } }} stream
 * @param {{ maxPending?: number }} [options]
 * @returns {(line: string) => void}
 */
export function createConsoleWriter(
  stream = process.stdout,
  { maxPending = DEFAULT_MAX_PENDING } = {},
) {
  stream._handle?.setBlocking?.(false);
  let skipped = 0;
  return (line) => {
    if (stream.writableLength > maxPending) {
      skipped += 1;
      return;
    }
    if (skipped > 0) {
      stream.write(
        `… ${skipped} log lines skipped: the terminal was not reading (full log: ~/.openhands/agent-canvas/logs/)\n`,
      );
      skipped = 0;
    }
    stream.write(`${line}\n`);
  };
}
