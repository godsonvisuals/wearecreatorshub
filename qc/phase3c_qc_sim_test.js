#!/usr/bin/env node
/* Phase 3C QC simulation: real rebuild/app.js, stubbed DOM + fake Supabase DB.
   Proves: latest-page history + older pagination, loaded-only read marking,
   badge sync/failure, zero-row + ambiguous insert persistence, idempotent
   retry (same client_msg_id), orphan cleanup, account-switch isolation for
   send + signed attachment URL, and no silent extended-brief discard. */
'use strict';
const fs=require('fs'),vm=require('vm'),path=require('path'),crypto=require('crypto');
const els={},badges={};
function mkEl(id){const el={id,_html:'',textContent:'',value:'',hidden:false,disabled:false,
  checked:false,dataset:{},style:{},files:[],children:[],
  classList:{add(){},remove(){},toggle(){},contains:()=>false},
  querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},closest:()=>null,
  setAttribute(){},getAttribute:()=>null,appendChild(){},after(){},remove(){el.removed=true;},
  scrollIntoView(){},insertAdjacentHTML(pos,h){el._html=h+el._html;}};
  Object.defineProperty(el,'innerHTML',{get:()=>el._html,set:v=>{el._html=v;
    if(id==='threadBox'){ // fresh composer in a real re-render
      if(els['tm-body'])els['tm-body'].value='';
      if(els['tm-file'])els['tm-file'].files=[];
      if(els['tm-status'])els['tm-status'].textContent='';
      if(els.tmSend)els.tmSend.disabled=false;
    }}});
  return el;}
const getEl=id=>els[id]||(els[id]=mkEl(id));
const documentStub={getElementById:getEl,
  querySelectorAll:sel=>{const m=String(sel).match(/data-unread-for="([^"]+)"/);
    if(m)return badges[m[1]]?[badges[m[1]]]:[];return[];},
  querySelector:()=>null,createElement:()=>mkEl('x'),addEventListener(){},
  contains:()=>true,body:mkEl('body'),head:mkEl('head'),title:''};
const store={};const storageStub={getItem:k=>store[k]??null,
  setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}};

/* ---- fake DB ---- */
const db={messages:[],enquiries:[],objects:new Set(),
  insertMode:'ok',readMode:'ok',enquiryInsertError:null,
  insertPayloads:[],enquiryInserts:[],readUpdates:[],uploads:[],removes:[],
  onUpload:null,onSignedUrl:null,seq:1000};
function applyFilters(rows,filters){return rows.filter(r=>filters.every(f=>{
  if(f.op==='eq')return r[f.col]===f.val;
  if(f.op==='neq')return r[f.col]!==f.val;
  if(f.op==='is')return (r[f.col]??null)===f.val;
  if(f.op==='in')return f.val.includes(r[f.col]);
  return true;}));}
