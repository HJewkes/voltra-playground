import type { BLEAdapter } from '@voltras/node-sdk';
import { EventLog, type AppPhase, type LogStore, type UnitLabel } from './event-log';
import { UnitLink, type UnitStatus } from './unit-link';

export const RUN_LENGTH_MS = 60 * 60_000;
const SCAN_MS = 10_000;
const UNITS: readonly UnitLabel[] = ['A', 'B'];

export interface FoundUnit {
  id: string;
  /** For the screen only. Never logged. */
  name: string;
  unit: UnitLabel | null;
}

export interface SessionStatus {
  now: number;
  scanning: boolean;
  scanFailed: boolean;
  found: readonly FoundUnit[];
  units: Record<UnitLabel, UnitStatus>;
  runEndsAt: number | null;
  marks: number;
  logSaveFailed: boolean;
}

/** All the screen is given. */
export interface LinkControls {
  subscribe(listener: () => void): () => void;
  status(): SessionStatus;
  scan(): Promise<void>;
  connect(deviceId: string): Promise<void>;
  disconnect(unit: UnitLabel): Promise<void>;
  startRun(): void;
  stopRun(): void;
  mark(): void;
  startCountingReadings(unit: UnitLabel): void;
  stopCountingReadings(unit: UnitLabel): void;
}

export interface SessionOptions {
  createAdapter: () => BLEAdapter;
  store: LogStore;
  now?: () => number;
}

export class LinkSession {
  readonly #log: EventLog;
  readonly #now: () => number;
  readonly #createAdapter: () => BLEAdapter;
  readonly #links: Record<UnitLabel, UnitLink>;
  readonly #listeners = new Set<() => void>();
  readonly #assigned = new Map<string, UnitLabel>();
  #found: { id: string; name: string }[] = [];
  #scanning = false;
  #scanFailed = false;
  #runEndsAt: number | null = null;
  #marks = 0;
  #status: SessionStatus;

  constructor({ createAdapter, store, now = Date.now }: SessionOptions) {
    this.#now = now;
    this.#createAdapter = createAdapter;
    this.#log = new EventLog(store, now);
    const link = (unit: UnitLabel) =>
      new UnitLink({ unit, createAdapter, log: this.#log, now, onChange: () => this.#changed() });
    this.#links = { A: link('A'), B: link('B') };
    this.#log.record('app_opened');
    this.#status = this.#snapshot();
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  status(): SessionStatus {
    return this.#status;
  }

  /** Call about once a second while the app is open. */
  tick(): void {
    for (const unit of UNITS) this.#links[unit].tick();
    if (this.#runEndsAt !== null && this.#now() >= this.#runEndsAt) this.#endRun('run_finished');
    this.#changed();
  }

  setAppPhase(phase: AppPhase): void {
    this.#log.setAppPhase(phase);
    this.#changed();
  }

  async scan(): Promise<void> {
    if (this.#scanning) return;
    this.#scanning = true;
    this.#scanFailed = false;
    this.#record('scan_started');
    try {
      const devices = await this.#createAdapter().scan(SCAN_MS);
      this.#remember(devices);
      this.#record('scan_finished', { count: devices.length });
    } catch {
      this.#scanFailed = true;
      this.#record('scan_failed');
    } finally {
      this.#scanning = false;
      this.#changed();
    }
  }

  async connect(deviceId: string): Promise<void> {
    const unit = this.#assigned.get(deviceId) ?? this.#freeLabel();
    if (!unit) return;
    this.#assigned.set(deviceId, unit);
    await this.#links[unit].connect(deviceId);
  }

  disconnect(unit: UnitLabel): Promise<void> {
    return this.#links[unit].disconnect();
  }

  startRun(): void {
    if (this.#runEndsAt !== null) return;
    for (const unit of UNITS) this.#links[unit].resetRunTotals();
    this.#runEndsAt = this.#now() + RUN_LENGTH_MS;
    this.#record('run_started');
  }

  stopRun(): void {
    if (this.#runEndsAt !== null) this.#endRun('run_stopped');
  }

  mark(): void {
    this.#marks += 1;
    this.#record('mark', { count: this.#marks });
  }

  startCountingReadings(unit: UnitLabel): void {
    this.#links[unit].startCountingReadings();
  }

  stopCountingReadings(unit: UnitLabel): void {
    this.#links[unit].stopCountingReadings();
  }

  logText(): string {
    return this.#log.text();
  }

  #endRun(event: 'run_finished' | 'run_stopped'): void {
    this.#runEndsAt = null;
    for (const unit of UNITS) {
      const { drops, largestGapMs } = this.#links[unit].runTotals();
      this.#log.record('run_drops', { unit, count: drops });
      this.#log.record('run_largest_gap', { unit, gapMs: largestGapMs });
    }
    this.#record(event);
  }

  #freeLabel(): UnitLabel | undefined {
    const taken = new Set(this.#assigned.values());
    return UNITS.find((unit) => !taken.has(unit));
  }

  /** A connected unit stops advertising, so a new scan must not drop it from the list. */
  #remember(devices: { id: string; name?: string | null }[]): void {
    const seen = new Set(devices.map(({ id }) => id));
    const kept = this.#found.filter(({ id }) => this.#assigned.has(id) && !seen.has(id));
    this.#found = [...kept, ...devices.map(({ id, name }) => ({ id, name: name ?? 'Unit' }))];
  }

  #record(...args: Parameters<EventLog['record']>): void {
    this.#log.record(...args);
    this.#changed();
  }

  #changed(): void {
    this.#status = this.#snapshot();
    for (const listener of this.#listeners) listener();
  }

  #snapshot(): SessionStatus {
    return {
      now: this.#now(),
      scanning: this.#scanning,
      scanFailed: this.#scanFailed,
      found: this.#found.map((f) => ({ ...f, unit: this.#assigned.get(f.id) ?? null })),
      units: { A: this.#links.A.status(), B: this.#links.B.status() },
      runEndsAt: this.#runEndsAt,
      marks: this.#marks,
      logSaveFailed: this.#log.saveFailed,
    };
  }
}

/**
 * Babel compiles `#private` fields to ordinary properties, so the session object itself would
 * lead the screen to the SDK client. This object holds only functions.
 */
export function controlsFor(session: LinkSession): LinkControls {
  return Object.freeze({
    subscribe: (listener: () => void) => session.subscribe(listener),
    status: () => session.status(),
    scan: () => session.scan(),
    connect: (deviceId: string) => session.connect(deviceId),
    disconnect: (unit: UnitLabel) => session.disconnect(unit),
    startRun: () => session.startRun(),
    stopRun: () => session.stopRun(),
    mark: () => session.mark(),
    startCountingReadings: (unit: UnitLabel) => session.startCountingReadings(unit),
    stopCountingReadings: (unit: UnitLabel) => session.stopCountingReadings(unit),
  });
}
