import { appHtml } from './app.mjs';
import { walkTo, stepOf } from './walk.mjs';
import {JSDOM} from 'jsdom'; import fs from 'fs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=appHtml(), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://s.test/?demo=1#round',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{}; w.CSS={escape:s=>s};
  w.addEventListener('error',e=>errs.push(e.message)); w.console.error=(...a)=>errs.push(a.map(x=>x?.message||String(x)).join(' ')); }});
const w=dom.window,d=w.document,T=s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim());
const click=async(s,ms=60)=>{const el=d.querySelector(s); if(!el) throw new Error('missing '+s+' on '+T('.wizhead h1')[0]); el.click(); await wait(ms);};
const dump=n=>fs.writeFileSync(SHOTS+'_shot_'+n+'.html','<!doctype html>'+d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
const head=()=>T('.wizhead span')[0]+' — '+T('.wizhead h1')[0];
await wait(200);
await click('[data-act=discardRound]'); await click('[data-act=discardRound]');
console.log('play home:', T('.wizhead h1')[0], '|', T('main button').filter(t => /Start a Round|Schedule a Round|Continue Setup/.test(t)).join(', '));
await click('[data-act=playContinue]');
console.log(head());
await click('.stepnav .pri'); console.log(head());
console.log('format buttons:', [...d.querySelectorAll('[data-act=pickHow]')].map(b=>b.querySelector('b').textContent+(b.disabled?' (off)':'')).join(', '), '|', T('.wizhead p')[0]);
await click('[data-act=pickHow][data-v=four]'); console.log(head());
// choose a built-in course with several tees
const sel=d.querySelector('#coursePick'); const opts=[...sel.options].filter(o=>o.value); sel.value=opts[3].value; sel.dispatchEvent(new w.Event('change',{bubbles:true})); await wait(80);
console.log('course tees table:', T('.teetable tbody tr').slice(0,6).join(' | '));
dump('step_course');
await click('.stepnav .pri'); console.log(head());
console.log('tee rows:', T('.teerow .teewho').join(' | '));
const before=T('.teerow:not(.everyone) .teewho small')[1];
const btns=[...d.querySelectorAll('.teerow:not(.everyone)')][1].querySelectorAll('.teeopt'); btns[0].click(); await wait(60);
console.log('player 2 tees changed:', before, '→', T('.teerow:not(.everyone) .teewho small')[1], '| selected:', T('.teerow:not(.everyone):nth-of-type(3) .teeopt.on b').join(''));
const ev=[...d.querySelectorAll('.teerow.everyone .teeopt')]; ev.at(-1).click(); await wait(60);
console.log('everyone set:', [...d.querySelectorAll('.teerow:not(.everyone)')].map(r=>r.querySelector('.teeopt.on b')?.textContent.trim()).join(', '));
ev[1] && d.querySelectorAll('.teerow.everyone .teeopt')[1].click(); await wait(60);
dump('step_players');
await click('.stepnav .pri'); console.log(head());
await click('.stepnav .pri'); console.log(head());
// with 2 players: Multi-group is off and Singles or Teams is skipped
while (!/Who's Playing/.test(head())) await click('.stepnav button:first-child');
console.log('back at:', head());
for (let k = 0; k < 2; k++) { const c = [...d.querySelectorAll('[data-play]')].filter(x => x.checked).at(-1); c.checked=false; c.dispatchEvent(new w.Event('change',{bubbles:true})); await wait(60); }
await click('.stepnav .pri'); console.log('2 players format:', [...d.querySelectorAll('[data-act=pickHow]')].map(b=>b.querySelector('b').textContent+(b.disabled?' (off)':'')).join(', '));
await click('[data-act=pickHow][data-v=four]'); await click('.stepnav .pri'); await click('.stepnav .pri');
console.log('2 players after tees:', head());
console.log('strokes summary:', T('main h2').filter(t=>/Strokes/.test(t)).join(','), '| allowance control:', !!d.querySelector('#f-allow'), '| rows:', T('main .list li b').slice(0,4).join(', '));
dump('step_games');
console.log('ERRORS:', errs); process.exit(0);
