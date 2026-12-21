import { render } from 'preact';
import { useState } from 'preact/hooks';
import { App } from './app.jsx';
import { Welcome } from './welcome.jsx';
import { startInstallSupport } from '../lib/install.js';
import { apply as applyBackground } from '../lib/background.js';
import { renderBlock } from '../lib/render.js';
import './styles.css';

startInstallSupport();
applyBackground().catch(() => {});
/* once the page is up and quiet, run the note renderer once on a sample so the first real note does not pay for starting it */
(window.requestIdleCallback || (f => setTimeout(f, 800)))(() => { try { renderBlock('# a\n\n- [ ] b **c** [[x]]\n\n> [!note] d\n> e', () => null); } catch (e) { /* ignore */ } });

function Root() {
  const [store, setStore] = useState(null);
  const open = s => { window.__vdm = { store: s }; setStore(s); };
  return store ? <App store={store} onSwitch={() => { try { localStorage.removeItem('vdm:camp|' + store.vaultName); } catch (e) { /* storage off */ } window.__vdm = null; setStore(null); }} /> : <Welcome onOpen={open} />;
}
render(<Root />, document.getElementById('root'));
