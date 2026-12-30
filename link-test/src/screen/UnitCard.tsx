import { StyleSheet, Text, View } from 'react-native';
import type { UnitLabel } from '../link/event-log';
import type { LinkControls } from '../link/link-session';
import type { ReadingCount, UnitStatus } from '../link/unit-link';
import { Button } from './Button';
import { describeLastHeard, describeLink } from './format';

interface UnitCardProps {
  unit: UnitLabel;
  status: UnitStatus;
  now: number;
  controls: LinkControls;
}

function Readings({ readings }: { readings: ReadingCount }) {
  const largest =
    readings.count > 1 ? `, largest gap ${(readings.largestGapMs / 1000).toFixed(1)} s` : '';
  return (
    <>
      <Text style={styles.line}>{`Readings: ${readings.count}${largest}`}</Text>
      {readings.count === 0 && (
        <Text style={styles.warning}>
          No readings yet. If this stays at 0 during the reps, stop this step and report it. This
          app will not send anything to start them.
        </Text>
      )}
    </>
  );
}

export function UnitCard({ unit, status, now, controls }: UnitCardProps) {
  const counting = status.readings?.active ?? false;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{`Unit ${unit}`}</Text>
      <Text style={styles.line}>{describeLink(status)}</Text>
      <Text style={styles.line}>{describeLastHeard(status, now)}</Text>
      <Text style={styles.line}>
        {`State requests: ${status.requests}, answered: ${status.answered}`}
      </Text>
      {status.refusedWrites > 0 && (
        <Text style={styles.warning}>{`Writes refused by the lock: ${status.refusedWrites}`}</Text>
      )}
      {status.readings && <Readings readings={status.readings} />}
      <Button
        label={counting ? `Stop counting ${unit}` : `Count readings ${unit}`}
        disabled={status.phase !== 'connected'}
        onPress={() =>
          counting ? controls.stopCountingReadings(unit) : controls.startCountingReadings(unit)
        }
      />
      <Button
        label={`Disconnect ${unit}`}
        disabled={status.phase === 'disconnected'}
        onPress={() => void controls.disconnect(unit)}
      />
    </View>
  );
}

export const styles = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 12, gap: 10, padding: 16 },
  title: { color: '#111111', fontSize: 22, fontWeight: '700' },
  line: { color: '#222222', fontSize: 17 },
  warning: { color: '#9a1c00', fontSize: 17, fontWeight: '600' },
});
