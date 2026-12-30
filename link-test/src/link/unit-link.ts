import { VoltraClient, VoltraSDKError, type BLEAdapter } from '@voltras/node-sdk';
import type { EventLog, UnitLabel } from './event-log';
import { GapMeter } from './gap-meter';
import { LockedAdapter } from './write-lock';

export const QUIET_AFTER_MS = 30_000;

export type LinkPhase = 'disconnected' | 'connecting' | 'connected';

export interface ReadingCount {
  active: boolean;
  count: number;
  largestGapMs: number;
}

export interface UnitStatus {
  phase: LinkPhase;
  lastHeardAt: number | null;
  quiet: boolean;
  requests: number;
  answered: number;
  refusedWrites: number;
  readings: ReadingCount | null;
  failure: string | null;
}

export interface RunTotals {
  drops: number;
  largestGapMs: number;
}

export interface UnitLinkOptions {
  unit: UnitLabel;
  createAdapter: () => BLEAdapter;
  log: EventLog;
  now: () => number;
  onChange: () => void;
}

interface Connection {
  adapter: LockedAdapter;
  client: VoltraClient;
}

/** The only way this app makes an SDK client: behind the lock, locked once connected. */
export function openLockedClient(
  inner: BLEAdapter,
  now: () => number,
  onRefused: () => void
): Connection {
  const adapter = new LockedAdapter(inner, { now, onRefused });
  const client = new VoltraClient({ adapter, autoReconnect: false });
  client.onConnectionStateChange((state) => {
    if (state === 'connected') adapter.handshakeDone();
  });
  return { adapter, client };
}

export class UnitLink {
  readonly #options: UnitLinkOptions;
  #connection: Connection | null = null;
  #phase: LinkPhase = 'disconnected';
  #failure: string | null = null;
  #heard = new GapMeter();
  #messagesSinceRequest = 0;
  #requests = 0;
  #answered = 0;
  #refusedWrites = 0;
  #requestInFlight = false;
  #quiet = false;
  #readings: GapMeter | null = null;
  #readingsActive = false;
  #readingsLargestGap = 0;
  #runDrops = 0;
  #runLargestGap = 0;

  constructor(options: UnitLinkOptions) {
    this.#options = options;
  }

  status(): UnitStatus {
    return {
      phase: this.#phase,
      lastHeardAt: this.#heard.lastAt,
      quiet: this.#quiet,
      requests: this.#requests,
      answered: this.#answered,
      refusedWrites: this.#refusedWrites,
      readings: this.#readingStatus(),
      failure: this.#failure,
    };
  }

