import { render } from 'preact';
import { openPractice } from '../lib/store.js';
import { App } from './app.jsx';
import './styles.css';

openPractice().then(store => {
  window.__vdm = { store };
  render(<App store={store} />, document.getElementById('root'));
});
