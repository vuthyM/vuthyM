/* vdm's own icon set: one 24-unit grid, a round 1.7 stroke, nothing borrowed. Each icon is a few lines on purpose, so it stays readable at 18px. */
const P = {
  home: <><path d="M4 11.2 12 4.5l8 6.7" /><path d="M6.2 9.8V19h11.6V9.8" /><path d="M10 19v-5h4v5" /></>,
  maps: <><path d="M3.8 7.2l5.4-2.4 5.6 2.4 5.4-2.4v12l-5.4 2.4-5.6-2.4-5.4 2.4z" /><path d="M9.200 4.800v12M14.800 7.200v12" /></>,
  planner: <><rect x="4" y="5.5" width="16" height="14" rx="2.6" /><path d="M4 10h16" /><path d="M8.5 3.8v3.4M15.5 3.8v3.4" /><path d="M8.5 14h2.6M13.4 14h2.1" /></>,
  notes: <><path d="M7 4.5h8.2L19 8.3V19a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 6 19V6A1.5 1.5 0 0 1 7 4.5Z" /><path d="M15 4.7V8.6h3.9" /><path d="M9 12.6h6M9 15.8h4" /></>,
  workshop: <><path d="M5 18.6 13.4 10.2" /><path d="M12 6.8l3.1-3 5 5-3 3.1" /><path d="M13.6 8.2 15.8 10.4" /><path d="M5.2 18.8l-.9 1.1" /></>,
  library: <><path d="M5 5v14.5" /><path d="M9.2 5v14.5" /><path d="M13 6.2l3.7-1.2 3.3 13.6-3.7 1.2Z" /></>,
  wiki: <><circle cx="12" cy="12" r="8" /><path d="M4.4 10.4h15.2M4.4 13.6h15.2" /><path d="M12 4c2.4 2.2 3.4 4.9 3.4 8s-1 5.8-3.4 8c-2.4-2.2-3.4-4.9-3.4-8s1-5.8 3.4-8Z" /></>,
};
export function Icon({ name }) {
  return <svg class="ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">{P[name]}</svg>;
}
