import type { UnitStatus } from '../link/unit-link';

export const seconds = (ms: number): string => `${Math.max(0, Math.round(ms / 1000))} s`;

export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const FAILURES: Record<string, string> = {
  CONNECTION_REFUSED: 'The unit did not accept. Accept on the unit, then tap Connect again.',
  CONNECTION_LOST: 'The link dropped while connecting. Tap Connect to try again.',
};

export function describeLink(status: UnitStatus): string {
  if (status.phase === 'connecting') return 'Connecting. Accept on the unit if it asks.';
  if (status.phase === 'connected') return status.quiet ? 'Connected, but no answer' : 'Connected';
  if (status.failure === null) return 'Disconnected';
  const reason = FAILURES[status.failure] ?? 'Could not connect. Check Bluetooth and try again.';
  return `Disconnected. ${reason}`;
}

export function describeLastHeard(status: UnitStatus, now: number): string {
  if (status.lastHeardAt === null) return 'Last heard: never';
  return `Last heard: ${seconds(now - status.lastHeardAt)} ago`;
}
