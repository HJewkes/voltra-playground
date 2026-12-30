export type UnitLabel = 'A' | 'B';
export type AppPhase = 'active' | 'inactive' | 'background';

/** Every event the log can hold. A closed list, so no name or address can get in. */
export type LinkEvent =
  | 'app_opened'
  | 'app_state_changed'
  | 'scan_started'
  | 'scan_finished'
  | 'scan_failed'
  | 'connecting'
  | 'connected'
  | 'connect_failed'
  | 'disconnected_by_tap'
  | 'connection_lost'
  | 'heard'
  | 'no_answer'
  | 'heard_again'
  | 'request_failed'
  | 'write_refused'
  | 'run_started'
  | 'run_stopped'
  | 'run_finished'
  | 'run_drops'
  | 'run_largest_gap'
  | 'mark'
  | 'listening_started'
  | 'listening_finished';

export interface EventDetail {
  unit?: UnitLabel;
  count?: number;
  /** Written in seconds. */
  gapMs?: number;
}

/** Where rows are kept, so the log survives the app being closed. */
export interface LogStore {
  read(): string;
  append(row: string): void;
}

export const LOG_HEADER = 'time,unit,event,count,gap_seconds,app\n';

export class EventLog {
  readonly #store: LogStore;
  readonly #now: () => number;
  #appPhase: AppPhase = 'active';
  #unsaved = '';

  constructor(store: LogStore, now: () => number) {
    this.#store = store;
    this.#now = now;
  }

  get saveFailed(): boolean {
    return this.#unsaved !== '';
  }

  setAppPhase(phase: AppPhase): void {
    if (phase === this.#appPhase) return;
    this.#appPhase = phase;
    this.record('app_state_changed');
  }

  record(event: LinkEvent, { unit, count, gapMs }: EventDetail = {}): void {
    const time = new Date(this.#now()).toISOString();
    const gap = gapMs === undefined ? '' : (gapMs / 1000).toFixed(1);
    const row = [time, unit ?? '', event, count ?? '', gap, this.#appPhase].join(',');
    this.#save(`${row}\n`);
  }

  text(): string {
    return LOG_HEADER + this.#saved() + this.#unsaved;
  }

  /** A full disk must not stop the test, so rows that cannot be saved stay in memory. */
  #save(row: string): void {
    try {
      this.#store.append(this.#unsaved + row);
      this.#unsaved = '';
    } catch {
      this.#unsaved += row;
    }
  }

  #saved(): string {
    try {
      return this.#store.read();
    } catch {
      return '';
    }
  }
}
