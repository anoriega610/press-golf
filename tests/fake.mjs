// In-memory stand-in for Supabase, with the same privacy rules and notification triggers as social.sql
export function makeServer(){
  const db={users:{}, user_state:[], profiles:[], friendships:[], posts:[], comments:[], reactions:[], live_rounds:[], round_members:[], notifications:[], push_subs:[], groups:[], group_members:[], leagues:[], league_members:[], league_scores:[], pay_reminders:[], pay_marks:[]};
  let n=0; const id=()=> 'id'+(++n)+'-0000-0000-0000-000000000000'.slice(0,0);
  const friends=(a,b)=> a===b || db.friendships.some(f=>f.status==='accepted'&&((f.requester===a&&f.addressee===b)||(f.addressee===a&&f.requester===b)));
  const pname=u=>db.profiles.find(p=>p.id===u)?.display_name||'';
  const notify=(to,actor,kind,post,round,body)=>{ if(to&&to!==actor) pgNote({id:id(),user_id:to,actor,actor_name:pname(actor),kind,post_id:post||null,round_id:round||null,body:(body||'').slice(0,140),read:false,created_at:new Date(Date.now()+n).toISOString()}); };
  const pgNote=row=>{ db.notifications.push(row); setTimeout(()=>pg('notifications','INSERT',row),0); };
  const inGroup=(g,u)=>db.group_members.some(m=>m.group_id===g&&m.user_id===u&&m.status==='joined');
  const inLeague=(l,u)=>db.league_members.some(m=>m.league_id===l&&m.user_id===u&&m.status==='joined'), lOwner=(l,u)=>db.leagues.some(x=>x.id===l&&x.owner===u);
  const mates=(a,b)=>db.group_members.some(x=>x.user_id===a&&x.status==='joined'&&db.group_members.some(y=>y.group_id===x.group_id&&y.user_id===b));
  const visible={
    user_state:(r,u)=>r.user_id===u, profiles:(r,u)=>friends(u,r.id)||mates(u,r.id), groups:(r,u)=>r.owner===u||db.group_members.some(m=>m.group_id===r.id&&m.user_id===u), group_members:(r,u)=>r.user_id===u||inGroup(r.group_id,u), friendships:(r,u)=>r.requester===u||r.addressee===u,
    posts:(r,u)=>friends(u,r.user_id), comments:(r,u)=>db.posts.some(p=>p.id===r.post_id&&friends(u,p.user_id)), reactions:(r,u)=>db.posts.some(p=>p.id===r.post_id&&friends(u,p.user_id)),
    notifications:(r,u)=>r.user_id===u, live_rounds:(r,u)=>r.host===u||db.round_members.some(m=>m.round_id===r.id&&m.user_id===u&&m.status!=='declined'),
    round_members:(r,u)=>r.user_id===u||db.live_rounds.some(l=>l.id===r.round_id&&l.host===u), push_subs:(r,u)=>r.user_id===u,
    leagues:(r,u)=>r.owner===u||db.league_members.some(m=>m.league_id===r.id&&m.user_id===u), league_members:(r,u)=>r.user_id===u||inLeague(r.league_id,u), league_scores:(r,u)=>inLeague(r.league_id,u), pay_reminders:(r,u)=>r.user_id===u||r.created_by===u, pay_marks:()=>false };
  const canInsert={
    friendships:(r,u)=>r.requester===u, posts:(r,u)=>r.user_id===u, comments:(r,u)=>r.user_id===u&&visible.comments(r,u), reactions:(r,u)=>r.user_id===u&&visible.reactions(r,u),
    live_rounds:(r,u)=>r.host===u, round_members:(r,u)=>db.live_rounds.some(l=>l.id===r.round_id&&l.host===u)&&friends(u,r.user_id) };
  const canUpdate={ league_scores:(r,u)=>r.posted_by===u||lOwner(r.league_id,u), leagues:(r,u)=>r.owner===u, league_members:(r,u)=>r.user_id===u, groups:(r,u)=>r.owner===u, group_members:(r,u)=>r.user_id===u, profiles:(r,u)=>r.id===u, friendships:(r,u)=>r.addressee===u, live_rounds:(r,u)=>r.host===u, round_members:(r,u)=>r.user_id===u, notifications:(r,u)=>r.user_id===u, posts:(r,u)=>r.user_id===u };
  const canDelete={ leagues:(r,u)=>r.owner===u, league_members:(r,u)=>r.user_id===u||lOwner(r.league_id,u), league_scores:(r,u)=>r.posted_by===u||r.user_id===u||lOwner(r.league_id,u), live_rounds:(r,u)=>r.host===u, groups:(r,u)=>r.owner===u, group_members:(r,u)=>r.user_id===u||db.groups.some(g=>g.id===r.group_id&&g.owner===u), friendships:(r,u)=>r.requester===u||r.addressee===u, posts:(r,u)=>r.user_id===u, comments:(r,u)=>r.user_id===u||db.posts.some(p=>p.id===r.post_id&&p.user_id===u), reactions:(r,u)=>r.user_id===u, round_members:(r,u)=>r.user_id===u, push_subs:(r,u)=>r.user_id===u };
  const afterInsert=(t,r)=>{
    setTimeout(()=>pg(t,'INSERT',r),0);
    if(t==='friendships') { if(r.status==='accepted') notify(r.requester,r.addressee,'referral'); else notify(r.addressee,r.requester,'friend_request'); }
    if(t==='comments'){ r.author_name=pname(r.user_id); notify(db.posts.find(p=>p.id===r.post_id)?.user_id,r.user_id,'comment',r.post_id,null,r.body); }
    if(t==='reactions') notify(db.posts.find(p=>p.id===r.post_id)?.user_id,r.user_id,'reaction',r.post_id,null,r.kind);
    if(t==='round_members'){ const l=db.live_rounds.find(x=>x.id===r.round_id); if(r.status==='joined') notify(l.host,r.user_id,'joined',null,r.round_id,l.course); else notify(r.user_id,l.host,'invite',null,r.round_id,l.course); } };
  const afterUpdate=(t,o,r)=>{
    setTimeout(()=>pg(t,'UPDATE',r),0);
    if(t==='friendships'&&o.status==='pending'&&r.status==='accepted') notify(r.requester,r.addressee,'friend_accept');
    if(t==='live_rounds'&&o.status!=='finished'&&r.status==='finished'){ db.round_members.filter(m=>m.round_id===r.id&&m.status!=='declined'&&m.user_id!==r.host).forEach(m=>notify(m.user_id,r.host,'round_final',null,r.id,r.course)); }
    if(t==='round_members'&&o.status!=='joined'&&r.status==='joined'){ const l=db.live_rounds.find(x=>x.id===r.round_id); notify(l.host,r.user_id,'joined',null,r.round_id,l.course); } };
  const clone=x=>JSON.parse(JSON.stringify(x));
  // Realtime stand-in: broadcast channels + postgres_changes with the same visibility rules
  const bus=[]; const rtState={on:true};
  const pg=(t,ev,row)=>{ if(!rtState.on) return; for(const sub of bus) for(const h of sub.h){ if(h.type!=='postgres_changes'||h.f.table!==t) continue; if(h.f.event!=='*'&&h.f.event!==ev) continue;
      if(h.f.filter){ const [c,v]=h.f.filter.split('=eq.'); if(String(row[c])!==v) continue; }
      const u=sub.user(); if(!u||(visible[t]&&!visible[t](row,u))) continue; setTimeout(()=>h.cb({eventType:ev,new:clone(row)}),5); } };
  function client(){
    let session=null; const subs=[]; const emit=e=>subs.forEach(f=>f(e,session)); const U=()=>session?.user.id;
    function from(t){
      const st={op:'select',f:[],inF:null,ord:null,lim:null,vals:null,ret:false};
      const b={
        select(){ if(st.op==='insert') st.ret=true; return b; }, eq(c,v){st.f.push([c,v]);return b;}, in(c,v){st.inF=[c,v];return b;}, gte(c,v){(st.g||=[]).push([c,v]);return b;},
        order(c,o){st.ord=[c,o?.ascending!==false];return b;}, limit(k){st.lim=k;return b;},
        update(v){st.op='update';st.vals=v;return b;}, delete(){st.op='delete';return b;},
        insert(v){st.op='insert';st.vals=v;return b;},
        async upsert(row){ const u=U(); if(!u) return {error:{message:'auth'}};
          if(t==='league_scores'){ for(const x of [].concat(row)){ if(!inLeague(x.league_id,u)||x.posted_by!==u||!inLeague(x.league_id,x.user_id)) return {error:{message:'RLS league_scores'}}; }
            for(const x of [].concat(row)){ db.league_scores=db.league_scores.filter(y=>!(y.league_id===x.league_id&&y.user_id===x.user_id&&y.round_ref===x.round_ref)); db.league_scores.push({id:id(),created_at:new Date().toISOString(),...clone(x)}); } return {error:null}; }
          if(t==='user_state'){ if(row.user_id!==u) return {error:{message:'RLS'}}; db.user_state=db.user_state.filter(r=>r.user_id!==u); db.user_state.push(clone(row)); return {error:null}; }
          if(t==='profiles'){ if(row.id!==u) return {error:{message:'RLS'}}; if(row.username&&db.profiles.some(p=>p.username===row.username&&p.id!==u)) return {error:{code:'23505',message:'dup'}}; const ex=db.profiles.find(p=>p.id===u); if(ex) Object.assign(ex,clone(row)); else db.profiles.push(clone(row)); return {error:null}; } },
        maybeSingle(){ return run().then(r=>({data:r.data?.[0]||null,error:r.error})); },
        single(){ return run().then(r=>({data:r.data?.[0]||null,error:r.error||(r.data?.length?null:{message:'none'})})); },
        then(res,rej){ return run().then(res,rej); } };
      const match=r=>st.f.every(([c,v])=>r[c]===v)&&(!st.inF||st.inF[1].includes(r[st.inF[0]]))&&(st.g||[]).every(([c,v])=>r[c]>=v);
      async function run(){ const u=U(); if(!u) return {data:null,error:{message:'auth'}}; const T=db[t];
        if(st.op==='select'){ let rows=T.filter(r=>visible[t](r,u)&&match(r)); if(st.ord){const[c,a]=st.ord; rows.sort((x,y)=>(x[c]>y[c]?1:-1)*(a?1:-1));} if(st.lim) rows=rows.slice(0,st.lim); return {data:clone(rows),error:null}; }
        if(st.op==='insert'&&t==='pay_reminders'){ for(const x of [].concat(st.vals)){ if(!(x.user_id===u||friends(u,x.user_id))) return {data:null,error:{message:'RLS pay_reminders'}}; } for(const x of [].concat(st.vals)) T.push({id:id(),created_by:u,sent_at:null,...clone(x)}); return {data:null,error:null}; }
        if(st.op==='insert'){ const row={...clone(st.vals)}; row.id??=id(); row.created_at??=new Date(Date.now()+(++n)).toISOString(); if(t==='live_rounds'){row.status??='live'; row.share_code??=('sc'+Math.random().toString(36).slice(2)+'0000000000').slice(0,12); row.score_code??=('ss'+Math.random().toString(36).slice(2)+'000000000000').slice(0,14); row.edit_code??=('se'+Math.random().toString(36).slice(2)+'00000000000000').slice(0,16); row.setup_rev??=0; row.join_code??=('sj'+Math.random().toString(36).slice(2)+'0000000000000').slice(0,13);} if(t==='round_members'){row.status??='invited';}
          if(t==='friendships'){ row.status??='pending'; if(T.some(f=>(f.requester===row.requester&&f.addressee===row.addressee)||(f.requester===row.addressee&&f.addressee===row.requester))) return {data:null,error:{code:'23505',message:'dup'}}; }
          if(t==='round_members'&&T.some(m=>m.round_id===row.round_id&&m.user_id===row.user_id)) return {data:null,error:{code:'23505',message:'dup'}};
          if(t==='reactions'&&T.some(x=>x.post_id===row.post_id&&x.user_id===row.user_id&&x.kind===row.kind)) return {data:null,error:{code:'23505',message:'dup'}};
          if(!canInsert[t]||!canInsert[t](row,u)) return {data:null,error:{message:'RLS '+t}}; T.push(row); afterInsert(t,row); return {data:st.ret?[clone(row)]:null,error:null}; }
        if(st.op==='update'){ for(const r of T.filter(r=>match(r)&&visible[t](r,u))){ if(!canUpdate[t]?.(r,u)) return {error:{message:'RLS upd '+t}}; const o=clone(r); Object.assign(r,clone(st.vals)); afterUpdate(t,o,r);} return {data:null,error:null}; }
        if(st.op==='delete'){ db[t]=T.filter(r=>!(match(r)&&visible[t](r,u)&&canDelete[t]?.(r,u))); if(t==='posts'){ const ids=new Set(db.posts.map(p=>p.id)); db.comments=db.comments.filter(c=>ids.has(c.post_id)); db.reactions=db.reactions.filter(c=>ids.has(c.post_id)); } return {data:null,error:null}; } }
      return b; }
    return { auth:{ onAuthStateChange(f){subs.push(f);return{data:{subscription:{}}}},
        async resend(o){ (db.resent ||= []).push(o.email); return {data:{},error:null}; },
        async signInWithPassword({email,password,options}){ (db.captchas ||= []).push(['signin',options?.captchaToken||null]); const usr=db.users[email]; if(!usr||usr.password!==password) return {data:{},error:{message:'Invalid login credentials'}}; if(usr.unconfirmed) return {data:{},error:{message:'Email not confirmed'}}; session={user:{id:usr.id,email}}; emit('SIGNED_IN'); return {data:{session},error:null}; },
        async signUp(o){ (db.captchas ||= []).push(['signup',o?.options?.captchaToken||null]); const e=o&&db.users[o.email]; if(e&&db.autoConfirm){ session={user:{id:e.id,email:o.email,phone:e.phone||null}}; emit('SIGNED_IN'); return {data:{session,user:session.user},error:null}; } return{data:{},error:null}},
        async signInWithOtp({phone}){ if(!db.smsEnabled) return {data:{},error:{message:'Unsupported phone provider'}}; db.sentCode={phone,code:'123456'}; return {data:{},error:null}; },
        async verifyOtp({phone,token,type}){ if(!db.sentCode||db.sentCode.phone!==phone||token!==db.sentCode.code) return {data:{},error:{message:'Token has expired or is invalid'}};
          if(type==='phone_change'){ const me=Object.values(db.users).find(x=>x.id===session.user.id); me.phone=phone.replace('+',''); session.user={...session.user,phone:me.phone}; emit('USER_UPDATED'); return {data:{user:session.user,session},error:null}; }
          let e=Object.entries(db.users).find(([k,v])=>v.phone===phone.replace('+','')); if(!e){ const uid='u-ph'+phone.slice(-4); db.users['phone:'+phone]={id:uid,phone:phone.replace('+',''),password:null}; db.profiles.push({id:uid,display_name:'Golfer',username:null,venmo:'',ghin:'',handicap_index:null}); e=['phone:'+phone,db.users['phone:'+phone]]; }
          session={user:{id:e[1].id,email:null,phone:e[1].phone}}; emit('SIGNED_IN'); return {data:{session},error:null}; },
        async signOut(){session=null;emit('SIGNED_OUT');return{error:null}}, async resetPasswordForEmail(){return{error:null}}, async updateUser(v){ if(!session) return {error:{message:'auth'}}; const me=Object.values(db.users).find(x=>x.id===session.user.id);
          if(v.phone){ const d=v.phone.replace('+',''); if(Object.values(db.users).some(x=>x.phone===d&&x.id!==me.id)) return {data:{},error:{message:'Phone number already registered by another user'}}; if(!db.smsEnabled) return {data:{},error:{message:'Unsupported phone provider'}}; db.sentCode={phone:v.phone,code:'123456',change:true}; return {data:{user:session.user},error:null}; }
          if(v.email){ if(db.users[v.email]) return {data:{},error:{message:'A user with this email address has already been registered'}}; session.user={...session.user,new_email:v.email}; emit('USER_UPDATED'); return {data:{user:session.user},error:null}; }
          if(v.password){ me.password=v.password; return {error:null}; } return {error:null}; } },
      from,
      channel(name){ const sub={name,h:[],user:U,on(type,f,cb){ sub.h.push({type,f,cb}); return sub; }, subscribe(){ bus.push(sub); return sub; },
          send(msg){ if(!rtState.on) return Promise.resolve('ok'); bus.filter(o=>o!==sub&&o.name===name).forEach(o=>o.h.filter(h=>h.type==='broadcast'&&h.f.event===msg.event).forEach(h=>setTimeout(()=>h.cb(msg),5))); return Promise.resolve('ok'); } }; return sub; },
      removeChannel(ch){ const i=bus.indexOf(ch); if(i>=0) bus.splice(i,1); return Promise.resolve('ok'); },
      async rpc(name,args){ const u=U();
        const byCode=(c,roles)=>db.live_rounds.find(x=>c&&c.length>=10&&roles.some(k=>x[k]===c));
        const setupPart=st=>{ const c=clone(st); delete c.joins; delete c.outs; delete c.votes; ['scores','wolf','picks','hole','liveId','shareCode','codes'].forEach(k=>delete c.round[k]); return JSON.stringify(c); };
        const merge=(o,nw)=>{ const m=clone(nw); m.round.scores={...(nw.round.scores||{}),...(o.round.scores||{})}; m.round.wolf=clone(o.round.wolf||{}); m.round.picks=clone(o.round.picks||{}); m.joins=clone(o.joins||[]); m.outs=clone(o.outs||[]); m.votes=clone(o.votes||{}); return m; };
        if(name==='round_by_code'){ const r=byCode(args.code,['share_code','score_code','edit_code','join_code']); return {data:r?[{id:r.id,course:r.course,state:clone(r.state),status:r.status,updated_at:r.updated_at||r.created_at,role:r.edit_code===args.code?'edit':r.score_code===args.code?'score':r.join_code===args.code?'join':'view',setup_rev:r.setup_rev}]:[],error:null}; }
        if(name==='round_score'){ const r=byCode(args.code,['score_code','edit_code']); if(!r||r.status!=='live') return {data:null,error:{message:"This link can't enter scores (the round may be over)"}};
          const a=r.state.round.scores[args.pid]; if(!Array.isArray(a)) return {data:null,error:{message:"That player isn't in this round"}}; a[args.hole]=args.val??null; r.updated_at=new Date().toISOString(); db.log?.push(['score',args.pid,args.hole,args.val]); return {data:null,error:null}; }
        if(name==='round_pick'){ const r=byCode(args.code,['score_code','edit_code']); if(!r||r.status!=='live') return {data:null,error:{message:"This link can't enter scores"}}; r.state.round.picks||={}; if(args.pick==null) delete r.state.round.picks[args.k]; else r.state.round.picks[args.k]=args.pick; return {data:null,error:null}; }
        if(name==='round_add_player'){ const r=byCode(args.code,['join_code']); if(!r||r.status!=='live') return {data:null,error:{message:"This invite link isn't valid anymore"}};
          if(!String(args.pname||'').trim()) return {data:null,error:{message:'Add your name'}}; r.state.joins||=[];
          if(u){ const ex=r.state.joins.find(x=>x.friendId===u); if(ex) return {data:ex.id,error:null}; }
          const cl=args.pclaim||null; if(cl){ const sp=(r.state.players||[]).find(p=>p.id===cl&&!p.friendId&&cl!==r.state.hostId); if(!sp||r.state.joins.some(x=>x.claims===cl)) return {data:null,error:{message:'That spot is already taken. Join as a new player instead.'}}; }
          const pid='j'+Math.random().toString(36).slice(2,10); r.state.joins.push({id:pid,name:args.pname.trim().slice(0,40),index:args.pindex,venmo:args.pvenmo||'',ghin:String(args.pghin||'').replace(/\D/g,'').slice(0,10),friendId:u||null,claims:cl});
          if(u&&u!==r.host&&!db.round_members.find(x=>x.round_id===r.id&&x.user_id===u)){ const row={round_id:r.id,user_id:u,status:'joined',created_at:new Date().toISOString()}; db.round_members.push(row); afterInsert('round_members',row); }
          return {data:cl||pid,error:null}; }
        if(name==='round_vote'){ const r=byCode(args.code,['join_code']); if(!r||r.status!=='live') return {data:null,error:{message:"This invite link isn't valid anymore"}};
          if(!(r.state.joins||[]).some(x=>x.id===args.pid||x.claims===args.pid)) return {data:null,error:{message:"Say you're in first, then vote"}};
          const opts=r.state.round?.sched?.vote||[]; if(!opts.length) return {data:null,error:{message:"The host isn't taking votes for this round"}};
          if((args.picks||[]).some(k=>!opts.includes(k))) return {data:null,error:{message:"That game isn't on the list"}};
          r.state.votes={...(r.state.votes||{}),[args.pid]:[...(args.picks||[])]}; return {data:null,error:null}; }
        if(name==='round_editor_code'){ const r=db.live_rounds.find(x=>x.id===args.rid&&x.status==='live'); if(!r||!u) return {data:null,error:null};
          const me=(r.state.players||[]).find(p=>p.friendId===u); return {data:r.host===u||(me&&(r.state.round?.editors||[]).includes(me.id))?r.score_code:null,error:null}; }
        if(name==='delete_my_account'){ if(!u) return {data:null,error:{message:'Sign in first'}}; for(const t of ['profiles']) db[t]=db[t].filter(r=>r.id!==u); db.user_state=db.user_state.filter(r=>r.user_id!==u); db.friendships=db.friendships.filter(f=>f.requester!==u&&f.addressee!==u); db.group_members=db.group_members.filter(m=>m.user_id!==u); db.groups=db.groups.filter(g=>g.owner!==u); db.live_rounds=db.live_rounds.filter(l=>l.host!==u); db.posts=db.posts.filter(p=>p.user_id!==u); for(const k in db.users) if(db.users[k].id===u) delete db.users[k]; return {data:null,error:null}; }
        if(name==='group_create'){ if(!u) return {data:null,error:{message:'Sign in first'}}; const g={id:id(),name:String(args.gname).trim().slice(0,40),owner:u,invite_code:'g'+Math.random().toString(36).slice(2,13),created_at:new Date().toISOString()}; db.groups.push(g); db.group_members.push({group_id:g.id,user_id:u,status:'joined'}); return {data:g.id,error:null}; }
        if(name==='group_invite'){ if(!inGroup(args.gid,u)) return {data:null,error:{message:"You're not in this group"}}; if(!friends(u,args.friend)) return {data:null,error:{message:'You can only invite your friends. Share the group link instead.'}}; if(!db.group_members.some(m=>m.group_id===args.gid&&m.user_id===args.friend)){ db.group_members.push({group_id:args.gid,user_id:args.friend,status:'invited',invited_by:u}); const row={id:id(),user_id:args.friend,actor:u,actor_name:pname(u),kind:'group_invite',group_id:args.gid,body:db.groups.find(g=>g.id===args.gid).name,read:false,created_at:new Date(Date.now()+n).toISOString()}; pgNote(row); } return {data:null,error:null}; }
        if(name==='group_by_code'){ const g=db.groups.find(x=>x.invite_code===args.code); return {data:g?[{id:g.id,name:g.name,owner_name:pname(g.owner),members:db.group_members.filter(m=>m.group_id===g.id&&m.status==='joined').length,mine:inGroup(g.id,u)}]:[],error:null}; }
        if(name==='join_group_by_code'){ if(!u) return {data:null,error:{message:'Sign in first'}}; const g=db.groups.find(x=>x.invite_code===args.code); if(!g) return {data:null,error:{message:"This group link isn't valid anymore"}}; const m=db.group_members.find(x=>x.group_id===g.id&&x.user_id===u); if(m) m.status='joined'; else db.group_members.push({group_id:g.id,user_id:u,status:'joined'}); if(u!==g.owner) pgNote({id:id(),user_id:g.owner,actor:u,actor_name:pname(u),kind:'group_join',group_id:g.id,body:g.name,read:false,created_at:new Date(Date.now()+n).toISOString()}); return {data:g.name,error:null}; }
        if(name==='push_save'){ if(!u) return {data:null,error:{message:'Sign in first'}}; const ex=db.push_subs.find(x=>x.endpoint===args.ep); if(ex) Object.assign(ex,{user_id:u,p256dh:args.key,auth:args.secret}); else db.push_subs.push({endpoint:args.ep,user_id:u,p256dh:args.key,auth:args.secret}); return {data:null,error:null}; }
        if(name==='round_decline'){ const r=byCode(args.code,['join_code']); if(!r||r.status!=='live') return {data:null,error:{message:"This invite link isn't valid anymore"}};
          if(!String(args.pname||'').trim()) return {data:null,error:{message:'Add your name'}}; r.state.outs||=[];
          if(!r.state.outs.some(x=>(u&&x.friendId===u)||x.name.toLowerCase()===args.pname.trim().toLowerCase())){ r.state.outs.push({name:args.pname.trim(),friendId:u||null}); notify(r.host,u,'declined',null,r.id,r.course); }
          return {data:null,error:null}; }
        if(name==='round_wolf'){ const r=byCode(args.code,['score_code','edit_code']); if(!r||r.status!=='live') return {data:null,error:{message:"This link can't enter scores"}}; r.state.round.wolf||={}; if(args.pick==null) delete r.state.round.wolf[args.hole]; else r.state.round.wolf[args.hole]=args.pick; return {data:null,error:null}; }
        if(name==='round_setup'){ const r=byCode(args.code,['edit_code']); if(!r||r.status!=='live') return {data:null,error:{message:"This link can't change the setup"}}; if(args.base_rev!==r.setup_rev) return {data:-1,error:null};
          const m=merge(r.state,args.new_state); m.host=r.state.host; r.state=m; r.setup_rev++; r.course=m.round.courseName||r.course; return {data:r.setup_rev,error:null}; }
        if(name==='round_publish'){ const r=db.live_rounds.find(x=>x.id===args.rid&&x.host===u); db.log?.push(['pub',args.base_rev,r?.setup_rev,args.new_state?.round?.started,Object.keys(args.new_state?.round?.scores||{}).length]); if(!r) return {data:null,error:{message:'Not your round'}}; if(args.base_rev!==r.setup_rev) return {data:-1,error:null};
          const m=merge(r.state,args.new_state); if(setupPart(m)!==setupPart(r.state)){ r.state=m; r.setup_rev++; r.course=m.round.courseName||r.course; } return {data:r.setup_rev,error:null}; }
        if(name==='referrer_name'){ const p=db.profiles.find(x=>x.username===args.uname); return {data:p?.display_name||null,error:null}; }
        if(name==='join_round_by_code'){ if(!u) return {data:null,error:{message:'Sign in first'}}; const r=db.live_rounds.find(x=>x.share_code===args.code); if(!r) return {data:null,error:{message:'That round link is no longer valid'}};
          if(r.host!==u){ const m=db.round_members.find(x=>x.round_id===r.id&&x.user_id===u); if(m){ const o={...m}; m.status='joined'; afterUpdate('round_members',o,m);} else { const row={round_id:r.id,user_id:u,status:'joined',created_at:new Date().toISOString()}; db.round_members.push(row); afterInsert('round_members',row);} } return {data:r.id,error:null}; }
        if(name==='accept_referral'){ if(!u) return {data:null,error:null}; const p=db.profiles.find(x=>x.username===args.uname); if(!p||p.id===u) return {data:null,error:null};
          const f=db.friendships.find(x=>(x.requester===p.id&&x.addressee===u)||(x.requester===u&&x.addressee===p.id)); if(f){ if(f.status==='pending'){ f.status='accepted'; } } else { const row={id:id(),requester:p.id,addressee:u,status:'accepted',created_at:new Date().toISOString()}; db.friendships.push(row); afterInsert('friendships',row);} return {data:p.display_name,error:null}; }
        if(name==='league_create'){ if(!u) return {data:null,error:{message:'Sign in first'}}; const l={id:id(),name:String(args.lname).trim().slice(0,40),owner:u,settings:args.lsettings||{},invite_code:'l'+Math.random().toString(36).slice(2,13),created_at:new Date().toISOString()}; db.leagues.push(l); db.league_members.push({league_id:l.id,user_id:u,status:'joined'}); return {data:l.id,error:null}; }
        if(name==='league_invite'){ if(!lOwner(args.lid,u)) return {data:null,error:{message:'Only the commissioner can invite people'}}; if(!friends(u,args.friend)) return {data:null,error:{message:'You can only invite your friends. Share the league link instead.'}};
          if(!db.league_members.some(m=>m.league_id===args.lid&&m.user_id===args.friend)){ db.league_members.push({league_id:args.lid,user_id:args.friend,status:'invited'}); pgNote({id:id(),user_id:args.friend,actor:u,actor_name:pname(u),kind:'league_invite',league_id:args.lid,body:db.leagues.find(l=>l.id===args.lid).name,read:false,created_at:new Date().toISOString()}); } return {data:null,error:null}; }
        if(name==='league_people'){ return {data:db.league_members.filter(m=>args.lids.includes(m.league_id)&&inLeague(m.league_id,u)).map(m=>{const p=db.profiles.find(x=>x.id===m.user_id)||{}; return {league_id:m.league_id,id:m.user_id,display_name:p.display_name,username:p.username,handicap_index:p.handicap_index,status:m.status};}),error:null}; }
        if(name==='league_by_code'){ const l=db.leagues.find(x=>x.invite_code===args.code); return {data:l?[{id:l.id,name:l.name,owner_name:pname(l.owner),members:db.league_members.filter(m=>m.league_id===l.id&&m.status==='joined').length,mine:inLeague(l.id,u)}]:[],error:null}; }
        if(name==='join_league_by_code'){ const l=db.leagues.find(x=>x.invite_code===args.code); if(!l) return {data:null,error:{message:"This league link isn't valid anymore"}}; const ex=db.league_members.find(m=>m.league_id===l.id&&m.user_id===u); if(ex) ex.status='joined'; else db.league_members.push({league_id:l.id,user_id:u,status:'joined'}); return {data:l.name,error:null}; }
        if(name==='league_new_link'){ const l=db.leagues.find(x=>x.id===args.lid&&x.owner===u); if(!l) return {data:null,error:{message:'Only the commissioner can do that'}}; l.invite_code='l'+Math.random().toString(36).slice(2,13); return {data:l.invite_code,error:null}; }
        if(name==='pay_mark'||name==='pay_unmark'||name==='pay_marks_for'){ const inv=ref=>db.pay_reminders.some(r=>r.round_ref===ref&&(r.user_id===u||r.created_by===u))||db.live_rounds.some(l=>l.id===ref&&(l.host===u||db.round_members.some(m=>m.round_id===l.id&&m.user_id===u&&m.status==='joined')));
          if(name==='pay_marks_for') return {data:db.pay_marks.filter(m=>args.refs.includes(m.round_ref)&&inv(m.round_ref)),error:null};
          if(!inv(args.ref)) return {data:null,error:{message:'Not part of this round'}};
          db.pay_marks=db.pay_marks.filter(m=>!(m.round_ref===args.ref&&m.tx_key===args.k));
          if(name==='pay_mark'){ db.pay_marks.push({round_ref:args.ref,tx_key:args.k,marked_by:u,marked_at:new Date().toISOString()}); db.pay_reminders=db.pay_reminders.filter(r=>!(r.round_ref===args.ref&&r.tx_key===args.k&&!r.sent_at)); } return {data:null,error:null}; }
        if(name==='find_player'){ const raw=args.q.trim().toLowerCase(), q=raw.replace(/^@/,''); if(raw.length<3) return {data:[],error:null};
          const words=raw.split(/\s+/), exact=p=>p.username===q||Object.entries(db.users).find(([e,v])=>v.id===p.id)?.[0]===raw;
          const byName=p=>p.findable!==false&&words.every(w=>(' '+[p.first_name,p.last_name,p.display_name].join(' ').toLowerCase()).includes(' '+w));
          return {data:db.profiles.filter(p=>p.id!==u&&(exact(p)||byName(p))).sort((a,b)=>exact(b)-exact(a)).slice(0,10).map(p=>({id:p.id,display_name:p.display_name,username:p.username})),error:null}; }
        if(name==='people_you_may_know'){ const linked=db.friendships.filter(f=>f.requester===u||f.addressee===u).map(f=>f.requester===u?f.addressee:f.requester);
          const fr=db.friendships.filter(f=>f.status==='accepted'&&(f.requester===u||f.addressee===u)).map(f=>f.requester===u?f.addressee:f.requester), out=new Map();
          const myGroups=db.group_members.filter(m=>m.user_id===u&&m.status==='joined').map(m=>m.group_id);
          db.group_members.filter(m=>myGroups.includes(m.group_id)&&m.status==='joined').forEach(m=>{ if(!out.has(m.user_id)) out.set(m.user_id,{pri:2,reason:'In your group '+db.groups.find(g=>g.id===m.group_id)?.name}); });
          const mut={}; db.friendships.filter(f=>f.status==='accepted').forEach(f=>{ for(const [a,b] of [[f.requester,f.addressee],[f.addressee,f.requester]]) if(fr.includes(a)) mut[b]=(mut[b]||0)+1; });
          Object.entries(mut).forEach(([k,n])=>{ if(!out.has(k)&&db.profiles.find(p=>p.id===k)?.findable!==false) out.set(k,{pri:3,n,reason:n+' mutual friend'+(n===1?'':'s')}); });
          return {data:[...out].filter(([k])=>k!==u&&!linked.includes(k)).sort((a,b)=>a[1].pri-b[1].pri||(b[1].n||0)-(a[1].n||0)).slice(0,8).map(([k,v])=>{const p=db.profiles.find(x=>x.id===k);return{id:k,display_name:p?.display_name,username:p?.username,reason:v.reason};}),error:null}; }
        if(name==='my_requests') return {data:db.friendships.filter(f=>f.status==='pending'&&(f.requester===u||f.addressee===u)).map(f=>{const o=f.requester===u?f.addressee:f.requester;const p=db.profiles.find(x=>x.id===o);return{id:f.id,direction:f.requester===u?'outgoing':'incoming',other_id:o,display_name:p.display_name,username:p.username};}),error:null}; } };
  }
  function addUser(email,name){ const uid='u-'+name.toLowerCase(); db.users[email]={id:uid,password:'golf123'}; db.profiles.push({id:uid,display_name:name,first_name:name,last_name:'Test',username:null,venmo:'',ghin:'',handicap_index:null}); return uid; }
  return {db, client, addUser, rtState, bus};
}
