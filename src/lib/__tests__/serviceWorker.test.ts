import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/**
 * Un navegador sólo tiene UN service worker activo por alcance, y el último
 * `register()` reemplaza al anterior. Cuando el push vivía en un worker aparte, cada
 * apertura de la app lo pisaba con `sw.js` (que no manejaba `push`) y los avisos se
 * perdían sin ningún error. Estos tests fijan las dos cosas que lo evitan.
 */
describe('service worker de la PWA', () => {
  it('sw.js muestra el aviso cuando llega un push', () => {
    const sw = read('public/sw.js');
    expect(sw).toMatch(/addEventListener\(\s*'push'/);
    expect(sw).toMatch(/showNotification/);
    expect(sw).toMatch(/addEventListener\(\s*'notificationclick'/);
  });

  describe('al tocar un aviso', () => {
    const importNotice = { type: 'email_import_pending', log_id: 'a1', workspace: 'w1' };
    const importPath = '/import/a1?workspace=w1';

    async function tap(data: unknown, windows: unknown[]) {
      const handlers: Record<string, (event: unknown) => void> = {};
      const openWindow = jest.fn();
      const self = {
        addEventListener: (name: string, fn: (event: unknown) => void) => (handlers[name] = fn),
        clients: { matchAll: async () => windows, openWindow },
      };
      new Function('self', 'caches', 'fetch', read('public/sw.js'))(self, {}, jest.fn());
      let done: unknown;
      handlers.notificationclick({
        notification: { close: jest.fn(), data },
        waitUntil: (p: unknown) => (done = p),
      });
      await done;
      return openWindow;
    }

    it('el de una importación la abre, y los demás abren la app', async () => {
      expect(await tap(importNotice, [])).toHaveBeenCalledWith(importPath);
      const registered = { ...importNotice, type: 'import_registered' };
      expect(await tap(registered, [])).toHaveBeenCalledWith(importPath);
      expect(await tap({ type: 'import_failed' }, [])).toHaveBeenCalledWith('/imports?history=1');
      expect(await tap({ type: 'weekly_summary' }, [])).toHaveBeenCalledWith('/');
    });

    it('con la app ya abierta usa esa ventana', async () => {
      const navigate = jest.fn().mockRejectedValue(new Error('de otro worker'));
      const client = { focus: jest.fn(), navigate };
      client.focus.mockResolvedValue(client);
      expect(await tap(importNotice, [client])).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(importPath);
      await tap({ type: 'test' }, [client]);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(client.focus).toHaveBeenCalledTimes(2);
    });
  });

  it('todo lo que registra un worker registra el mismo script', () => {
    const registered = new Set<string>();
    for (const file of ['src/lib/webPush.ts', 'scripts/pwa-postbuild.js']) {
      for (const match of read(file).matchAll(/serviceWorker\s*\.register\(\s*'([^']+)'/g)) {
        registered.add(match[1]);
      }
    }
    expect([...registered]).toEqual(['/sw.js']);
  });

  it('push-worker.js (obsoleto) carga sw.js en vez de tener su propio código', () => {
    expect(read('public/push-worker.js')).toMatch(/importScripts\(\s*'\/sw\.js'\s*\)/);
  });
});
