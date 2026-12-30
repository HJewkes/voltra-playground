import { Pressable, StyleSheet, Text } from 'react-native';

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

export function Button({ label, onPress, disabled = false }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (disabled || pressed) && styles.dim]}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: '#1f5fbf',
    borderRadius: 10,
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  dim: { opacity: 0.45 },
  label: { color: '#ffffff', fontSize: 18, fontWeight: '600', textAlign: 'center' },
});
