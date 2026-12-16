/* A pretend campaign of a chosen size, for measuring: notes of mixed length, lots of [[links]], sessions with sections, a few images. */
export function bigVault(n = 1500, { linkEach = 6, words = 220 } = {}) {
  const files = {}; let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const kinds = [['NPCs', 'npc'], ['Locations', 'location'], ['Players', 'player'], ['Factions', 'faction'], ['Plot Threads', 'plot'], ['Items', 'item'], ['Sessions', 'session']];
  const names = []; for (let i = 0; i < n; i++) names.push('Note ' + i + ' ' + ['Aldric', 'Mira', 'Grond', 'Silas', 'Vael', 'Tamsin'][i % 6]);
  const para = i => Array.from({ length: words / 12 | 0 }, (_, k) => 'word' + ((i + k) % 97)).join(' ');
  for (let i = 0; i < n; i++) {
    const [folder, type] = kinds[i % kinds.length];
    const links = Array.from({ length: linkEach }, () => '[[' + names[(rnd() * n) | 0] + ']]').join(', ');
    const body = type === 'session'
      ? '# ' + names[i] + '\n\n## Prep\n\n> [!warning] MUST HAPPEN\n> - [ ] ' + para(i).slice(0, 40) + '\n\n## Scenes\n\n- [ ] ' + para(i).slice(0, 30) + '\n- [ ] ' + para(i + 1).slice(0, 30) + '\n\n## Secrets\n\n- [ ] ' + para(i).slice(0, 40) + ' — clue one; clue two\n\n' + Array.from({ length: 6 }, (_, k) => para(i + k) + ' ' + links).join('\n\n') + '\n'
      : '---\nrace: Human\nrole: Someone\nstatus: Alive\n---\n# ' + names[i] + '\n\n' + Array.from({ length: 4 }, (_, k) => para(i + k) + ' ' + links).join('\n\n') + '\n';
    files['Big/' + folder + '/' + names[i] + '.md'] = body;
  }
  return { files, names };
}
