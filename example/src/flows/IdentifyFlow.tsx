import React, { useState } from 'react';
import { Text } from 'react-native';
import { Subfay } from '@subfay/react-native';

import { useLog } from '../log';
import { Button, Field, Section } from '../ui';

/**
 * Step 2: tell Subfay who the user is, with your own user id. The same id on
 * another device is the same customer, so purchases follow the user.
 */
export function IdentifyFlow() {
  const { run } = useLog();
  const [userId, setUserId] = useState('demo-user-1');

  return (
    <>
      <Section title="Identify" hint="Call after your own sign-in. Use your app's user id, not an email.">
        <Field label="App user id" value={userId} onChangeText={setUserId} />
        <Button title="identify(userId)" onPress={() => run('Subfay.identify', () => Subfay.identify(userId.trim()))} />
      </Section>
      <Section title="Who is signed in">
        <Button kind="secondary" title="getCurrentCustomer()" onPress={() => run('Subfay.getCurrentCustomer', () => Subfay.getCurrentCustomer())} />
        <Button
          kind="secondary"
          title="getCustomerProfile({ refresh: true })"
          onPress={() => run('Subfay.getCustomerProfile', () => Subfay.getCustomerProfile({ refresh: true }))}
        />
      </Section>
      <Section title="Sign out" hint="Clears the customer and the cached entitlements on this device.">
        <Button kind="secondary" title="logout()" onPress={() => run('Subfay.logout', () => Subfay.logout())} />
      </Section>
      <Section title="In your app">
        <Text selectable style={{ fontFamily: 'Courier', fontSize: 12 }}>
          {'await Subfay.identify(user.id);'}
        </Text>
      </Section>
    </>
  );
}
