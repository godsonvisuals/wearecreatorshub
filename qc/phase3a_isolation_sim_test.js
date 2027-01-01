#!/usr/bin/env node
/* Phase 3A QC simulation: real rebuild/app.js with stubbed DOM + Supabase.
   Verifies stale dashboard/saved responses are discarded after an account
   switch, private DOM is cleared, and duplicate save ops are blocked. */
'use strict';
const fs=require('fs'),vm=require('vm'),path=require('path');
const els={};
function mkEl(id){return {id,innerHTML:'',textContent:'',value:'',hidden:false,disabled:false,
  checked:false,dataset:{},style:{},classList:{add(){},remove(){},toggle(){},contains:()=>false},
  querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},closest:()=>null,
  setAttribute(){},getAttribute:()=>null,appendChild(){},after(){}};}
const documentStub={getElementById:id=>els[id]||(els[id]=mkEl(id)),
  querySelectorAll:()=>[],querySelector:()=>null,createElement:()=>mkEl('x'),
  addEventListener(){},contains:()=>true,body:mkEl('body'),head:mkEl('head'),title:''};
els['view-dashboard']=mkEl('view-dashboard');els['view-saved']=mkEl('view-saved');
// controllable supabase stub
let pending=[]; // {table,resolve}
function chain(table){const c={_t:table};
  for(const m of ['select','eq','order','update','upsert','insert','delete','maybeSingle','single'])
    c[m]=(...a)=>{c._args=a;return c;};
  c.then=(res,rej)=>new Promise(r=>pending.push({table,resolve:r})).then(res,rej);
  return c;}
const sbStub={from:t=>chain(t),rpc:async()=>({data:true,error:null}),
  auth:{getUser:async()=>({data:{user:null},error:null}),onAuthStateChange(){}}};
const sandbox={console,document:documentStub,window:{supabase:{createClient:()=>sbStub}},
  location:{origin:'https://x',pathname:'/staging/',search:'',hash:''},
  sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},
  localStorage:{getItem:()=>null,setItem(){},removeItem(){}},
  navigator:{},alert:()=>{},prompt:()=>{},setTimeout,clearTimeout,URL,URLSearchParams};
sandbox.globalThis=sandbox;
const src=fs.readFileSync(path.join(__dirname,'..','rebuild','app.js'),'utf8')
  +'\n;globalThis.__t={state,captureAuthContext,isCurrentAuthContext,loadDashboard,'
  +'loadSavedView,toggleSaved,clearPrivateClientDom,invalidateAuthContext,noteAuthIdentity};';
vm.createContext(sandbox);vm.runInContext(src,sandbox);
const T=sandbox.__t;
let pass=0,fail=0;
const check=(n,c)=>{console.log((c?'PASS':'FAIL'),n);c?pass++:fail++;};
const tick=()=>new Promise(r=>setTimeout(r,10));
function asClient(uid,name){T.state.user={id:uid};T.state.profile={id:uid,role:'Client',name,company:''};T.noteAuthIdentity();}
function resolveAll(table,data){const p=pending.filter(x=>x.table===table);pending=pending.filter(x=>x.table!==table);
  p.forEach(x=>x.resolve({data,error:null}));return p.length;}
(async()=>{
  // 1. Dashboard: A starts loading, switch to B, A's enquiries arrive late
  asClient('clientA','Client A');
  els.dashboardBox.innerHTML='';
  const dashP=T.loadDashboard();await tick();
  asClient('clientB','Client B'); // account switch mid-flight
  check('switch clears dashboard DOM',els.dashboardBox.innerHTML==='');
  resolveAll('enquiries',[{need:'A-SECRET-BRIEF',creator_name:'X',budget:'b',timeline:'t',reply:'A-REPLY'}]);
  resolveAll('saved_creators',[{creator_id:'cr1',created_at:'',removed_at:null}]);
  resolveAll('public_profiles',[]);
  await dashP;await tick();
  check('stale A enquiries not rendered for B',!els.dashboardBox.innerHTML.includes('A-SECRET-BRIEF'));
  check('stale A saved not applied to B',T.state.saved.size===0&&T.state.savedFor!=='clientA');
  // 2. Saved view stale discard
  asClient('clientA','Client A');
  const svP=T.loadSavedView();await tick();
  asClient('clientB','Client B');
  resolveAll('saved_creators',[{creator_id:'cr9',created_at:'',removed_at:null}]);
  resolveAll('public_profiles',[{id:'cr9',name:'Creator Nine',role:'Creator'}]);
  await svP;await tick();
  check('stale A shortlist not rendered for B',!els.savedBox.innerHTML.includes('Creator Nine'));
  check('B saved state untouched',T.state.saved.size===0);
  // 3. toggleSaved stale + duplicate guard
  asClient('clientA','Client A');T.state.saved=new Map();T.state.savedFor='clientA';
  const t1=T.toggleSaved('cr1');const t2=T.toggleSaved('cr1');await tick();
  check('duplicate save op blocked',pending.filter(x=>x.table==='saved_creators').length===1);
  check('duplicate returns false',await t2===false);
  asClient('clientB','Client B');
  resolveAll('saved_creators',[{creator_id:'cr1',created_at:'',removed_at:null}]);
  check('stale save returns false',await t1===false);
  check('stale save not applied to B',T.state.saved.size===0&&!T.state.saved.has('cr1'));
  // 4. Same-account save still works (regression)
  asClient('clientB','Client B');T.state.saved=new Map();T.state.savedFor='clientB';
  const t3=T.toggleSaved('cr2');await tick();
  resolveAll('saved_creators',[{creator_id:'cr2',created_at:'',removed_at:null}]);
  check('same-account save works',await t3===true&&T.state.saved.has('cr2'));
  // 5. Logout-style clear
  els.dashboardBox.innerHTML='private';els.savedBox.innerHTML='private';
  T.invalidateAuthContext();
  check('invalidate clears private DOM+state',
    els.dashboardBox.innerHTML===''&&els.savedBox.innerHTML===''&&T.state.saved.size===0);
  console.log(`${pass}/${pass+fail} PASS`);
  process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
