import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=fs.readFileSync(ROOT+'index.html','utf8'), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], shared=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const srv=makeServer(); srv.db.autoConfirm=true; srv.addUser('alex@example.com','Alex'); srv.addUser('nick@example.com','Nick'); srv.addUser('sam@example.com','Sam');
function device(nm,url){ const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:url||'https://s.test/?demo=1#account',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{}; w.CSS={escape:s=>s}; w.alert=m=>errs.push(nm+' alert: '+m);
  Object.defineProperty(w.navigator,'share',{value:async o=>shared.push(o.text)});
  w.STROKES_CONFIG={supabaseUrl:'x',supabaseAnonKey:'y'}; w.supabase={createClient:()=>srv.client()};
  w.addEventListener('error',e=>errs.push(nm+': '+e.message)); w.console.error=(...a)=>errs.push(nm+' console: '+a.map(x=>x?.message||String(x)).join(' ')); }});
  const w=dom.window,d=w.document; return {w,d,T:s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim()),
    click:async(s,ms=80)=>{const el=d.querySelector(s); if(!el) throw new Error(nm+' missing '+s+' @ '+w.location.hash); el.click(); await wait(ms);},
    sub:async s=>{d.querySelector(s).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(300);},
    local:()=>JSON.parse(w.localStorage.getItem('strokes-v1'))}; }
const dump=(D,n)=>fs.writeFileSync(SHOTS+'_shot_'+n+'.html','<!doctype html>'+D.d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
const signIn=async(D,e)=>{ D.d.querySelector('#acEmail').value=e; D.d.querySelector('#acPass').value='golf123'; const c2=D.d.querySelector('#acPass2'); if(c2) c2.value='golf123'; if(D.d.querySelector('#acFirst')){ D.d.querySelector('#acFirst').value='Sam'; D.d.querySelector('#acLast').value='Lee'; } await D.sub('#authForm'); await wait(200); };
srv.db.log=[]; const A=device('alex'); await wait(120); await signIn(A,'alex@example.com');
A.w.location.hash='#round'; await wait(60); await A.click('[data-act=discardRound]'); await A.click('[data-act=discardRound]');
await wait(800);
await A.click('[data-act=pickFormat][data-f=four]'); await A.click('[data-act=pickEvent][data-e=single]'); {const sel=A.d.querySelector('#coursePick'); sel.value=[...sel.options].find(o=>o.value&&o.value!=='__none').value; sel.dispatchEvent(new A.w.Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,80));} await A.click('.stepnav .pri');
await A.click('[data-act=shareLink][data-k=join]',500); const url=shared.pop().match(/https:\S+/)[0]; console.log('URL', url);
// 1) guest Jack
const J=device('jack',url); await wait(400);
console.log('guest page options:', J.T('#joinForm button').join(' / '), '| account buttons:', J.T('[data-act=joinWithAccount]').join(' / '));
dump(J,'join_guest'); J.d.querySelector('#jnName').value='Jack'; await J.sub('#joinForm'); dump(J,'join_done'); console.log('jack:', J.T('main h2')[0], '| get app:', J.T('.getapp b')[0]);
// 2) signed-in Nick: one tap
const N=device('nick'); await wait(120); await signIn(N,'nick@example.com'); N.d.querySelector('#pfIdx').value='8.1'; N.d.querySelector('#pfVenmo').value='nick-v'; await N.sub('#profileForm');
const N2=device('nick-link',url); await wait(400);
await N2.click('[data-act=joinWithAccount][data-m=signin]'); console.log('nick picks Sign in →', N2.w.location.hash, '| mode:', N2.T('#authForm button[type=submit]')[0]);
await signIn(N2,'nick@example.com'); await wait(900);
console.log('nick after signing in:', N2.w.location.hash, '|', N2.T('main h2')[0]);
srv.addUser('pat@example.com','Pat'); const Pt=device('pat',url); await wait(400); Pt.w.location.hash='#account'; await wait(80); await signIn(Pt,'pat@example.com'); Pt.d.querySelector('#pfIdx').value='12.4'; Pt.d.querySelector('#pfVenmo').value='pat-g'; await Pt.sub('#profileForm'); Pt.w.location.hash='#live'; await wait(600); dump(Pt,'join_me'); console.log('pat one-tap:', Pt.T('.frow.me .fname')[0], '|', Pt.T('[data-act=joinAsMe]')[0], '|', Pt.T('[data-act=joinGuestForm]')[0]); await Pt.click('[data-act=joinAsMe]',400); console.log('pat:', Pt.T('main h2')[0]);
// 3) Sam: create an account from the invite
const Sm=device('sam',url); await wait(400);
await Sm.click('[data-act=joinWithAccount][data-m=signup]'); console.log('sam goes to:', Sm.w.location.hash, '| banner:', Sm.T('.invite').join(''));
await signIn(Sm,'sam@example.com'); await wait(800);
console.log('sam after signup:', Sm.w.location.hash, '|', Sm.T('main h2')[0]);
await wait(800);
const names=()=>A.local().round.playing.map(id=>A.local().players.find(p=>p.id===id)?.name);
console.log('host round now:', names().join(', '));
const nickP=A.local().players.find(p=>/^Nick/.test(p.name) && p.friendId); console.log('nick linked to his account:', !!nickP, '| index', nickP?.index);
// play and finish
await A.click('.stepnav .pri'); await A.click('.stepnav .pri');
console.log('before start:', A.d.querySelector('.wizhead h1')?.textContent, '|', A.T('.startbar')[0]?.slice(0,80));
await A.click('[data-act=startRound]',1600); console.log('after start:', A.T('main .rhead .hint')[0]);
console.log('sc buttons:', A.d.querySelectorAll('[data-act=sc][data-d="1"]').length, '| first output:', JSON.stringify(A.d.querySelector('.prow output')?.textContent));
for(let h=0;h<18;h++){ A.d.querySelector(`.dots [data-h="${h}"]`).click(); await wait(4); for(let i=0;i<8;i++){ const b=[...A.d.querySelectorAll('[data-act=sc][data-d="1"]')][i]; if(b && b.parentElement.querySelector('output').textContent==='–'){ b.click(); await wait(3);} } }
{const lr=srv.db.live_rounds.at(-1); console.log('pubs:', JSON.stringify(srv.db.log.filter(x=>x[0]==='pub')));
console.log('revs server/host:', srv.db.live_rounds.at(-1).setup_rev, A.local().liveSync, '| host liveId', A.local().round.liveId, 'server id', srv.db.live_rounds.at(-1).id, srv.db.live_rounds.length);
console.log('server scores for:', Object.keys(lr.state.round.scores).join(','), '| host playing:', A.local().round.playing.join(','), '| started on server:', lr.state.round.started, lr.status);}
console.log('scored holes:', A.T('main .rhead .hint')[0], '| buttons:', A.T('main button').filter(t=>/Finish|Done/.test(t)).join(','));
await A.click('[data-act=finishRound]',900);
A.w.location.hash='#round'; await wait(80);
console.log('next round playing:', names().join(', '), '| Jack still saved:', A.local().players.some(p=>p.name==='Jack'), '| Nick still saved:', A.local().players.some(p=>p.name==='Nick'));
console.log('summary kept everyone:', A.local().lastSummary.state.players.map(p=>p.name).join(', '));
console.log('ERRORS:', errs.length, [...new Set(errs)]); process.exit(0);
