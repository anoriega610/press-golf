import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=fs.readFileSync(ROOT+'index.html','utf8'), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], shared=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const srv=makeServer(); srv.db.autoConfirm=true; srv.addUser('alex@example.com','Alex');
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://s.test/?demo=1#account',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{}; w.CSS={escape:s=>s};
  Object.defineProperty(w.navigator,'share',{value:async o=>shared.push(o.text)});
  w.STROKES_CONFIG={supabaseUrl:'x',supabaseAnonKey:'y'}; w.supabase={createClient:()=>srv.client()};
  w.addEventListener('error',e=>errs.push(e.message)); w.console.error=(...a)=>errs.push(a.map(x=>x?.message||String(x)).join(' ')); }});
const w=dom.window,d=w.document,T=s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim());
const click=async(s,ms=100)=>{const el=d.querySelector(s); if(!el) throw new Error('missing '+s+' on '+w.location.hash); el.click(); await wait(ms);};
const local=()=>JSON.parse(w.localStorage.getItem('strokes-v1'));
await wait(150); d.querySelector('#acEmail').value='alex@example.com'; d.querySelector('#acPass').value='golf123'; d.querySelector('#authForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(500);
// play two rounds with the sample players (a live link on the first)
async function playRound(share){
  w.location.hash='#round'; await wait(80);
  if (d.querySelector('[data-act=discardRound]')) { await click('[data-act=discardRound]'); await click('[data-act=discardRound]'); }
  await click('[data-act=pickFormat][data-f=four]'); await click('[data-act=pickEvent][data-e=single]'); {const sel=d.querySelector('#coursePick'); sel.value=[...sel.options].find(o=>o.value&&o.value!=='__none').value; sel.dispatchEvent(new w.Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,80));} await click('.stepnav .pri');
  if (share) await click('[data-act=shareLink][data-k=view]',700);
  for (let k=0;k<2;k++) await click('.stepnav .pri');
  await click('[data-act=startRound]',300);
  for(let h=0;h<18;h++){ d.querySelector(`.dots [data-h="${h}"]`).click(); await wait(4); for(let i=0;i<8;i++){ const b=[...d.querySelectorAll('[data-act=sc][data-d="1"]')][i]; if(b && b.parentElement.querySelector('output').textContent==='–'){ b.click(); await wait(3);} } }
  w.location.hash='#results'; await wait(100); if (d.querySelector('[data-act=postRound]')) await click('[data-act=postRound]',200);
  w.location.hash='#round'; await wait(100); await click('[data-act=finishRound]',1200);
}
await playRound(true);
w.location.hash='#handicap'; await wait(100); d.querySelector('#h-course').value='Torrey Pines · Blue'; d.querySelector('#h-date').value='2026-11-20'; d.querySelector('#h-score').value='85'; d.querySelector('#histForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(150);
await wait(900);
const L=local(); console.log('rounds', L.rounds.length, '| history', L.history.length, '| tied rid', L.rounds[0].rid && L.history.some(h=>h.rid===L.rounds[0].rid));
w.location.hash='#rounds'; await wait(150);
console.log('tiles:', T('.tile').join(' | '));
console.log('rows:', T('.rounds .rrow .rinfo b').length, '| first:', T('.rounds .rrow')[0]?.slice(0,120));
await click('[data-act=rdOpen]'); console.log('expanded:', T('.rtable tbody tr').join(' | '), '| note gone:', !T('.rrow.open .hint').length);
fs.writeFileSync(SHOTS+'_shot_rounds.html','<!doctype html>'+d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
const before=T('.rounds .rrow').length;
await click('[data-act=rdDelScore]'); console.log('score popup:', T('.modal').join('')); await click('.modal [data-m="1"]',200); console.log('after deleting a score-only row:', before,'→',T('.rounds .rrow').length, '|', T('.tile').join(' | '));
await click('[data-act=rdDelRound]'); console.log('round popup:', T('.modal h2')[0], '|', T('.modal li').join(' / '), '| focus on:', d.activeElement?.textContent);
fs.writeFileSync(SHOTS+'_shot_modal.html','<!doctype html>'+d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
await click('.modal [data-m="0"]'); console.log('cancel kept it:', T('.rounds .rrow').length, '| popup closed:', !d.querySelector('.modal'));
await click('[data-act=rdDelRound]'); d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await wait(50); console.log('esc closes:', !d.querySelector('.modal'));
await click('[data-act=rdDelRound]'); await click('.modal [data-m="1"]',1200);
const L2=local(); console.log('after deleting the round: rounds', L2.rounds.length, '| tied score left', L2.history.some(h=>h.rid===L.rounds[0].rid), '| posts', srv.db.posts.length, '| live', srv.db.live_rounds.length, '|', T('.tile').join(' | '));
console.log('ERRORS:', errs); process.exit(0);
