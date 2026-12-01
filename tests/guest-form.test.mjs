import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=fs.readFileSync(ROOT+'index.html','utf8'), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], shared=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const srv=makeServer(); srv.db.autoConfirm=true; srv.addUser('alex@example.com','Alex');
function device(nm,url){ const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:url||'https://s.test/?demo=1#account',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{}; w.CSS={escape:s=>s}; w.open=()=>{};
  Object.defineProperty(w.navigator,'share',{value:async o=>shared.push(o.text)});
  w.STROKES_CONFIG={supabaseUrl:'x',supabaseAnonKey:'y'}; w.supabase={createClient:()=>srv.client()};
  w.addEventListener('error',e=>errs.push(nm+': '+e.message)); w.console.error=(...a)=>errs.push(nm+' console: '+a.map(x=>x?.message||String(x)).join(' ')); }});
  const w=dom.window,d=w.document; return {w,d,T:s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim()),
    click:async(s,ms=80)=>{const el=d.querySelector(s); if(!el) throw new Error(nm+' missing '+s); el.click(); await wait(ms);},
    sub:async s=>{d.querySelector(s).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(300);}, local:()=>JSON.parse(w.localStorage.getItem('strokes-v1'))}; }
const A=device('alex'); await wait(120); A.d.querySelector('#acEmail').value='alex@example.com'; A.d.querySelector('#acPass').value='golf123'; await A.sub('#authForm'); await wait(200);
A.w.location.hash='#round'; await wait(60); await A.click('[data-act=discardRound]'); await A.click('[data-act=discardRound]');
await A.click('[data-act=pickFormat][data-f=four]'); await A.click('[data-act=pickEvent][data-e=single]'); {const sel=A.d.querySelector('#coursePick'); sel.value=[...sel.options].find(o=>o.value&&o.value!=='__none').value; sel.dispatchEvent(new A.w.Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,80));} await A.click('.stepnav .pri');
await A.click('[data-act=shareLink][data-k=join]',500); const url=shared.pop().match(/https:\S+/)[0];
const J=device('jack',url); await wait(400);
console.log('visibility:', J.d.visibilityState, '| form fields:', [...J.d.querySelectorAll('#joinForm input')].map(i=>i.id).join(','));
const nm=J.d.querySelector('#jnName'); nm.focus(); nm.value='Jac'; nm.setSelectionRange(3,3); J.d.querySelector('#jnGhin').value='1234567';
await wait(9000);
await A.click('.stepnav .pri',400);
const nm2=J.d.querySelector('#jnName');
console.log('after refreshes: name =', JSON.stringify(nm2.value), '| ghin =', J.d.querySelector('#jnGhin').value, '| focused:', J.d.activeElement===nm2, '| caret:', nm2.selectionStart, '| page redrew:', nm2!==nm);
nm2.value='Jack'; await J.sub('#joinForm'); console.log('jack:', J.T('main h2')[0]);
await wait(9000);
const jp=A.local().players.find(p=>p.name==='Jack'); console.log('host has Jack ghin:', jp?.ghin, '| on:', A.T('.wizhead h1')[0], '| check button:', A.T('[data-act=checkGhin]').join(','));
await A.click('[data-act=step][data-s=players]'); console.log('check button:', A.T('[data-act=checkGhin]').join(',')); await A.click('[data-act=checkGhin]'); console.log('note:', A.T('main .hint').find(t=>/Golfer Lookup/.test(t)));
console.log('ERRORS:', errs); process.exit(0);
