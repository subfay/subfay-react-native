import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

export function Button({
  title,
  onPress,
  disabled,
  kind = 'primary',
}: {
  title: string;
  onPress: () => void | Promise<unknown>;
  disabled?: boolean;
  kind?: 'primary' | 'secondary';
}) {
  const [busy, setBusy] = React.useState(false);
  const press = async () => {
    setBusy(true);
    try {
      await onPress();
    } finally {
      setBusy(false);
    }
  };
  const off = disabled || busy;
  return (
    <Pressable
      onPress={press}
      disabled={off}
      style={[styles.button, kind === 'secondary' && styles.secondary, off && styles.disabled]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'secondary' ? '#111827' : '#fff'} />
      ) : (
        <Text style={[styles.buttonText, kind === 'secondary' && styles.secondaryText]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field(props: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secure?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={props.secure}
      />
    </View>
  );
}

export function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} selectable>
        {value}
      </Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  section: { padding: 16, borderBottomWidth: 1, borderColor: '#F3F4F6', gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  hint: { color: '#6B7280', fontSize: 13 },
  button: { backgroundColor: '#111827', borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  secondary: { backgroundColor: '#F3F4F6' },
  disabled: { opacity: 0.4 },
  buttonText: { color: '#fff', fontWeight: '600' },
  secondaryText: { color: '#111827' },
  field: { gap: 4 },
  label: { fontSize: 13, color: '#374151' },
  input: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 8, padding: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { color: '#6B7280' },
  rowValue: { flexShrink: 1, textAlign: 'right' },
});
