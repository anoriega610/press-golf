import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=fs.readFileSync(ROOT+'index.html','utf8'), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], shared=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const srv=makeServer(); srv.db.autoConfirm=true; srv.addUser('alex@example.com','Alex'); srv.addUser('nick@example.com','Nick'); srv.addUser('dan@example.com','Dan');
srv.db.profiles.find(p=>p.id==='u-nick').handicap_index=8.4; srv.db.profiles.find(p=>p.id==='u-dan').handicap_index=15.1;
srv.db.friendships.push({id:'f1',requester:'u-alex',addressee:'u-nick',status:'accepted'});
function device(nm,url){ const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:url||'https://s.test/?demo=1#account',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{}; w.CSS={escape:s=>s}; w.open=()=>{};
  Object.defineProperty(w.navigator,'share',{value:async o=>shared.push(o.text)});
  w.STROKES_CONFIG={supabaseUrl:'x',supabaseAnonKey:'y'}; w.supabase={createClient:()=>srv.client()};
  w.addEventListener('error',e=>errs.push(nm+': '+e.message)); w.console.error=(...a)=>errs.push(nm+' console: '+a.map(x=>x?.message||String(x)).join(' ')); }});
  const w=dom.window,d=w.document; return {w,d,T:s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim()),
    click:async(s,ms=150)=>{const el=d.querySelector(s); if(!el) throw new Error(nm+' missing '+s+' on '+w.location.hash); el.click(); await wait(ms);},
    sub:async s=>{d.querySelector(s).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(300);}, local:()=>JSON.parse(w.localStorage.getItem('strokes-v1'))}; }
const dump=(D,n)=>fs.writeFileSync(SHOTS+'_shot_'+n+'.html','<!doctype html>'+D.d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
const signIn=async(D,e)=>{ D.d.querySelector('#acEmail').value=e; D.d.querySelector('#acPass').value='golf123'; const c2=D.d.querySelector('#acPass2'); if(c2) c2.value='golf123'; if(D.d.querySelector('#acFirst')){ D.d.querySelector('#acFirst').value='Dan'; D.d.querySelector('#acLast').value='Test'; } await D.sub('#authForm'); await wait(400); };
// --- tee time boxes keep focus
const A=device('alex'); await wait(120); await signIn(A,'alex@example.com');
A.w.location.hash='#round'; await wait(60); await A.click('[data-act=discardRound]'); await A.click('[data-act=discardRound]'); A.w.location.hash='#home'; await wait(80);
await A.click('[data-act=newPlan]');
const dt=A.d.querySelector('#scDate'); dt.focus(); dt.value='2026-12-12'; dt.dispatchEvent(new A.w.Event('change',{bubbles:true})); await wait(100);
console.log('date box same element:', A.d.querySelector('#scDate')===dt, '| focused:', A.d.activeElement===dt, '| next disabled:', A.d.querySelector('.stepnav .pri').disabled, '|', A.T('#whenSum')[0]);
const tm=A.d.querySelector('#scTime'); tm.focus(); tm.value='07:50'; tm.dispatchEvent(new A.w.Event('change',{bubbles:true})); await wait(900);
console.log('time box same element:', A.d.querySelector('#scTime')===tm, '| focused:', A.d.activeElement===tm, '| next disabled:', A.d.querySelector('.stepnav .pri').disabled, '|', A.T('#whenSum')[0], '| saved:', A.local().round.sched.at);
dump(A,'when_box');
// --- groups
A.w.location.hash='#social'; await wait(300);
console.log('groups empty:', A.T('#groups-card .fempty')[0]?.slice(0,40));
await A.click('[data-act=grNew]'); A.d.querySelector('#grName').value='Saturday Foursome'; await A.sub('#groupForm'); await wait(200);
console.log('created:', A.T('#groups-card .gname b').join(','), '| open members:', A.T('#groups-card .gbody .fname').join(','));
await A.click('#groups-card .gadd summary',30); await A.click('[data-act=grInvite][data-f="u-nick"]',300); console.log('invite msg:', A.T('#groups-card p').join(' | '));
await A.click('[data-act=grShare]',200); const url=shared.pop().match(/https:\S+\?group=\S+/)[0]; console.log('link:', url.replace(/=.*/,'=…'));
// Nick accepts in the app
const N=device('nick'); await wait(120); await signIn(N,'nick@example.com'); N.w.location.hash='#social'; await wait(400);
console.log('nick sees invite:', N.T('#groups-card .grow.invited').join(''), '| note:', N.T('.notes li').find(t=>/group/.test(t))?.slice(0,60));
await N.click('#groups-card [data-act=grAccept]',400); console.log('nick after join:', N.T('#groups-card .gbody .fname').join(', '));
// Dan has no Strokes friendship; opens the link signed out
const Dn=device('dan',url); await wait(500);
console.log('dan lands on:', Dn.w.location.hash, '| banner:', Dn.T('.invite b')[0], '|', Dn.T('.invite .hint')[0]);
await signIn(Dn,'dan@example.com'); await wait(900);
console.log('dan after sign in:', Dn.w.location.hash, '|', Dn.T('#groups-card p').join(' '), '| members:', Dn.T('#groups-card .gbody .fname').join(', '), '| sees nick index:', Dn.T('#groups-card .gbody .fidx').join(','));
// Alex adds the group to a round
await wait(200); A.w.location.hash='#social'; await A.click('[data-act=syncNow]',600);
console.log('alex group:', A.T('#groups-card .gname small').join(' | '));
dump(A,'groups');
A.w.location.hash='#round'; await wait(100);
await A.click('[data-act=planDone]',100).catch(()=>{});
A.w.location.hash='#home'; await wait(80); await A.click('[data-act=newDraft]'); await A.click('[data-act=pickFormat][data-f=four]'); await A.click('[data-act=pickEvent][data-e=single]'); {const sel=A.d.querySelector('#coursePick'); sel.value=[...sel.options].find(o=>o.value&&o.value!=='__none').value; sel.dispatchEvent(new A.w.Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,80));} await A.click('.stepnav .pri');
console.log('players step group buttons:', A.T('.grouppick button').join(','));
await A.click('[data-act=grAddPlay]'); console.log('playing after group:', A.T('.teerow:not(.everyone) .teewho b').join(', '), '| notice:', A.T('.warn').find(t => /friend/.test(t)));
console.log('ERRORS:', errs); process.exit(0);
