import { appHtml } from './app.mjs';
import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=appHtml(), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const srv=makeServer(); srv.db.autoConfirm=true; srv.addUser('alex@example.com','Alex'); srv.addUser('nick@example.com','Nick');
function device(nm,opts={}){ let perm=opts.perm||'default', sub=null; const subs=[];
  const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://s.test/#account',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=q=>({matches:!!opts.standalone&&/standalone/.test(q)}); w.scrollTo=()=>{}; w.CSS={escape:s=>s};
  w.STROKES_CONFIG={supabaseUrl:'x',supabaseAnonKey:'y',vapidPublicKey:'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'};
  w.supabase={createClient:()=>srv.client()};
  if(opts.ua) Object.defineProperty(w.navigator,'userAgent',{value:opts.ua});
  if(!opts.noPush){ w.PushManager=function(){}; w.Notification={get permission(){return perm;}, requestPermission:async()=>{perm=opts.answer||'granted'; return perm;}};
    const pm={getSubscription:async()=>sub, subscribe:async o=>{ subs.push(o); sub={endpoint:'https://push.test/'+nm, toJSON:()=>({endpoint:'https://push.test/'+nm,keys:{p256dh:'P-'+nm,auth:'A-'+nm}}), unsubscribe:async()=>{sub=null;return true;}}; return sub; }};
    Object.defineProperty(w.navigator,'serviceWorker',{value:{register:async()=>({}), ready:Promise.resolve({pushManager:pm})}}); }
  w.addEventListener('error',e=>errs.push(nm+': '+e.message)); w.console.error=(...a)=>errs.push(nm+' console: '+a.map(x=>x?.message||String(x)).join(' ')); }});
  const w=dom.window,d=w.document; return {w,d,subs,T:s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim()),
    click:async(s,ms=80)=>{const el=d.querySelector(s); if(!el) throw new Error(nm+' missing '+s+' @ '+w.location.hash); el.click(); await wait(ms);},
    sub:async s=>{d.querySelector(s).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(300);}}; }
const signIn=async(D,e)=>{ D.d.querySelector('#acEmail').value=e; D.d.querySelector('#acPass').value='golf123'; const c2=D.d.querySelector('#acPass2'); if(c2) c2.value='golf123'; if(D.d.querySelector('#acFirst')){ D.d.querySelector('#acFirst').value='Dan'; D.d.querySelector('#acLast').value='Test'; } await D.sub('#authForm'); await wait(300); };
// Android phone
const A=device('alex'); await wait(150);
console.log('signed out, alerts card:', A.T('#alerts h2').length);
await signIn(A,'alex@example.com'); A.w.location.hash='#account'; await wait(80);
console.log('card:', A.T('#alerts h2')[0], '|', A.T('#alerts button')[0]);
await A.click('[data-act=pushOn]',300);
console.log('after on:', A.T('#alerts p').join(' / '), '| key bytes:', A.subs[0]?.applicationServerKey?.length, '| saved:', JSON.stringify(srv.db.push_subs));
fs.writeFileSync(SHOTS+'_shot_alerts.html','<!doctype html>'+A.d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''));
await A.click('[data-act=pushOff]',300); console.log('after off:', A.T('#alerts p').join(' / '), '| saved rows:', srv.db.push_subs.length);
// same phone, Nick signs in later: subscription moves to Nick
await A.click('[data-act=pushOn]',300);
const N=device('nick'); await wait(150); await signIn(N,'nick@example.com'); // separate phone, no alerts
console.log('nick has none:', srv.db.push_subs.filter(x=>x.user_id==='u-nick').length);
// iPhone in Safari (not installed): no PushManager
const I=device('iphone',{noPush:true,ua:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'}); await wait(150); await signIn(I,'nick@example.com'); I.w.location.hash='#account'; await wait(80);
console.log('iPhone Safari:', I.T('#alerts p').slice(1).join(' / '));
// declined permission
const D=device('deny',{answer:'denied'}); await wait(150); await signIn(D,'nick@example.com'); D.w.location.hash='#account'; await wait(80); await D.click('[data-act=pushOn]',200);
console.log('declined:', D.T('#alerts p').slice(1).join(' / '));
console.log('ERRORS:', errs); process.exit(0);
