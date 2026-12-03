import { appHtml } from './app.mjs';
import { walkTo, stepOf } from './walk.mjs';
import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=appHtml(), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], shared=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const srv=makeServer(); srv.db.autoConfirm=true; srv.addUser('alex@example.com','Alex');
function device(nm,url){ const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:url||'https://s.test/?demo=1#account',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{}; w.CSS={escape:s=>s}; w.open=()=>{};
  Object.defineProperty(w.navigator,'share',{value:async o=>shared.push(o.text)});
  w.STROKES_CONFIG={supabaseUrl:'x',supabaseAnonKey:'y'}; w.supabase={createClient:()=>srv.client()};
  w.addEventListener('error',e=>errs.push(nm+': '+e.message)); w.console.error=(...a)=>errs.push(nm+' console: '+a.map(x=>x?.message||String(x)).join(' ')); }});
  const w=dom.window,d=w.document; return {w,d,T:s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim()),
    click:async(s,ms=80)=>{const el=d.querySelector(s); if(!el) throw new Error(nm+' missing '+s+' on '+w.location.hash+' / '+[...d.querySelectorAll('.wizhead h1')].map(e=>e.textContent)); el.click(); await wait(ms);},
    set:async(s,v)=>{const el=d.querySelector(s); el.value=v; el.dispatchEvent(new w.Event('change',{bubbles:true})); await wait(60);},
    sub:async s=>{d.querySelector(s).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(300);}, local:()=>JSON.parse(w.localStorage.getItem('strokes-v1'))}; }
