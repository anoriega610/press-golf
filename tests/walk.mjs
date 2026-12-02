// Walk the Play setup to a step by answering each screen with the usual choice
// (Foursome, or Multi-group for 6+; Single round, the first course, default tees and teams). Tests share it so the step order
// can change without editing every test.
const TITLES = { players: /Who's Playing/i, format: /One Group or Several/i, event: /One Round or Several/i, course: /Where Are You Playing/i,
  tees: /Pick Everyone's Tees/i, teams: /Singles or Teams/i, games: /Pick Your Games/i, cup: /Ryder Cup/i, pairings: /Groups|Pairings/i, when: /Tee Time/i, invite: /Invite Your Group/i };
export const stepOf = d => { const h = d.querySelector('.wizhead h1')?.textContent || ''; return Object.keys(TITLES).find(k => TITLES[k].test(h)) || null; };
export async function walkTo(d, w, target, opts = {}) {
  const wait = ms => new Promise(r => setTimeout(r, ms)), tap = async s => { const el = d.querySelector(s); if (!el) throw new Error('walkTo: missing ' + s + ' on ' + stepOf(d)); el.click(); await wait(opts.ms || 80); };
  for (let n = 0; n < 14; n++) { if (process.env.WALK_DEBUG) console.log('walk at', stepOf(d));
    const cur = stepOf(d);
    if (cur === target || (target === 'start' && (d.querySelector('[data-act=startRound]') || (!['format', 'event'].includes(cur) && !d.querySelector('.stepnav .pri'))))) return cur;   // 'start' = the last step
    if (cur === 'format') { const want = opts.format || 'four', el = d.querySelector(`[data-act=pickFormat][data-f=${want}]`);
      await tap(`[data-act=pickFormat][data-f=${el && !el.disabled ? want : want === 'four' ? 'multi' : 'four'}]`); }   // 6+ players can't be one group
    else if (cur === 'event') await tap(opts.league ? `[data-act=pickEvent][data-league="${opts.league}"]` : `[data-act=pickEvent][data-e=${opts.event || 'single'}]`);
    else if (cur === 'course') {
      const sel = d.querySelector('#coursePick');
      if (sel && (sel.value === '__none' || sel.value === '' || opts.repick)) { sel.value = [...sel.options].find(o => o.value && o.value !== '__none').value; sel.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(100); }
      await tap('.stepnav .pri');
    }
    else { const nx = d.querySelector('.stepnav .pri'); if (!nx || nx.disabled) throw new Error(`walkTo ${target}: stuck on ${cur} (${d.querySelector('.stepnav + .hint')?.textContent || 'no Next'})`); await tap('.stepnav .pri'); }
  }
  throw new Error('walkTo: never reached ' + target);
}
