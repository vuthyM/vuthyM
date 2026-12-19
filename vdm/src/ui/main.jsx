import { render } from 'preact';
import { useState } from 'preact/hooks';
import { App } from './app.jsx';
import { Welcome } from './welcome.jsx';
import { startInstallSupport } from '../lib/install.js';
import { apply as applyBackground } from '../lib/background.js';
import './styles.css';

startInstallSupport();
applyBackground().catch(() => {});

function Root() {
  const [store, setStore] = useState(null);
  const open = s => { window.__vdm = { store: s }; setStore(s); };
  return store ? <App store={store} onSwitch={() => { try { localStorage.removeItem('vdm:camp|' + store.vaultName); } catch (e) { /* storage off */ } window.__vdm = null; setStore(null); }} /> : <Welcome onOpen={open} />;
}
render(<Root />, document.getElementById('root'));
