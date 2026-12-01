import {JSDOM} from 'jsdom'; import fs from 'fs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=fs.readFileSync(ROOT+'index.html','utf8');
const courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[];
const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://strokes.test/?demo=1#round',beforeParse(w){
 w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{};
 w.addEventListener('error',e=>errs.push(e.message));}});
const w=dom.window,d=w.document,wait=ms=>new Promise(r=>setTimeout(r,ms));
const click=async s=>{const el=d.querySelector(s); if(!el) throw new Error('missing '+s); el.click(); await wait(15);};
const T=s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim());
await wait(80);
console.log('sample = live round view:', T('.seg button').join(','), '| edit btn:', !!d.querySelector('[data-act=editSetup]'));
// discard sample (two taps) -> setup mode with start bar
await click('[data-act=discardRound]'); console.log('first tap:', d.querySelector('[data-act=discardRound]').textContent);
await click('[data-act=discardRound]'); await wait(20);
console.log('after discard -> setup mode:', !!d.querySelector('.fmt'));
await click('[data-act=pickFormat][data-f=four]'); await click('[data-act=pickEvent][data-e=single]'); {const sel=d.querySelector('#coursePick'); sel.value=[...sel.options].find(o=>o.value&&o.value!=='__none').value; sel.dispatchEvent(new w.Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,80));} await click('.stepnav .pri'); await click('.stepnav .pri'); await click('.stepnav .pri'); console.log('start bar:', T('.startbar')[0]?.slice(0,90));
// add the other games
for (const t of ['stableford','medal','bestball']) { await click(`[data-act=addGame][data-t=${t}]`); }
// games is the last step now
await click('[data-act=startRound]'); await wait(20);
console.log('started -> enter mode, hole:', T('.hn')[0], '| seg on:', T('.seg button.on')[0]);
// play 18 holes: pseudo-random scores, wolf picks rotate
let seed=7; const rnd=()=> (seed=(seed*9301+49297)%233280)/233280;
for(let h=0;h<18;h++){
  await click(`.dots [data-h="${h}"]`);
  const n=d.querySelectorAll('[data-act=sc][data-d="1"]').length;
  for(let i=0;i<n;i++){ d.querySelectorAll('[data-act=sc][data-d="1"]')[i].click(); await wait(3);
    const extra=Math.floor(rnd()*3)-1; for(let k=0;k<Math.abs(extra);k++){ d.querySelectorAll(`[data-act=sc][data-d="${extra>0?1:-1}"]`)[i].click(); await wait(3);} }
  const picks=[...d.querySelectorAll('[data-act=wolf]')]; if(picks.length){ picks[h%picks.length].click(); await wait(5);} }
// scorecard view
await click('[data-act=rmode][data-m=card]'); console.log('scorecard rows:', d.querySelectorAll('table.sc tr').length);
// games view
await click('[data-act=rmode][data-m=games]');
const sheets={}; for(const sec of d.querySelectorAll('main section.card')){ const h=sec.querySelector('h2')?.textContent; const foot=[...sec.querySelectorAll('tfoot td')].map(t=>t.textContent.trim()); const rows=sec.querySelectorAll('tbody tr').length; if(h) sheets[h]={foot,rows,line:sec.querySelector('p b')?.textContent}; }
console.log(JSON.stringify(sheets,null,0).slice(0,1500));
// compare with Pay tab per-game money/values
w.location.hash='#results'; await wait(30);
const pay={}; for(const sec of d.querySelectorAll('main section.card')){ const h=sec.querySelector('h2')?.textContent; const rows=[...sec.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.textContent.trim())); if(h&&rows.length) pay[h]=rows; }
console.log('PAY', JSON.stringify(pay).slice(0,1500));
console.log('finish button:', !!d.querySelector('[data-act=finishRound]'));
w.location.hash='#round'; await wait(20); await click('[data-act=finishRound]'); await wait(20);
console.log('after finish -> hash:', w.location.hash, '| home season card:', T('main section h2').join(','));
w.location.hash='#round'; await wait(20); console.log('round tab now setup:', !!d.querySelector('[data-act=startRound]'));
console.log('old links: #setup ->', (w.location.hash='#setup', await wait(20), !!d.querySelector('#coursePick')));
console.log('ERRORS:', errs);

process.exit(0);