async function execute(q){
  if(q.table==='project_messages'){
    if(q.op==='insert'){
      db.insertPayloads.push({...q.payload});
      const row={id:'m'+(++db.seq),created_at:new Date().toISOString(),read_at:null,...q.payload};
      if(db.insertMode==='zero')return {data:[],error:null};
      if(db.insertMode==='definitive')return {data:null,error:{message:'row-level security policy violation'}};
      if(db.messages.some(m=>m.sender_id===row.sender_id&&m.client_msg_id===row.client_msg_id))
        return {data:null,error:{message:'duplicate key value violates unique constraint'}};
      db.messages.push(row);
      if(db.insertMode==='ambiguous')return {data:null,error:{message:'network error'}};
      return {data:[row],error:null};
    }
    if(q.op==='update'){
      const inF=q.filters.find(f=>f.op==='in');
      db.readUpdates.push(inF?[...inF.val]:null);
      if(db.readMode==='error')return {data:null,error:{message:'update failed'}};
      const rows=applyFilters(db.messages,q.filters);
      rows.forEach(r=>{r.read_at=q.payload.read_at;});
      return {data:rows.map(r=>({id:r.id,read_at:r.read_at})),error:null};
    }
    let rows=applyFilters(db.messages,q.filters);
    for(const o of [...q.orders].reverse())
      rows.sort((a,b)=>String(a[o.col]).localeCompare(String(b[o.col]))*(o.asc?1:-1));
    if(q._range)rows=rows.slice(q._range[0],q._range[1]+1);
    if(q._limit)rows=rows.slice(0,q._limit);
    if(q.maybe)return {data:rows[0]||null,error:null};
    return {data:rows,error:null};
  }
  if(q.table==='enquiries'){
    if(q.op==='insert'){db.enquiryInserts.push({...q.payload});
      if(db.enquiryInsertError)return {data:null,error:{message:db.enquiryInsertError}};
      const row={id:'e'+(++db.seq),...q.payload};db.enquiries.push(row);return {data:[row],error:null};}
    if(q.op==='update'){const rows=applyFilters(db.enquiries,q.filters);
      rows.forEach(r=>Object.assign(r,q.payload));return {data:rows,error:null};}
    return {data:applyFilters(db.enquiries,q.filters),error:null};
  }
  return {data:[],error:null};
}
function chain(table){const q={table,op:'select',filters:[],orders:[],_range:null,_limit:null,maybe:false,payload:null};
  q.select=()=>q;q.insert=p=>{q.op='insert';q.payload=p;return q;};
  q.update=p=>{q.op='update';q.payload=p;return q;};
  q.eq=(c,v)=>{q.filters.push({op:'eq',col:c,val:v});return q;};
  q.neq=(c,v)=>{q.filters.push({op:'neq',col:c,val:v});return q;};
  q.is=(c,v)=>{q.filters.push({op:'is',col:c,val:v});return q;};
  q.in=(c,v)=>{q.filters.push({op:'in',col:c,val:v});return q;};
  q.order=(c,o)=>{q.orders.push({col:c,asc:!o||o.ascending!==false});return q;};
  q.range=(a,b)=>{q._range=[a,b];return q;};
  q.limit=n=>{q._limit=n;return q;};
  q.maybeSingle=()=>{q.maybe=true;return q;};
  q.single=()=>{q.maybe=true;return q;};
  q.then=(res,rej)=>execute(q).then(res,rej);
  return q;}
const sbStub={from:t=>chain(t),
  rpc:async name=>name==='my_unread_counts'
    ?{data:Object.entries(db.messages.filter(m=>!m.read_at)
        .reduce((a,m)=>(a[m.enquiry_id]=(a[m.enquiry_id]||0)+1,a),{}))
        .map(([enquiry_id,unread])=>({enquiry_id,unread})),error:null}
    :{data:true,error:null},
  storage:{from:()=>({
    upload:async(p)=>{db.uploads.push(p);
      if(db.onUpload)await db.onUpload(p);
      if(db.objects.has(p))return {data:null,error:{message:'The resource already exists'}};
      db.objects.add(p);return {data:{path:p},error:null};},
    remove:async(paths)=>{db.removes.push([...paths]);paths.forEach(p=>db.objects.delete(p));
      return {data:[],error:null};},
    createSignedUrl:async p=>{if(db.onSignedUrl)await db.onSignedUrl(p);
      return {data:{signedUrl:'https://signed/'+p},error:null};}})},
  auth:{getUser:async()=>({data:{user:null},error:null}),onAuthStateChange(){}}};
let openedUrls=[],alerts=[];
const sandbox={console,document:documentStub,crypto,
  window:{supabase:{createClient:()=>sbStub},open:u=>openedUrls.push(u),scrollTo(){}},
  location:{origin:'https://x',pathname:'/staging/',search:'',hash:''},
  sessionStorage:storageStub,localStorage:storageStub,navigator:{},
  alert:m=>alerts.push(m),prompt:()=>'',confirm:()=>true,
  setTimeout,clearTimeout,URL,URLSearchParams};
