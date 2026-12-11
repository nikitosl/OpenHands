// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createConsoleWriter } from "../../scripts/console-writer.mjs";

/** A stream whose terminal reads nothing: everything written stays pending. */
function stuckStream() {
  const written: string[] = [];
  const stream = {
    writableLength: 0,
    blocking: true,
    _handle: {
      setBlocking(value: boolean) {
        stream.blocking = value;
      },
    },
    write(chunk: string) {
      written.push(chunk);
      stream.writableLength += chunk.length;
      return true;
    },
  };
  return { stream, written };
}

describe("createConsoleWriter", () => {
  it("makes terminal writes non-blocking", () => {
    const { stream } = stuckStream();
    createConsoleWriter(stream, { maxPending: 100 });

    expect(stream.blocking).toBe(false);
  });

  it("skips lines while the terminal is not reading, then says how many", () => {
    const { stream, written } = stuckStream();
    const write = createConsoleWriter(stream, { maxPending: 20 });

    write("first line"); // 11 pending
    write("second line"); // 23 pending: over the limit from now on
    write("dropped one");
    write("dropped two");
    expect(written).toEqual(["first line\n", "second line\n"]);

    stream.writableLength = 0; // the terminal caught up
    write("back");
    expect(written.slice(2)).toEqual([
      "… 2 log lines skipped: the terminal was not reading (full log: ~/.openhands/agent-canvas/logs/)\n",
      "back\n",
    ]);
  });

  it("works with a stream that has no handle", () => {
    const written: string[] = [];
    const write = createConsoleWriter(
      { writableLength: 0, write: (chunk: string) => written.push(chunk) },
      { maxPending: 100 },
    );

    write("hello");
    expect(written).toEqual(["hello\n"]);
  });
});
