import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

/** One line in the on-screen log: what was called and what came back. */
export interface LogEntry {
  at: Date;
  kind: 'call' | 'ok' | 'error' | 'info';
  text: string;
}

interface LogApi {
  entries: LogEntry[];
  log: (kind: LogEntry['kind'], text: string, data?: unknown) => void;
  clear: () => void;
  /** Runs one SDK call, logging its name, its result and any error. */
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;
}

const LogContext = createContext<LogApi | null>(null);

function format(data: unknown): string {
  if (data === undefined) return '';
  if (data instanceof Error) return `${data.name}: ${data.message}`;
  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

export function LogProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = useState<LogEntry[]>([]);

  const log = useCallback((kind: LogEntry['kind'], text: string, data?: unknown) => {
    const body = data === undefined ? text : `${text}\n${format(data)}`;
    setEntries((prev) => [{ at: new Date(), kind, text: body }, ...prev].slice(0, 200));
  }, []);

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
      log('call', `→ ${label}`);
      try {
        const result = await fn();
        log('ok', `✓ ${label}`, result);
        return result;
      } catch (error) {
        log('error', `✗ ${label}`, error);
        return undefined;
      }
    },
    [log]
  );

  const api = useMemo(() => ({ entries, log, clear: () => setEntries([]), run }), [entries, log, run]);
  return <LogContext.Provider value={api}>{children}</LogContext.Provider>;
}

export function useLog(): LogApi {
  const api = useContext(LogContext);
  if (!api) throw new Error('useLog must be used inside <LogProvider>.');
  return api;
}

const colors: Record<LogEntry['kind'], string> = {
  call: '#4B5563',
  ok: '#047857',
  error: '#B91C1C',
  info: '#1D4ED8',
};

/** The log panel at the bottom of every flow screen. */
export function LogPanel() {
  const { entries } = useLog();
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Log</Text>
      <ScrollView style={styles.scroll}>
        {entries.length === 0 ? <Text style={styles.empty}>Run a step to see the calls here.</Text> : null}
        {entries.map((entry, i) => (
          <Text key={i} style={[styles.line, { color: colors[entry.kind] }]} selectable>
            {entry.at.toLocaleTimeString()} {entry.text}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#F9FAFB', height: 220 },
  title: { fontWeight: '600', paddingHorizontal: 12, paddingTop: 8 },
  scroll: { paddingHorizontal: 12 },
  empty: { color: '#9CA3AF', paddingVertical: 8 },
  line: { fontFamily: 'Courier', fontSize: 12, paddingVertical: 2 },
});
