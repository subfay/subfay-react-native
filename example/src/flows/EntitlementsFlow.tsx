import React, { useState } from 'react';
import { Text } from 'react-native';
import { Subfay, useEntitlements } from '@subfay/react-native';

import { useLog } from '../log';
import { Button, Field, Row, Section } from '../ui';

/**
 * Step 3: read access. Subfay's server decides what the user owns (from
 * validated store purchases); the app only reads the answer and never grants
 * access itself.
 */
export function EntitlementsFlow() {
  const { run } = useLog();
  const { entitlements, loading, isStale, error, refresh } = useEntitlements();
  const [key, setKey] = useState('premium');

  return (
    <>
      <Section title="useEntitlements()" hint="Starts from the cached value, then refreshes from the server.">
        <Row label="Active" value={loading ? '…' : entitlements.join(', ') || 'none'} />
        <Row label="Stale (offline cache)" value={String(isStale)} />
        {error ? <Text style={{ color: '#B91C1C' }}>{error.message}</Text> : null}
        <Button kind="secondary" title="refresh()" onPress={refresh} />
      </Section>
      <Section title="Check one entitlement">
        <Field label="Entitlement key" value={key} onChangeText={setKey} />
        <Button title="hasEntitlement(key)" onPress={() => run(`Subfay.hasEntitlement('${key}')`, () => Subfay.hasEntitlement(key.trim()))} />
      </Section>
      <Section title="Details" hint="Expiry dates and where each entitlement came from.">
        <Button kind="secondary" title="getEntitlementDetails()" onPress={() => run('Subfay.getEntitlementDetails', () => Subfay.getEntitlementDetails())} />
        <Button kind="secondary" title="syncEntitlements()" onPress={() => run('Subfay.syncEntitlements', () => Subfay.syncEntitlements())} />
      </Section>
    </>
  );
}
