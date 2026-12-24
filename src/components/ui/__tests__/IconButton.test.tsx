import { fireEvent, render, screen } from '@testing-library/react-native';

import { IconButton } from '@/components/ui/IconButton';

// En nativo, NativeWind convierte en otro botón al `View` que lleve `active:`, y ese
// se queda con el toque: la campanita no abría nada en el iPhone.
it('con `active:`, lo de adentro no se queda con el toque', async () => {
  const onPress = jest.fn();
  await render(
    <IconButton icon="bell" accessibilityLabel="Avisos" onPress={onPress} className="rounded-full active:opacity-60" />,
  );
  const button = screen.getByRole('button');
  for (const child of button.children) {
    if (typeof child === 'string') continue;
    expect(String(child.props.className ?? '')).not.toContain('active:');
    expect(child.props.onStartShouldSetResponder).toBeUndefined();
  }
  await fireEvent.press(button);
  expect(onPress).toHaveBeenCalledTimes(1);
});
