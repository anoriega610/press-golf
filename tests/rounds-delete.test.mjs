import { appHtml } from './app.mjs';
import { walkTo } from './walk.mjs';
import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=appHtml(), courses=fs.readFileSync(ROOT+'courses.json','utf8');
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
  await walkTo(d, w, 'players');
  if (share) await click('[data-act=shareLink][data-k=view]',700);
  await walkTo(d, w, 'start');
  await click('[data-act=startRound]',300);
  for(let h=0;h<18;h++){ d.querySelector('[data-act=go][data-fill]').click(); await wait(6); }   // Next Hole keeps par for everyone
  w.location.hash='#results'; await wait(100); if (d.querySelector('[data-act=postRound]')) await click('[data-act=postRound]',200);
  w.location.hash='#round'; await wait(100); await click('[data-act=finishRound]',1200);
}
await playRound(true);
w.location.hash='#handicap'; await wait(100); d.querySelector('#h-course').value='Torrey Pines · Blue'; d.querySelector('#h-date').value='2026-11-20'; d.querySelector('#h-score').value='85'; d.querySelector('#histForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(150);
await wait(900);
const L=local(); console.log('rounds', L.rounds.length, '| history', L.history.length, '| tied rid', L.rounds[0].rid && L.history.some(h=>h.rid===L.rounds[0].rid));
console.log('reminders scheduled:', srv.db.pay_reminders.map(r => Math.round((Date.parse(r.due_at) - Date.now()) / 3600e3) + 'h').join(','), '|', srv.db.pay_reminders[0]?.body);
w.location.hash='#rounds'; await wait(150);
console.log('tiles:', T('.tile').join(' | '));
console.log('rows:', T('.rounds .rrow .rinfo b').length, '| first:', T('.rounds .rrow')[0]?.slice(0,120));
fs.writeFileSync(SHOTS+'_shot_rounds.html','<!doctype html>'+d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
const before=T('.rounds .rrow').length;
await click('[data-act=rdDelScore]'); console.log('score popup:', T('.modal').join('')); await click('.modal [data-m="1"]',200); console.log('after deleting a score-only row:', before,'→',T('.rounds .rrow').length, '|', T('.tile').join(' | '));
await click('.rounds .rrow a.rhead', 150); console.log('detail:', w.location.hash.startsWith('#rounds/'), '| group:', T('.rtable tbody tr').length, '| sections:', T('main h2').join(', '), '| settle:', T('main .chip').find(t => /open|paid|owed/i.test(t)));
fs.writeFileSync(SHOTS+'_shot_rounddetail.html','<!doctype html>'+d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
const mp = d.querySelector('[data-act=markPaid][data-v="1"]'); if (mp) { const k = mp.dataset.k; mp.click(); await wait(300); console.log('marked paid:', T('.paytx.paid .chip')[0], '| server mark:', srv.db.pay_marks.some(m => m.tx_key === k), '| reminders cleared:', !srv.db.pay_reminders.some(r => r.tx_key === k && !r.sent_at)); }
await click('[data-act=rdDelRound]'); console.log('round popup:', T('.modal h2')[0], '|', T('.modal li').join(' / '), '| focus on:', d.activeElement?.textContent);
fs.writeFileSync(SHOTS+'_shot_modal.html','<!doctype html>'+d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
await click('.modal [data-m="0"]'); console.log('cancel kept it:', local().rounds.length, '| popup closed:', !d.querySelector('.modal'));
await click('[data-act=rdDelRound]'); d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await wait(50); console.log('esc closes:', !d.querySelector('.modal'));
await click('[data-act=rdDelRound]'); await click('.modal [data-m="1"]',1200);
await wait(900); const L2=local(); console.log('back on list:', w.location.hash); console.log('after deleting the round: rounds', L2.rounds.length, '| tied score left', L2.history.some(h=>h.rid===L.rounds[0].rid), '| posts', srv.db.posts.length, '| live', srv.db.live_rounds.length, '|', T('.tile').join(' | '));
console.log('ERRORS:', errs); process.exit(0);