sandbox.globalThis=sandbox;
const src=fs.readFileSync(path.join(__dirname,'..','rebuild','app.js'),'utf8')
  +'\n;globalThis.__t={state,openThread,openDiscuss,bindAttachButtons,captureAuthContext,'
  +'noteAuthIdentity,invalidateAuthContext,clearPrivateClientDom,'
  +'get threadMessages(){return threadMessages},get threadHasOlder(){return threadHasOlder},'
  +'get unreadCounts(){return unreadCounts},set unreadCounts(v){unreadCounts=v},'
  +'get pendingMessage(){return pendingMessage}};';
vm.createContext(sandbox);vm.runInContext(src,sandbox);
const T=sandbox.__t;
let pass=0,fail=0;const check=(n,c)=>{console.log((c?'PASS':'FAIL'),n);c?pass++:fail++;};
const tick=()=>new Promise(r=>setTimeout(r,15));
function asUser(uid,role,name){T.state.user={id:uid};
  T.state.profile={id:uid,role,name,company:''};T.noteAuthIdentity();}
const ENQ={id:'enq1',client_id:'clientA',creator_id:'creator1',client_name:'Client A',
  creator_name:'Creator One',need:'Brand film',budget:'₹5,000–15,000',timeline:'1–2 weeks',
  message:'hello',discussion_status:'discussing'};
