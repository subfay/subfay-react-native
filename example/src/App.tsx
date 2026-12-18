import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { LogPanel, LogProvider } from './log';
import { BalancesFlow } from './flows/BalancesFlow';
import { ConfigureFlow } from './flows/ConfigureFlow';
import { EntitlementsFlow } from './flows/EntitlementsFlow';
import { IdentifyFlow } from './flows/IdentifyFlow';
import { PaywallFlow } from './flows/PaywallFlow';
import { PurchaseFlow } from './flows/PurchaseFlow';
import { RestoreFlow } from './flows/RestoreFlow';

type FlowId = 'configure' | 'identify' | 'entitlements' | 'paywall' | 'purchase' | 'restore' | 'balances';

const flows: { id: FlowId; title: string; summary: string }[] = [
  { id: 'configure', title: '1. Configure', summary: 'Set up the SDK with your publishable key.' },
  { id: 'identify', title: '2. Identify', summary: 'Link the device to your user id.' },
  { id: 'entitlements', title: '3. Entitlements', summary: 'Read what the user has access to.' },
  { id: 'paywall', title: '4. Offering & paywall', summary: 'Show the paywall designed in the dashboard.' },
  { id: 'purchase', title: '5. Purchase', summary: 'Buy with the store, validate with Subfay.' },
  { id: 'restore', title: '6. Restore', summary: 'Bring back earlier purchases.' },
  { id: 'balances', title: '7. Balances', summary: 'Spend coins or credits.' },
];

export default function App() {
  const [flow, setFlow] = useState<FlowId | null>(null);
  const [configured, setConfigured] = useState(false);
  const current = flows.find((f) => f.id === flow);

  return (
    <SafeAreaProvider>
      <LogProvider>
        <SafeAreaView style={styles.root}>
          <StatusBar style="dark" />
          <View style={styles.header}>
            {current ? (
              <Pressable onPress={() => setFlow(null)} hitSlop={12}>
                <Text style={styles.back}>‹ Flows</Text>
              </Pressable>
            ) : null}
            <Text style={styles.title}>{current?.title ?? 'Subfay React Native example'}</Text>
          </View>
          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {!current
              ? flows.map((f) => {
                  const locked = f.id !== 'configure' && !configured;
                  return (
                    <Pressable key={f.id} style={[styles.item, locked && styles.locked]} onPress={() => setFlow(f.id)} disabled={locked}>
                      <Text style={styles.itemTitle}>{f.title}</Text>
                      <Text style={styles.itemSummary}>{locked ? 'Configure first.' : f.summary}</Text>
                    </Pressable>
                  );
                })
              : null}
            {flow === 'configure' ? <ConfigureFlow onConfigured={(ok) => { setConfigured(ok); if (ok) setFlow(null); }} /> : null}
            {flow === 'identify' ? <IdentifyFlow /> : null}
            {flow === 'entitlements' ? <EntitlementsFlow /> : null}
            {flow === 'paywall' ? <PaywallFlow /> : null}
            {flow === 'purchase' ? <PurchaseFlow /> : null}
            {flow === 'restore' ? <RestoreFlow /> : null}
            {flow === 'balances' ? <BalancesFlow /> : null}
          </ScrollView>
          <LogPanel />
        </SafeAreaView>
      </LogProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  header: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: '#E5E7EB', gap: 4 },
  back: { color: '#2563EB' },
  title: { fontSize: 18, fontWeight: '700' },
  body: { flex: 1 },
  item: { padding: 16, borderBottomWidth: 1, borderColor: '#F3F4F6' },
  locked: { opacity: 0.4 },
  itemTitle: { fontSize: 16, fontWeight: '600' },
  itemSummary: { color: '#6B7280', marginTop: 2 },
});
