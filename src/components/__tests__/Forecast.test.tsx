import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { MonthForecast, SavingsPlan, Wallet } from '@/api/types';
import { MonthForecastCard } from '@/components/MonthForecastCard';
import { SavingsGoalsCard } from '@/components/SavingsGoalsCard';
import { monthlyToReach, plansToShow } from '@/lib/goalPlan';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
const mockForecast = jest.fn();
jest.mock('@/api/queries', () => ({ useMonthForecast: () => ({ data: mockForecast() }) }));
const mockWallets = [
  { id: 'card', purpose: 'debt', kind: 'credit', currency: 'USD', is_default: true },
  { id: 'cash', purpose: 'spending', kind: 'cash', currency: 'USD', is_default: false },
] as Wallet[];
jest.mock('@/api/queries/lookups', () => ({ useAssignableWallets: () => ({ data: mockWallets }) }));

const forecast = (over: Partial<MonthForecast> = {}): MonthForecast => ({
  base_currency: 'USD', month_end: '2026-12-31', days_left: 10, available: '700.00', income: '0.00',
  bills: '50.00', savings: '0.00', daily_pace: '10.00', everyday: '90.00', unusual_count: 1,
  closing: '560.00', safe_daily: '65.00', safe_daily_basis: 'balance', ...over,
});
const plan = (over: Partial<SavingsPlan> = {}): SavingsPlan => ({
  wallet: 'trip', name: 'Viaje', currency: 'USD', goal_amount: '1000.00', goal_date: '2027-06-30',
  balance: '340.00', status: 'active', basis: 'date', months_left: 7, monthly: '100.00',
  contributed: '40.00', pending: '60.00', ...over,
});
const goals = (plans: SavingsPlan[]) =>
  render(<SavingsGoalsCard rows={[]} plans={plans} currency="USD" from="2026-12-01" to="2026-12-31" />);

beforeEach(() => jest.clearAllMocks());

describe('MonthForecastCard', () => {
  it('dice con cuánto cierra y abre el cálculo sin renglones en cero', async () => {
    mockForecast.mockReturnValue(forecast());
    await render(<MonthForecastCard currency="USD" />);
    expect(screen.getByText('A este ritmo cierras con')).toBeTruthy();
    expect(screen.getByText(/560\.00/)).toBeTruthy();
    expect(screen.queryByText('Tienes hoy')).toBeNull();
    await fireEvent.press(screen.getByText('A este ritmo cierras con'));
    expect(screen.getByText('Pagos pendientes')).toBeTruthy();
    expect(screen.queryByText('Por entrar')).toBeNull();
    expect(screen.getByText(/sin 1 compra excepcional/)).toBeTruthy();
  });

  it('avisa si el dinero no llega o el presupuesto se acabó', async () => {
    mockForecast.mockReturnValue(
      forecast({ closing: '-80.00', safe_daily: '0.00', safe_daily_basis: 'budget' }),
    );
    await render(<MonthForecastCard currency="USD" />);
    expect(screen.getByText('A este ritmo te van a faltar')).toBeTruthy();
    expect(screen.getByText(/Ya usaste tu presupuesto/)).toBeTruthy();
  });

  it('sin historial no inventa un cierre', async () => {
    mockForecast.mockReturnValue(forecast({ closing: null, daily_pace: null, everyday: null }));
    await render(<MonthForecastCard currency="USD" />);
    expect(screen.getByText(/Con una semana de movimientos/)).toBeTruthy();
    expect(screen.getByText(/Puedes gastar/)).toBeTruthy();
  });
});

describe('plan de metas', () => {
  it('«Apartar» deja lista la transferencia por lo que falta', async () => {
    await goals([plan()]);
    expect(screen.getByText(/para llegar en junio 2027/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Apartar para Viaje'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/transaction/new',
      params: expect.objectContaining({
        prefillType: 'transfer', prefillWallet: 'cash', prefillToWallet: 'trip', prefillAmount: '60.00',
      }),
    });
  });

  it('cumplida la cuota del mes, no pide más', async () => {
    await goals([plan({ contributed: '100.00', pending: '0.00' })]);
    expect(screen.getByText('Listo por este mes')).toBeTruthy();
    expect(screen.queryByText('Apartar')).toBeNull();
  });

  it('sin fecha invita a ponerla, y las alcanzadas no aparecen', async () => {
    await goals([plan({ status: 'no_plan', basis: null, monthly: null, pending: null })]);
    expect(screen.getByText(/Ponle una fecha/)).toBeTruthy();
    expect(plansToShow([plan({ status: 'reached' }), plan()])).toHaveLength(1);
  });

  it('calcula la cuota igual que el servidor', () => {
    expect(monthlyToReach(700, '2026-12-31', '2026-06-21')).toBe(100);
    expect(monthlyToReach(100, '2026-08-01', '2026-06-21')).toBe(33.34);
    expect(monthlyToReach(100, '2026-06-01', '2026-06-21')).toBeNull();
  });
});
