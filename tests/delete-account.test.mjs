import { appHtml } from './app.mjs';
import {JSDOM} from 'jsdom'; import fs from 'fs'; import {makeServer} from './fake.mjs';
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html=appHtml(), courses=fs.readFileSync(ROOT+'courses.json','utf8');
const errs=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
const srv=makeServer(); srv.db.autoConfirm=true; srv.addUser('dan@example.com','Dan'); srv.addUser('alex@example.com','Alex');
srv.db.friendships.push({id:'f1',requester:'u-alex',addressee:'u-dan',status:'accepted'});
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://s.test/#account',beforeParse(w){
  w.ResizeObserver=class{observe(){}disconnect(){}}; w.fetch=async()=>({ok:true,json:async()=>JSON.parse(courses)}); w.matchMedia=()=>({matches:false}); w.scrollTo=()=>{}; w.CSS={escape:s=>s};
  w.STROKES_CONFIG={supabaseUrl:'x',supabaseAnonKey:'y'}; w.supabase={createClient:()=>srv.client()};
  w.addEventListener('error',e=>errs.push(e.message)); w.console.error=(...a)=>{ const m=a.map(x=>x?.message||String(x)).join(' '); if(!/navigation/.test(m)) errs.push(m); }; }});
const w=dom.window,d=w.document,T=s=>[...d.querySelectorAll(s)].map(e=>e.textContent.replace(/\s+/g,' ').trim());
await wait(150); d.querySelector('#acEmail').value='dan@example.com'; d.querySelector('#acPass').value='golf123'; d.querySelector('#authForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await wait(700);
w.location.hash='#account'; await wait(100);
d.querySelector('[data-act=deleteAccount]').click(); await wait(50);
console.log('popup:', T('.modal h2')[0], '|', T('.modal li').join(' / '));
d.querySelector('.modal [data-m="0"]').click(); await wait(50); console.log('cancel keeps account:', !!Object.values(srv.db.users).find(u=>u.id==='u-dan'));
d.querySelector('[data-act=deleteAccount]').click(); await wait(50); d.querySelector('.modal [data-m="1"]').click(); for (let i = 0; i < 30 && w.localStorage.getItem('strokes-v1'); i++) await wait(100);   // give a busy machine time
console.log('after delete: user', !!Object.values(srv.db.users).find(u=>u.id==='u-dan'), '| profile', srv.db.profiles.some(p=>p.id==='u-dan'), '| friendships', srv.db.friendships.length, '| local data', w.localStorage.getItem('strokes-v1'), '| alex still there', srv.db.profiles.some(p=>p.id==='u-alex'));
console.log('ERRORS:', errs); process.exit(0);
