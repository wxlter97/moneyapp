import { pickDefaultWallet } from '../lastWallet';

const w = (id: string, purpose: 'spending' | 'savings', is_default = false) => ({ id, purpose, is_default });

describe('pickDefaultWallet', () => {
  const wallets = [w('ahorro', 'savings'), w('banco', 'spending'), w('efectivo', 'spending')];

  it('la marcada por defecto gana a la última usada', () => {
    expect(pickDefaultWallet([...wallets, w('fija', 'spending', true)], 'efectivo')).toBe('fija');
  });
  it('sin marcada, propone la última usada', () => {
    expect(pickDefaultWallet(wallets, 'efectivo')).toBe('efectivo');
  });
  it('sin última (o si ya no existe), la primera de gasto y no una de ahorro', () => {
    expect(pickDefaultWallet(wallets)).toBe('banco');
    expect(pickDefaultWallet(wallets, 'borrada')).toBe('banco');
    expect(pickDefaultWallet([w('ahorro', 'savings')])).toBe('ahorro');
    expect(pickDefaultWallet([])).toBeNull();
  });
});
