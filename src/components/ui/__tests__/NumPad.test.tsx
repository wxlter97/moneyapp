import { useState } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { NumPad } from '../NumPad';

function Host() {
  const [value, setValue] = useState('0.00');
  return (
    <>
      <Text testID="value">{value}</Text>
      <NumPad onChange={setValue} />
    </>
  );
}

it('acumula desde los centavos sin perder toques seguidos, y borra el último', async () => {
  await render(<Host />);
  const press = (k: string) => screen.getByLabelText(k);
  const keys = [press('1'), press('2'), press('5'), press('0')];
  await act(async () => {
    for (const key of keys) void fireEvent.press(key);
  });
  expect(screen.getByTestId('value').props.children).toBe('12.50');
  await fireEvent.press(press('Borrar'));
  expect(screen.getByTestId('value').props.children).toBe('1.25');
  await fireEvent.press(press('00'));
  expect(screen.getByTestId('value').props.children).toBe('125.00');
});
