/* Page-to-page slide, like swiping through photos: the page you are leaving is copied, and the copy slides off one side while the new page slides in from the other.
   Call slideAway(dir) just before the page changes (dir 1 = the new page is further right, so the old one leaves to the left). The copy is only a picture:
   it cannot be clicked or focused and is thrown away when the slide ends. Effects Off (or reduced motion, the first-time default): nothing moves. */
import { fxOn, busy } from './fx.js';
const MS = 420;
let timer = 0;

function end() {
  clearTimeout(timer);
  document.querySelectorAll('.frame > .ghost').forEach(g => g.remove());
  const f = document.querySelector('.frame'); if (f) delete f.dataset.slide;
}

export function slideAway(dir) {
  try {
    end();
    if (!fxOn()) return;
    const frame = document.querySelector('.frame'); if (!frame) return;
    const ghost = document.createElement('div');
    ghost.className = frame.className + ' ghost'; ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
    for (const c of [...frame.children]) {
      if (c.matches('.atlas, .pill, .toast, .ghost, .modal-bg, .ps, .qf-bg, .fx')) continue;
      const k = c.matches('.top') ? c.cloneNode(false) : c.cloneNode(true);   // the bar does not move, so its copy is an empty placeholder that keeps the grid row
      const a = [c, ...c.querySelectorAll('*')], b = [k, ...k.querySelectorAll('*')];
      for (let i = 0; i < a.length && i < b.length; i++) {
        if (a[i].scrollTop || a[i].scrollLeft) { b[i].dataset.st = a[i].scrollTop; b[i].dataset.sl = a[i].scrollLeft; }   // remember how far each list was scrolled
        b[i].removeAttribute('id'); b[i].removeAttribute('name'); b[i].removeAttribute('autofocus');
      }
      if (c.matches('.top')) k.style.visibility = 'hidden';   // keeps the grid row so the page copy sits where the real one is
      ghost.appendChild(k);
    }
    ghost.style.setProperty('--dir', String(dir)); busy(MS + 80);
    frame.dataset.slide = dir > 0 ? 'fwd' : 'back';
    frame.appendChild(ghost);
    ghost.querySelectorAll('[data-st],[data-sl]').forEach(el => { el.scrollTop = Number(el.dataset.st) || 0; el.scrollLeft = Number(el.dataset.sl) || 0; });
    timer = setTimeout(end, MS + 60);
  } catch (e) { end(); }
}
