import { fireEvent, render, screen } from '@testing-library/react-native';

import { router } from 'expo-router';

import type { BudgetRow } from '@/api/types';
import { BudgetProgressRow } from '@/components/BudgetProgressRow';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

const row = (overrides: Partial<BudgetRow>): BudgetRow => ({
  category: 'c1',
  category_name: 'Categoría',
  budgeted: '0.00',
  spent: '0.00',
  remaining: '0.00',
  provision: '0.00',
  is_savings: false,
  ...overrides,
});

const period = { from: '2026-12-01', to: '2026-12-31' };

describe('BudgetProgressRow', () => {
  it('con margen dice cuánto queda, sin alerta', async () => {
    await render(<BudgetProgressRow row={row({ budgeted: '10.00', spent: '4.00' })} />);
    expect(screen.queryByTestId('budget-row-alert')).toBeNull();
    expect(screen.getByText(/Quedan.*6\.00/)).toBeTruthy();
  });

  it('al 100% justo dice «Completo», no es un problema', async () => {
    await render(<BudgetProgressRow row={row({ budgeted: '225.00', spent: '225.00' })} />);
    expect(screen.queryByTestId('budget-row-alert')).toBeNull();
    expect(screen.getByText('Completo')).toBeTruthy();
  });

  it('excedida dice por cuánto y ofrece cubrirla', async () => {
    await render(
      <BudgetProgressRow row={row({ budgeted: '225.00', spent: '305.92' })} {...period} canCover />,
    );
    expect(screen.getByTestId('budget-row-alert')).toBeTruthy();
    expect(screen.getByText(/Te pasaste.*80\.92/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Cubrir: Categoría'));
    expect(router.push).toHaveBeenCalledWith('/budget-cover?category=c1&period_start=2026-12-01');
  });

  it('sin de dónde sacar no ofrece cubrir', async () => {
    await render(<BudgetProgressRow row={row({ budgeted: '10.00', spent: '12.00' })} {...period} />);
    expect(screen.queryByText('Cubrir')).toBeNull();
  });

  it('lo acumulado cuenta: no está excedida si alcanza', async () => {
    await render(
      <BudgetProgressRow row={row({ budgeted: '100.00', spent: '130.00', provision: '50.00' })} />,
    );
    expect(screen.getByText(/Quedan.*20\.00/)).toBeTruthy();
    expect(screen.getByText(/incluye.*50\.00.*acumulados/)).toBeTruthy();
  });

  it('sin presupuesto ofrece ponerle uno, sin alerta', async () => {
    await render(<BudgetProgressRow row={row({ spent: '120.38' })} {...period} />);
    expect(screen.queryByTestId('budget-row-alert')).toBeNull();
    expect(screen.getByText('Sin presupuesto')).toBeTruthy();
    expect(screen.getByText('Ponerle presupuesto')).toBeTruthy();
  });

  it('al 85% avisa que queda poco', async () => {
    await render(<BudgetProgressRow row={row({ budgeted: '100.00', spent: '85.00' })} />);
    expect(screen.getByTestId('budget-row-alert')).toBeTruthy();
  });
});
