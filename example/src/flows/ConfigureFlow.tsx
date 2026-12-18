import React, { useState } from 'react';
import { Text } from 'react-native';
import { Subfay, type SubfayEnvironment } from '@subfay/react-native';

import { defaults } from '../config';
import { useLog } from '../log';
import { Button, Field, Row, Section } from '../ui';

/** Step 1: configure the SDK with the publishable key. Nothing else works before this. */
export function ConfigureFlow({ onConfigured }: { onConfigured: (ok: boolean) => void }) {
  const { run } = useLog();
  const [apiKey, setApiKey] = useState(defaults.apiKey);
  const [environment, setEnvironment] = useState<SubfayEnvironment>(defaults.environment);
  const [baseUrl, setBaseUrl] = useState(defaults.baseUrl ?? '');

  const configure = async () => {
    const done = await run(`Subfay.configure('${apiKey.slice(0, 12)}…', '${environment}')`, async () => {
      await Subfay.configure(apiKey.trim(), environment, baseUrl ? { baseUrl: baseUrl.trim() } : {});
      return { configured: true, isStale: Subfay.isStale };
    });
    onConfigured(!!done);
  };

  return (
    <>
      <Section
        title="Publishable key"
        hint="Dashboard → your app → API keys. pk_test_ for Sandbox, pk_live_ for Production. A secret sk_ key is refused."
      >
        <Field label="API key" value={apiKey} onChangeText={setApiKey} placeholder="pk_test_..." />
        <Field label="Base URL (optional)" value={baseUrl} onChangeText={setBaseUrl} placeholder="https://api.subfay.com" />
        <Row label="Environment" value={environment} />
        <Button
          kind="secondary"
          title={`Switch to ${environment === 'sandbox' ? 'production' : 'sandbox'}`}
          onPress={() => setEnvironment(environment === 'sandbox' ? 'production' : 'sandbox')}
        />
        <Button title="Configure" onPress={configure} disabled={!apiKey} />
      </Section>
      <Section title="In your app">
        <Text selectable style={{ fontFamily: 'Courier', fontSize: 12 }}>
          {"await Subfay.configure('pk_test_...', 'sandbox');"}
        </Text>
      </Section>
    </>
  );
}