  async connect(deviceId: string): Promise<void> {
    if (this.#connection) return;
    const connection = this.#open();
    this.#failure = null;
    this.#phase = 'connecting';
    this.#record('connecting');
    try {
      await connection.client.connect({ id: deviceId, name: null, rssi: null });
    } catch (error) {
      if (this.#connection !== connection) return;
      this.#failure = error instanceof VoltraSDKError ? error.code : 'UNKNOWN';
      await this.#hangUp(connection);
    }
  }

  async disconnect(): Promise<void> {
    if (!this.#connection) return;
    const connection = this.#connection;
    this.#closed(connection, 'disconnected_by_tap');
    await connection.adapter.disconnect();
  }

  /** Call about once a second. Asks for state when the lock says it is time. */
  tick(): void {
    const connection = this.#connection;
    if (!connection || this.#phase !== 'connected') return;
    this.#noticeSilence();
    if (this.#requestInFlight || !connection.adapter.permitStateRequest()) return;
    this.#record('heard', { count: this.#messagesSinceRequest, gapMs: this.#sinceHeard() });
    void this.#requestState(connection);
  }

  startCountingReadings(): void {
    if (this.#phase !== 'connected') return;
    this.#readings = new GapMeter();
    this.#readingsActive = true;
    this.#record('listening_started');
  }

  stopCountingReadings(): void {
    if (!this.#readings || !this.#readingsActive) return;
    this.#readingsLargestGap = this.#readings.largestGap(this.#options.now());
    this.#readingsActive = false;
    this.#record('listening_finished', {
      count: this.#readings.count,
      gapMs: this.#readingsLargestGap,
    });
  }

  resetRunTotals(): void {
    this.#runDrops = 0;
    this.#runLargestGap = 0;
    if (this.#phase === 'connected') this.#heard = new GapMeter(this.#heard.lastAt);
  }

  runTotals(): RunTotals {
    return { drops: this.#runDrops, largestGapMs: this.#largestGap() };
  }

  #open(): Connection {
    const { createAdapter, now } = this.#options;
    const connection = openLockedClient(createAdapter(), now, () => this.#refused());
    const { adapter, client } = connection;
    client.onConnectionStateChange((state) => {
      if (state === 'connected' && this.#connection === connection) this.#connected();
    });
    client.onFrame(() => this.#readingArrived(connection));
    adapter.onNotification(() => this.#messageArrived(connection));
    adapter.onConnectionStateChange((state) => {
      if (state === 'disconnected') this.#closed(connection, 'connection_lost');
    });
    this.#connection = connection;
    return connection;
  }

  #connected(): void {
    this.#phase = 'connected';
    this.#heard = new GapMeter(this.#options.now());
    this.#requests = 1;
    this.#answered = 0;
    this.#messagesSinceRequest = 0;
    this.#quiet = false;
    this.#record('connected');
  }

  #closed(connection: Connection, reason: 'connection_lost' | 'disconnected_by_tap'): void {
    if (this.#connection !== connection) return;
    this.stopCountingReadings();
    const wasConnected = this.#phase === 'connected';
    if (wasConnected) this.#runLargestGap = this.#largestGap();
    if (wasConnected && reason === 'connection_lost') this.#runDrops += 1;
    this.#connection = null;
    this.#phase = 'disconnected';
    this.#requestInFlight = false;
    const failedToConnect = !wasConnected && reason === 'connection_lost';
    if (failedToConnect) this.#failure ??= 'CONNECTION_LOST';
    this.#record(failedToConnect ? 'connect_failed' : reason);
    // Later, so the client first sees the lost link itself and has nothing left to close.
    setTimeout(() => connection.client.dispose(), 0);
  }

  async #hangUp(connection: Connection): Promise<void> {
    this.#closed(connection, 'connection_lost');
    await connection.adapter.disconnect();
  }

  async #requestState(connection: Connection): Promise<void> {
    this.#requestInFlight = true;
    this.#requests += 1;
    this.#messagesSinceRequest = 0;
    try {
      await connection.client.refreshDeviceState();
    } catch {
      if (this.#connection === connection) {
        this.#record('request_failed');
        await this.#hangUp(connection);
      }
    } finally {
      connection.adapter.revokePermit();
      if (this.#connection === connection) this.#requestInFlight = false;
    }
  }

  #messageArrived(connection: Connection): void {
    if (this.#connection !== connection || this.#phase !== 'connected') return;
    if (this.#messagesSinceRequest === 0) this.#answered += 1;
    this.#messagesSinceRequest += 1;
    const gapMs = this.#sinceHeard();
    this.#heard.arrived(this.#options.now());
    if (gapMs <= QUIET_AFTER_MS && !this.#quiet) return;
    this.#quiet = false;
    this.#record('heard_again', { gapMs });
  }

  #readingArrived(connection: Connection): void {
    if (this.#connection !== connection || !this.#readingsActive) return;
    this.#readings?.arrived(this.#options.now());
  }

  #refused(): void {
    this.#refusedWrites += 1;
    this.#record('write_refused');
  }

  #noticeSilence(): void {
    if (this.#quiet || this.#sinceHeard() <= QUIET_AFTER_MS) return;
    this.#quiet = true;
    this.#record('no_answer', { gapMs: this.#sinceHeard() });
  }

  #sinceHeard(): number {
    const last = this.#heard.lastAt;
    return last === null ? 0 : this.#options.now() - last;
  }

  #largestGap(): number {
    if (this.#phase !== 'connected') return this.#runLargestGap;
    return Math.max(this.#runLargestGap, this.#heard.largestGap(this.#options.now()));
  }

  #readingStatus(): ReadingCount | null {
    if (!this.#readings) return null;
    const active = this.#readingsActive;
    const largestGapMs = active
      ? this.#readings.largestGap(this.#options.now())
      : this.#readingsLargestGap;
    return { active, count: this.#readings.count, largestGapMs };
  }

  #record(...[event, detail]: Parameters<EventLog['record']>): void {
    this.#options.log.record(event, { ...detail, unit: this.#options.unit });
    this.#options.onChange();
  }
}
