import { Component, h } from 'preact';

/* Draw a component again only when what it is given has changed (a small stand-in for React's memo, so the whole compatibility layer is not needed). */
export const shallowSame = (a, b) => { for (const k in a) if (a[k] !== b[k]) return false; for (const k in b) if (!(k in a)) return false; return true; };
export function memo(C, same = shallowSame) {
  class Memo extends Component {
    shouldComponentUpdate(next) { return !same(this.props, next); }
    render(p) { return h(C, p); }
  }
  Memo.displayName = 'Memo(' + (C.displayName || C.name || 'C') + ')';
  return Memo;
}
