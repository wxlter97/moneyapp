import { clamp } from '../clamp';

it('se queda dentro de los límites', () => {
  expect([clamp(-1, 0, 5), clamp(3, 0, 5), clamp(9, 0, 5)]).toEqual([0, 3, 5]);
});

it('es un worklet: los gestos la llaman desde el hilo de la interfaz', () => {
  expect(clamp).toHaveProperty('__workletHash');
});