const file1={name:'brief.pdf',size:2048,type:'application/pdf',lastModified:42};
(async()=>{
  /* 1. History beyond 200: latest page first, loaded-only read marking */
  asUser('clientA','Client','Client A');
  db.messages=Array.from({length:230},(_,i)=>({id:'id'+String(i+1).padStart(4,'0'),
    enquiry_id:'enq1',sender_id:'creator1',body:'msg '+(i+1),attachment_path:null,
    client_msg_id:'c'+i,read_at:null,
    created_at:new Date(Date.UTC(2027,0,1,0,0,i)).toISOString()}));
  badges.enq1=mkEl('badge');badges.enq1.textContent='230 unread';
  T.unreadCounts=new Map([['enq1',230]]);
  await T.openThread(ENQ);await tick();
  check('latest 50 shown (181..230)',T.threadMessages.length===50
    &&T.threadMessages[0].body==='msg 181'&&T.threadMessages[49].body==='msg 230');
  check('hasOlder true',T.threadHasOlder===true);
  check('only loaded marked read',db.readUpdates.length===1&&db.readUpdates[0].length===50
    &&db.messages.filter(m=>m.read_at).length===50
    &&db.messages[0].read_at===null);
  check('badge synced 230->180',badges.enq1.textContent==='180 unread'&&!badges.enq1.hidden);
  /* 2. Load older: prepend, composer preserved, fresh-only read marking */
  getEl('tm-body').value='draft in progress';getEl('tm-file').files=[file1];
  await getEl('tmOlder').onclick();await tick();
  check('older page prepended (131..230)',T.threadMessages.length===100
    &&T.threadMessages[0].body==='msg 131'&&T.threadMessages[99].body==='msg 230');
  check('composer preserved on load older',getEl('tm-body').value==='draft in progress'
    &&getEl('tm-file').files[0]===file1);
  check('only fresh older marked read',db.readUpdates[1].length===50
    &&db.messages.filter(m=>m.read_at).length===100
    &&badges.enq1.textContent==='130 unread');
  /* 3. Read-status failure: badge stays, note shown */
  db.readMode='error';db.messages.forEach(m=>{m.read_at=null;});
  T.unreadCounts=new Map([['enq1',230]]);badges.enq1.textContent='230 unread';
  await T.openThread(ENQ);await tick();
  check('read failure keeps badge',badges.enq1.textContent==='230 unread');
  check('read failure note shown',getEl('tm-read-note').textContent.includes('could not be fully updated'));
  db.readMode='ok';
  /* 4. Zero-row insert: composer kept, retry reuses client_msg_id */
  db.messages=[];db.insertPayloads=[];db.objects.clear();db.uploads=[];db.removes=[];
  await T.openThread(ENQ);await tick();
  getEl('tm-body').value='please review';getEl('tm-file').files=[file1];
  db.insertMode='zero';
  await getEl('tmSend').onclick();await tick();
  check('zero-row keeps text+file',getEl('tm-body').value==='please review'
    &&getEl('tm-file').files[0]===file1);
  check('zero-row status honest',getEl('tm-status').textContent.includes('kept'));
  check('zero-row orphan upload cleaned',db.removes.length===1&&db.objects.size===0);
  db.insertMode='ok';
  await getEl('tmSend').onclick();await tick();
  check('retry same client_msg_id',db.insertPayloads.length===2
    &&db.insertPayloads[0].client_msg_id===db.insertPayloads[1].client_msg_id);
  check('retry stored exactly one row',db.messages.length===1
    &&db.messages[0].attachment_path===db.insertPayloads[1].attachment_path);
  check('composer cleared only after confirmed store',getEl('tm-body').value===''
    &&T.pendingMessage===null);
  /* 5. Ambiguous insert (stored, response lost): no duplicate, file kept */
  db.messages=[];db.insertPayloads=[];db.removes=[];
  await T.openThread(ENQ);await tick();
  getEl('tm-body').value='ambiguous';getEl('tm-file').files=[file1];
  db.insertMode='ambiguous';
  await getEl('tmSend').onclick();await tick();
  check('ambiguous insert confirmed via client_msg_id',db.messages.length===1);
  check('ambiguous attachment not deleted',db.removes.length===0
    &&db.objects.has(db.messages[0].attachment_path));
  /* 6. Account switch after upload: no insert, orphan queued, DOM cleared */
  db.messages=[];db.insertPayloads=[];db.insertMode='ok';
  await T.openThread(ENQ);await tick();
  getEl('tm-body').value='secret for A';getEl('tm-file').files=[file1];
  getEl('enquiryList').innerHTML='A enquiries';getEl('view-discuss').innerHTML='A brief';
  db.onUpload=async()=>{asUser('clientB','Client','Client B');};
  await getEl('tmSend').onclick();await tick();
  db.onUpload=null;
  check('switch after upload: nothing inserted',db.insertPayloads.length===0&&db.messages.length===0);
  check('switch clears enquiry/thread/discuss DOM',
    getEl('enquiryList').innerHTML===''&&getEl('threadBox').innerHTML===''
    &&getEl('view-discuss').innerHTML==='');
  const queued=JSON.parse(store.wach_orphan_uploads||'[]');
  check('orphan queued for original account',queued.some(x=>x.uid==='clientA'));
  /* 7. Signed URL after account switch: never opened */
  asUser('clientA','Client','Client A');
  await T.openThread(ENQ);await tick();
  const ctx=T.captureAuthContext(false);
  const btn=mkEl('attach');btn.dataset.attach='enq1/creator1/x.pdf';
  const root={querySelectorAll:()=>[btn]};
  T.bindAttachButtons(root,ctx,ENQ);
  openedUrls=[];
  db.onSignedUrl=async()=>{asUser('clientB','Client','Client B');};
  await btn.onclick();await tick();
  db.onSignedUrl=null;
  check('signed URL not opened after switch',openedUrls.length===0);
  /* 8. Extended brief never silently discarded (pre-migration DB) */
  asUser('clientA','Client','Client A');
  db.enquiryInserts=[];db.enquiryInsertError='column enquiries.project_type does not exist';
  T.openDiscuss('creator1','Creator One');
  getEl('dq-need').value='Film';getEl('dq-type').value='Brand film';
  getEl('dq-objective').value='Launch';getEl('dq-deliverables').value='60s cut';
  getEl('dq-budget').value='₹5,000–15,000';getEl('dq-time').value='1–2 weeks';
  getEl('dq-deadline').value='';getEl('dq-ref').value='';getEl('dq-msg').value='hi';
  await getEl('dqBtn').onclick();await tick();
  check('extended brief: no core-only fallback insert',db.enquiryInserts.length===1);
  check('extended brief: honest not-sent status',
    getEl('dq-status').textContent.includes('nothing was sent'));
  check('extended brief fields preserved',getEl('dq-objective').value==='Launch');
  console.log(`${pass}/${pass+fail} PASS`);
  process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
