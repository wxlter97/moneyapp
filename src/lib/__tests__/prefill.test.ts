import type { Wallet } from '@/api/types';
import { pickSourceWallet } from '@/lib/prefill';

const wallet = (id: string, over: Partial<Wallet> = {}) =>
  ({ id, kind: 'bank', purpose: 'spending', is_archived: false, is_default: false, ...over }) as Wallet;

describe('pickSourceWallet', () => {
  const ahorro = wallet('ahorro', { purpose: 'savings' });
  const efectivo = wallet('efectivo');
  const tarjeta = wallet('tarjeta', { kind: 'credit', purpose: 'debt' });

  it('usa la cartera por defecto', () => {
    const porDefecto = wallet('defecto', { is_default: true });
    expect(pickSourceWallet([ahorro, efectivo, porDefecto], 'tarjeta')?.id).toBe('defecto');
  });

  it('sin una por defecto, prefiere una de gasto antes que un ahorro', () => {
    expect(pickSourceWallet([ahorro, tarjeta, efectivo], 'tarjeta')?.id).toBe('efectivo');
    expect(pickSourceWallet([ahorro, tarjeta], 'tarjeta')?.id).toBe('ahorro');
  });
});