const dump=(D,n)=>fs.writeFileSync(SHOTS+'_shot_'+n+'.html','<!doctype html>'+D.d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
const head=D=>D.T('.wizhead span')[0]+' — '+D.T('.wizhead h1')[0];
const A=device('alex'); await wait(120); A.d.querySelector('#acEmail').value='alex@example.com'; A.d.querySelector('#acPass').value='golf123'; await A.sub('#authForm'); await wait(200);
A.w.location.hash='#round'; await wait(60); await A.click('[data-act=discardRound]'); await A.click('[data-act=discardRound]'); A.w.location.hash='#round'; await wait(60);
await A.click('[data-act=newPlan]'); console.log('1', head(A), '| steps:', A.T('.wizhead').join('').slice(0,0));
const day=new Date(Date.now()+3*864e5).toISOString().slice(0,10);
await A.set('[data-sched=date]',day); await A.set('[data-sched=time]','08:10'); await A.set('[data-sched=notes]','Meet at the range');
await A.click('.stepnav .pri'); console.log('2', head(A));
const sel=A.d.querySelector('#coursePick'); sel.value=[...sel.options].filter(o=>o.value)[2].value; sel.dispatchEvent(new A.w.Event('change',{bubbles:true})); await wait(80);
await A.click('.stepnav .pri',900); console.log('3', head(A));
console.log('invite page:', A.T('main .card h2')[0], '|', A.T('main .card .grid2 a, main .card .grid2 button').join(' / '), '| going:', A.T('main .list .fname').join(', '), '| bar:', A.T('.startbar b')[0]);
for (const k of ['skins','wolf','hilo']) { const b=A.d.querySelector(`[data-voteopt=${k}]`); b.checked=true; b.dispatchEvent(new A.w.Event('change',{bubbles:true})); await wait(120); }
console.log('vote shortlist:', A.T('.votepick .chk.on').join(', '), '| forecast line:', A.d.querySelectorAll('.wx').length);
await wait(1500);
await A.click('[data-act=shareLink][data-k=join]',500); const url=shared.pop().match(/https:\S+\?join=\S+/)[0]; console.log('link ok:', !!url);
dump(A,'plan_invite');
const J=device('jack',url); await wait(400); J.d.querySelector('#jnFirst').value='Jack'; J.d.querySelector('#jnLast').value='Ryan'; J.d.querySelector('#jnIdx').value='9.4'; await J.sub('#joinForm'); console.log('jack:', J.T('main h2')[0]);
console.log('jack vote card:', J.T('main h2')[1], '|', J.T('.votepick b').join(', '));
for (const k of ['skins','hilo']) { const b=J.d.querySelector(`[data-myvote=${k}]`); b.checked=true; b.dispatchEvent(new J.w.Event('change',{bubbles:true})); await wait(60); }
await J.click('[data-act=saveVote]',400); console.log('jack voted:', J.T('main .card .hint').find(t=>/saved/.test(t)));
const K=device('kim',url); await wait(400); K.d.querySelector('#jnFirst').value='Kim'; K.d.querySelector('#jnLast').value='Lee'; await K.sub('#joinForm');
{ const b=K.d.querySelector('[data-myvote=skins]'); b.checked=true; b.dispatchEvent(new K.w.Event('change',{bubbles:true})); await wait(60); await K.click('[data-act=saveVote]',400); }
const Sm=device('sam',url); await wait(400); Sm.d.querySelector('#jnFirst').value='Sam'; Sm.d.querySelector('#jnLast').value='Fox'; await Sm.click('[data-act=joinDecline]',300);
await wait(9000);
console.log('host invite going:', A.T('main .list .fname').join(', '), '| out:', A.T('main .card .hint').find(t=>/Can't make/.test(t)));
console.log('host tally:', A.T('main .card .hint').find(t=>/votes? so far/.test(t)));
console.log('codes before done:', JSON.stringify(A.local().round.codes)); await A.click('[data-act=planDone]'); console.log('plan codes:', JSON.stringify(A.local().plans[0]?.round.codes)); console.log('home:', A.w.location.hash, '|', A.T('.upcoming .plan-row .pinfo b')[0], '|', A.T('.upcoming .plan-row button').join(' / '));
dump(A,'plan_home');
await A.click('[data-act=planSetup]'); console.log('4', head(A));
await walkTo(A.d, A.w, 'tees'); console.log('6', head(A), '| playing:', A.T('.teerow:not(.everyone) .teewho b').join(', '));
await walkTo(A.d, A.w, 'games'); console.log('vote on games step:', A.T('.voteres h3')[0], '|', A.T('.voteres .hint')[0], '|', A.T('.voteres button')[0]);
const vb = A.d.querySelector('[data-act=useVote]'); console.log('vote button:', vb?.textContent); vb.click(); await wait(100);
await wait(800); console.log('games after vote:', A.local().round.games.map(g=>g.type).join(','), '|', A.T('.voteres .chip')[0]);
await walkTo(A.d, A.w, 'start'); console.log('8', head(A), '| bar:', A.T('.startbar button').join(' / '));
await A.click('[data-act=planDone]'); console.log('home again:', A.T('.upcoming .plan-row button').join(' / '));
const lr=srv.db.live_rounds.at(-1); console.log('server playing names:', lr.state.round.playing.map(id=>lr.state.players.find(p=>p.id===id)?.name).join(', '), '| sched:', lr.state.round.sched?.date, lr.state.round.sched?.time);
// calendar file for the round
globalThis.fetch=async()=>({json:async()=>[{id:lr.id,role:'view',course:lr.course,state:lr.state}]});
const ics=(await import(ROOT+'api/ics.js?x')).default; let out='';
await ics({query:{c:lr.share_code||'abcdefghijkl'},headers:{host:'s.test'}},{status(){return this;},setHeader(){},send(t){out=t;}});
console.log('ics:', out.split('\r\n').filter(l=>/^(SUMMARY|DTSTART|LOCATION)/.test(l)).join(' | '), '| playing line:', /Playing: Alex, Jack Ryan, Kim Lee/.test(out.replace(/\r\n /g,'').replace(/\\,/g,',').replace(/\\n/g,'\n')));
console.log('ERRORS:', errs); process.exit(0);
