import React, { useState } from 'react';
import { Subfay, useBalances } from '@subfay/react-native';

import { useLog } from '../log';
import { Button, Field, Row, Section } from '../ui';

/**
 * Consumable balances (coins, credits). The app can spend; granting needs the
 * secret key and belongs on your server.
 */
export function BalancesFlow() {
  const { run } = useLog();
  const { balances, refresh } = useBalances();
  const [productId, setProductId] = useState('coins');
  const [amount, setAmount] = useState('1');
  const [actionId, setActionId] = useState(`unlock-${Date.now()}`);

  return (
    <>
      <Section title="useBalances()">
        {balances.length === 0 ? <Row label="Balances" value="none" /> : null}
        {balances.map((b) => (
          <Row key={b.productId} label={b.productId} value={String(b.balance)} />
        ))}
        <Button kind="secondary" title="refresh()" onPress={refresh} />
      </Section>
      <Section
        title="Spend"
        hint="The idempotency key names the action, so a retry after a dropped response does not charge twice."
      >
        <Field label="Product id" value={productId} onChangeText={setProductId} />
        <Field label="Amount" value={amount} onChangeText={setAmount} />
        <Field label="Idempotency key" value={actionId} onChangeText={setActionId} />
        <Button
          title="consume(productId, amount, { idempotencyKey })"
          onPress={async () => {
            await run('Subfay.consume', () =>
              Subfay.consume(productId.trim(), Number(amount), { idempotencyKey: actionId.trim() })
            );
            await refresh();
          }}
        />
        <Button kind="secondary" title="New idempotency key" onPress={() => setActionId(`unlock-${Date.now()}`)} />
      </Section>
    </>
  );
}
