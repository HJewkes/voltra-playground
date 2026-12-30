import { MockBLEAdapter } from '@voltras/node-sdk';
import type { LogStore } from '../src/link/event-log';

/** The SDK's mock unit, plus a record of every write that reached it. */
export class FakeUnit extends MockBLEAdapter {
  readonly writes: Uint8Array[] = [];
  connects = 0;
  scans = 0;
  silent = false;
  /** Reports no readings, only replies, like a unit with its load off. */
  still = false;
  #replying = false;

  constructor(readonly deviceId = 'synthetic-1') {
    super({ deviceId, deviceName: `Synthetic ${deviceId}`, scanDelayMs: 10, connectDelayMs: 10 });
  }

  override scan(timeout: number) {
    this.scans += 1;
    return super.scan(timeout);
  }

  override connect(...args: Parameters<MockBLEAdapter['connect']>) {
    this.connects += 1;
    return super.connect(...args);
  }

  override async write(data: Uint8Array): Promise<void> {
    this.writes.push(data.slice());
    this.#replying = true;
    await super.write(data);
    this.#replying = false;
  }

  protected override emitNotification(data: Uint8Array): void {
    if (this.silent || (this.still && !this.#replying)) return;
    super.emitNotification(data);
  }
}

export function memoryStore(): LogStore & { rows: () => string[][] } {
  let text = '';
  return {
    read: () => text,
    append: (row) => {
      text += row;
    },
    rows: () =>
      text
        .trim()
        .split('\n')
        .map((row) => row.split(',')),
  };
}

export const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);
