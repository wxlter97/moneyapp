import { AxiosError } from 'axios';

import { api } from '@/api/client';
import { sendOutbox, useOutboxStore, type OutboxItem } from '@/store/outbox';

const post = jest.spyOn(api, 'post');

const item = (id: string, over: Partial<OutboxItem> = {}): OutboxItem => ({
  id, userId: 1, workspaceId: 'ws', input: { wallet: 'w', amount: '5.00', date: '2026-12-24' }, ...over,
});
function failure(status?: number) {
  const err = new AxiosError('x');
  if (status) err.response = { status, data: { detail: 'La cartera ya no existe.' } } as never;
  return err;
}
const ids = () => useOutboxStore.getState().items.map((i) => i.id);

beforeEach(() => {
  post.mockReset().mockResolvedValue({ data: {} });
  useOutboxStore.setState({ items: [] });
});

it('envía lo de quien está adentro, con su id y su presupuesto', async () => {
  useOutboxStore.setState({ items: [item('a'), item('ajeno', { userId: 2 })] });
  expect(await sendOutbox(1)).toBe(1);
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(
    '/transactions/',
    expect.objectContaining({ client_id: 'a', amount: '5.00' }),
    { skipWorkspace: true, headers: { 'X-Workspace-ID': 'ws' } },
  );
  expect(ids()).toEqual(['ajeno']);
});

it.each([undefined, 401, 429, 503])('con un fallo pasajero (%s) no pierde nada', async (status) => {
  useOutboxStore.setState({ items: [item('a'), item('b')] });
  post.mockRejectedValue(failure(status));
  expect(await sendOutbox(1)).toBe(0);
  expect(post).toHaveBeenCalledTimes(1);
  expect(ids()).toEqual(['a', 'b']);
});

it('lo que el servidor rechaza queda con el motivo y no frena al resto', async () => {
  useOutboxStore.setState({ items: [item('a'), item('b')] });
  post.mockRejectedValueOnce(failure(400));
  expect(await sendOutbox(1)).toBe(1);
  expect(useOutboxStore.getState().items).toEqual([item('a', { error: 'La cartera ya no existe.' })]);
  // Solo no se reintenta; a pedido, sí.
  expect(await sendOutbox(1)).toBe(0);
  expect(await sendOutbox(1, true)).toBe(1);
  expect(ids()).toEqual([]);
});

it('dos envíos a la vez son uno', async () => {
  useOutboxStore.setState({ items: [item('a')] });
  await Promise.all([sendOutbox(1), sendOutbox(1)]);
  expect(post).toHaveBeenCalledTimes(1);
});
