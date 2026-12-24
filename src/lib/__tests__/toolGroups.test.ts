import { searchTools } from '../toolGroups';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const labels = (q: string, has?: (k: string) => boolean) => searchTools(q, has).map((t) => t.label);

describe('searchTools', () => {
  it('ignora tildes y mayúsculas, y pone primero lo que acierta en el nombre', () => {
    expect(labels('CATEGORIAS')[0]).toBe('Categorías');
    expect(labels('deudas')[0]).toBe('Plan de deudas');
  });

  it('busca también en la descripción', () => {
    expect(labels('csv')).toEqual(['Exportar datos']);
  });

  it('no devuelve nada sin texto, ni lo que el plan no trae', () => {
    expect(labels('  ')).toEqual([]);
    expect(labels('atajos', () => false)).not.toContain('Atajos');
  });
});
