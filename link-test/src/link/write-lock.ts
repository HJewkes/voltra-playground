import type { BLEAdapter, ConnectionStateCallback, NotificationCallback } from '@voltras/node-sdk';

export const STATE_REQUEST_INTERVAL_MS = 15_000;

export class WriteRefusedError extends Error {
  constructor() {
    super('The write lock refused this write');
    this.name = 'WriteRefusedError';
  }
}

export interface WriteLockOptions {
  now: () => number;
  onRefused: () => void;
}

/**
 * `handshake` is the only phase that lets any write through. `firstRequest`
 * lets through the one state request the SDK sends when a connection opens, and
 * remembers it. `locked` lets through nothing but that same request again.
 */
type Phase = 'closed' | 'handshake' | 'firstRequest' | 'locked';

export class LockedAdapter implements BLEAdapter {
  readonly #inner: BLEAdapter;
  readonly #options: WriteLockOptions;
  #phase: Phase = 'closed';
  #stateRequest: Uint8Array | null = null;
  #lastRequestAt = 0;
  #permit = false;

  constructor(inner: BLEAdapter, options: WriteLockOptions) {
    this.#inner = inner;
    this.#options = options;
    inner.onConnectionStateChange((state) => {
      if (state === 'disconnecting' || state === 'disconnected') this.#close();
    });
  }

  /** Any connect options are dropped: one of them writes outside `write()`. */
  async connect(deviceId: string): Promise<void> {
    this.#phase = 'handshake';
    try {
      await this.#inner.connect(deviceId);
    } catch (error) {
      this.#close();
      throw error;
    }
  }

  handshakeDone(): void {
    if (this.#phase === 'handshake') this.#phase = 'firstRequest';
  }

  /** Allows one state request, if the last one is old enough. */
  permitStateRequest(): boolean {
    this.#permit = this.#phase === 'locked' && this.#intervalHasPassed();
    return this.#permit;
  }

  revokePermit(): void {
    this.#permit = false;
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.#admit(data)) {
      this.#options.onRefused();
      throw new WriteRefusedError();
    }
    await this.#inner.write(data);
  }

  scan(timeout: number) {
    return this.#inner.scan(timeout);
  }

  disconnect(): Promise<void> {
    this.#close();
    return this.#inner.disconnect();
  }

  onNotification(callback: NotificationCallback) {
    return this.#inner.onNotification(callback);
  }

  onConnectionStateChange(callback: ConnectionStateCallback) {
    return this.#inner.onConnectionStateChange(callback);
  }

  getConnectionState() {
    return this.#inner.getConnectionState();
  }

  isConnected(): boolean {
    return this.#inner.isConnected();
  }

  isLinkAlive(): boolean {
    return this.#inner.isLinkAlive();
  }

  #admit(data: Uint8Array): boolean {
    if (this.#phase === 'handshake') return true;
    if (this.#phase === 'firstRequest') {
      this.#stateRequest = data.slice();
      this.#phase = 'locked';
      this.#lastRequestAt = this.#options.now();
      return true;
    }
    if (!this.#permit || !this.#intervalHasPassed() || !this.#isStateRequest(data)) return false;
    this.#permit = false;
    this.#lastRequestAt = this.#options.now();
    return true;
  }

  #intervalHasPassed(): boolean {
    return this.#options.now() - this.#lastRequestAt >= STATE_REQUEST_INTERVAL_MS;
  }

  #isStateRequest(data: Uint8Array): boolean {
    const known = this.#stateRequest;
    return known !== null && known.length === data.length && known.every((b, i) => b === data[i]);
  }

  #close(): void {
    this.#phase = 'closed';
    this.#permit = false;
    this.#stateRequest = null;
  }
}
