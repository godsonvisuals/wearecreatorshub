'use strict';
/* ===== Config ===== */
const SUPABASE_URL='https://xeipjbfdqdfwfnjoueur.supabase.co';
const SUPABASE_KEY='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const CATS=['All Work','Video Editing','AI Commercials','Animation','Design','Wedding Films','Music Video','Photography','Motion Graphics','Color Grading','Thumbnail Design','3D & VFX','Web Design','Art','Script Writing'];

/* ===== State (auth only from Supabase session) ===== */
const state={user:null,profile:null,profileError:'',works:[],creators:[],cat:'All Work',query:'',role:'Creator',saved:new Map(),savedFor:null,savedError:'',
 filters:{skill:'',availability:'',language:'',city:'',rate:'',sort:'relevance'},feedShow:12,feedLoading:true,worksError:''};

/* ===== Security helpers ===== */
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safeWorkUrl(raw){
  try{const u=new URL(String(raw||'').trim());
    if(u.protocol!=='https:')return null;
    const host=u.hostname.replace(/^www\./,'');
    if(['youtube.com','youtu.be','vimeo.com','player.vimeo.com','drive.google.com'].includes(host))return u.href;
    return null;
  }catch{return null}
}
function safeThumbUrl(raw){
  const rawStr=String(raw||'').trim();if(/['"()\\<>\s]/.test(rawStr))return '';
  try{const u=new URL(rawStr);
    if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443'))return '';
    const host=u.hostname.toLowerCase();
    const ok=['img.youtube.com','i.ytimg.com','drive.google.com','i.vimeocdn.com'].includes(host);
    return ok?u.href:'';
  }catch{return ''}
}
function thumbFor(link){
  const m=String(link).match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^#]*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]+)/);
  if(m)return 'https://img.youtube.com/vi/'+m[1]+'/hqdefault.jpg';
  const d=String(link).match(/drive\.google\.com\/file\/d\/([\w-]+)/);
  if(d)return 'https://drive.google.com/thumbnail?id='+d[1]+'&sz=w640';
  return '';
}
function embedFor(link){
  const m=String(link).match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^#]*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]+)/);
  if(m)return 'https://www.youtube.com/embed/'+m[1];
  const v=String(link).match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if(v)return 'https://player.vimeo.com/video/'+v[1];
  const d=String(link).match(/drive\.google\.com\/file\/d\/([\w-]+)/);
  if(d)return 'https://drive.google.com/file/d/'+d[1]+'/preview';
  return null;
}
const $=id=>document.getElementById(id);

/* ===== Inline confirmation / notice (NO native browser popups) =====
   User rule (3C): browser confirm/alert/prompt must never appear.
   Two-step in place: first click shows a charcoal+lime panel next to
   the button; only the inline confirm button runs the action. Errors
   stay visible in-page until dismissed. */
function inlineNotice(msg){
  document.querySelectorAll('.inline-notice').forEach(n=>n.remove());
  const box=document.createElement('div');
  box.className='inline-notice';box.setAttribute('role','alert');
  const text=document.createElement('span');text.textContent=String(msg);
  const close=document.createElement('button');
  close.type='button';close.className='btn ghost';close.textContent='Dismiss';
  close.onclick=()=>box.remove();
  box.append(text,close);document.body.appendChild(box);
  close.focus();
}
let inlinePanelCancel=null;
function inlinePanel(anchor){
  if(inlinePanelCancel)inlinePanelCancel(); // resolve any open panel as cancelled
  document.querySelectorAll('.inline-confirm').forEach(n=>n.remove());
  const panel=document.createElement('div');
  panel.className='inline-confirm';panel.setAttribute('role','alertdialog');
  if(anchor&&document.contains(anchor))anchor.after(panel);
  else (document.querySelector('main')||document.body).prepend(panel);
  return panel;
}
function inlineConfirm(anchor,text,confirmLabel){
  return new Promise(resolve=>{
    const panel=inlinePanel(anchor);
    const msg=document.createElement('p');msg.textContent=String(text);
    const row=document.createElement('div');row.className='inline-confirm-row';
    const yes=document.createElement('button');
    yes.type='button';yes.className='btn primary';
    yes.textContent=confirmLabel||'Confirm';
    const no=document.createElement('button');
    no.type='button';no.className='btn ghost';no.textContent='Cancel';
    row.append(yes,no);panel.append(msg,row);
    const wasDisabled=anchor?anchor.disabled:false;
    if(anchor)anchor.disabled=true;
    const done=v=>{panel.remove();inlinePanelCancel=null;
      if(anchor&&document.contains(anchor))anchor.disabled=wasDisabled;
      document.removeEventListener('keydown',onKey);resolve(v);};
    inlinePanelCancel=()=>done(false);
    const onKey=ev=>{if(ev.key==='Escape')done(false);};
    document.addEventListener('keydown',onKey);
    yes.onclick=()=>done(true);no.onclick=()=>done(false);
    panel.scrollIntoView({block:'nearest'});yes.focus();
  });
}
function inlinePrompt(anchor,label,value,confirmLabel,readOnly){
  return new Promise(resolve=>{
    const panel=inlinePanel(anchor);
    const lab=document.createElement('label');lab.textContent=String(label);
    const input=document.createElement('input');
    input.value=String(value||'');if(readOnly)input.readOnly=true;
    lab.appendChild(input);
    const row=document.createElement('div');row.className='inline-confirm-row';
    const yes=document.createElement('button');
    yes.type='button';yes.className='btn primary';
    yes.textContent=confirmLabel||'Save';
    const no=document.createElement('button');
    no.type='button';no.className='btn ghost';no.textContent='Cancel';
    row.append(yes,no);panel.append(lab,row);
    const wasDisabled=anchor?anchor.disabled:false;
    if(anchor)anchor.disabled=true;
    const done=v=>{panel.remove();inlinePanelCancel=null;
      if(anchor&&document.contains(anchor))anchor.disabled=wasDisabled;
      document.removeEventListener('keydown',onKey);resolve(v);};
    inlinePanelCancel=()=>done(null);
    const onKey=ev=>{if(ev.key==='Escape')done(null);
      if(ev.key==='Enter'&&document.activeElement===input)done(input.value);};
    document.addEventListener('keydown',onKey);
    yes.onclick=()=>done(input.value);no.onclick=()=>done(null);
    panel.scrollIntoView({block:'nearest'});input.focus();input.select();
  });
}
const isCreator=()=>state.profile&&state.profile.role==='Creator';
const isClient=()=>state.profile&&state.profile.role==='Client';
/* Phase 2A username identity: lowercase, 3-30, letters/numbers/underscore.
   DB enforces case-insensitive uniqueness; this mirrors it for instant feedback. */
const USERNAME_RE=/^[a-z0-9][a-z0-9_]{2,29}$/;
const RESERVED_USERNAMES=new Set(['admin','api','app','creators','discuss','earnings','enquiries','feedback','home','login','logout','privacy','publish','register','safestart','settings','signin','support','terms','wearecreators','wearecreatorshub']);
const normalizeUsername=x=>String(x||'').trim().toLowerCase().replace(/^@/,'');
const usernameProblem=x=>{const u=normalizeUsername(x);if(!u)return '';if(!USERNAME_RE.test(u))return 'Username must be 3–30 characters: lowercase letters, numbers or underscore, starting with a letter or number.';if(RESERVED_USERNAMES.has(u))return 'That username is reserved. Please choose another.';return '';};
async function usernameAvailable(u){ // true/false, or null when check unavailable (DB unique index still protects)
  try{const {data,error}=await sb.rpc('username_available',{candidate:u});if(!error)return data===true;}catch{}
  try{const {data,error}=await sb.from('public_profiles').select('id').eq('username',u).maybeSingle();if(!error)return !data;}catch{}
  return null;
}
const profileShareUrl=u=>location.origin+location.pathname+'?u='+encodeURIComponent(u);
/* Phase 2C free portfolio themes. Default 'cinematic' = approved Phase 2B look,
   so existing portfolios do not change until the creator picks a theme. */
const PF_THEMES={
 minimal:{label:'Minimal',sub:'Minimal Studio',mode:'light',accent:'#171717'},
 cinematic:{label:'Cinematic',sub:'Frame / Films',mode:'dark',accent:'#C8F539'},
 creative:{label:'Creative',sub:'Play / Studio',mode:'light',accent:'#B23A0E'},
 premium:{label:'Premium',sub:'Still / Studio',mode:'dark',accent:'#D4AF37'},
 gallery:{label:'Gallery',sub:'Art / Archive',mode:'light',accent:'#8A5A2B'},
 professional:{label:'Professional',sub:'Creative / Profile',mode:'light',accent:'#2563EB'}};
const PF_FONTS=['modern','editorial','classic','bold','mono'];
const pfThemeOf=p=>PF_THEMES[p&&p.theme]?p.theme:'cinematic';
const pfModeOf=p=>['light','dark'].includes(p&&p.theme_mode)?p.theme_mode:PF_THEMES[pfThemeOf(p)].mode;
const pfAccentOf=p=>/^#[0-9a-fA-F]{6}$/.test(p&&p.theme_accent||'')?p.theme_accent:PF_THEMES[pfThemeOf(p)].accent;
const pfFontOf=p=>PF_FONTS.includes(p&&p.theme_font)?p.theme_font:'';
const pfLayoutOf=p=>['grid','large','list'].includes(p&&p.theme_layout)?p.theme_layout:'grid';
const pfSectionsOf=p=>(p&&p.theme_sections)==='about-work'?'about-work':'work-about';
function pfRgb(hex){const n=parseInt(hex.slice(1),16);return [n>>16&255,n>>8&255,n&255];}
function pfLum(hex){const c=pfRgb(hex).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});
 return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];}
function pfContrast(a,b){const x=pfLum(a),y=pfLum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);}
function pfOnAccent(hex){return pfContrast(hex,'#171717')>=pfContrast(hex,'#FFFFFF')?'#171717':'#FFFFFF';}
/* Keep the creator's brand colour, nudged only as far as needed for WCAG AA
   (4.5:1) accent text on the portfolio background. */
function pfSafeAccent(p){let a=pfAccentOf(p);const bg=pfModeOf(p)==='light'?'#F7F5EF':'#171717';
 for(let i=0;i<24&&pfContrast(a,bg)<4.5;i++){const t=pfModeOf(p)==='light'?0:255;
  a='#'+pfRgb(a).map(v=>Math.round(v+(t-v)*0.12).toString(16).padStart(2,'0')).join('');}
 return a;}
function safeImageUrl(raw){try{const u=new URL(String(raw||'').trim());
 return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return ''}}
function pfWrapClass(p){return 'pf-wrap pf-theme-'+pfThemeOf(p)+' pf-mode-'+pfModeOf(p)
 +' pf-layout-'+pfLayoutOf(p)+(pfFontOf(p)?' pf-font-'+pfFontOf(p):'');}
function pfWrapStyle(p){const a=pfSafeAccent(p);return '--pf-accent:'+a+';--pf-on-accent:'+pfOnAccent(a)+';--pf-brand:'+pfAccentOf(p)+';';}
/* Phase 2D portfolio builder: draft config is owner-only (profiles row, never in
   public_profiles); only portfolio_published is public. NULL published = the
   approved Phase 2B/2C rendering, unchanged. */
const PF_SECTION_KEYS=['hero','featured','collections','about','skills','services','experience','credits','testimonials','resume','social','discuss'];
function pfDefaultConfig(){return {v:1,sections:{
 hero:{on:true,title:'',sub:''},featured:{on:true},collections:{on:false},
 about:{on:true,text:''},skills:{on:false},services:{on:false,text:''},
 experience:{on:false,text:''},credits:{on:false,text:''},testimonials:{on:false,text:''},
 resume:{on:false,url:''},social:{on:false,text:''},discuss:{on:true}},seo:{title:'',desc:''},appearance:null};}
function pfConfig(raw){ // whitelist/sanitise any stored config; unknown shapes -> defaults
 const cfg=pfDefaultConfig();
 if(!raw||typeof raw!=='object'||!raw.sections||typeof raw.sections!=='object')return cfg;
 for(const k of PF_SECTION_KEYS){const s=raw.sections[k];if(!s||typeof s!=='object')continue;
  cfg.sections[k].on=s.on===true;
  for(const f of ['title','sub','text','url'])if(f in cfg.sections[k])
   cfg.sections[k][f]=String(s[f]||'').slice(0,2000);}
 if(raw.appearance&&typeof raw.appearance==='object'){ // draft appearance, published only on Publish
  const a=raw.appearance;
  cfg.appearance={theme:PF_THEMES[a.theme]?a.theme:'cinematic',
   theme_mode:['light','dark'].includes(a.theme_mode)?a.theme_mode:null,
   theme_accent:/^#[0-9a-fA-F]{6}$/.test(a.theme_accent||'')?a.theme_accent:null,
   theme_font:PF_FONTS.includes(a.theme_font)?a.theme_font:null,
   theme_layout:['grid','large','list'].includes(a.theme_layout)?a.theme_layout:'grid',
   theme_sections:a.theme_sections==='about-work'?'about-work':'work-about',
   cover_url:safeImageUrl(a.cover_url)||null,logo_url:safeImageUrl(a.logo_url)||null};}
 if(raw.seo&&typeof raw.seo==='object'){ // 2E sharing/search text (published only is public)
  cfg.seo.title=String(raw.seo.title||'').slice(0,70);
  cfg.seo.desc=String(raw.seo.desc||'').slice(0,160);}
 return cfg;
}
const pfLines=t=>esc(t).replace(/\n/g,'<br>');
/* Phase 2E sharing/SEO: per-portfolio title, description, Open Graph/Twitter
   preview, canonical URL and Person structured data. Draft preview is noindex.
   Note: link-preview scrapers that do not run JavaScript see the static Hub
   defaults in index.html; per-creator previews need server rendering later. */
const SEO_DEFAULT={title:'We Are Creators Hub — Discover Creative Work',
 desc:'Discover creative work and creator portfolios. Creators are the Kings — all creator features free, no rankings, no bidding. Discuss Project directly with creators.'};
function setMeta(sel,attr,val){let el=document.querySelector(sel);
 if(!el){el=document.createElement(sel.startsWith('link')?'link':'meta');
  const m=sel.match(/\[(\w+)="([^"]+)"\]/);if(m)el.setAttribute(m[1],m[2]);document.head.appendChild(el);}
 el.setAttribute(attr,val);}
function setSeo(o){
 document.title=o.title;
 setMeta('meta[name="description"]','content',o.desc);
 setMeta('meta[name="robots"]','content',o.robots||'index,follow');
 setMeta('link[rel="canonical"]','href',o.url);
 setMeta('meta[property="og:title"]','content',o.title);
 setMeta('meta[property="og:description"]','content',o.desc);
 setMeta('meta[property="og:url"]','content',o.url);
 setMeta('meta[property="og:type"]','content',o.type||'website');
 setMeta('meta[property="og:image"]','content',o.image);
 setMeta('meta[name="twitter:card"]','content',o.largeImage?'summary_large_image':'summary');
 setMeta('meta[name="twitter:title"]','content',o.title);
 setMeta('meta[name="twitter:description"]','content',o.desc);
 setMeta('meta[name="twitter:image"]','content',o.image);
 const ld=$('seo-jsonld');if(ld)ld.textContent=JSON.stringify(o.jsonld);
}
const isStagingHost=()=>/\/staging(\/|$)/.test(location.pathname);
function resetSeo(){const url=location.origin+location.pathname;
 setSeo({title:SEO_DEFAULT.title,desc:SEO_DEFAULT.desc,url,type:'website',
  robots:isStagingHost()?'noindex,nofollow':'index,follow',
  image:url+'logo.png',jsonld:{'@context':'https://schema.org','@type':'WebSite',
  name:'We Are Creators Hub',url}});}

const enquiryOpsInFlight=new Set(); // 'uid:creatorId' — per-account duplicate guard
const messageOpsInFlight=new Set(); // 'uid:enquiryId'
let openThreadId=null,threadMessages=[],threadEnquiry=null;
let threadRefreshGen=0; // stale refresh/closure responses never overwrite newer state
const closureGenByEnquiry=new Map(); // enquiryId -> latest closure action generation
let threadHasOlder=false,threadLoadingOlder=false;
let unreadCounts=new Map(); // enquiryId -> unread count for the CURRENT account only
let agreedEnquiryIds=new Set(); // enquiryIds with an accepted agreement, CURRENT account only
let projectStatusByEnquiry=new Map(); // enquiryId -> workspace status, CURRENT account only
let pendingMessage=null; // {key,uid,enquiryId,clientMsgId,path,uploaded} — genuine idempotent retry
const THREAD_PAGE=50;
let publishInFlight=false;
let isRecoverySession=false; // true only from a recovery link / PASSWORD_RECOVERY event
let refreshAuthPromise=null,refreshAuthQueued=false;
const ENQUIRY_DUPLICATE_WINDOW_MS=15000; // accidental-duplicate guard only: exact repeats are allowed again after 15s
const sentEnquiryKeys=new Map(); // enquiry key -> timestamp (ms) of last successful send, per account; cleared on logout
let creatorsError='';
let pendingDiscuss=null; // guest Discuss Project intent, resumed after Client login
try{pendingDiscuss=JSON.parse(sessionStorage.getItem('wach_pending_discuss')||'null')}catch{}
function setPendingDiscuss(v){pendingDiscuss=v;try{v?sessionStorage.setItem('wach_pending_discuss',JSON.stringify(v)):sessionStorage.removeItem('wach_pending_discuss')}catch{}}
async function resumePendingDiscuss(){
 if(!pendingDiscuss||!state.user)return false;
 const d=pendingDiscuss;setPendingDiscuss(null);
 if(isClient()){openDiscuss(d.id,d.name);return true;}
 show('home');$('feedMsg').textContent='Project discussions are initiated by client accounts. Sign in with a Client account to discuss a project with '+d.name+'.';
 return true;
}
const errText=e=>(e&&e.message)?e.message:'Network error — please check your connection and try again.';
/* Phase 3A QC: account isolation. Every private async flow captures the
   authenticated client ID + session generation up front; if the account or
   session changes while a request is in flight, the stale response is
   discarded and never rendered or applied to the new account. */
let authGeneration=0,lastAuthUid='',lastAuthRole='';
const savedOpsInFlight=new Set(); // 'uid:creatorId' duplicate-operation guard
function captureAuthContext(requireClient){
  if(!state.user||!state.profile)return null;
  if(requireClient&&!isClient())return null;
  return {uid:state.user.id,role:state.profile.role,gen:authGeneration,
    name:state.profile.name,company:state.profile.company||''};
}
function isCurrentAuthContext(ctx){
  return !!ctx&&!!state.user&&state.user.id===ctx.uid&&authGeneration===ctx.gen
    &&!!state.profile&&state.profile.role===ctx.role;
}
function clearPrivateClientDom(){ // ALL private content dies on logout/account switch:
  // dashboard, shortlist, enquiry list, open thread and the discuss/brief form.
  openThreadId=null;threadMessages=[];threadEnquiry=null;
  threadHasOlder=false;threadLoadingOlder=false;
  unreadCounts=new Map();agreedEnquiryIds=new Set();projectStatusByEnquiry=new Map();sentEnquiryKeys.clear();
  if(pendingMessage&&pendingMessage.uploaded&&pendingMessage.path)
    queueOrphanUpload(pendingMessage.uid,pendingMessage.path);
  pendingMessage=null;pendingDelivery=null;
  for(const id of ['dashboardBox','savedBox','threadBox','enquiryList','view-discuss']){
    const el=$(id);if(el)el.innerHTML='';}
  state.saved=new Map();state.savedFor=null;state.savedError='';
}
function invalidateAuthContext(){authGeneration++;clearPrivateClientDom();}
function noteAuthIdentity(){ // bump only on real identity change (not same-account refresh)
  const uid=state.user?state.user.id:'';
  const role=state.profile?state.profile.role:'';
  if(uid!==lastAuthUid){lastAuthUid=uid;lastAuthRole=role;invalidateAuthContext();return;}
  if(role&&lastAuthRole&&role!==lastAuthRole){lastAuthRole=role;invalidateAuthContext();return;}
  if(role)lastAuthRole=role;
}
function syncCreatorNames(){ // keep work cards in step with the freshest known profile names
  const names=new Map(state.creators.map(c=>[c.id,c.name]));
  if(state.profile)names.set(state.profile.id,state.profile.name);
  state.works.forEach(w=>{if(names.has(w.creator_id))w.creator_name=names.get(w.creator_id)});
}

/* ===== UI navigation ===== */
function show(view){
  if(view!=='portfolio'){document.body.classList.remove('portfolio-mode','pf-light');resetSeo();}
  if(view==='builder'&&!isCreator()){ // owner-only: Creator accounts only
    const signedIn=!!state.user;
    view=signedIn?'home':'signin';
    document.querySelectorAll('.view').forEach(v=>v.hidden=true);
    $('view-'+view).hidden=false;window.scrollTo(0,0);
    if(signedIn)$('feedMsg').textContent=state.profile?'Only Creator accounts have a portfolio builder.':'Your profile is still loading — please try Portfolio Builder again in a moment.';
    else $('si-msg').textContent='Sign in with a Creator account to build your portfolio website.';
    return;
  }
  if((view==='dashboard'||view==='saved')&&!isClient()){ // Phase 3A: client workspace only
    const signedIn=!!state.user;
    view=signedIn?'home':'signin';
    document.querySelectorAll('.view').forEach(v=>v.hidden=true);
    $('view-'+view).hidden=false;window.scrollTo(0,0);
    if(signedIn)$('feedMsg').textContent=state.profile?'The Client Dashboard is for Client accounts.':'Your profile is still loading — please try again in a moment.';
    else $('si-msg').textContent='Sign in with a Client account to open your dashboard and saved creators.';
    return;
  }
  if(view==='publish'&&!isCreator()){ // form itself requires a Creator sign-in, not just submit
    const signedIn=!!state.user;
    view=signedIn?'home':'signin';
    document.querySelectorAll('.view').forEach(v=>v.hidden=true);
    $('view-'+view).hidden=false;window.scrollTo(0,0);
    if(signedIn)$('feedMsg').textContent=state.profile?'Only Creator accounts can publish work.':'Your profile is still loading — please try Publish Work again in a moment.';
    else $('si-msg').textContent='Please sign in with a Creator account to publish work.';
    return;
  }
  document.querySelectorAll('.view').forEach(v=>v.hidden=true);
  $('view-'+view).hidden=false;window.scrollTo(0,0);
  const titles={home:SEO_DEFAULT.title,creators:'Creators — We Are Creators',enquiries:'Project Enquiries — We Are Creators',
   safestart:'SafeStart Demo — We Are Creators',publish:'Publish Work — We Are Creators',signin:'Sign In — We Are Creators',
   register:'Create Account — We Are Creators',recovery:'Reset Password — We Are Creators',settings:'Settings — We Are Creators',
   builder:'Portfolio Builder — We Are Creators',earnings:'Earnings — We Are Creators',about:'About — We Are Creators',
   terms:'Terms & Conditions — We Are Creators',privacy:'Privacy Policy — We Are Creators',feedback:'Give Feedback — We Are Creators',
   discuss:'Discuss Project — We Are Creators',dashboard:'Client Dashboard — We Are Creators',saved:'Saved Creators — We Are Creators'};
  if(titles[view])document.title=titles[view];
  if(view==='enquiries')loadEnquiries();
  if(view==='settings')fillSettings();
  if(view==='builder')fillBuilder();
  if(view==='creators'){renderCreators();loadCreators().then(renderCreators);}
  if(view==='dashboard')loadDashboard();
  if(view==='saved')loadSavedView();
}
function requireAuth(next){
  if(state.user)return true;
  show('signin');$('si-msg').textContent='Please sign in first.';return false;
}

/* ===== Auth ===== */
function refreshAuth(){ // dedupe concurrent calls; a call during a run queues one rerun (auth may have changed)
  if(refreshAuthPromise){refreshAuthQueued=true;return refreshAuthPromise;}
  refreshAuthPromise=(async()=>{
    try{await refreshAuthOnce();}
    finally{
      refreshAuthPromise=null;
      if(refreshAuthQueued){refreshAuthQueued=false;await refreshAuth();}
    }
  })();
  return refreshAuthPromise;
}
async function refreshAuthOnce(){
  try{
    const {data,error}=await sb.auth.getUser();
    if(error&&!/session missing/i.test(error.message||''))throw error; // no session is normal for visitors
    state.user=(data&&data.user)||null;state.profile=null;state.profileError='';
    noteAuthIdentity(); // account switch/logout invalidates in-flight private requests
    if(state.user){
      const {data:p,error:pe}=await sb.from('profiles').select('*').eq('id',state.user.id).maybeSingle();
      if(pe)state.profileError='Profile could not be loaded: '+pe.message;
      state.profile=p||null;
      if(!state.profile&&!pe){ // first login after email verification / Google OAuth: create from preserved metadata
        const md=state.user.user_metadata||{};
        let intended='';try{intended=localStorage.getItem('wach_intended_role')||''}catch{}
        const role=['Creator','Client'].includes(md.role)?md.role:(['Creator','Client'].includes(intended)?intended:'Creator');
        const name=md.name||md.full_name||state.user.email?.split('@')[0]||'Creator';
        const uname=role==='Creator'&&!usernameProblem(md.username)?normalizeUsername(md.username)||null:null;
        let {data:np,error:ie}=await sb.from('profiles').insert({id:state.user.id,name,role,city:md.city||'',username:uname}).select().single();
        if(ie&&uname){ // username may have been taken meanwhile: never block account creation
          const retry=await sb.from('profiles').insert({id:state.user.id,name,role,city:md.city||''}).select().single();
          if(!retry.error){np=retry.data;ie=null;state.profileError='Your chosen username was taken, so your profile was created without one. Choose a username in Settings.';}
        }
        if(ie){ // concurrent first-login may have created it first: re-select before failing
          const {data:again,error:re}=await sb.from('profiles').select('*').eq('id',state.user.id).maybeSingle();
          if(again&&!re){np=again;ie=null;}
        }
        if(ie||!np){state.profile=null;state.profileError='Profile setup failed'+(ie?': '+ie.message:'')+'. Please sign out and try again, or contact support via Give Feedback.';}
        else{state.profile=np;try{localStorage.removeItem('wach_intended_role')}catch{}}
      }
      noteAuthIdentity(); // role resolved/changed: new generation for private flows
      if(state.profile)syncCreatorNames();
    }
  }catch(e){
    state.profileError='Could not verify your session: '+errText(e);
    const msg=$('si-msg');if(msg&&!$('view-signin').hidden)msg.textContent=state.profileError;
    const feed=$('feedMsg');if(feed&&!$('view-home').hidden)feed.textContent=state.profileError;
  }
  renderAuth();
}
function renderAuth(){
  const chip=$('userChip'),btn=$('signinBtn'),out=$('logoutBtn'),mOut=$('mobileLogoutBtn');
  if(state.user&&state.profile){chip.textContent=state.profile.name+' · '+state.profile.role;btn.hidden=true;out.hidden=false;if(mOut)mOut.hidden=false;}
  else if(state.user){chip.textContent=state.profileError||'Profile setup incomplete';btn.hidden=true;out.hidden=false;if(mOut)mOut.hidden=false;}
  else{chip.textContent='';btn.hidden=false;out.hidden=true;if(mOut)mOut.hidden=true;}
  const mineBtn=$('myProfileBtn');if(mineBtn)mineBtn.textContent=isClient()?'My Profile':'My Portfolio';
  const bb=$('builderBtn');if(bb)bb.hidden=!isCreator();
  for(const id of ['dashboardBtn','savedBtn','mobileDashboardBtn']){const el=$(id);if(el)el.hidden=!isClient();}
  const eb=$('earningsBtn');if(eb)eb.hidden=isClient(); // earnings are a creator view
  const mp=$('mobilePublishBtn');if(mp)mp.hidden=isClient();
  if(isClient()&&state.savedFor!==state.user.id){
    state.saved=new Map();state.savedFor=null;state.savedError='';loadSaved();} // own shortlist only
  if(state.user&&state.profile)cleanupQueuedOrphans(captureAuthContext(false));
  const sv=$('view-settings');if(sv&&!sv.hidden)fillSettings();
}
async function signIn(){
  const email=$('si-email').value.trim(),pass=$('si-pass').value,msg=$('si-msg');
  if(!email.includes('@')||!pass){msg.textContent='Enter email and password.';return}
  $('siBtn').disabled=true;
  try{
    const {error}=await sb.auth.signInWithPassword({email,password:pass});
    if(error){msg.textContent=error.message;return} // no local login state on failure
    isRecoverySession=false;$('si-pass').value='';
    await refreshAuth();if(!await resumePendingDiscuss())show('home');
  }catch(e){msg.textContent='Sign-in failed: '+errText(e);}
  finally{$('siBtn').disabled=false;}
}
async function register(){
  const name=$('rg-name').value.trim(),email=$('rg-email').value.trim(),
        city=$('rg-city').value.trim(),pass=$('rg-pass').value,msg=$('rg-msg');
  const username=state.role==='Creator'?normalizeUsername($('rg-username').value):'';
  if(!name||!email.includes('@')||pass.length<8){msg.textContent='Name, valid email and 8+ character password required.';return}
  const up=usernameProblem(username);if(up){msg.textContent=up;return}
  $('rgBtn').disabled=true;
  try{
    if(username&&await usernameAvailable(username)===false){msg.textContent='That username is already taken. Please choose another.';return}
    const {data,error}=await sb.auth.signUp({email,password:pass,options:{data:{name,role:state.role,city,username:username||undefined},emailRedirectTo:location.origin+location.pathname}});
    if(error){msg.textContent=error.message;return}
    if(data.user&&data.session){
      let {error:pe}=await sb.from('profiles').insert({id:data.user.id,name,role:state.role,city,username:username||null}).select('id');
      if(pe){ // insert may have raced refreshAuth: re-select before failing
        const {data:again,error:re}=await sb.from('profiles').select('id').eq('id',data.user.id).maybeSingle();
        if(again&&!re)pe=null;
      }
      if(pe){msg.textContent='Account created but profile failed: '+pe.message;return}
      $('rg-pass').value='';await refreshAuth();if(!await resumePendingDiscuss())show('home');
    }else msg.textContent='Account created as '+state.role+'. Check your email to confirm — your name and role are preserved — then sign in.';
  }catch(e){msg.textContent='Registration failed: '+errText(e);}
  finally{$('rgBtn').disabled=false;}
}
async function google(){
  const msg=$('si-msg'),btn=$('googleBtn');
  try{localStorage.setItem('wach_intended_role',state.role)}catch{}
  if(btn)btn.disabled=true;
  try{
    const {error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
    if(error){msg.textContent='Google sign-in failed: '+error.message;if(btn)btn.disabled=false;}
    // on success the browser redirects to Google; leave the button disabled
  }catch(e){msg.textContent='Google sign-in failed: '+errText(e);if(btn)btn.disabled=false;}
}
function clearSettingsFields(){
  ['st-name','st-username','st-headline','st-skills','st-company','st-city','st-phone','st-about','st-lang','st-rate','st-cover-url','st-logo-url','st-cur-pass','st-new-pass','st-new-pass2'].forEach(id=>{const el=$(id);if(el)el.value=''});
  ['st-available','st-showcity','st-showrates','st-accent-custom'].forEach(id=>{const el=$(id);if(el)el.checked=false});
  ['st-msg','st-pass-msg','st-username-msg'].forEach(id=>{const el=$(id);if(el)el.textContent=''});
}
function clearPasswordFields(){
  ['si-pass','rg-pass','rc-pass','rc-pass2','st-cur-pass','st-new-pass','st-new-pass2'].forEach(id=>{const el=$(id);if(el)el.value=''});
}
function clearPublishForm(){
  ['pub-link','pub-title','pub-contrib','pub-credits','pub-about'].forEach(id=>{const el=$(id);if(el)el.value=''});
  const cat=$('pub-cat');if(cat&&cat.options.length)cat.selectedIndex=0;
}
function clearDrafts(){ // private drafts never survive logout; public works/creators stay loaded
  clearPublishForm();
  const pubMsg=$('pub-msg');if(pubMsg)pubMsg.textContent='';
  const discuss=$('view-discuss');if(discuss)discuss.innerHTML=''; // regenerated by openDiscuss
  ['fb-text','fb-contact'].forEach(id=>{const el=$(id);if(el)el.value=''});
  ['fb-role','fb-rating'].forEach(id=>{const el=$(id);if(el)el.selectedIndex=0});
  const fbMsg=$('fb-msg');if(fbMsg)fbMsg.textContent='';
  clearSettingsFields();clearPasswordFields();clearBuilderFields();
  state.query='';state.cat='All Work';
  const search=$('search');if(search)search.value='';
  document.querySelectorAll('#catChips .chip').forEach(ch=>ch.classList.toggle('active',ch.dataset.cat==='All Work'));
  const enq=$('enquiryList');if(enq)enq.innerHTML='';
  clearPrivateClientDom(); // dashboard/shortlist DOM cleared on logout
  sentEnquiryKeys.clear(); // repeat-enquiry timestamps never survive logout
  publishInFlight=false;isRecoverySession=false;
  renderFeed();
}
function clearLocalAuth(){invalidateAuthContext();lastAuthUid='';lastAuthRole='';setPendingDiscuss(null);state.user=null;state.profile=null;state.profileError='';clearDrafts();try{localStorage.removeItem('wach_intended_role');Object.keys(localStorage).filter(k=>/^sb-xeipjbfdqdfwfnjoueur-auth-token/.test(k)).forEach(k=>localStorage.removeItem(k))}catch{}renderAuth()}
async function attemptSignOut(){
  try{const {error}=await sb.auth.signOut();return error||null}
  catch(e){return e instanceof Error?e:new Error(String(e))}
}
async function logout(){
  const out=$('logoutBtn'),mOut=$('mobileLogoutBtn');
  if(out)out.disabled=true;if(mOut)mOut.disabled=true;
  invalidateAuthContext(); // private DOM gone before the sign-out round-trip
  const error=await attemptSignOut();
  clearLocalAuth(); // always clear local state/UI, even if server sign-out failed
  if(out)out.disabled=false;if(mOut)mOut.disabled=false;
  show('signin');
  const msg=$('si-msg');let retry=$('logoutRetryBtn');
  if(error){
    msg.textContent='Signed out on this device, but server sign-out failed: '+error.message+' Your session may still be active — please retry.';
    if(!retry){retry=document.createElement('button');retry.id='logoutRetryBtn';retry.type='button';retry.textContent='Retry sign-out';retry.onclick=logout;msg.after(retry)}
    retry.hidden=false;
  }else{
    msg.textContent='Signed out ✓';
    if(retry)retry.hidden=true;
  }
}
function openRecovery(){
  const email=$('si-email').value.trim();if(email)$('rc-email').value=email;
  show('recovery');
}
async function sendRecovery(){
  const email=$('rc-email').value.trim(),msg=$('rc-msg');
  if(!email.includes('@')){msg.textContent='Enter your account email.';return}
  $('rcSendBtn').disabled=true;
  try{
    const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
    msg.textContent=error?error.message:'Password reset email sent. Open the link in that email to set a new password.';
  }catch(e){msg.textContent='Could not send reset email: '+errText(e);}
  finally{$('rcSendBtn').disabled=false;}
}
async function updatePassword(){ // recovery-link sessions only; signed-in users use Settings
  const pass=$('rc-pass').value,pass2=$('rc-pass2').value,msg=$('rc-msg');
  if(!isRecoverySession){msg.textContent='This form only works from a password-reset email link. If you are signed in, change your password in Settings instead.';return}
  if(pass.length<8){msg.textContent='New password must be at least 8 characters.';return}
  if(pass!==pass2){msg.textContent='Passwords do not match.';return}
  $('rcUpdateBtn').disabled=true;
  try{
    const {data,error:se}=await sb.auth.getSession();
    if(se)throw se;
    if(!data.session){msg.textContent='Recovery link is invalid or expired. Request a new reset email above.';return}
    const {error}=await sb.auth.updateUser({password:pass});
    if(error){msg.textContent='Password update failed: '+error.message;return}
  }catch(e){msg.textContent='Password update failed: '+errText(e);return}
  finally{$('rcUpdateBtn').disabled=false;}
  isRecoverySession=false;
  $('rc-pass').value='';$('rc-pass2').value='';
  history.replaceState(null,'',location.pathname);
  const signOutError=await attemptSignOut();clearLocalAuth();
  show('signin');$('si-msg').textContent='Password updated ✓ Sign in with your new password.'+(signOutError?' Note: server sign-out failed ('+signOutError.message+'); please sign out again after signing in.':'');
}
async function changePassword(){ // Settings: normal signed-in session, current password required
  const cur=$('st-cur-pass').value,pass=$('st-new-pass').value,pass2=$('st-new-pass2').value,msg=$('st-pass-msg');
  if(!state.user){msg.textContent='Sign in first.';return}
  if(isRecoverySession){msg.textContent='Finish setting your new password from the reset link first.';return}
  if(!cur){msg.textContent='Enter your current password. Google-only accounts: sign out and use Forgot password.';return}
  if(pass.length<8){msg.textContent='New password must be at least 8 characters.';return}
  if(pass!==pass2){msg.textContent='New passwords do not match.';return}
  if(pass===cur){msg.textContent='New password must be different from your current password.';return}
  $('stPassBtn').disabled=true;
  try{
    const {error:re}=await sb.auth.signInWithPassword({email:state.user.email,password:cur});
    if(re){msg.textContent='Current password is incorrect.';return}
    const {error}=await sb.auth.updateUser({password:pass});
    if(error){msg.textContent='Password change failed: '+error.message;return}
    $('st-cur-pass').value='';$('st-new-pass').value='';$('st-new-pass2').value='';
    msg.textContent='Password changed ✓';
  }catch(e){msg.textContent='Password change failed: '+errText(e);}
  finally{$('stPassBtn').disabled=false;}
}
function checkRecoveryHash(){ // also surfaces Google OAuth return errors (hash or query)
  const h=new URLSearchParams(location.hash.replace(/^#/,''));const q=new URLSearchParams(location.search);
  const err=h.get('error_description')||q.get('error_description')||h.get('error')||q.get('error');
  const type=h.get('type')||q.get('type');
  if(type==='recovery'){
    if(err){isRecoverySession=false;show('recovery');$('rc-msg').textContent='Recovery link problem: '+err+'. Request a new reset email.';history.replaceState(null,'',location.pathname);return true}
    isRecoverySession=true;show('recovery');$('rc-msg').textContent='Set your new password below.';return true;
  }
  if(err){ // e.g. Google OAuth denied/failed — not a recovery problem
    isRecoverySession=false;show('signin');
    $('si-msg').textContent='Sign-in failed: '+err+'. Please try again.';
    history.replaceState(null,'',location.pathname);return true;
  }
  return false;
}

/* ===== Works ===== */
async function loadWorks(){
  state.feedLoading=true;renderFeed();
  try{
    const {data,error}=await sb.from('public_works').select('*').order('created_at',{ascending:false});
    if(error)throw error;
    state.works=data||[];state.worksError='';syncCreatorNames();renderFeed();
  }catch(e){state.worksError='Could not load work: '+errText(e);renderFeed();} // keep any works already shown
  finally{state.feedLoading=false;renderFeed();}
}
async function loadCreators(){
  try{
    const {data,error}=await sb.from('public_profiles').select('*').eq('role','Creator').order('created_at',{ascending:false});
    if(error)throw error;
    state.creators=data||[];creatorsError='';syncCreatorNames();syncDiscoveryOptions();renderFeed();
  }catch(e){creatorsError='Could not load creators: '+errText(e);renderFeed();}
}
/* Search matches work AND creators: title/about/contribution/credits plus the
   creator's name, @username, headline, skills, category, city and languages.
   Multi-word queries require every word; common role synonyms match too
   (e.g. "editor" finds "Video Editing" work and an "editor" headline). */
const SEARCH_SYNONYMS=new Map(Object.entries({editor:['editing','edit'],editing:['editor','edit'],edit:['editor','editing'],
 designer:['design'],design:['designer'],photographer:['photography','photo'],photography:['photographer','photo'],
 animator:['animation'],animation:['animator'],illustrator:['illustration'],illustration:['illustrator'],
 musician:['music'],music:['musician'],singer:['singing','song'],singing:['singer','song'],
 writer:['writing','script'],writing:['writer','script'],director:['direction'],direction:['director'],
 producer:['production'],production:['producer'],colour:['color'],color:['colour'],
 film:['films','movie'],films:['film','movie'],movie:['film','films'],video:['videos'],videos:['video'],
 senior:['senoir'],senoir:['senior'],thumbnail:['thumbnails'],thumbnails:['thumbnail']}));
/* Unicode-safe: NFC-normalise, fold Latin diacritics only (Tamil/Devanagari
   combining marks are untouched), drop ZWJ/ZWNJ so both sides match. */
const searchText=x=>String(x??'').normalize('NFD')
  .replace(/([A-Za-z\u00C0-\u024F])[\u0300-\u036F]+/g,'$1').normalize('NFC').toLowerCase()
  .replace(/\u00DF/g,'ss').replace(/\u00E6/g,'ae').replace(/\u0153/g,'oe').replace(/\u00F8/g,'o')
  .replace(/\u0111/g,'d').replace(/\u0142/g,'l').replace(/\u00FE/g,'th')
  .replace(/[@_]+/g,' ').replace(/[\u200C\u200D]/g,'');
const searchTokens=x=>searchText(x).split(/[^\p{L}\p{N}\p{M}]+/u)
  .filter(t=>/[\p{L}\p{N}]/u.test(t));
function searchMatch(haystack,query){
  const hay=' '+searchText(haystack)+' ';
  const tokens=searchTokens(query);
  return tokens.length>0&&tokens.every(t=>[t,...(SEARCH_SYNONYMS.get(t)||[])].some(a=>hay.includes(a)));
}
function creatorHaystack(c){
  return [c&&c.name,c&&c.username,c&&c.headline,c&&c.skills,c&&c.about,c&&c.category,
    c&&c.show_city?c.city:'',c&&c.languages].filter(Boolean).join(' ');
}
function workHaystack(w){
  const c=state.creators.find(x=>x.id===w.creator_id);
  return [w.title,w.creator_name,w.category,w.about,w.contribution,w.credits,creatorHaystack(c)]
    .filter(Boolean).join(' ');
}
/* ===== Phase 3B: discovery filters =====
   Public fields only: city/rate come from public_profiles, which already
   masks hidden values; filters additionally require show_city/show_rates. */
const splitList=x=>String(x||'').split(',').map(v=>v.trim()).filter(Boolean);
/* Strict INR starting-rate parser. Accepts plain/₹/Rs/INR amounts,
   Indian (1,00,000) and western (100,000) comma grouping, K/lakh
   shorthand and ranges (starting rate = lower bound, never concatenated).
   Foreign currencies and ambiguous/unsupported text return null, so they
   are excluded from numeric filtering and never displayed as ₹ amounts.
   The creator's original rate text on their profile is left untouched. */
function parseInrRate(raw){
  if(typeof raw==='number')return Number.isFinite(raw)&&raw>0&&raw<=1e9?raw:null;
  let s=String(raw??'').trim().toLowerCase();
  if(!s)return null;
  if(/[$€£¥₽₩฿₱₺₴₸₾֏₼₾]|\b(?:usd|eur|gbp|aed|sar|qar|kwd|omr|bhd|aud|cad|nzd|sgd|hkd|jpy|cny|chf|dollars?|euros?|pounds?|dirhams?|riyals?|yen|yuan|francs?)\b/.test(s))return null;
  const hadCurrency=/₹|(?:^|\s|\d)(?:inr|rs\.?|rupees?)(?:\s*\d|\s|$)/.test(s);
  s=s.replace(/^(?:starting\s+(?:at|from)\s+|from\s+|approx\.?\s+|~\s*)/,'')
     .replace(/\s*(?:onwards?|\+)\s*$/,'')
     .replace(/\s*(?:per|\/)\s*[a-z][a-z ]*$/,'')
     .replace(/\s*\/-\s*$/,'')
     .replace(/\s*(?:onwards?|\+)\s*$/,'')
     .replace(/₹/g,' ').replace(/(^|\s)(?:inr|rs\.?|rupees?)(?=\s*\d|\s|$)/g,'$1 ')
     .replace(/(\d)\s*(?:inr|rs\.?|rupees?)$/,'$1')
     .trim();
  if(!s)return null;
  const parts=s.split(/\s*(?:[-–—~]|\bto\b)\s*/);
  if(parts.length>2||parts.some(p=>!p))return null;
  const amount=p=>{
    const m=p.match(/^(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k|lakhs?|lacs?)?$/);
    if(!m)return null;
    const int=m[1].split('.')[0];
    if(int.includes(',')&&!/^\d{1,3}(?:,\d{3})+$/.test(int)&&!/^\d{1,2}(?:,\d{2})*,\d{3}$/.test(int))return null;
    const mult=m[2]==='k'?1e3:m[2]?1e5:1;
    const v=Number(m[1].replace(/,/g,''))*mult;
    return Number.isFinite(v)&&v>0&&v<=1e9?{v,mult,plain:Number(m[1].replace(/,/g,''))}:null;
  };
  const a=amount(parts[0]);if(!a)return null;
  if(parts.length===1){
    if(!a.mult||a.mult===1){ /* bare decimal like "5.5" is ambiguous */
      if(!Number.isInteger(a.v)&&!hadCurrency)return null;
    }
    return a.v;
  }
  const b=amount(parts[1]);if(!b)return null;
  let low=a.v;
  if(a.mult===1&&b.mult===1e3&&a.plain<1000)low=a.plain*1e3; /* "5-10k" */
  if(a.mult===1&&b.mult===1e5&&a.plain<100)low=a.plain*1e5; /* "1-2 lakh" shared suffix */
  if(low>b.v)return null; /* reversed range: ambiguous, exclude */
  return low;
}
const publicRate=c=>!c||!c.show_rates?null:parseInrRate(c.rate);
const discoveryActive=()=>!!(state.query||state.filters.skill||state.filters.availability||
  state.filters.language||state.filters.city||state.filters.rate);
function creatorMatchesFilters(c){
  const f=state.filters;
  if(state.cat!=='All Work'&&c.category!==state.cat&&
     !state.works.some(w=>w.creator_id===c.id&&w.category===state.cat))return false;
  if(f.skill&&!splitList(c.skills).some(v=>searchMatch(v,f.skill)))return false;
  if(f.availability==='available'&&!c.available)return false;
  if(f.language&&!splitList(c.languages).some(v=>searchText(v).trim()===searchText(f.language).trim()))return false;
  if(f.city&&!(c.show_city&&searchText(c.city).trim()===searchText(f.city).trim()))return false;
  if(f.rate){const r=publicRate(c);if(r===null||r>Number(f.rate))return false;}
  return true;
}
function relevanceScore(haystack,query){
  if(!query)return 0;const hay=' '+searchText(haystack)+' ';
  return searchTokens(query)
    .reduce((n,t)=>n+([t,...(SEARCH_SYNONYMS.get(t)||[])].some(a=>hay.includes(' '+a))?3:
      [t,...(SEARCH_SYNONYMS.get(t)||[])].some(a=>hay.includes(a))?1:0),0);
}
const byRecent=(a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))||
  String(a.id).localeCompare(String(b.id)); // deterministic tie-breaker, no ranking
function sortDiscovery(list,hayFn){
  const out=list.slice();
  if(state.filters.sort==='recent'||!state.query)out.sort(byRecent);
  else out.sort((a,b)=>relevanceScore(hayFn(b),state.query)-relevanceScore(hayFn(a),state.query)||byRecent(a,b));
  return out;
}
function matchedCreators(){
  if(!discoveryActive()&&state.cat==='All Work')return [];
  return sortDiscovery(state.creators.filter(c=>creatorMatchesFilters(c)&&
    (!state.query||searchMatch(creatorHaystack(c),state.query))),creatorHaystack);
}
function filteredWorks(){
  return sortDiscovery(state.works.filter(w=>{
    if(state.cat!=='All Work'&&w.category!==state.cat)return false;
    if(state.query&&!searchMatch(workHaystack(w),state.query))return false;
    const f=state.filters;
    if(f.skill||f.availability||f.language||f.city||f.rate){
      const c=state.creators.find(x=>x.id===w.creator_id);
      if(!c||!creatorMatchesFilters({...c,category:state.cat==='All Work'?c.category:state.cat}))return false;
    }
    return true;
  }),workHaystack);
}
function syncDiscoveryOptions(){
  /* Keep dropdown, underlying filter state and pagination in sync: if the
     selected option no longer exists, reset the state too (not just the
     visible control), otherwise results stay filtered by a hidden value. */
  let changed=false;
  const fill=(id,values,label,key)=>{const el=$(id);if(!el)return;
    const cur=state.filters[key]||'';
    el.innerHTML='<option value="">'+label+'</option>'+values.map(v=>'<option>'+esc(v)+'</option>').join('');
    el.value=values.includes(cur)?cur:'';
    if(state.filters[key]!==el.value){state.filters[key]=el.value;changed=true;}};
  const syncStatic=(id,allowed,key,fallback)=>{const el=$(id);if(!el)return;
    if(!allowed.includes(state.filters[key])){state.filters[key]=fallback;changed=true;}
    el.value=state.filters[key];};
  const uniq=a=>[...new Set(a)].sort((x,y)=>x.localeCompare(y));
  fill('flt-skill',uniq(state.creators.flatMap(c=>splitList(c.skills))),'All skills','skill');
  fill('flt-language',uniq(state.creators.flatMap(c=>splitList(c.languages))),'All languages','language');
  fill('flt-city',uniq(state.creators.filter(c=>c.show_city&&c.city).map(c=>String(c.city).trim())),'All cities','city');
  syncStatic('flt-availability',['','available'],'availability','');
  syncStatic('flt-rate',['','1000','5000','10000','25000','50000'],'rate','');
  syncStatic('flt-sort',['relevance','recent'],'sort','relevance');
  if(changed)state.feedShow=12; /* result set changed: back to first page */
}
function clearDiscoveryFilters(){
  state.filters={skill:'',availability:'',language:'',city:'',rate:'',sort:'relevance'};
  state.query='';state.cat='All Work';state.feedShow=12;
  const q=$('search');if(q)q.value='';
  for(const id of ['flt-skill','flt-availability','flt-language','flt-city','flt-rate'])if($(id))$(id).value='';
  if($('flt-sort'))$('flt-sort').value='relevance';
  document.querySelectorAll('#catChips .chip').forEach(ch=>ch.classList.toggle('active',ch.dataset.cat==='All Work'));
  renderFeed();
}
function creatorCardHtml(c){
  const rate=publicRate(c);
  return `<article class="card creator-card"><div class="info"><div class="tag">${esc(c.category||'Creator')}</div>
    <h3>${esc(c.name)}</h3><p class="muted">${c.username?'@'+esc(c.username)+' · ':''}${c.headline?esc(c.headline)+' · ':''}${c.skills?esc(c.skills)+' · ':''}${c.show_city&&c.city?esc(c.city):''}${c.available?' · ● Available':''}${rate!==null?' · ₹'+rate.toLocaleString('en-IN')+'+':''}</p>
    <div class="card-actions"><button class="btn ghost" data-creator="${esc(c.id)}">View Profile</button>${c.username?'<button class="btn ghost" data-open-portfolio="'+esc(c.username)+'">View Portfolio</button>':''}${typeof saveBtnHtml==='function'?saveBtnHtml(c.id):''}</div></div></article>`;
}
function cardHtml(w){
  const thumb=esc(safeThumbUrl(w.thumb)||safeThumbUrl(thumbFor(w.link||'')));
  const vimeo=!thumb&&/vimeo\.com\/(?:video\/)?\d+/.test(w.link||'')?esc(w.link):'';
  return `<button class="card" data-work="${esc(w.id)}">
    <div class="thumb${thumb?' has-thumb':''}" ${thumb?`style="background-image:url('${thumb}')`:''}${vimeo?` data-vimeo-thumb="${vimeo}"`:''}><span class="thumb-ph" aria-hidden="true">✦ ${esc(w.category||'Creative Work')}</span></div>
    <div class="info"><div class="tag">${esc(w.category)}</div><h3>${esc(w.title)}</h3>
    <p class="muted">${esc(w.creator_name)}${w.available?' · <span style="color:#C8F539">● Available</span>':''}</p></div></button>`;
}
function hydrateThumbs(root){ // Vimeo thumbnails need oEmbed; placeholder stays if unavailable
 (root||document).querySelectorAll('[data-vimeo-thumb]').forEach(el=>{
  const url=el.dataset.vimeoThumb;el.removeAttribute('data-vimeo-thumb');
  fetch('https://vimeo.com/api/oembed.json?url='+encodeURIComponent(url))
   .then(r=>r.ok?r.json():null).then(d=>{const t=d&&safeThumbUrl(d.thumbnail_url);
     if(t)el.style.backgroundImage="url('"+t+"')";}).catch(()=>{});});
}
function bindDiscoveryCards(root){
  root.querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>openWork(el.dataset.work));
  root.querySelectorAll('[data-creator]').forEach(el=>el.onclick=()=>openProfile(el.dataset.creator));
  root.querySelectorAll('[data-open-portfolio]').forEach(el=>el.onclick=()=>openPortfolioByUsername(el.dataset.openPortfolio));
  if(typeof bindSaveBtns==='function')bindSaveBtns(root);
  hydrateThumbs(root);
}
function renderFeed(){
  const grid=$('grid'),msg=$('feedMsg');if(!grid||!msg)return;
  const list=filteredWorks(),creators=matchedCreators();
  const total=creators.length+list.length,shown=Math.min(state.feedShow,total);
  const err=[state.worksError,creatorsError].filter(Boolean).join(' ');
  if(state.feedLoading&&!state.works.length&&!state.creators.length)msg.textContent='Loading creative work…';
  else if(err&&!total)msg.textContent=err+' This is a loading problem, not an empty result.';
  else if(discoveryActive()||state.cat!=='All Work')
    msg.textContent=total?creators.length+' creator(s) · '+list.length+' work(s)'+(state.query?' for “'+state.query+'”':'')+' — showing '+shown+' of '+total
      :'No creator or work matches these filters. Clear filters or try a name, @username, skill or work title.';
  else msg.textContent=list.length?list.length+' work(s) — showing '+shown+' of '+total:'No work found here yet. Try another category or search.';
  const items=[...creators.map(creatorCardHtml),...list.map(cardHtml)];
  grid.innerHTML=items.slice(0,state.feedShow).join('');
  bindDiscoveryCards(grid);
  const more=$('feedMore');if(more){more.hidden=total<=state.feedShow;
    more.textContent='Show more ('+(total-shown)+' remaining)';}
}
async function openWork(id,origin){
  let w=state.works.find(x=>String(x.id)===String(id));
  try{ // fresh row so title/creator_name/available are never stale
    const {data,error}=await sb.from('public_works').select('*').eq('id',id).maybeSingle();
    if(error)throw error;
    if(!data){inlineNotice('This work is no longer available.');await loadWorks();show('home');return}
    w=data;
    const i=state.works.findIndex(x=>String(x.id)===String(id));
    if(i>=0)state.works[i]=w;else state.works.unshift(w);
    syncCreatorNames();
  }catch(e){if(!w){inlineNotice('Could not load this work: '+errText(e));return}} // fall back to cached copy on network failure
  if(!w)return;
  const embed=embedFor(w.link||''),own=state.user&&state.user.id===w.creator_id;
  $('view-work').innerHTML=`<button class="link" id="wBack">← Back</button>
   <h2>${esc(w.title)}</h2>
   ${embed?`<iframe class="embed" src="${esc(embed)}" allowfullscreen title="Work player"></iframe>`:'<p class="muted">Preview unavailable for this link.</p>'}
   <p class="muted">${esc(w.about||'')}</p>
   <div class="rate"><div><b>${esc(w.creator_name)}</b><span>${esc(w.contribution||w.category)}</span></div>
   ${w.credits?`<div><b>Credits</b><span>${esc(w.credits)}</span></div>`:''}</div>
   <p class="muted">✦ This project belongs to the credited people. Anyone else claiming it must show proof.</p>
   <button class="btn ghost" id="wProfile">View Profile</button>
   ${own?'<button class="btn ghost" id="wEdit">Edit Title</button><button class="btn ghost" id="wDelete">Delete Work</button>'
        :(!state.profile||isClient())?'<button class="btn primary" id="wDiscuss">Discuss Project</button>'
        :'<p class="muted">Project discussions are initiated by client accounts.</p>'}`;
  show('work');bindNav($('view-work'));document.title=w.title+' — We Are Creators';hydrateThumbs($('view-work'));
  $('wBack').onclick=()=>{ // return to where the visitor came from
    if(origin&&origin.username)openPortfolioByUsername(origin.username);
    else if(origin&&origin.profileId)openProfile(origin.profileId);
    else show('home');};
  $('wProfile').onclick=()=>openProfile(w.creator_id);
  if(own){$('wDelete').onclick=ev=>deleteWork(w.id,ev.currentTarget);$('wEdit').onclick=ev=>editWork(w,ev.currentTarget);}
  else if($('wDiscuss'))$('wDiscuss').onclick=()=>{if(isClient())openDiscuss(w.creator_id,w.creator_name);
    else{setPendingDiscuss({id:w.creator_id,name:w.creator_name});state.role='Client';
     document.querySelectorAll('.role').forEach(r=>r.classList.toggle('active',r.dataset.role==='Client'));
     show('signin');$('si-msg').textContent='Sign in with a Client account to discuss a project with '+w.creator_name+'.';}};
}
async function publish(){
  if(publishInFlight)return; // in-flight guard only: a genuine repeat after success is allowed
  if(!requireAuth())return;
  if(!isCreator()){$('pub-msg').textContent='Only creator accounts can publish work.';return}
  const link=safeWorkUrl($('pub-link').value),title=$('pub-title').value.trim(),cat=$('pub-cat').value;
  if(!link){$('pub-msg').textContent='Paste a valid YouTube, Vimeo or Google Drive link.';return}
  if(!title||!cat){$('pub-msg').textContent='Title and category are required.';return}
  publishInFlight=true;$('pubBtn').disabled=true;$('pub-msg').textContent='Publishing…';
  try{
    const {data:rows,error}=await sb.from('works').insert({creator_id:state.user.id,creator_name:state.profile.name,
      available:!!state.profile.available, // preserve the creator's current availability on the new card
      title,category:cat,link,thumb:safeThumbUrl(thumbFor(link)),contribution:$('pub-contrib').value.trim(),
      credits:$('pub-credits').value.trim(),about:$('pub-about').value.trim()}).select('id');
    if(error){$('pub-msg').textContent='Publish failed: '+error.message;return} // no temp item, no false success
    if(!rows||!rows.length){$('pub-msg').textContent='Publish failed: no work row was created. Please try again.';return}
    clearPublishForm(); // cleared form prevents an accidental identical re-submit
    $('pub-msg').textContent='Work published ✦';await loadWorks();show('home');
  }catch(e){$('pub-msg').textContent='Publish failed: '+errText(e);}
  finally{publishInFlight=false;$('pubBtn').disabled=false;}
}
async function deleteWork(id,btn){
  if(!await inlineConfirm(btn,'Delete this work? This cannot be undone.','Delete Work'))return;
  try{
    const {data:rows,error}=await sb.from('works').delete().eq('id',id).eq('creator_id',state.user.id).select('id');
    if(error){inlineNotice('Delete failed: '+error.message);return}
    if(!rows||!rows.length){inlineNotice('Delete failed: this work was not deleted (it may already be gone).');await loadWorks();show('home');return}
    await loadWorks();show('home');
  }catch(e){inlineNotice('Delete failed: '+errText(e));}
}
async function editWork(w,btn){
  const title=await inlinePrompt(btn,'New title',w.title,'Save Title');if(!title||!title.trim())return;
  try{
    const {data:rows,error}=await sb.from('works').update({title:title.trim()}).eq('id',w.id).eq('creator_id',state.user.id).select('id,title');
    if(error){inlineNotice('Edit failed: '+error.message);return}
    if(!rows||!rows.length){inlineNotice('Edit failed: this work was not updated (it may already be gone).');await loadWorks();show('home');return}
    if(rows[0].title!==title.trim()){inlineNotice('Edit saved but verification did not match — please reopen the work.');}
    await loadWorks();openWork(w.id);
  }catch(e){inlineNotice('Edit failed: '+errText(e));}
}

/* ===== Profile (creator_id only) ===== */
async function openProfile(creatorId){
  let p=null,mine=[],worksError='';
  try{ // always fresh: never render a stale cached profile or portfolio
    const {data,error}=await sb.from('public_profiles').select('*').eq('id',creatorId).maybeSingle();
    if(error)throw error;
    p=data;
    // Own profile: public_profiles is Creator-only, so a signed-in Client is absent there.
    // The signed-in profile row is authoritative for own role/city (same record Settings edits).
    if(state.user&&state.user.id===creatorId&&state.profile)p={...state.profile};
    if(p){
      const {data:ws,error:we}=await sb.from('public_works').select('*').eq('creator_id',p.id).order('created_at',{ascending:false});
      if(we)worksError=we.message;else mine=ws||[];
    }
  }catch(e){
    if(state.user&&state.user.id===creatorId&&state.profile){p={...state.profile};worksError=errText(e);}
    else{inlineNotice('Could not load this profile: '+errText(e));return}
  }
  if(!p){inlineNotice('Profile not found');return}
  if(worksError)mine=state.works.filter(w=>w.creator_id===p.id); // cached fallback, flagged below
  else{ // replace this creator's cached works with the fresh set (drops deleted, adds new)
    state.works=state.works.filter(w=>w.creator_id!==p.id).concat(mine)
      .sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
  }
  const ci=state.creators.findIndex(c=>c.id===p.id);
  if(ci>=0&&p.role==='Creator')state.creators[ci]=p;
  else if(ci>=0)state.creators.splice(ci,1); // Clients never appear in the public creator list
  else if(p.role==='Creator')state.creators.unshift(p);
  syncCreatorNames(); // fresh name propagates to every cached card for this creator
  mine=mine.map(w=>({...w,creator_name:p.name}));
  const own=state.user&&state.user.id===p.id,client=p.role==='Client';
  $('view-profile').innerHTML=`<button class="link" data-nav="home">← Back</button>
   <h2>${esc(p.name)}</h2><p class="muted">${esc(p.role)}${(client||p.show_city)&&p.city?' · '+esc(p.city):''}
   ${p.available&&!client?' · <span style="color:#C8F539">● Available now</span>':''}</p>
   ${client?`<div class="rate"><div><b>${esc(p.company||'Client')}</b><span>${p.company?'Company':'Looking for creative talent'}</span></div>${p.city?`<div><b>${esc(p.city)}</b><span>City</span></div>`:''}</div>
     ${p.about?`<p>${esc(p.about)}</p>`:''}
     ${own?'<button class="btn primary" data-nav="enquiries">Project Enquiries</button>':''}`
     :`${p.username?`<p class="muted">@${esc(p.username)}</p>`:''}
       ${p.headline?`<p><b>${esc(p.headline)}</b></p>`:''}
       ${p.about?`<p>${esc(p.about)}</p>`:''}
       <div class="rate">${p.show_rates&&p.rate?`<div><b>${esc(p.rate)}</b><span>Starting rate</span></div>`:''}
       ${p.skills?`<div><b>${esc(p.skills)}</b><span>Skills</span></div>`:''}
       ${p.languages?`<div><b>${esc(p.languages)}</b><span>Languages</span></div>`:''}</div>
       ${p.username?'<button class="btn ghost" id="pShare">Copy Portfolio Link</button><button class="btn ghost" id="pSite">View Portfolio Website</button>':''}
       ${!own&&(!state.profile||isClient())?'<button class="btn primary" id="pDiscuss">Discuss Project</button>':''}${!own&&!client?saveBtnHtml(p.id):''}`}
   ${own&&!client?'<button class="btn ghost" data-nav="builder">Portfolio Builder</button>':''}
   ${own?'<button class="btn ghost" data-nav="settings">Edit Profile / Settings</button>':''}
   ${client?'':`<h3>Portfolio</h3>${worksError?'<p class="muted">Could not refresh this portfolio: '+esc(worksError)+' Showing the last loaded work.</p>':''}<div class="grid">${mine.length?mine.map(cardHtml).join(''):'<p class="muted">No work published yet.</p>'}</div>`}`;
  show('profile');bindNav($('view-profile'));
  $('view-profile').querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>openWork(el.dataset.work,{profileId:p.id}));hydrateThumbs($('view-profile'));
  const d=$('pDiscuss');if(d)d.onclick=()=>{if(isClient())openDiscuss(p.id,p.name);
    else{setPendingDiscuss({id:p.id,name:p.name});state.role='Client';
     document.querySelectorAll('.role').forEach(r=>r.classList.toggle('active',r.dataset.role==='Client'));
     show('signin');$('si-msg').textContent='Sign in with a Client account to discuss a project with '+p.name+'.';}};
  bindSaveBtns($('view-profile'));
  const site=$('pSite');if(site)site.onclick=()=>openPortfolioByUsername(p.username);
  const sh=$('pShare');if(sh)sh.onclick=async()=>{const url=profileShareUrl(p.username);
    try{await navigator.clipboard.writeText(url);sh.textContent='Link Copied ✓';}
    catch{await inlinePrompt(sh,'Copy your portfolio link',url,'Done',true);}};
}
async function openPortfolioByUsername(raw){ // Phase 2B: personal portfolio website, public ?u=username
  const u=normalizeUsername(raw);
  const box=$('view-portfolio');
  const fail=(msg,network)=>{document.body.classList.remove('pf-light');document.body.classList.add('portfolio-mode');
   const url=location.origin+location.pathname;
   setSeo({title:network?'Portfolio unavailable — We Are Creators':'Portfolio not found — We Are Creators',
    desc:'This portfolio is unavailable on We Are Creators.',url,image:url+'logo.png',
    robots:'noindex,nofollow',type:'website',
    jsonld:{'@context':'https://schema.org','@type':'WebSite',name:'We Are Creators Hub',url}});
   box.innerHTML='<div class="pf-hero"><p class="tag">We Are Creators</p><h1>'+(network?'Could not load this portfolio':'Portfolio not found')+'</h1><p class="muted">'+esc(msg)+'</p>'
    +(network?'<button class="btn primary" id="pfRetry">Try Again</button> ':'')
    +'<button class="btn ghost" data-nav="home">Explore Creators</button></div>';
   show('portfolio');document.body.classList.add('portfolio-mode');bindNav(box);
   const rt=$('pfRetry');if(rt)rt.onclick=()=>openPortfolioByUsername(u);return false;};
  if(!u||usernameProblem(u))return fail('This portfolio address is not valid.');
  let p,mine=[],worksError='';
  try{
    const {data,error}=await sb.from('public_profiles').select('*').eq('username',u).maybeSingle();
    if(error)throw error;
    p=data;
    if(p){const {data:ws,error:we}=await sb.from('public_works').select('*').eq('creator_id',p.id).order('created_at',{ascending:false});
      if(we)worksError=we.message;else mine=(ws||[]).map(w=>({...w,creator_name:p.name}));}
  }catch(e){return fail('This looks like a network or database problem, not an empty portfolio: '+errText(e),true);}
  if(!p)return fail('No creator found for @'+u+'.');
  renderPortfolio(p,mine,worksError,pfConfig(p.portfolio_published),false);
  return true;
}
function renderPortfolio(p,mine,worksError,cfg,isPreview){ // 2B/2C page + 2D sections
  if(cfg.appearance)p={...p,...cfg.appearance}; // draft appearance in preview; published appearance when live
  const box=$('view-portfolio');const S=cfg.sections;
  const seoTitle=(cfg.seo&&cfg.seo.title)||(p.name+(p.headline?' — '+p.headline:'')+' | We Are Creators');
  const seoDesc=((cfg.seo&&cfg.seo.desc)||p.about||((p.headline||'Creator')+' — selected works on We Are Creators. Discuss Project directly.')).slice(0,160);
  const seoUrl=p.username?profileShareUrl(p.username):location.origin+location.pathname;
  const seoImg=safeImageUrl(p.cover_url)||safeImageUrl(p.logo_url)||(location.origin+location.pathname+'logo.png');
  if(isPreview)setSeo({title:'Draft preview — '+p.name,desc:seoDesc,url:seoUrl,image:seoImg,
    robots:'noindex,nofollow',type:'profile',jsonld:{'@context':'https://schema.org','@type':'Person',name:p.name,url:seoUrl}});
  else setSeo({title:seoTitle.slice(0,70),desc:seoDesc,url:seoUrl,image:seoImg,
    robots:(isStagingHost()||p.username==='dummycreator')?'noindex,nofollow':'index,follow',
    largeImage:!!safeImageUrl(p.cover_url),type:'profile',
    jsonld:{'@context':'https://schema.org','@type':'Person',name:p.name,url:seoUrl,
     description:seoDesc,image:seoImg,
     ...(p.headline?{jobTitle:p.headline}:{}),
     ...(p.skills?{knowsAbout:p.skills.split(',').map(x=>x.trim()).filter(Boolean)}:{}),
     ...(p.show_city&&p.city?{address:{'@type':'PostalAddress',addressLocality:p.city}}:{})}});
  const own=state.user&&state.user.id===p.id;
  const cats=['All Work',...new Set(mine.map(w=>w.category).filter(Boolean))];
  const ownerBtns=own?'<button class="btn ghost" data-nav="builder">Portfolio Builder</button><button class="btn ghost" data-nav="settings">Edit Profile / Settings</button>':'';
  const saveBtn=!own&&!isPreview?saveBtnHtml(p.id):'';
  const discussBtn=own?ownerBtns
    :!S.discuss.on?''
    :isClient()||!state.profile?'<button class="btn primary pf-discuss-btn">Discuss Project</button>'
    :'<span class="muted">Project discussions are initiated by client accounts.</span>';
  const cover=safeImageUrl(p.cover_url),logo=safeImageUrl(p.logo_url);
  const workSec=S.featured.on?`<div class="pf-sec" id="pf-work"><h2>Selected <em>works</em></h2>
    ${worksError?'<p class="muted">Could not refresh selected works: '+esc(worksError)+'</p>':''}
    <div class="chips" id="pfCats">${cats.map((c,i)=>'<button class="chip'+(i===0?' active':'')+'" data-pfcat="'+esc(c)+'">'+esc(c)+'</button>').join('')}</div>
    <div class="grid" id="pfGrid"></div></div>`:'';
  const aboutText=S.about.text||p.about;
  const aboutSec=S.about.on?`<div class="pf-sec" id="pf-about"><h2>About</h2>
    ${aboutText?'<p class="muted">'+pfLines(aboutText)+'</p>':'<p class="muted">Creator on We Are Creators.</p>'}
    <div class="rate">${!S.skills.on&&p.skills?'<div><b>'+esc(p.skills)+'</b><span>Skills</span></div>':''}
    ${p.languages?'<div><b>'+esc(p.languages)+'</b><span>Languages</span></div>':''}
    ${p.show_rates&&p.rate?'<div><b>'+esc(p.rate)+'</b><span>Starting rate</span></div>':''}
    ${p.category?'<div><b>'+esc(p.category)+'</b><span>Category</span></div>':''}</div></div>`:'';
  const textSec=(key,title)=>S[key].on&&S[key].text?'<div class="pf-sec"><h2>'+title+'</h2><p class="muted">'+pfLines(S[key].text)+'</p></div>':'';
  const collectionsSec=S.collections.on?'<div class="pf-sec"><h2>Collections</h2>'
    +(cats.slice(1).length?cats.slice(1).map(c=>'<h3>'+esc(c)+'</h3><div class="grid">'
      +mine.filter(w=>w.category===c).map(cardHtml).join('')+'</div>').join('')
      :'<p class="muted">No work published yet.</p>')+'</div>':'';
  const skillsSec=S.skills.on?'<div class="pf-sec"><h2>Skills</h2>'
    +(p.skills?'<div class="chips">'+p.skills.split(',').map(x=>x.trim()).filter(Boolean)
      .map(x=>'<span class="chip">'+esc(x)+'</span>').join('')+'</div>':'<p class="muted">Add skills in Settings.</p>')+'</div>':'';
  const resumeUrl=safeImageUrl(S.resume.url);
  const resumeSec=S.resume.on&&resumeUrl?'<div class="pf-sec"><h2>Resume</h2><a class="btn primary" href="'+esc(resumeUrl)+'" target="_blank" rel="noopener noreferrer">Download Resume</a></div>':'';
  const socialLinks=S.social.on?S.social.text.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
    const i=l.indexOf('|');if(i<0)return '';const label=l.slice(0,i).trim(),url=safeImageUrl(l.slice(i+1).trim());
    return label&&url?'<a class="chip" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':'';}).filter(Boolean):[];
  const socialSec=socialLinks.length?'<div class="pf-sec"><h2>Connect</h2><div class="chips">'+socialLinks.join('')+'</div></div>':'';
  const shareText=encodeURIComponent(seoTitle),shareUrlEnc=encodeURIComponent(seoUrl);
  const shareRow=isPreview?'<span class="muted">Sharing is disabled in draft preview — publish to share your website.</span>'
   :'<button class="btn ghost" id="pfShare">Copy Portfolio Link</button> '
   +'<button class="btn ghost" id="pfNativeShare">Share</button> '
   +'<a class="chip" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text='+shareText+'%20'+shareUrlEnc+'">WhatsApp</a> '
   +'<a class="chip" target="_blank" rel="noopener noreferrer" href="https://www.linkedin.com/sharing/share-offsite/?url='+shareUrlEnc+'">LinkedIn</a> '
   +'<a class="chip" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text='+shareText+'&url='+shareUrlEnc+'">X</a>';
  const heroSec=S.hero.on?`<div class="pf-hero"><p class="tag">@${esc(p.username||'')}${p.show_city&&p.city?' · '+esc(p.city):''}${p.available?' · ● Available now':''}</p>
    <h1>${esc(S.hero.title||p.name)}</h1>${(S.hero.sub||p.headline)?'<p class="pf-head">'+esc(S.hero.sub||p.headline)+'</p>':''}
    ${p.about?'<p class="muted">'+esc(p.about)+'</p>':''}
    <p>${discussBtn} ${saveBtn} ${shareRow}</p></div>`
    :'<p>'+discussBtn+' '+saveBtn+' '+shareRow+'</p>';
  box.innerHTML=`<div class="${pfWrapClass(p)}" style="${pfWrapStyle(p)}"><div class="pf-inner">
   ${isPreview?'<div class="pf-preview-bar"><b>Draft preview — only you can see this.</b> <button class="btn ghost" data-nav="builder">Back to Builder</button></div>':''}
   <div class="pf-nav"><b>${logo?'<img class="pf-logo" src="'+esc(logo)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':''}${esc(p.name)}</b><nav>${S.featured.on?'<a class="link" href="#pf-work">Work</a>':''}${S.about.on?'<a class="link" href="#pf-about">About</a>':''}${discussBtn}</nav></div>
   ${cover?'<img class="pf-cover" src="'+esc(cover)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':''}
   ${heroSec}
   ${pfSectionsOf(p)==='about-work'?aboutSec+workSec:workSec+aboutSec}
   ${collectionsSec}${skillsSec}${textSec('services','Services')}${textSec('experience','Experience')}
   ${textSec('credits','Credits')}${textSec('testimonials','Testimonials')}${resumeSec}${socialSec}
   <div class="pf-foot"><span>Powered by We Are Creators ✦</span><button class="link" data-nav="home">Explore the Hub</button></div>
  </div></div>`;
  document.body.classList.toggle('pf-light',pfModeOf(p)==='light');
  document.body.classList.add('portfolio-mode');show('portfolio');document.body.classList.add('portfolio-mode');bindNav(box);
  if(S.featured.on){
    const renderWorks=cat=>{const list=cat==='All Work'?mine:mine.filter(w=>w.category===cat);
      $('pfGrid').innerHTML=list.length?list.map(cardHtml).join(''):'<p class="muted">No work published yet.</p>';
      $('pfGrid').querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>openWork(el.dataset.work,{username:p.username}));hydrateThumbs($('pfGrid'));};
    renderWorks('All Work');
    box.querySelectorAll('[data-pfcat]').forEach(el=>el.onclick=()=>{box.querySelectorAll('[data-pfcat]').forEach(c=>c.classList.toggle('active',c===el));renderWorks(el.dataset.pfcat);});
  }
  box.querySelectorAll('.pf-sec .grid [data-work]').forEach(el=>{if(!el.onclick)el.onclick=()=>openWork(el.dataset.work,{username:p.username});});hydrateThumbs(box);
  box.querySelectorAll('.pf-discuss-btn').forEach(d=>d.onclick=()=>{
    if(isClient()){openDiscuss(p.id,p.name);return;}
    setPendingDiscuss({id:p.id,name:p.name});
    state.role='Client';document.querySelectorAll('.role').forEach(r=>r.classList.toggle('active',r.dataset.role==='Client'));
    show('signin');$('si-msg').textContent='Sign in with a Client account to discuss a project with '+p.name+'.';});
  bindSaveBtns(box);
  const sh=$('pfShare');if(sh)sh.onclick=async()=>{const url=profileShareUrl(p.username);
    try{await navigator.clipboard.writeText(url);sh.textContent='Link Copied ✓';}catch{await inlinePrompt(sh,'Copy portfolio link',url,'Done',true);}};
  const ns=$('pfNativeShare');if(ns)ns.onclick=async()=>{const url=profileShareUrl(p.username);
    if(navigator.share){try{await navigator.share({title:seoTitle,text:seoDesc,url});}catch{}}
    else{try{await navigator.clipboard.writeText(url);ns.textContent='Link Copied ✓';}catch{await inlinePrompt(ns,'Copy portfolio link',url,'Done',true);}}};
}
async function openProfileByUsername(raw){return openPortfolioByUsername(raw);}
function renderCreators(){
  const list=sortDiscovery(state.creators,creatorHaystack);
  $('creatorList').innerHTML=(creatorsError?'<p class="muted">'+esc(creatorsError)+'</p>':'')+(list.length?list.map(creatorCardHtml).join('')
   :'<p class="muted">First creators are joining soon.</p>');
  bindDiscoveryCards($('creatorList'));
}

/* ===== Phase 3A: private saved creators (Client only) =====
   saved_creators is owner-only at RLS level; removed_at gives safe
   remove/restore. Pre-migration the table is absent: every path fails
   soft with a clear message and nothing else breaks. */
async function loadSaved(ctx){
  ctx=ctx||captureAuthContext(true);
  if(!ctx||!isCurrentAuthContext(ctx))return false;
  try{
    const {data,error}=await sb.from('saved_creators').select('creator_id,created_at,removed_at')
      .eq('client_id',ctx.uid).order('created_at',{ascending:false});
    if(error)throw error;
    if(!isCurrentAuthContext(ctx))return false; // stale: another account is active
    state.saved=new Map((data||[]).map(r=>[r.creator_id,r]));state.savedFor=ctx.uid;state.savedError='';
    return true;
  }catch(e){
    if(!isCurrentAuthContext(ctx))return false;
    state.saved=new Map();state.savedFor=ctx.uid;
    state.savedError='Saved creators could not be loaded: '+errText(e);
    return false;
  }
}
const isSaved=id=>{const r=state.saved.get(id);return !!(r&&!r.removed_at);};
function saveBtnHtml(id){
  if(!isClient()||(state.user&&state.user.id===id))return '';
  return '<button class="btn ghost" data-save="'+esc(id)+'">'+(isSaved(id)?'★ Saved':'☆ Save Creator')+'</button>';
}
function bindSaveBtns(root,after){
  (root||document).querySelectorAll('[data-save]').forEach(el=>el.onclick=async()=>{
    const id=el.dataset.save;el.disabled=true;
    const ok=await toggleSaved(id,el);
    if(!document.contains(el))return; // DOM was cleared by logout/switch mid-flight
    if(ok&&after)after();else if(ok){el.textContent=isSaved(id)?'★ Saved':'☆ Save Creator';el.disabled=false;}
    else el.disabled=false;
  });
}
async function toggleSaved(creatorId,anchor){
  const ctx=captureAuthContext(true);
  if(!ctx){inlineNotice('Only Client accounts can save creators to a private shortlist.');return false;}
  if(ctx.uid===creatorId)return false;
  const opKey=ctx.uid+':'+creatorId;
  if(savedOpsInFlight.has(opKey))return false; // concurrent duplicate operation
  savedOpsInFlight.add(opKey);
  try{
    if(isSaved(creatorId)){
      const {data:rows,error}=await sb.from('saved_creators')
        .update({removed_at:new Date().toISOString()})
        .eq('client_id',ctx.uid).eq('creator_id',creatorId).select('creator_id,removed_at');
      if(error)throw error;
      if(!isCurrentAuthContext(ctx))return false; // stale response: do not touch new account
      if(!rows||!rows.length)throw new Error('This saved creator was not updated. Please refresh.');
      state.saved.set(creatorId,{...(state.saved.get(creatorId)||{creator_id:creatorId}),removed_at:rows[0].removed_at});
    }else{ // insert, or restore a previously removed row (deduplicated by PK)
      const {data:rows,error}=await sb.from('saved_creators')
        .upsert({client_id:ctx.uid,creator_id:creatorId,removed_at:null},
          {onConflict:'client_id,creator_id'})
        .select('creator_id,created_at,removed_at');
      if(error)throw error;
      if(!isCurrentAuthContext(ctx))return false;
      if(!rows||!rows.length)throw new Error('This creator was not saved. Please try again.');
      state.saved.set(creatorId,rows[0]);
    }
    state.savedFor=ctx.uid;state.savedError='';return true;
  }catch(e){
    if(!isCurrentAuthContext(ctx))return false; // no stale error alerts either
    inlineNotice('Saved creators: '+errText(e));return false;
  }finally{savedOpsInFlight.delete(opKey);}
}
function enquiryNextAction(e,hasIssuedQuote,hasAgreement,wsStatus){
  if(wsStatus==='completed')return 'View the completed project record';
  if(wsStatus==='cancelled')return 'View the cancelled project record';
  if(wsStatus==='cancellation_requested')return 'Cancellation awaiting mutual acknowledgment in the workspace';
  if(wsStatus==='delivered')return 'Confirm project completion in the workspace';
  if(hasAgreement)return 'Open the project workspace — milestones, delivery and review';
  if(hasIssuedQuote)return 'Review and accept the quotation in Project Enquiries';
  if(e.quotation)return 'Review the quotation in Project Enquiries';
  if(e.reply)return 'Read the creator reply in Project Enquiries';
  return 'Awaiting creator reply';
}
async function fetchDashboardData(ctx){
  const [enq]=await Promise.all([
    sb.from('enquiries').select('*').eq('client_id',ctx.uid)
      .order('created_at',{ascending:false}),
    loadSaved(ctx),loadCreators()]);
  if(!isCurrentAuthContext(ctx))return null; // stale: discard previous-account data
  if(enq.error)throw enq.error;
  const enquiries=(enq.data||[]).slice().sort((a,b)=>
    String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||'')));
  return enquiries;
}
function savedCreatorRows(){
  if(!isClient()||state.savedFor!==state.user.id)return {active:[],removed:[]};
  const byId=new Map(state.creators.map(c=>[c.id,c]));
  const active=[],removed=[];
  for(const r of state.saved.values()){
    const c=byId.get(r.creator_id);
    (r.removed_at?removed:active).push({row:r,creator:c||null});
  }
  return {active,removed};
}
function savedListHtml(){
  if(state.savedError)return '<p class="muted">'+esc(state.savedError)+'</p>'
    +'<button class="btn ghost" data-retry-saved>Try Again</button>';
  const {active,removed}=savedCreatorRows();
  const item=({creator:c,row:r})=>c
    ?'<div class="msg"><b>'+esc(c.name)+'</b>'+(c.username?' <span class="muted">@'+esc(c.username)+'</span>':'')
     +'<p class="muted">'+esc([c.headline,c.skills,c.show_city?c.city:'',c.available?'● Available now':''].filter(Boolean).join(' · '))+'</p>'
     +(r.removed_at
       ?'<button class="btn ghost" data-save="'+esc(c.id)+'">Restore</button>'
       :'<button class="btn ghost" data-open-creator="'+esc(c.id)+'">View Profile</button> '
        +(c.username?'<button class="btn ghost" data-open-portfolio="'+esc(c.username)+'">View Portfolio Website</button> ':'')
        +'<button class="btn primary" data-discuss-creator="'+esc(c.id)+'" data-discuss-name="'+esc(c.name)+'">Discuss Project</button> '
        +'<button class="btn ghost" data-save="'+esc(c.id)+'">Remove</button>')
     +'</div>'
    :'<div class="msg"><p class="muted">A saved creator is no longer publicly listed.</p>'
     +(r.removed_at?'':'<button class="btn ghost" data-save="'+esc(r.creator_id)+'">Remove</button>')+'</div>';
  return (active.length?active.map(item).join('')
      :'<p class="muted">No saved creators yet. Open a creator profile and choose Save Creator — your shortlist stays private.</p>')
    +(removed.length?'<h3>Recently removed</h3>'+removed.map(item).join(''):'');
}
function bindSavedList(box,after){
  bindSaveBtns(box,after);
  box.querySelectorAll('[data-open-creator]').forEach(el=>el.onclick=()=>openProfile(el.dataset.openCreator));
  box.querySelectorAll('[data-open-portfolio]').forEach(el=>el.onclick=()=>openPortfolioByUsername(el.dataset.openPortfolio));
  box.querySelectorAll('[data-discuss-creator]').forEach(el=>el.onclick=()=>openDiscuss(el.dataset.discussCreator,el.dataset.discussName));
  box.querySelectorAll('[data-retry-saved]').forEach(el=>el.onclick=after);
}
async function loadSavedView(){
  const ctx=captureAuthContext(true);
  const box=$('savedBox');if(!box||!ctx)return;
  box.innerHTML='<p class="muted">Loading your saved creators…</p>';
  await Promise.all([loadSaved(ctx),loadCreators()]);
  if(!isCurrentAuthContext(ctx))return; // never render previous account's shortlist
  if($('view-saved').hidden)return;
  box.innerHTML=savedListHtml();bindSavedList(box,loadSavedView);
}
async function loadDashboard(){
  const ctx=captureAuthContext(true);
  const box=$('dashboardBox');if(!box||!ctx)return;
  box.innerHTML='<p class="muted">Loading your workspace…</p>';
  let enquiries;
  try{enquiries=await fetchDashboardData(ctx);}
  catch(e){
    if(!isCurrentAuthContext(ctx))return;
    if($('view-dashboard').hidden)return;
    box.innerHTML='<p class="muted">Your dashboard could not be loaded: '+esc(errText(e))
      +' This is a loading problem, not an empty dashboard.</p>'
      +'<button class="btn ghost" id="dashRetry">Try Again</button>';
    $('dashRetry').onclick=loadDashboard;return;
  }
  if(!enquiries||!isCurrentAuthContext(ctx))return; // stale response discarded
  const counts=await fetchUnreadCounts(ctx);
  if(!isCurrentAuthContext(ctx))return;
  if(counts)unreadCounts=counts;
  if($('view-dashboard').hidden)return;
  let issuedQuoteFor=new Set();
  try{const qr=await sb.from('quotations').select('enquiry_id').eq('status','issued');
    if(!isCurrentAuthContext(ctx))return;
    if(!qr.error)issuedQuoteFor=new Set((qr.data||[]).map(x=>x.enquiry_id));}catch{}
  const agreedIds=await fetchAgreedEnquiryIds(ctx);
  if(!isCurrentAuthContext(ctx))return;
  if(agreedIds)agreedEnquiryIds=agreedIds;
  const awaiting=enquiries.filter(e=>!agreedEnquiryIds.has(e.id)&&!e.reply&&!e.quotation).length;
  const quoted=enquiries.filter(e=>!agreedEnquiryIds.has(e.id)&&(issuedQuoteFor.has(e.id)||e.quotation)).length;
  const openDiscussions=enquiries.filter(e=>displayStatus(e)==='discussing').length;
  const wsStatusOf=e=>projectStatusByEnquiry.get(e.id)||'';
  const activeProjects=enquiries.filter(e=>agreedEnquiryIds.has(e.id)
    &&!['completed','cancelled'].includes(wsStatusOf(e))).length;
  const completedProjects=enquiries.filter(e=>wsStatusOf(e)==='completed').length;
  const agreedProjects=enquiries.filter(e=>agreedEnquiryIds.has(e.id)).length;
  const {active}=savedCreatorRows();
  const metric=(n,label)=>'<div><b>'+n+'</b><span>'+label+'</span></div>';
  box.innerHTML='<p class="muted">Welcome, '+esc(ctx.company||ctx.name)
    +'. Your projects, shortlist and next actions in one place.</p>'
    +'<div class="rate">'
    +metric(openDiscussions,'Open discussions')
    +metric(awaiting,'Awaiting creator reply')
    +metric(quoted,'Quotations received')
    +metric(state.savedError?'—':active.length,'Saved creators')
    +metric(activeProjects,'Active projects')+metric(completedProjects,'Completed projects')
    +'</div>'
    +'<p><button class="btn primary" data-nav="creators">Discover Creators</button> '
    +'<button class="btn ghost" data-nav="saved">Saved Creators</button> '
    +'<button class="btn ghost" data-nav="enquiries">Project Enquiries</button> '
    +'<button class="btn ghost" data-nav="settings">Settings</button></p>'
    +'<h3>Project discussions</h3>'
    +(enquiries.length?enquiries.map(e=>'<div class="msg"><b>'+esc(e.need)+'</b> '
       +'<span class="badge" data-unread-for="'+esc(e.id)+'" '+(unreadCounts.get(e.id)?'':'hidden')+'>'+(unreadCounts.get(e.id)||0)+' unread</span> '
       +'<span class="muted">with '+esc(e.creator_name)+' · '+esc(e.budget)+' · '+esc(e.timeline)+' · '+esc(displayStatus(e))+'</span>'
       +'<p class="muted">Next action: '+esc(enquiryNextAction(e,issuedQuoteFor.has(e.id),agreedEnquiryIds.has(e.id),projectStatusByEnquiry.get(e.id)))+'</p>'
       +(e.quotation?'<p>Quotation: '+esc(e.quotation)+'</p>':e.reply?'<p>Reply: '+esc(e.reply)+'</p>':'')
       +'</div>').join('')
      :'<p class="muted">No project discussions yet. Discover a creator and choose Discuss Project to start one.</p>')
    +'<h3>Active &amp; completed projects</h3>'
    +(agreedProjects
      ?'<p class="muted">'+activeProjects+' active · '+completedProjects+' completed project'
       +(agreedProjects===1?'':'s')
       +' in the project workspace. No payment has been taken in Phase 3.</p>'
       +enquiries.filter(e=>agreedEnquiryIds.has(e.id)).map(e=>{
         const st=projectStatusByEnquiry.get(e.id)||'agreed';
         const terminal=st==='completed'||st==='cancelled';
         return '<div class="msg"><b>'+esc(e.need)+'</b> <span class="muted">with '
         +esc(e.creator_name)+' · '+esc(st.replace(/_/g,' '))+'</span><p><button class="btn primary" data-open-workspace="'
         +esc(e.id)+'">'+(terminal?'View Record':'Open Workspace')+'</button></p></div>';}).join('')
      :'<p class="muted">No projects yet. Accept a creator quotation in Project Enquiries to create your agreement and open the project workspace. No payment is taken in Phase 3.</p>')
    +'<h3>Saved creators</h3>'+savedListHtml();
  bindNav(box);bindSavedList(box,loadDashboard);
  box.querySelectorAll('[data-open-workspace]').forEach(el=>el.onclick=()=>{
    const e=enquiries.find(x=>x.id===el.dataset.openWorkspace);
    if(!e||!isCurrentAuthContext(ctx))return;
    show('enquiries');
    setTimeout(()=>{if(isCurrentAuthContext(ctx))openThread(e);},50);
  });
}

/* ===== Enquiries (participant IDs) ===== */
function openDiscuss(creatorId,creatorName){
  if(!requireAuth())return;
  if(!isClient()){inlineNotice('Only client accounts can start a project discussion. Creator-to-creator enquiries are not allowed.');return}
  if(state.user.id===creatorId){inlineNotice('You cannot discuss a project with yourself.');return}
  const draftKey='wach_brief_'+state.user.id+'_'+creatorId;
  let draft={};try{draft=JSON.parse(sessionStorage.getItem(draftKey)||'{}')}catch{}
  $('view-discuss').innerHTML=`<button class="link" data-nav="home">← Back</button>
   <h2>Discuss Project with ${esc(creatorName)}</h2>
   <p class="muted">A clear brief helps the creator reply with the right quotation. Only you and this creator can see this discussion.</p>
   <label>Project title *<input id="dq-need" maxlength="120" value="${esc(draft.need||'')}"></label>
   <label>Project type<input id="dq-type" maxlength="80" placeholder="e.g. Brand film, Wedding film, Logo design" value="${esc(draft.type||'')}"></label>
   <label>Objective<textarea id="dq-objective" maxlength="1000">${esc(draft.objective||'')}</textarea></label>
   <label>Deliverables<textarea id="dq-deliverables" maxlength="1000" placeholder="One per line">${esc(draft.deliverables||'')}</textarea></label>
   <label>Budget<select id="dq-budget"><option>₹2,000–5,000</option><option selected>₹5,000–15,000</option><option>₹15,000–50,000</option><option>₹50,000+</option></select></label>
   <label>Timeline<select id="dq-time"><option>1 week</option><option selected>1–2 weeks</option><option>1 month</option></select></label>
   <label>Deadline (optional)<input id="dq-deadline" type="date" value="${esc(draft.deadline||'')}"></label>
   <label>Reference link (optional, https)<input id="dq-ref" maxlength="500" placeholder="https://…" value="${esc(draft.ref||'')}"></label>
   <label>Message<textarea id="dq-msg" maxlength="4000">${esc(draft.message||'')}</textarea></label>
   <button class="btn primary" id="dqBtn">Send Enquiry ✦</button>
   <button class="btn ghost" id="dqDraftBtn" type="button">Save Draft Brief</button>
   <p id="dq-status" role="status"></p>`;
  if(draft.budget)$('dq-budget').value=draft.budget;
  if(draft.timeline)$('dq-time').value=draft.timeline;
  show('discuss');bindNav($('view-discuss'));
  const readBrief=()=>({need:$('dq-need').value.trim(),type:$('dq-type').value.trim(),
    objective:$('dq-objective').value.trim(),deliverables:$('dq-deliverables').value.trim(),
    budget:$('dq-budget').value,timeline:$('dq-time').value,deadline:$('dq-deadline').value,
    ref:$('dq-ref').value.trim(),message:$('dq-msg').value.trim()});
  $('dqDraftBtn').onclick=()=>{try{sessionStorage.setItem(draftKey,JSON.stringify(readBrief()));
    $('dq-status').textContent='Draft brief saved on this device ✓';}catch{$('dq-status').textContent='Draft could not be saved on this device.'}};
  $('dqBtn').onclick=async()=>{
    if(!isClient()){$('dq-status').textContent='Only client accounts can send enquiries.';return}
    const ctx=captureAuthContext(true);if(!ctx)return;
    const opKey=ctx.uid+':'+creatorId;
    if(enquiryOpsInFlight.has(opKey))return;
    const b=readBrief();
    if(!b.need){$('dq-status').textContent='Tell us your project title.';return}
    if(b.ref&&!/^https:\/\/[^\s]+$/i.test(b.ref)){$('dq-status').textContent='Reference link must start with https://';return}
    const key=JSON.stringify([ctx.uid,creatorId,b.need,b.type,b.objective,b.deliverables,b.budget,b.timeline,b.deadline,b.ref,b.message]);
    const lastSentAt=sentEnquiryKeys.get(key);
    if(lastSentAt!==undefined&&Date.now()-lastSentAt<ENQUIRY_DUPLICATE_WINDOW_MS){$('dq-status').textContent='You just sent this exact enquiry. Please wait a few seconds before sending it again.';return}
    enquiryOpsInFlight.add(opKey);$('dqBtn').disabled=true;$('dq-status').textContent='Sending…';
    try{
      const base={client_id:ctx.uid,creator_id:creatorId,client_name:ctx.name,
        creator_name:creatorName,need:b.need,budget:b.budget,timeline:b.timeline,message:b.message};
      const extended={project_type:b.type||null,objective:b.objective||null,
        deliverables:b.deliverables||null,deadline:b.deadline||null,reference_url:b.ref||null};
      const hasExtended=Object.values(extended).some(v=>v!==null);
      let r=await sb.from('enquiries').insert({...base,...extended}).select('id');
      if(r.error&&/project_type|objective|deliverables|deadline|reference_url|column|schema cache/i.test(r.error.message||'')){
        // Brief integrity: NEVER silently discard extended brief fields.
        // Only a core-only brief may fall back on a pre-3C database; with
        // extended fields the send fails openly and the draft is kept.
        if(hasExtended){
          if(!isCurrentAuthContext(ctx))return;
          $('dqBtn').disabled=false;
          $('dq-status').textContent='Enquiry not sent: the extended brief (type/objective/deliverables/deadline/reference) cannot be stored yet, so nothing was sent rather than lose those details. Your brief is kept — save the draft and try again later.';
          return;
        }
        r=await sb.from('enquiries').insert(base).select('id');
      }
      if(!isCurrentAuthContext(ctx))return;
      if(r.error){$('dqBtn').disabled=false;$('dq-status').textContent='Enquiry failed: '+r.error.message;return}
      if(!r.data||!r.data.length){$('dqBtn').disabled=false;$('dq-status').textContent='Enquiry failed: no enquiry row was created. Please try again.';return}
      sentEnquiryKeys.set(key,Date.now());
      try{sessionStorage.removeItem(draftKey)}catch{}
      $('view-discuss').innerHTML='<h2>Enquiry <em>sent.</em></h2><p class="muted">The creator will review and reply in Project Enquiries.</p>'
        +'<button class="btn primary" data-nav="enquiries">Open Project Enquiries</button>';
      bindNav($('view-discuss'));
    }catch(e){const btn=$('dqBtn'),st=$('dq-status');if(btn)btn.disabled=false;if(st)st.textContent='Enquiry failed: '+errText(e);}
    finally{enquiryOpsInFlight.delete(opKey);}
  };
}
/* ===== Phase 3C: private project discussion thread =====
   Participant-only at DB level (project_messages RLS). Attachments go to the
   private project-attachments bucket; downloads use short-lived signed URLs.
   Pre-migration the thread shows a setup message and legacy reply/quotation
   keeps working — nothing else breaks. */
const ATTACH_MAX_BYTES=10*1024*1024;
const ATTACH_EXTS=['pdf','png','jpg','jpeg','webp','gif','mp4','mov','mp3','wav','txt','md','doc','docx','xls','xlsx','ppt','pptx','zip'];
const ATTACH_MIME=/^(image\/(png|jpeg|webp|gif)|video\/(mp4|quicktime)|audio\/(mpeg|wav|x-wav)|application\/(pdf|zip|msword|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|vnd\.ms-(excel|powerpoint))|text\/(plain|markdown))$/;
const ATTACH_MIME_BY_EXT={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',
 webp:'image/webp',gif:'image/gif',mp4:'video/mp4',mov:'video/quicktime',mp3:'audio/mpeg',
 wav:'audio/wav',txt:'text/plain',md:'text/markdown',doc:'application/msword',
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 xls:'application/vnd.ms-excel',
 xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 ppt:'application/vnd.ms-powerpoint',
 pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 zip:'application/zip'};
const attachmentMime=file=>file?(ATTACH_MIME_BY_EXT[String(file.name||'').split('.').pop().toLowerCase()]||file.type||null):null;
function attachmentProblem(file){
  if(!file)return '';
  const ext=String(file.name||'').split('.').pop().toLowerCase();
  if(!ATTACH_EXTS.includes(ext))return 'That file type is not allowed. Use PDF, image, video, audio, document or ZIP.';
  if(file.size>ATTACH_MAX_BYTES)return 'Attachment is too large (max 10 MB).';
  if(file.type&&!ATTACH_MIME.test(file.type))return 'That file type is not allowed.';
  return '';
}
async function fetchUnreadCounts(ctx){ // exact counts; null = messaging not set up yet
  try{
    const r=await sb.rpc('my_unread_counts');
    if(!r.error&&Array.isArray(r.data)){
      const m=new Map();r.data.forEach(x=>m.set(x.enquiry_id,Number(x.unread)||0));return m;}
  }catch{}
  const m=new Map();let from=0; // fallback: page unread rows (never a silent 1000 cap)
  for(let page=0;page<20;page++){
    const r=await sb.from('project_messages').select('enquiry_id')
      .is('read_at',null).neq('sender_id',ctx.uid).range(from,from+999);
    if(r.error)return null;
    (r.data||[]).forEach(x=>m.set(x.enquiry_id,(m.get(x.enquiry_id)||0)+1));
    if(!r.data||r.data.length<1000)break;
    from+=1000;
  }
  return m;
}
function syncUnreadBadge(enquiryId){ // badge in the enquiry list follows unreadCounts
  const n=unreadCounts.get(enquiryId)||0;
  document.querySelectorAll('[data-unread-for="'+enquiryId+'"]').forEach(el=>{
    el.textContent=n+' unread';el.hidden=!n;});
}
const fmtTime=x=>{try{return new Date(x).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}catch{return ''}};
const threadStatus=e=>e.discussion_status||'discussing';
// Agreement acceptance does not change enquiries.discussion_status (it stays
// 'discussing'), so the UI must derive 'agreed' from the agreements table —
// otherwise an agreed project still reads 'discussing' in list/header/dashboard.
function displayStatus(e){
  const st=projectStatusByEnquiry.get(e.id);
  if(st==='completed'||st==='cancelled')return st;
  if(st==='cancellation_requested')return 'cancellation requested';
  if(threadStatus(e)==='completed'||threadStatus(e)==='cancelled')return threadStatus(e);
  return agreedEnquiryIds.has(e.id)?'agreed':threadStatus(e);
}
async function fetchAgreedEnquiryIds(ctx){
  try{
    const r=await sb.from('agreements').select('enquiry_id');
    if(!isCurrentAuthContext(ctx))return null;
    if(r.error)return null; // pre-migration: keep prior state, never fake 'agreed'
    try{const wr=await sb.from('project_workspaces').select('enquiry_id,status');
      if(isCurrentAuthContext(ctx)&&!wr.error)
        projectStatusByEnquiry=new Map((wr.data||[]).map(x=>[x.enquiry_id,x.status]));
    }catch{}
    return new Set((r.data||[]).map(x=>x.enquiry_id));
  }catch{return null;}
}
function syncEnquiryStatusLabel(enquiryId){
  const fresh=(threadEnquiry&&threadEnquiry.id===enquiryId)?threadEnquiry:null;
  document.querySelectorAll('[data-status-for="'+enquiryId+'"]').forEach(el=>{
    const st=projectStatusByEnquiry.get(enquiryId);
    el.textContent=fresh?displayStatus(fresh)
      :(st==='completed'||st==='cancelled')?st
      :st==='cancellation_requested'?'cancellation requested'
      :agreedEnquiryIds.has(enquiryId)?'agreed'
      :st?st.replace(/_/g,' '):el.textContent;});
}
async function fetchFreshEnquiry(ctx,id){ // never reopen a stale enquiry object
  const r=await sb.from('enquiries').select('*').eq('id',id).maybeSingle();
  if(!isCurrentAuthContext(ctx)||openThreadId!==id)return null;
  if(r.error)throw r.error;
  return r.data||null;
}
function syncProjectSurfaces(ctx,enquiryId){ // list + dashboard follow server state
  syncEnquiryStatusLabel(enquiryId);
  const dash=$('view-dashboard');
  if(dash&&!dash.hidden&&isClient())loadDashboard(); // counts/next actions refetched
}
async function refreshOpenThread(ctx,e,opts){ // full server refresh, no page reload
  const gen=++threadRefreshGen;
  const fresh=await fetchFreshEnquiry(ctx,e.id);
  if(!fresh||gen!==threadRefreshGen||!isCurrentAuthContext(ctx)||openThreadId!==e.id)return false;
  const agreedIds=await fetchAgreedEnquiryIds(ctx); // agreements + workspace statuses
  if(gen!==threadRefreshGen||!isCurrentAuthContext(ctx)||openThreadId!==e.id)return false;
  if(agreedIds)agreedEnquiryIds=agreedIds;
  const counts=await fetchUnreadCounts(ctx);
  if(gen!==threadRefreshGen||!isCurrentAuthContext(ctx)||openThreadId!==e.id)return false;
  if(counts){unreadCounts=counts;syncUnreadBadge(e.id);}
  await openThread(fresh,Object.assign({},opts,{_fresh:true}));
  if(gen===threadRefreshGen&&isCurrentAuthContext(ctx)&&openThreadId===e.id)
    syncProjectSurfaces(ctx,e.id);
  return true;
}
async function loadEnquiries(){
  const box=$('enquiryList');
  const ctx=captureAuthContext(false);
  if(!ctx){box.innerHTML='<p class="muted">Sign in to see your enquiries.</p>';return}
  let data;
  try{
    const r=await sb.from('enquiries').select('*').order('created_at',{ascending:false});
    if(!isCurrentAuthContext(ctx))return;
    if(r.error)throw r.error;
    data=r.data||[];
    const counts=await fetchUnreadCounts(ctx);
    if(!isCurrentAuthContext(ctx))return;
    if(counts)unreadCounts=counts; // pre-migration: keep prior badges, thread shows setup note
    const agreedIds=await fetchAgreedEnquiryIds(ctx);
    if(!isCurrentAuthContext(ctx))return;
    if(agreedIds)agreedEnquiryIds=agreedIds;
  }catch(e){if(isCurrentAuthContext(ctx))box.innerHTML='<p class="muted">Could not load enquiries: '+esc(errText(e))+'</p>';return}
  box.innerHTML=data.length
    ?'<div class="chat-layout"><div class="chat-list" role="listbox" aria-label="Project conversations">'
     +data.map(e=>`<div class="chat-item${e.id===openThreadId?' active':''}" data-conv="${esc(e.id)}">
      <b>${esc(ctx.uid===e.client_id?e.creator_name:e.client_name)}</b>
      <span class="badge" data-unread-for="${esc(e.id)}" ${unreadCounts.get(e.id)?'':'hidden'}>${unreadCounts.get(e.id)||0} unread</span>
      <p>${esc(e.need)}${e.project_type?' · '+esc(e.project_type):''}</p>
      <p class="muted">${esc(e.budget)} · ${esc(e.timeline)} · <span data-status-for="${esc(e.id)}">${esc(displayStatus(e))}</span></p>
      <button class="btn primary" data-thread="${esc(e.id)}">Open Discussion</button>
      ${e.creator_id===ctx.uid?`<button class="btn ghost" data-reply="${esc(e.id)}">Reply / Quotation</button>`:''}</div>`).join('')
     +'</div><div id="threadBox" class="chat-pane"><p class="muted chat-empty">Select a conversation to open the private project chat.</p></div></div>'
    :'<p class="muted">No enquiries yet.</p><div id="threadBox"></div>';
  box.querySelectorAll('[data-thread]').forEach(el=>el.onclick=()=>{
    const e=data.find(x=>x.id===el.dataset.thread);if(e)openThread(e);});
  // Reply / Quotation opens the in-platform chat (composer + quotation
  // panel) — never a native browser prompt.
  box.querySelectorAll('[data-reply]').forEach(el=>el.onclick=()=>{
    const e=data.find(x=>x.id===el.dataset.reply);
    if(e)openThread(e,{focusComposer:true,showQuotation:true});});
  if(openThreadId){const e=data.find(x=>x.id===openThreadId);if(e)openThread(e);}
}
function fmtSize(n){n=Number(n)||0;if(!n)return '';return n<1024?n+' B':n<1048576?Math.round(n/102.4)/10+' KB':Math.round(n/104857.6)/10+' MB';}
function bubbleHtml(m,e,ctx){
  const mine=m.sender_id===ctx.uid;
  return '<div class="bubble'+(mine?' mine':'')+'">'
    +'<p class="bubble-meta">'+esc(mine?'You':(m.sender_id===e.client_id?e.client_name:e.creator_name))
    +' · '+esc(fmtTime(m.created_at))+(mine?' · '+(m.read_at?'Read \u2713\u2713':'Sent \u2713'):'')+'</p>'
    +(m.body?'<p class="bubble-body">'+esc(m.body).replace(/\n/g,'<br>')+'</p>':'')
    +(m.attachment_path?'<div class="attach-card"><span class="attach-icon" aria-hidden="true">\uD83D\uDCCE</span>'
      +'<span class="attach-info"><b>'+esc(m.attachment_name||'Attachment')+'</b>'
      +'<small>'+esc([m.attachment_type||'',fmtSize(m.attachment_size)].filter(Boolean).join(' · ')||'Private file')+'</small></span>'
      +'<button class="btn ghost attach-dl" data-attach="'+esc(m.attachment_path)+'">Download</button></div>':'')
    +'</div>';
}
const threadDraftKey=(uid,id)=>'wach_thread_draft:'+uid+':'+id;
function saveThreadDraft(ctx,e){const el=$('tm-body');if(!el)return;
  try{el.value?sessionStorage.setItem(threadDraftKey(ctx.uid,e.id),el.value)
    :sessionStorage.removeItem(threadDraftKey(ctx.uid,e.id));}catch{}}
function readThreadDraft(ctx,e){try{return sessionStorage.getItem(threadDraftKey(ctx.uid,e.id))||''}catch{return ''}}
function clearThreadDraft(ctx,e){try{sessionStorage.removeItem(threadDraftKey(ctx.uid,e.id))}catch{}}
function scrollThreadBottom(){const w=$('tmMsgs');if(w)w.scrollTop=w.scrollHeight;}
async function fetchMessagePage(ctx,e,offset){ // latest-first paging: page 0 = newest
  const r=await sb.from('project_messages').select('*')
    .eq('enquiry_id',e.id)
    .order('created_at',{ascending:false}).order('id',{ascending:false})
    .range(offset,offset+THREAD_PAGE); // one extra row probes "has older"
  if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return null; // stale: discard
  if(r.error){
    if(/project_messages|relation|schema cache/i.test(r.error.message||''))
      return {setupNeeded:true,rows:[],hasOlder:false};
    throw r.error;
  }
  const rows=r.data||[];
  return {setupNeeded:false,hasOlder:rows.length>THREAD_PAGE,
    rows:rows.slice(0,THREAD_PAGE).reverse()}; // display oldest -> newest
}
async function markLoadedRead(ctx,e,msgs){
  // Only messages actually loaded AND displayed are marked read — never
  // unloaded history. Badge moves only by rows the DB confirms updated.
  const ids=msgs.filter(m=>m.sender_id!==ctx.uid&&!m.read_at).map(m=>m.id);
  if(!ids.length)return;
  let rows=null,error=null;
  try{
    const r=await sb.from('project_messages')
      .update({read_at:new Date().toISOString()})
      .eq('enquiry_id',e.id).neq('sender_id',ctx.uid).is('read_at',null)
      .in('id',ids).select('id,read_at');
    rows=r.data;error=r.error;
  }catch(err){error=err;}
  if(!isCurrentAuthContext(ctx))return; // badge/DOM now belong to another account
  const confirmed=(!error&&rows)?rows:[];
  if(confirmed.length){
    const done=new Set(confirmed.map(x=>x.id));
    threadMessages.forEach(m=>{if(done.has(m.id))m.read_at=confirmed.find(x=>x.id===m.id).read_at;});
    unreadCounts.set(e.id,Math.max(0,(unreadCounts.get(e.id)||0)-confirmed.length));
    syncUnreadBadge(e.id);
  }
  if(error||confirmed.length<ids.length){
    const note=$('tm-read-note');
    if(note&&openThreadId===e.id)
      note.textContent='Unread status could not be fully updated — the unread badge may stay until you reopen this discussion.';
  }
}
function queueOrphanUpload(uid,path){ // cleanup deferred until that account returns
  try{
    const q=JSON.parse(localStorage.getItem('wach_orphan_uploads')||'[]');
    if(!q.some(x=>x.uid===uid&&x.path===path))q.push({uid,path});
    localStorage.setItem('wach_orphan_uploads',JSON.stringify(q.slice(-20)));
  }catch{}
}
async function removeOrphanUpload(ctx,path){
  // Never delete an attachment a stored message references.
  const ref=await sb.from('project_messages').select('id').eq('attachment_path',path).limit(1);
  if(ref.error)return false;
  if(ref.data&&ref.data.length)return true; // referenced: not an orphan
  if(!isCurrentAuthContext(ctx))return false;
  const rm=await sb.storage.from('project-attachments').remove([path]);
  return !rm.error;
}
let orphanCleanupRunning=false;const orphanCleanupTried=new Set();
async function cleanupQueuedOrphans(ctx){
  if(orphanCleanupRunning||!ctx||orphanCleanupTried.has(ctx.uid))return;
  orphanCleanupTried.add(ctx.uid);
  let q=[];try{q=JSON.parse(localStorage.getItem('wach_orphan_uploads')||'[]')}catch{}
  const mine=q.filter(x=>x.uid===ctx.uid);
  if(!mine.length)return;
  orphanCleanupRunning=true;
  try{
    const keep=[];
    for(const item of q){
      if(item.uid!==ctx.uid){keep.push(item);continue;}
      if(!isCurrentAuthContext(ctx)){keep.push(item);continue;}
      let done=false;
      try{done=await removeOrphanUpload(ctx,item.path);}catch{done=false;}
      if(!done)keep.push(item);
    }
    try{localStorage.setItem('wach_orphan_uploads',JSON.stringify(keep))}catch{}
  }finally{orphanCleanupRunning=false;}
}
function bindAttachButtons(root,ctx,e){
  root.querySelectorAll('[data-attach]').forEach(el=>el.onclick=async()=>{
    const clickCtx=captureAuthContext(false);
    const path=el.dataset.attach;
    // Validate account/session AND that the path belongs to this thread,
    // before requesting and again before opening the signed URL.
    if(!clickCtx||clickCtx.uid!==ctx.uid||!isCurrentAuthContext(clickCtx)
       ||openThreadId!==e.id||!path.startsWith(e.id+'/')){
      inlineNotice('Account changed — attachment not opened.');return;}
    el.disabled=true;
    try{
      const {data,error}=await sb.storage.from('project-attachments')
        .createSignedUrl(path,3600);
      if(!isCurrentAuthContext(clickCtx)||openThreadId!==e.id){
        inlineNotice('Account changed — attachment not opened.');return;}
      if(error||!data||!data.signedUrl){inlineNotice('Attachment could not be opened: '+errText(error));return}
      window.open(data.signedUrl,'_blank','noopener');
    }catch(err){
      if(isCurrentAuthContext(clickCtx))inlineNotice('Attachment could not be opened: '+errText(err));
    }finally{if(document.contains(el))el.disabled=false;}
  });
}

/* ===== Phase 3D: quotation & agreement =====
   Creator issues immutable versioned quotations (integer minor units, exact
   totals); client accepts the current valid version via the atomic
   accept_quotation() RPC, which snapshots ONE agreement. No payment is
   collected in Phase 3. Pre-migration the panel shows a setup note and the
   legacy Reply / Quotation + chat keep working. */
const quoteOpsInFlight=new Set(); // 'uid:enquiryId'
const CUR_SYM={INR:'\u20B9',USD:'$',AED:'AED ',EUR:'\u20AC',GBP:'\u00A3'};
function parseMoneyMinor(raw){ // exact decimal -> minor units, never float money
  // Strict grouping: plain digits, western (100,000) or Indian (1,00,000)
  // comma grouping only. Malformed groups (15,00 / 1,0,00 / ,1000) rejected.
  const t=String(raw||'').trim();
  const m=t.match(/^(0|[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})*,\d{3})(?:\.(\d{1,2}))?$/);
  if(!m)return null;
  const digits=m[1].replace(/,/g,'');
  if(digits.length>9)return null;
  const minor=Number(digits)*100+Number((m[2]||'').padEnd(2,'0')||0);
  return minor>0?minor:null;
}
function validFutureDate(v,allowToday){ // strict YYYY-MM-DD, real calendar date
  const m=String(v||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return false;
  const d=new Date(+m[1],+m[2]-1,+m[3]);
  if(d.getFullYear()!==+m[1]||d.getMonth()!==+m[2]-1||d.getDate()!==+m[3])return false;
  const today=new Date();today.setHours(0,0,0,0);
  return allowToday?d>=today:d>today;
}
function validAgreementRow(a,e,qid){ // accept RPC must return persisted agreement
  // Live staging agreements carry signed_at/total_minor/currency and no
  // accepted_by/accepted_at; the intended schema carries accepted_by/
  // accepted_at with totals inside snapshot. Accept either shape, but
  // never a row for another enquiry/quotation/participant.
  const row=Array.isArray(a)?(a.length===1?a[0]:null):a;
  if(!row||typeof row!=='object')return null;
  const snap=(row.snapshot&&typeof row.snapshot==='object')?row.snapshot:{};
  const total=Number(snap.total_minor!=null?snap.total_minor:row.total_minor);
  return (row.id&&row.enquiry_id===e.id&&row.quotation_id===qid
    &&row.client_id===e.client_id&&row.creator_id===e.creator_id
    &&(row.accepted_by==null||row.accepted_by===e.client_id)
    &&(row.accepted_at||row.signed_at||row.created_at)
    &&total>0&&(snap.currency||row.currency))?row:null;
}
function fmtMoney(minor,currency){
  const n=Number(minor)||0,whole=Math.floor(n/100),paise=n%100;
  return (CUR_SYM[currency]||((currency||'INR')+' '))
    +whole.toLocaleString('en-IN')+(paise?'.'+String(paise).padStart(2,'0'):'');
}
function parseQuoteItems(text){ // one per line: Description | 15000
  const items=[];let total=0;
  for(const line of String(text||'').split('\n')){
    if(!line.trim())continue;
    const i=line.lastIndexOf('|');
    if(i<0)return {error:'Each line item needs the form: Description | amount'};
    const description=line.slice(0,i).trim(),minor=parseMoneyMinor(line.slice(i+1));
    if(!description||description.length>200)return {error:'Line item descriptions must be 1–200 characters.'};
    if(!minor)return {error:'Amounts must be positive numbers with valid comma grouping, e.g. 15000, 15,000, 1,00,000 or 15000.50'};
    items.push({description,amount_minor:minor});total+=minor;
  }
  if(!items.length)return {error:'Add at least one line item.'};
  if(items.length>30)return {error:'Maximum 30 line items.'};
  return {items,total};
}
async function fetchQuotations(ctx,e){
  try{
    const [qr,ar]=await Promise.all([
      sb.from('quotations').select('*').eq('enquiry_id',e.id).order('version',{ascending:false}),
      sb.from('agreements').select('*').eq('enquiry_id',e.id).maybeSingle()]);
    if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return null; // stale discard
    if(qr.error||ar.error){
      // "Being set up" only when the tables truly do not exist yet. A
      // schema mismatch (e.g. missing column) must surface as a real
      // error, never be masked as setup-in-progress.
      const qe=qr.error||ar.error;
      if(qe.code==='PGRST205'||qe.code==='42P01'
        ||/could not find the table|relation .* does not exist/i.test(qe.message||''))
        return {setupNeeded:true,quotes:[],agreement:null};
      return {setupNeeded:false,quotes:[],agreement:null,error:errText(qr.error||ar.error)};
    }
    return {setupNeeded:false,quotes:qr.data||[],agreement:ar.data||null};
  }catch(err){
    if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return null;
    return {setupNeeded:false,quotes:[],agreement:null,error:errText(err)};
  }
}
function quoteTermsHtml(q){
  const rows=[['Deliverables',q.deliverables],['Milestones',q.milestones],
    ['Revision rounds included',q.revision_rounds==null?'':String(q.revision_rounds)],
    ['Delivery deadline',q.deadline||''],['Inclusions',q.inclusions],
    ['Exclusions',q.exclusions],['Usage rights',q.rights_terms],
    ['Source files',q.source_file_terms],['Creator note',q.note],
    ['Client response',q.client_note]];
  return rows.filter(r=>r[1]).map(r=>'<p><b>'+esc(r[0])+':</b><br>'
    +esc(r[1]).replace(/\n/g,'<br>')+'</p>').join('');
}
function quoteCardHtml(q,e,ctx,hasAgreement,closed){
  const expired=q.status==='issued'&&new Date(q.expires_at)<=new Date();
  const status=expired?'expired':q.status.replace('_',' ');
  const items=(Array.isArray(q.line_items)?q.line_items:[]).map(it=>
    '<div class="quote-line"><span>'+esc(it.description)+'</span><b>'
    +esc(fmtMoney(it.amount_minor,q.currency))+'</b></div>').join('');
  const canRespond=ctx.uid===e.client_id&&q.status==='issued'&&!expired&&!hasAgreement&&!closed;
  return '<div class="quote-card"><div class="quote-head"><b>Quotation v'+esc(q.version)
    +'</b><span class="badge">'+esc(status)+'</span></div>'
    +items
    +'<div class="quote-line quote-total"><span>Project price</span><b>'
    +esc(fmtMoney(q.total_minor,q.currency))+'</b></div>'
    +'<p class="muted">Issued '+esc(fmtTime(q.created_at))+' · valid until '
    +esc(fmtTime(q.expires_at))+'</p>'+quoteTermsHtml(q)
    +(canRespond?'<label>Response note (for changes / decline, optional)'
      +'<input id="q-note-'+esc(q.id)+'" maxlength="1000" placeholder="e.g. Please add the cutdowns"></label>'
      +'<p><button class="btn primary" data-q-accept="'+esc(q.id)+'">Accept Quotation</button> '
      +'<button class="btn ghost" data-q-changes="'+esc(q.id)+'">Request Changes</button> '
      +'<button class="btn ghost" data-q-decline="'+esc(q.id)+'">Decline</button></p>'
      +'<p class="muted">Accepting creates the agreement snapshot. No payment is collected in Phase 3.</p>':'')
    +(q.status==='draft'&&!hasAgreement&&!closed
      ?'<p class="muted">This quotation is still in draft, so it cannot be accepted yet. '
       +(ctx.uid===e.creator_id?'Issue a revised quotation below to send it to the client.'
         :'The creator needs to issue it before you can respond.')+'</p>':'')
    +'</div>';
}
function agreementHtml(a,e){
  const snap=a.snapshot||{};
  return '<div class="quote-card agreement-card"><div class="quote-head">'
    +'<b>Agreement accepted \u2713</b><span class="badge">agreed</span></div>'
    +'<p>'+esc(snap.project_title||e.need)+' · Quotation v'+esc(snap.quotation_version||snap.version||'')
    +' · <b>'+esc(fmtMoney(snap.total_minor!=null?snap.total_minor:a.total_minor,snap.currency||a.currency))+'</b></p>'
    +(Array.isArray(snap.line_items)?snap.line_items.map(it=>
      '<div class="quote-line"><span>'+esc(it.description)+'</span><b>'
      +esc(fmtMoney(it.amount_minor,snap.currency||a.currency))+'</b></div>').join(''):'')
    +quoteTermsHtml(snap)
    +'<p class="muted">Accepted '+esc(fmtTime(a.accepted_at||a.signed_at||a.created_at))
    +' by '+esc(e.client_name)+'. These terms are locked; scope changes need a separately accepted change order. '
    +'No payment has been collected. Open the Project Workspace below for milestones, delivery versions and review.</p></div>';
}
const quoteDraftKey=(uid,id)=>'wach_quote_draft:'+uid+':'+id;
function quotePanelHtml(ctx,e,qdata,closed,showForm){
  if(!qdata)return '';
  let h='<details class="chat-quote quote-panel" id="tmQuotePanel"'
    +((showForm||(qdata.quotes&&qdata.quotes.length)||qdata.agreement)?' open':'')
    +'><summary>Quotation &amp; Agreement</summary>';
  if(qdata.setupNeeded)
    h+='<p class="muted">Quotations are being set up. The discussion above is saved; please check back shortly.</p>';
  else if(qdata.error)
    h+='<p class="muted">Quotations could not be loaded: '+esc(qdata.error)
      +' This is a loading problem, not an empty quotation list.</p>';
  else{
    if(qdata.agreement)h+=agreementHtml(qdata.agreement,e);
    h+=(qdata.quotes||[]).map(q=>quoteCardHtml(q,e,ctx,!!qdata.agreement,closed)).join('');
    if(closed)h+='<p class="muted">This project is closed. Quotation actions are unavailable; history is retained.</p>';
    if(!qdata.quotes.length&&!qdata.agreement)
      h+='<p class="muted">No quotation yet. '
        +(ctx.uid===e.creator_id?'Issue one below when the scope is clear.'
          :'The creator will issue a quotation here when the scope is clear.')+'</p>';
    if(ctx.uid===e.creator_id&&!closed&&!qdata.agreement){
      let d={};try{d=JSON.parse(sessionStorage.getItem(quoteDraftKey(ctx.uid,e.id))||'{}')}catch{}
      const in7=new Date(Date.now()+7*864e5).toISOString().slice(0,10);
      const todayStr=new Date().toLocaleDateString('en-CA');
      h+='<h4>'+(qdata.quotes.length?'Issue revised quotation':'Create quotation')+'</h4>'
       +'<p class="muted">You set the price and terms. Issuing a new version supersedes the previous unaccepted one; issued versions cannot be edited.</p>'
       +'<label>Line items — one per line: Description | amount'
       +'<textarea id="q-items" rows="4" maxlength="4000" placeholder="Creative edit | 20000&#10;Motion graphics | 5000">'+esc(d.items||'')+'</textarea></label>'
       +'<label>Currency<select id="q-currency">'
       +['INR','USD','AED','EUR','GBP'].map(c=>'<option'+(d.currency===c?' selected':'')+'>'+c+'</option>').join('')
       +'</select></label>'
       +'<label>Deliverables<textarea id="q-deliverables" maxlength="2000" placeholder="1 x 60-second master&#10;2 x 15-second cutdowns">'+esc(d.deliverables||e.deliverables||'')+'</textarea></label>'
       +'<label>Milestone plan<textarea id="q-milestones" maxlength="2000" placeholder="First cut, then final delivery">'+esc(d.milestones||'')+'</textarea></label>'
       +'<label>Included revision rounds<input id="q-revisions" type="number" min="0" max="20" value="'+esc(d.revisions||'2')+'"></label>'
       +'<label>Delivery deadline<input id="q-deadline" type="date" min="'+todayStr+'" value="'+esc(d.deadline||e.deadline||'')+'"></label>'
       +'<label>Quotation valid until<input id="q-expiry" type="date" min="'+todayStr+'" value="'+esc(d.expiry||in7)+'"></label>'
       +'<label>Inclusions<textarea id="q-inclusions" maxlength="2000">'+esc(d.inclusions||'')+'</textarea></label>'
       +'<label>Exclusions<textarea id="q-exclusions" maxlength="2000">'+esc(d.exclusions||'')+'</textarea></label>'
       +'<label>Usage rights<textarea id="q-rights" maxlength="2000" placeholder="e.g. Organic social + website, 1 year">'+esc(d.rights||'')+'</textarea></label>'
       +'<label>Source-file terms<textarea id="q-source" maxlength="2000" placeholder="e.g. Project files included / not included">'+esc(d.source||'')+'</textarea></label>'
       +'<label>Note<textarea id="q-note" maxlength="2000">'+esc(d.note||'')+'</textarea></label>'
       +'<p class="quote-preview" id="q-preview"></p>'
       +'<button class="btn primary" id="qIssue" type="button">Issue Quotation</button>'
       +'<p id="q-status" role="status"></p>';
    }
  }
  return h+'</details>';
}
function bindQuotePanel(box,ctx,e){
  const readForm=()=>({items:$('q-items')?$('q-items').value:'',currency:$('q-currency')?$('q-currency').value:'INR',
    deliverables:$('q-deliverables')?$('q-deliverables').value:'',milestones:$('q-milestones')?$('q-milestones').value:'',
    revisions:$('q-revisions')?$('q-revisions').value:'2',deadline:$('q-deadline')?$('q-deadline').value:'',
    expiry:$('q-expiry')?$('q-expiry').value:'',inclusions:$('q-inclusions')?$('q-inclusions').value:'',
    exclusions:$('q-exclusions')?$('q-exclusions').value:'',rights:$('q-rights')?$('q-rights').value:'',
    source:$('q-source')?$('q-source').value:'',note:$('q-note')?$('q-note').value:''});
  const preview=()=>{const el=$('q-preview');if(!el)return;const f=readForm();
    const r=parseQuoteItems(f.items);
    el.textContent=r.error?'':('Total: '+fmtMoney(r.total,f.currency));
    try{sessionStorage.setItem(quoteDraftKey(ctx.uid,e.id),JSON.stringify(f));}catch{}};
  ['q-items','q-currency','q-deliverables','q-milestones','q-revisions','q-deadline',
   'q-expiry','q-inclusions','q-exclusions','q-rights','q-source','q-note']
   .forEach(id=>{const el=$(id);if(el)el.addEventListener('input',preview);});
  preview();
  const issue=$('qIssue');
  if(issue)issue.onclick=async()=>{
    const ictx=captureAuthContext(false),st=$('q-status');
    if(!ictx||ictx.uid!==ctx.uid||ictx.uid!==e.creator_id||openThreadId!==e.id){
      if(st)st.textContent='Account changed — quotation not issued.';return;}
    if(threadStatus(e)!=='discussing'){
      if(st)st.textContent='This discussion is '+threadStatus(e)+' — quotation not issued.';return;}
    const opKey=ictx.uid+':'+e.id;if(quoteOpsInFlight.has(opKey))return;
    const f=readForm(),r=parseQuoteItems(f.items);
    if(r.error){st.textContent=r.error;return;}
    const revisions=Number(f.revisions);
    if(!Number.isInteger(revisions)||revisions<0||revisions>20){
      st.textContent='Revision rounds must be a whole number from 0 to 20.';return;}
    if(f.deadline&&!validFutureDate(f.deadline,true)){
      st.textContent='Delivery deadline must be a valid date that is not in the past.';return;}
    if(!validFutureDate(f.expiry,true)||new Date(f.expiry+'T23:59:59')<=new Date()){
      st.textContent='Quotation valid-until date must be a valid date in the future.';return;}
    quoteOpsInFlight.add(opKey);issue.disabled=true;st.textContent='Issuing…';
    try{
      const {data:rows,error}=await sb.from('quotations').insert({
        // status must be explicit: the DB default is 'draft', and a draft
        // quotation shows the client no Accept/Request Changes/Decline
        // buttons at all (canRespond requires 'issued') — silent failure.
        enquiry_id:e.id,creator_id:ictx.uid,version:0,status:'issued',currency:f.currency,
        line_items:r.items,total_minor:r.total,
        deliverables:f.deliverables.trim()||null,milestones:f.milestones.trim()||null,
        revision_rounds:revisions,deadline:f.deadline||null,
        expires_at:new Date(f.expiry+'T23:59:59').toISOString(),
        inclusions:f.inclusions.trim()||null,exclusions:f.exclusions.trim()||null,
        rights_terms:f.rights.trim()||null,source_file_terms:f.source.trim()||null,
        note:f.note.trim()||null}).select('*');
      if(!isCurrentAuthContext(ictx)||openThreadId!==e.id)return;
      if(error){st.textContent='Quotation failed: '+error.message+' Your draft is kept.';return;}
      if(!rows||!rows.length){st.textContent='Quotation failed: no quotation row was created. Your draft is kept.';return;}
      try{sessionStorage.removeItem(quoteDraftKey(ictx.uid,e.id));}catch{}
      openThread(e,{showQuotation:true});
    }catch(err){if(st&&isCurrentAuthContext(ictx))
      st.textContent='Quotation failed: '+errText(err)+' Your draft is kept.';}
    finally{quoteOpsInFlight.delete(opKey);
      if(document.contains(issue))issue.disabled=false;}
  };
  const respond=async(qid,next,btn)=>{
    const rctx=captureAuthContext(false);
    if(!rctx||rctx.uid!==ctx.uid||rctx.uid!==e.client_id||openThreadId!==e.id){
      inlineNotice('Account changed — quotation action not sent. Please reopen the discussion.');return;}
    if(threadStatus(e)!=='discussing'){
      inlineNotice('This discussion is '+threadStatus(e)+' — quotation actions are closed.');return;}
    const opKey=rctx.uid+':'+e.id;
    if(quoteOpsInFlight.has(opKey)){inlineNotice('Please wait — your previous quotation action is still being saved.');return;}
    if(next==='accepted'&&!await inlineConfirm(btn,'Accept this quotation? The agreed terms will be locked as your agreement. No payment is collected in Phase 3.','Accept Quotation'))return;
    if(!isCurrentAuthContext(rctx)||openThreadId!==e.id){
      inlineNotice('Account changed — quotation action not sent. Please reopen the discussion.');return;}
    quoteOpsInFlight.add(opKey);
    const btns=[...box.querySelectorAll('[data-q-accept],[data-q-changes],[data-q-decline]')];
    btns.forEach(b=>b.disabled=true);
    if(btn)btn.textContent=next==='accepted'?'Accepting…':'Saving…';
    try{
      let error=null;
      if(next==='accepted'){
        const r=await sb.rpc('accept_quotation',{p_quotation_id:qid});error=r.error;
        const agreed=!error?validAgreementRow(r.data,e,qid):null;
        if(!error&&!agreed)
          error=new Error('Agreement could not be confirmed — no valid agreement was returned. Please refresh before trying again.');
        if(!error){ // confirm it is actually persisted, not just returned
          const chk=await sb.from('agreements').select('*')
            .eq('enquiry_id',e.id).maybeSingle();
          if(chk.error||!validAgreementRow(chk.data,e,qid)||chk.data.id!==agreed.id)
            error=new Error('Agreement could not be confirmed as saved. Please refresh to check its status.');
        }
      }else{
        const noteEl=$('q-note-'+qid);
        const r=await sb.from('quotations')
          .update({status:next,client_note:noteEl?noteEl.value.trim()||null:null})
          .eq('id',qid).eq('enquiry_id',e.id).eq('status','issued').select('id,status');
        error=r.error;
        if(!error&&(!r.data||r.data.length!==1||r.data[0].id!==qid||r.data[0].status!==next))
          error=new Error('This quotation is no longer current. Please refresh.');
      }
      if(!isCurrentAuthContext(rctx)||openThreadId!==e.id)return;
      if(error){inlineNotice('Quotation: '+error.message);return;}
      openThread(e,{showQuotation:true});
    }catch(err){if(isCurrentAuthContext(rctx))inlineNotice('Quotation: '+errText(err));}
    finally{quoteOpsInFlight.delete(opKey);
      btns.forEach(b=>{if(document.contains(b))b.disabled=false;});
      if(btn&&document.contains(btn))
        btn.textContent=next==='accepted'?'Accept Quotation'
          :next==='changes_requested'?'Request Changes':'Decline';}
  };
  box.querySelectorAll('[data-q-accept]').forEach(el=>el.onclick=()=>respond(el.dataset.qAccept,'accepted',el));
  box.querySelectorAll('[data-q-changes]').forEach(el=>el.onclick=()=>respond(el.dataset.qChanges,'changes_requested',el));
  box.querySelectorAll('[data-q-decline]').forEach(el=>el.onclick=()=>respond(el.dataset.qDecline,'declined',el));
}

async function openThread(e,opts){
  const ctx=captureAuthContext(false);if(!ctx)return;
  if(ctx.uid!==e.client_id&&ctx.uid!==e.creator_id)return; // participants only
  openThreadId=e.id;threadEnquiry=e;threadMessages=[];threadHasOlder=false;
  if(!(opts&&opts._fresh)){ // closure/other participant may have changed state
    try{const fresh=await fetchFreshEnquiry(ctx,e.id);
      if(!fresh)return;e=fresh;threadEnquiry=e;
      const agreedIds=await fetchAgreedEnquiryIds(ctx);
      if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return;
      if(agreedIds)agreedEnquiryIds=agreedIds;
    }catch(err){if(isCurrentAuthContext(ctx)&&openThreadId===e.id){
      const b0=$('threadBox');if(b0)b0.innerHTML='<p class="muted">Could not load discussion: '
        +esc(errText(err))+'</p>';}return;}
  }
  document.querySelectorAll('[data-conv]').forEach(el=>
    el.classList.toggle('active',el.dataset.conv===e.id));
  const box=$('threadBox');if(!box)return;
  box.innerHTML='<p class="muted">Loading discussion…</p>';
  let page;
  try{page=await fetchMessagePage(ctx,e,0);}
  catch(err){if(isCurrentAuthContext(ctx)&&openThreadId===e.id)
    box.innerHTML='<p class="muted">Could not load messages: '+esc(errText(err))+' This is a loading problem, not an empty discussion.</p>';return}
  if(!page)return; // stale response discarded
  const qdata=await fetchQuotations(ctx,e);
  if(!qdata)return; // stale response discarded
  if(qdata.agreement){agreedEnquiryIds.add(e.id);syncEnquiryStatusLabel(e.id);}
  const setupNeeded=page.setupNeeded,msgs=page.rows;
  threadMessages=msgs;threadHasOlder=page.hasOlder;
  const other=ctx.uid===e.client_id?e.creator_name:e.client_name;
  const wsSt=projectStatusByEnquiry.get(e.id);
  const closed=threadStatus(e)!=='discussing'||wsSt==='completed'||wsSt==='cancelled';
  const closedLabel=(wsSt==='completed'||wsSt==='cancelled')?wsSt:threadStatus(e);
  const brief=[e.objective?'<p><b>Objective:</b> '+esc(e.objective)+'</p>':'',
    e.deliverables?'<p><b>Deliverables:</b><br>'+esc(e.deliverables).replace(/\n/g,'<br>')+'</p>':'',
    e.reference_url&&/^https:\/\//i.test(e.reference_url)?'<p><b>Reference:</b> <a href="'+esc(e.reference_url)+'" target="_blank" rel="noopener noreferrer">Open link</a></p>':'',
    e.message?'<p>'+esc(e.message)+'</p>':'',
    e.reply?'<p><b>Creator reply:</b> '+esc(e.reply)+'</p>':'',
    e.quotation?'<p><b>Quotation:</b> '+esc(e.quotation)+'</p>':''].join('');
  const draft=readThreadDraft(ctx,e);
  box.innerHTML='<div class="msg thread chat-thread">'
    +'<div class="chat-head"><div><h3>'+esc(other)+'</h3>'
    +'<p class="muted">'+esc(e.need)+' · '+esc(e.budget)+' · '+esc(e.timeline)
    +(e.deadline?' · deadline '+esc(e.deadline):'')+' · Status: '+esc(displayStatus(e))+'</p></div>'
    +'<button class="btn ghost" id="tmRefresh" type="button">\u21BB Refresh</button></div>'
    +'<details class="chat-brief"><summary>Project brief</summary>'+brief+'</details>'
    +(ctx.uid===e.creator_id&&!closed&&!qdata.agreement
      ?'<details class="chat-quote" id="tmQuoteBox"'+(opts&&opts.showQuotation?' open':'')+'><summary>Reply / Quotation</summary>'
       +'<label>Creator reply<textarea id="tm-reply" maxlength="4000" placeholder="Your reply to this enquiry\u2026">'+esc(e.reply||'')+'</textarea></label>'
       +'<label>Quotation (optional)<input id="tm-quotation" maxlength="500" placeholder="e.g. \u20B915,000 \u00B7 delivery in 1 week" value="'+esc(e.quotation||'')+'"></label>'
       +'<button class="btn primary" id="tmQuoteSave" type="button">Save Reply / Quotation</button>'
       +'<p id="tm-quote-status" role="status"></p></details>':'')
    +quotePanelHtml(ctx,e,qdata,closed,opts&&opts.showQuotation)
    +(qdata.agreement?'<div id="tmWorkspaceSlot"></div>':'')
    +(threadHasOlder?'<button class="btn ghost" id="tmOlder">Load older messages</button>':'')
    +'<div class="thread-msgs" id="tmMsgs" aria-live="polite">'
    +(setupNeeded?'<p class="muted">Messaging is being set up. The brief above is saved; please check back shortly.</p>'
       +'<button class="btn ghost" id="tmSetupRetry" type="button">Check again</button>'
      :msgs.length?msgs.map(m=>bubbleHtml(m,e,ctx)).join('')
      :'<p class="muted">No messages yet. Start the discussion below.</p>')
    +'</div><p class="muted" id="tm-read-note" role="status"></p>'
    +(closed?'<p class="muted">This project is '+esc(closedLabel)+'. Messages are read-only.</p>'
      :setupNeeded?''
      :'<div class="chat-composer"><label class="attach-btn" title="Attach brief / file (max 10 MB)">\uD83D\uDCCE'
       +'<input id="tm-file" type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.mp4,.mov,.mp3,.wav,.txt,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"></label>'
       +'<textarea id="tm-body" maxlength="4000" rows="2" placeholder="Type a project message\u2026 (Enter to send, Shift+Enter for new line)">'+esc(draft)+'</textarea>'
       +'<button class="btn primary" id="tmSend" type="button">Send</button></div>'
       +'<p class="muted" id="tm-file-name"></p>'
       +(qdata.agreement?''
         :ctx.uid===e.creator_id?'<button class="btn ghost" id="tmDecline">Decline politely</button>'
         :'<button class="btn ghost" id="tmWithdraw">Withdraw enquiry</button>')
       +'<p id="tm-status" role="status"></p>')
    +'</div>';
  if(window.innerWidth<900)box.scrollIntoView({behavior:'smooth',block:'start'});
  bindAttachButtons(box,ctx,e);
  bindQuotePanel(box,ctx,e);
  if(qdata.agreement)loadWorkspacePanel(ctx,e);
  scrollThreadBottom();
  const bodyEl0=$('tm-body');
  if(bodyEl0){bodyEl0.addEventListener('input',()=>saveThreadDraft(ctx,e));
    bodyEl0.addEventListener('keydown',ev=>{
      if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();const b=$('tmSend');if(b)b.click();}});
    if(opts&&opts.focusComposer)bodyEl0.focus();}
  const fileEl0=$('tm-file');
  if(fileEl0)fileEl0.addEventListener('change',()=>{
    const n=$('tm-file-name');const f=fileEl0.files[0];
    if(n)n.textContent=f?('Attached: '+f.name+' ('+fmtSize(f.size)+')'):'';});
  const setupRetry=$('tmSetupRetry');
  if(setupRetry)setupRetry.onclick=()=>{if(isCurrentAuthContext(ctx))openThread(e,opts);};
  const refreshBtn=$('tmRefresh');
  if(refreshBtn)refreshBtn.onclick=async()=>{
    if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return;
    saveThreadDraft(ctx,e); // unsent text survives refresh (restored in composer)
    refreshBtn.disabled=true;refreshBtn.textContent='Refreshing\u2026';
    try{ // enquiry + workspace + quotations + agreement + messages, all fresh
      const ok=await refreshOpenThread(ctx,e,opts);
      if(!ok&&isCurrentAuthContext(ctx)&&openThreadId===e.id){
        const note=$('tm-read-note');
        if(note)note.textContent='Refresh was superseded by a newer update.';
      }
    }catch(err){
      const note=$('tm-read-note');
      if(note&&isCurrentAuthContext(ctx)&&openThreadId===e.id)
        note.textContent='Refresh failed: '+errText(err)+' Your unsent message is kept.';
      if(document.contains(refreshBtn)){refreshBtn.disabled=false;refreshBtn.textContent='\u21BB Refresh';}
    }
  };
  const quoteSave=$('tmQuoteSave');
  if(quoteSave)quoteSave.onclick=async()=>{
    const qctx=captureAuthContext(false);
    const st=$('tm-quote-status');
    if(!qctx||qctx.uid!==ctx.uid||openThreadId!==e.id){if(st)st.textContent='Account changed \u2014 reply not saved.';return;}
    quoteSave.disabled=true;if(st)st.textContent='Saving\u2026';
    try{
      const reply=$('tm-reply').value.trim(),quotation=$('tm-quotation').value.trim();
      const {data:rows,error}=await sb.from('enquiries').update({reply,quotation})
        .eq('id',e.id).eq('creator_id',qctx.uid).select('id,reply,quotation');
      if(!isCurrentAuthContext(qctx)||openThreadId!==e.id)return;
      if(error){if(st)st.textContent='Reply failed: '+error.message;return;}
      if(!rows||!rows.length){if(st)st.textContent='Reply failed: this enquiry was not updated.';return;}
      e.reply=rows[0].reply;e.quotation=rows[0].quotation;
      if(st)st.textContent='Reply / Quotation saved \u2713';
    }catch(err){if(st&&isCurrentAuthContext(qctx))st.textContent='Reply failed: '+errText(err);}
    finally{if(document.contains(quoteSave))quoteSave.disabled=false;}
  };
  if(!setupNeeded)markLoadedRead(ctx,e,msgs);
  const older=$('tmOlder');
  if(older)older.onclick=async()=>{
    if(threadLoadingOlder)return;
    if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return;
    threadLoadingOlder=true;older.disabled=true;older.textContent='Loading older…';
    try{
      const page2=await fetchMessagePage(ctx,e,threadMessages.length);
      if(!page2)return;
      const known=new Set(threadMessages.map(m=>m.id));
      const fresh=page2.rows.filter(m=>!known.has(m.id));
      threadMessages=fresh.concat(threadMessages)
        .sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))
          ||String(a.id).localeCompare(String(b.id)));
      threadHasOlder=page2.hasOlder;
      const wrap=$('tmMsgs');
      if(wrap&&fresh.length){ // prepend only: composer text/file selection untouched
        wrap.insertAdjacentHTML('afterbegin',fresh.map(m=>bubbleHtml(m,e,ctx)).join(''));
        bindAttachButtons(wrap,ctx,e);
      }
      if(threadHasOlder){older.disabled=false;older.textContent='Load older messages';}
      else older.remove();
      markLoadedRead(ctx,e,fresh); // only the newly displayed messages
    }catch(err){
      if(isCurrentAuthContext(ctx)&&openThreadId===e.id){
        older.disabled=false;older.textContent='Load older messages';
        const note=$('tm-read-note');
        if(note)note.textContent='Older messages could not be loaded: '+errText(err);
      }
    }finally{threadLoadingOlder=false;}
  };
  const statusBtn=$('tmDecline')||$('tmWithdraw');
  if(statusBtn)statusBtn.onclick=async()=>{
    const next=ctx.uid===e.creator_id?'declined':'withdrawn';
    if(!await inlineConfirm(statusBtn,'Mark this discussion as '+next+'?','Mark '+next))return;
    if(!isCurrentAuthContext(ctx)||openThreadId!==e.id){inlineNotice('Account changed — status not updated.');return}
    const {data:rows,error}=await sb.from('enquiries')
      .update({discussion_status:next}).eq('id',e.id).select('id,discussion_status');
    if(!isCurrentAuthContext(ctx))return;
    if(error||!rows||!rows.length){inlineNotice('Could not update status: '+errText(error));return}
    loadEnquiries();
  };
  const send=$('tmSend');if(!send)return;
  send.onclick=async()=>{
    const sendCtx=captureAuthContext(false);
    if(!sendCtx||sendCtx.uid!==ctx.uid||openThreadId!==e.id)return;
    const opKey=sendCtx.uid+':'+e.id;
    if(messageOpsInFlight.has(opKey))return;
    const bodyEl=$('tm-body'),fileEl=$('tm-file'),st=$('tm-status');
    const body=bodyEl.value.trim(),file=fileEl.files[0]||null;
    if(!body&&!file){st.textContent='Type a message or attach a file.';return}
    const prob=attachmentProblem(file);if(prob){st.textContent=prob;return}
    // Genuine idempotency: a retry of the SAME message reuses its
    // client_msg_id (and uploaded path), so an ambiguous network failure
    // can never create a duplicate. Composer clears only after a stored
    // row is confirmed; text + file selection survive every failure.
    const fileSig=file?[file.name,file.size,file.lastModified||0,file.type||''].join(':'):'';
    const key=JSON.stringify([sendCtx.uid,e.id,body,fileSig]);
    if(!pendingMessage||pendingMessage.key!==key){
      const old=pendingMessage;
      pendingMessage={key,uid:sendCtx.uid,enquiryId:e.id,
        clientMsgId:(crypto.randomUUID?crypto.randomUUID():'m'+Date.now()+'-'+Math.random().toString(16).slice(2)),
        path:null,uploaded:false};
      if(old&&old.uploaded&&old.path&&old.uid===sendCtx.uid)
        removeOrphanUpload(sendCtx,old.path).then(done=>{if(!done)queueOrphanUpload(old.uid,old.path);});
    }
    const pending=pendingMessage;
    if(file&&!pending.path)
      pending.path=e.id+'/'+sendCtx.uid+'/'+pending.clientMsgId+'.'+file.name.split('.').pop().toLowerCase();
    messageOpsInFlight.add(opKey);send.disabled=true;st.textContent='Sending…';
    const resolveStored=async()=>{ // row for this client_msg_id, null, or 'unknown'
      try{
        const r=await sb.from('project_messages').select('*')
          .eq('sender_id',sendCtx.uid).eq('client_msg_id',pending.clientMsgId).maybeSingle();
        if(r.error)return 'unknown';
        return r.data||null;
      }catch{return 'unknown';}
    };
    try{
      if(file&&!pending.uploaded){
        if(!isCurrentAuthContext(sendCtx))return;
        const up=await sb.storage.from('project-attachments')
          .upload(pending.path,file,{contentType:attachmentMime(file)||undefined,upsert:false});
        if(up.error&&!/already exists|duplicate/i.test(up.error.message||''))throw up.error;
        pending.uploaded=true; // exists from this attempt or an ambiguous earlier one
        if(!isCurrentAuthContext(sendCtx)||openThreadId!==e.id){
          queueOrphanUpload(sendCtx.uid,pending.path);return; // never insert as another account
        }
      }
      if(!isCurrentAuthContext(sendCtx)||openThreadId!==e.id)return;
      const ins=await sb.from('project_messages').insert({enquiry_id:e.id,sender_id:sendCtx.uid,
        body:body||null,attachment_path:pending.path,
        attachment_name:file?file.name:null,
        attachment_type:attachmentMime(file),attachment_size:file?file.size:null,
        client_msg_id:pending.clientMsgId}).select('*');
      let stored=null;
      if(!ins.error&&ins.data&&ins.data.length)stored=ins.data[0];
      else{ // error or zero rows: the row may still exist (ambiguous failure)
        const found=await resolveStored();
        if(found&&found!=='unknown'&&found.enquiry_id===e.id)stored=found;
        else if(found===null){
          // Confirmed NOT stored: clean the orphan upload, keep composer.
          if(pending.uploaded&&pending.path&&isCurrentAuthContext(sendCtx)){
            const done=await removeOrphanUpload(sendCtx,pending.path);
            if(done)pending.uploaded=false;else queueOrphanUpload(sendCtx.uid,pending.path);
          }
          throw ins.error||new Error('No message row was created.');
        }else throw ins.error||new Error('Message could not be confirmed as stored.');
      }
      if(!stored||stored.enquiry_id!==e.id||stored.sender_id!==sendCtx.uid)
        throw new Error('Message could not be confirmed as stored.');
      if(pendingMessage===pending)pendingMessage=null;
      clearThreadDraft(sendCtx,e);
      if(!isCurrentAuthContext(sendCtx)||openThreadId!==e.id)return; // persisted; don't render for another account
      openThread(e); // reload persisted thread — composer clears only now
    }catch(err){
      if(isCurrentAuthContext(sendCtx)&&openThreadId===e.id){
        send.disabled=false;
        st.textContent='Message failed: '+errText(err)+' Your text and attachment are kept — retry sends the same message safely.';
      }
    }finally{messageOpsInFlight.delete(opKey);}
  };
}

/* ===== Settings persistence ===== */
function fillSettings(){
  if(!state.profile){
    clearSettingsFields(); // never leave a previous account's name/city on screen
    $('st-msg').textContent=state.user?(state.profileError||'Your profile is still loading. Please reopen Settings in a moment.'):'Sign in first.';
    return;
  }
  $('st-msg').textContent=''; // signed in: clear any stale 'Sign in first.'
  const p=state.profile;
  // Client Settings: Name, Company, City, Phone, About only.
  // Creator Settings unchanged: Name, City, Languages, Rate, Available, Show city/rates.
  // Use inline display too: label{display:block} in CSS overrides the hidden attribute.
  const isClient=p.role==='Client';
  const toggle=(ids,show)=>ids.forEach(id=>{const el=$(id);const label=el&&el.closest('label');if(label){label.hidden=!show;label.style.display=show?'':'none';}});
  toggle(['st-company','st-phone'],isClient);
  toggle(['st-about'],true); // Client About + Creator bio, same column
  toggle(['st-username','st-headline','st-skills','st-lang','st-rate','st-available','st-showcity','st-showrates'],!isClient);
  const um=$('st-username-msg');if(um){um.hidden=isClient;um.style.display=isClient?'none':'';
    um.textContent=!isClient&&p.username?'Your portfolio link: '+profileShareUrl(p.username):(!isClient?'Choose a unique username to get your shareable portfolio link.':'');}
  $('st-name').value=p.name||'';$('st-username').value=p.username||'';
  $('st-headline').value=p.headline||'';$('st-skills').value=p.skills||'';
  $('st-company').value=p.company||'';$('st-city').value=p.city||'';
  $('st-phone').value=p.phone||'';$('st-about').value=p.about||'';$('st-lang').value=p.languages||'';
  $('st-rate').value=p.rate||'';$('st-available').checked=!!p.available;
  const themeBox=$('st-theme-box');if(themeBox){themeBox.hidden=isClient;themeBox.style.display=isClient?'none':'';}
  if(!isClient){const dc=pfConfig(p.portfolio_draft||p.portfolio_published);
   fillThemeSettings(dc.appearance?{...p,...dc.appearance}:p);}
  $('st-showcity').checked=p.show_city!==false;$('st-showrates').checked=p.show_rates!==false;
}

function themeDraft(){ // current Settings choices as a profile-like object (validated)
  const picked=document.querySelector('input[name="st-theme"]:checked');
  return {theme:picked?picked.value:'cinematic',theme_mode:$('st-theme-mode').value||null,
   theme_accent:$('st-accent-custom').checked?$('st-theme-accent').value:null,
   theme_font:$('st-theme-font').value||null,theme_layout:$('st-theme-layout').value,
   theme_sections:$('st-theme-sections').value,
   cover_url:$('st-cover-url').value.trim()||null,logo_url:$('st-logo-url').value.trim()||null};
}
function renderThemePreview(){
  const box=$('st-theme-preview');if(!box||!state.profile||state.profile.role==='Client')return;
  const d=themeDraft(),p={...state.profile,...d};
  box.innerHTML='<div class="'+pfWrapClass(p)+' pf-preview" style="'+pfWrapStyle(p)+'">'
   +'<p class="tag">@'+esc(p.username||'username')+'</p><h3>'+esc(p.name||'Your name')+'</h3>'
   +(safeImageUrl(p.cover_url)?'<img class="pf-cover" src="'+esc(safeImageUrl(p.cover_url))+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':'')
   +(safeImageUrl(p.logo_url)?'<img class="pf-logo" src="'+esc(safeImageUrl(p.logo_url))+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':'')
   +(p.headline?'<p><b>'+esc(p.headline)+'</b></p>':'')
   +'<p><button class="btn primary" type="button">Discuss Project</button> '
   +'<span class="chip active">'+esc(PF_THEMES[pfThemeOf(p)].label)+' · Free</span></p></div>';
}
function fillThemeSettings(p){
  const grid=$('st-theme-grid');
  if(grid&&!grid.children.length){
    grid.innerHTML=Object.entries(PF_THEMES).map(([key,t])=>
     '<label class="theme-card"><input type="radio" name="st-theme" value="'+key+'">'
     +'<span class="theme-swatch pf-theme-'+key+' pf-mode-'+t.mode+'" style="--pf-accent:'+t.accent+'"><i></i><i></i><i></i></span>'
     +'<b>'+t.label+'</b><span class="muted">'+t.sub+' · Free</span></label>').join('');
    grid.querySelectorAll('input').forEach(el=>el.addEventListener('change',renderThemePreview));
    ['st-theme-mode','st-theme-font','st-theme-layout','st-theme-sections'].forEach(id=>$(id).addEventListener('change',renderThemePreview));
    ['st-accent-custom','st-theme-accent'].forEach(id=>$(id).addEventListener('input',renderThemePreview));
  }
  const radio=document.querySelector('input[name="st-theme"][value="'+pfThemeOf(p)+'"]');
  if(radio)radio.checked=true;
  $('st-theme-mode').value=['light','dark'].includes(p.theme_mode)?p.theme_mode:'';
  $('st-accent-custom').checked=/^#[0-9a-fA-F]{6}$/.test(p.theme_accent||'');
  if($('st-accent-custom').checked)$('st-theme-accent').value=p.theme_accent;
  $('st-theme-font').value=pfFontOf(p);$('st-theme-layout').value=pfLayoutOf(p);
  $('st-theme-sections').value=pfSectionsOf(p);
  $('st-cover-url').value=p.cover_url||'';$('st-logo-url').value=p.logo_url||'';
  renderThemePreview();
}
async function saveSettings(){
  if(!requireAuth())return;
  const client=state.profile&&state.profile.role==='Client';
  // Hidden fields preserve existing values; only visible role fields are edited.
  const draftTheme=client?null:themeDraft();
  const patch=client
    ?{name:$('st-name').value.trim(),company:$('st-company').value.trim(),city:$('st-city').value.trim(),
      phone:$('st-phone').value.trim(),about:$('st-about').value.trim()}
    :{name:$('st-name').value.trim(),username:normalizeUsername($('st-username').value)||null,
      headline:$('st-headline').value.trim(),skills:$('st-skills').value.trim(),about:$('st-about').value.trim(),
      city:$('st-city').value.trim(),languages:$('st-lang').value.trim(),
      rate:$('st-rate').value.trim(),available:$('st-available').checked,
      show_city:$('st-showcity').checked,show_rates:$('st-showrates').checked};
  if(!client){ // appearance joins Draft → Preview → Publish; live look preserved until Publish
    const cfg=pfConfig(state.profile.portfolio_draft||state.profile.portfolio_published);
    cfg.appearance=draftTheme;patch.portfolio_draft=cfg;}
  if(!patch.name){$('st-msg').textContent='Name required.';return}
  if(!client){
    if(state.profile.username&&!patch.username){$('st-msg').textContent='Your username cannot be removed. You can change it to another available username.';return}
    const up=usernameProblem(patch.username||'');if(up){$('st-msg').textContent=up;return}
    if(patch.headline.length>120){$('st-msg').textContent='Headline must be 120 characters or less.';return}
    if(patch.skills.length>300){$('st-msg').textContent='Skills must be 300 characters or less.';return}
    if(draftTheme.cover_url&&!safeImageUrl(draftTheme.cover_url)){$('st-msg').textContent='Cover image must be a valid https URL.';return}
    if(draftTheme.logo_url&&!safeImageUrl(draftTheme.logo_url)){$('st-msg').textContent='Logo image must be a valid https URL.';return}
  }
  $('stBtn').disabled=true;$('st-msg').textContent='Saving…';
  if(!client&&patch.username&&patch.username!==state.profile.username
     &&await usernameAvailable(patch.username)===false){
    $('stBtn').disabled=false;$('st-msg').textContent='That username is already taken. Please choose another.';return;
  }
  let fields=Object.keys(patch),themeDeferred=false;
  const matches=row=>!!row&&fields.every(f=>f==='portfolio_draft'
    ?JSON.stringify(pfConfig(row[f]))===JSON.stringify(pfConfig(patch[f]))
    :(row[f]??'')===(patch[f]??'')||String(row[f]??'')===String(patch[f]??''));
  try{
    let {data:rows,error}=await sb.from('profiles').update(patch).eq('id',state.user.id)
      .select('id,'+fields.join(','));
    if(error&&!client&&/portfolio_draft|column|schema cache/i.test(error.message)){
      // Builder columns not migrated yet: Phase 1/2A settings must still save.
      const base={...patch};delete base.portfolio_draft;
      fields=Object.keys(base);themeDeferred=true;
      ({data:rows,error}=await sb.from('profiles').update(base).eq('id',state.user.id).select('id,'+fields.join(',')));
    }
    if(error){$('st-msg').textContent=/username|duplicate|unique/i.test(error.message)?'That username is already taken. Please choose another.':'Save failed: '+error.message;return}
    if(!rows||!rows.length){$('st-msg').textContent='Save failed: no profile row was updated.';return}
    if(!matches(rows[0])){$('st-msg').textContent='Saved, but verification of the returned profile did not match — please reopen Settings and check every field.';return}
    let we=null;
    if(!client)try{ // sync denormalised creator_name/available on existing work cards (0 works is fine)
      const r=await sb.from('works').update({creator_name:patch.name,available:patch.available})
        .eq('creator_id',state.user.id).select('id,creator_name,available');
      we=r.error||null;
      if(!we&&r.data&&r.data.some(w=>w.creator_name!==patch.name||!!w.available!==patch.available))
        we=new Error('work cards did not verify');
    }catch(e){we=e;}
    await refreshAuth();await loadCreators();await loadWorks();syncCreatorNames();
    const ok=matches(state.profile);
    $('st-msg').textContent=ok?('Settings saved ✓'+(!client&&!themeDeferred?' Theme saved to your portfolio draft — Publish in Portfolio Builder to make it live.':'')+(themeDeferred?' Theme choices will apply once the builder update is live.':'')+(we?' (work cards will sync on next publish: '+errText(we)+')':'')):'Saved, but verification did not match — please reopen Settings and check every field.';
  }catch(e){$('st-msg').textContent='Save failed: '+errText(e);}
  finally{$('stBtn').disabled=false;}
}

/* ===== Phase 2D Portfolio Builder (owner-only draft → preview → publish) ===== */
const BD_FIELDS={hero:['bd-hero-title','bd-hero-sub'],about:['bd-about-text'],
 services:['bd-services-text'],experience:['bd-experience-text'],credits:['bd-credits-text'],
 testimonials:['bd-testimonials-text'],resume:['bd-resume-url'],social:['bd-social-text']};
let builderUnsavedSnapshot=null; // exact form state, so Preview → Back never loses unsaved edits
let builderReturnFromPreview=false;
function snapshotBuilderForm(){
  builderUnsavedSnapshot=[...document.querySelectorAll('#view-builder input,#view-builder textarea,#view-builder select')]
    .map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]);
}
function restoreBuilderForm(){
  if(!builderUnsavedSnapshot)return false;
  builderUnsavedSnapshot.forEach(([id,value])=>{const el=$(id);if(!el)return;
    if(el.type==='checkbox')el.checked=!!value;else el.value=value;});
  return true;
}
function clearBuilderFields(){
  builderUnsavedSnapshot=null;builderReturnFromPreview=false;
  document.querySelectorAll('#view-builder input,#view-builder textarea,#view-builder select').forEach(el=>{
    if(el.type==='checkbox')el.checked=false;else el.value='';});
  ['bd-status','bd-msg'].forEach(id=>{const el=$(id);if(el)el.textContent='';});
}
function builderReady(){return !!(state.profile&&'portfolio_draft' in state.profile);}
function fillBuilder(){
  const status=$('bd-status'),form=$('bd-form');
  if(!isCreator()){status.textContent='Sign in with a Creator account first.';return;}
  if(!builderReady()){ // pre-migration: builder waits, everything else unaffected
    status.textContent='Portfolio Builder is being set up — please try again shortly.';
    if(form)form.hidden=true;return;}
  if(form)form.hidden=false;
  const cfg=pfConfig(state.profile.portfolio_draft||state.profile.portfolio_published);
  for(const k of PF_SECTION_KEYS){const box=$('bd-'+k+'-on');if(box)box.checked=cfg.sections[k].on;}
  $('bd-hero-title').value=cfg.sections.hero.title;$('bd-hero-sub').value=cfg.sections.hero.sub;
  $('bd-about-text').value=cfg.sections.about.text;
  $('bd-services-text').value=cfg.sections.services.text;
  $('bd-experience-text').value=cfg.sections.experience.text;
  $('bd-credits-text').value=cfg.sections.credits.text;
  $('bd-testimonials-text').value=cfg.sections.testimonials.text;
  $('bd-resume-url').value=cfg.sections.resume.url;
  $('bd-social-text').value=cfg.sections.social.text;
  $('bd-seo-title').value=cfg.seo.title;$('bd-seo-desc').value=cfg.seo.desc;
  const ap=cfg.appearance||{theme:pfThemeOf(state.profile),theme_mode:state.profile.theme_mode||null,
   theme_accent:state.profile.theme_accent||null,theme_font:state.profile.theme_font||null,
   theme_layout:pfLayoutOf(state.profile),theme_sections:pfSectionsOf(state.profile),
   cover_url:state.profile.cover_url||null,logo_url:state.profile.logo_url||null};
  $('bd-theme').value=ap.theme;$('bd-theme-mode').value=ap.theme_mode||'';
  $('bd-accent-custom').checked=!!ap.theme_accent;
  if(ap.theme_accent)$('bd-theme-accent').value=ap.theme_accent;
  $('bd-theme-font').value=ap.theme_font||'';$('bd-theme-layout').value=ap.theme_layout;
  $('bd-theme-sections').value=ap.theme_sections;
  $('bd-cover-url').value=ap.cover_url||'';$('bd-logo-url').value=ap.logo_url||'';
  const pub=state.profile.portfolio_published,draft=state.profile.portfolio_draft;
  const unpublished=draft&&JSON.stringify(pfConfig(draft))!==JSON.stringify(pfConfig(pub));
  status.textContent=pub?('Published website is live'+(state.profile.portfolio_published_at?' (last published '+new Date(state.profile.portfolio_published_at).toLocaleString()+')':'')+'.'+(unpublished?' You have unpublished draft changes.':''))
    :'Not published yet — visitors see your standard portfolio until you publish.';
  // fillBuilder() reloads the saved draft; restore any unsaved form state on
  // top of it (Preview → Back to Builder must keep the creator's edits).
  const restored=restoreBuilderForm();
  $('bd-msg').textContent=restored&&builderReturnFromPreview
    ?'Unsaved changes restored — Save Draft or Publish when ready.':'';
  builderReturnFromPreview=false;
}
function builderConfig(){ // read + validate form; returns config or null with message set
  const cfg=pfDefaultConfig();
  for(const k of PF_SECTION_KEYS)cfg.sections[k].on=$('bd-'+k+'-on').checked;
  cfg.sections.hero.title=$('bd-hero-title').value.trim().slice(0,120);
  cfg.sections.hero.sub=$('bd-hero-sub').value.trim().slice(0,160);
  cfg.sections.about.text=$('bd-about-text').value.trim();
  cfg.sections.services.text=$('bd-services-text').value.trim();
  cfg.sections.experience.text=$('bd-experience-text').value.trim();
  cfg.sections.credits.text=$('bd-credits-text').value.trim();
  cfg.sections.testimonials.text=$('bd-testimonials-text').value.trim();
  cfg.sections.resume.url=$('bd-resume-url').value.trim();
  cfg.sections.social.text=$('bd-social-text').value.trim();
  cfg.appearance={theme:$('bd-theme').value,theme_mode:$('bd-theme-mode').value||null,
   theme_accent:$('bd-accent-custom').checked?$('bd-theme-accent').value:null,
   theme_font:$('bd-theme-font').value||null,theme_layout:$('bd-theme-layout').value,
   theme_sections:$('bd-theme-sections').value,
   cover_url:$('bd-cover-url').value.trim()||null,logo_url:$('bd-logo-url').value.trim()||null};
  if(cfg.appearance.cover_url&&!safeImageUrl(cfg.appearance.cover_url)){
    $('bd-msg').textContent='Cover image must be a valid https URL.';return null;}
  if(cfg.appearance.logo_url&&!safeImageUrl(cfg.appearance.logo_url)){
    $('bd-msg').textContent='Logo image must be a valid https URL.';return null;}
  cfg.seo.title=$('bd-seo-title').value.trim().slice(0,70);
  cfg.seo.desc=$('bd-seo-desc').value.trim().slice(0,160);
  if(cfg.sections.resume.on&&cfg.sections.resume.url&&!safeImageUrl(cfg.sections.resume.url)){
    $('bd-msg').textContent='Resume link must be a valid https URL.';return null;}
  if(cfg.sections.resume.on&&!cfg.sections.resume.url){
    $('bd-msg').textContent='Add your resume link, or turn the Resume section off.';return null;}
  for(const line of cfg.sections.social.text.split('\n').map(l=>l.trim()).filter(Boolean)){
    const i=line.indexOf('|');
    if(cfg.sections.social.on&&(i<0||!line.slice(0,i).trim()||!safeImageUrl(line.slice(i+1).trim()))){
      $('bd-msg').textContent='Each social link must look like: Label | https://…';return null;}}
  return cfg;
}
let builderInFlight=false;
async function saveBuilder(publish){
  if(builderInFlight)return;
  if(!isCreator()){$('bd-msg').textContent='Only Creator accounts can use the Portfolio Builder.';return;}
  if(!builderReady()){$('bd-msg').textContent='Portfolio Builder is being set up — please try again shortly.';return;}
  const cfg=builderConfig();if(!cfg)return;
  builderInFlight=true;
  ['bdSaveBtn','bdPreviewBtn','bdPublishBtn'].forEach(id=>$(id).disabled=true);
  $('bd-msg').textContent=publish?'Publishing…':'Saving draft…';
  try{
    const patch=publish?{portfolio_draft:cfg,portfolio_published:cfg,portfolio_published_at:new Date().toISOString(),...cfg.appearance}
                       :{portfolio_draft:cfg}; // draft appearance never touches the live website
    const {data:rows,error}=await sb.from('profiles').update(patch).eq('id',state.user.id)
      .select('id,portfolio_draft,portfolio_published,portfolio_published_at,theme,theme_mode,theme_accent,theme_font,theme_layout,theme_sections,cover_url,logo_url');
    if(error){$('bd-msg').textContent=(publish?'Publish':'Save')+' failed: '+error.message;return;}
    if(!rows||!rows.length){$('bd-msg').textContent='Save failed: no profile row was updated.';return;}
    const saved=publish?rows[0].portfolio_published:rows[0].portfolio_draft;
    if(JSON.stringify(pfConfig(saved))!==JSON.stringify(cfg)){
      $('bd-msg').textContent='Saved, but verification did not match — please reopen the Builder and check.';return;}
    builderUnsavedSnapshot=null;builderReturnFromPreview=false; // saved state is now the form state
    await refreshAuth();fillBuilder();
    $('bd-msg').textContent=publish?'Website published ✦ Visitors now see this version.':'Draft saved ✓ Only you can see it until you publish.';
  }catch(e){$('bd-msg').textContent='Save failed: '+errText(e);}
  finally{builderInFlight=false;['bdSaveBtn','bdPreviewBtn','bdPublishBtn'].forEach(id=>{const el=$(id);if(el)el.disabled=false;});}
}
async function previewBuilder(){
  if(!isCreator())return;
  const cfg=builderConfig();if(!cfg)return;
  snapshotBuilderForm(); // Back to Builder restores this exact unsaved form
  builderReturnFromPreview=JSON.stringify(cfg)!==
    JSON.stringify(pfConfig(state.profile.portfolio_draft||state.profile.portfolio_published));
  let mine=[],worksError='';
  try{const {data,error}=await sb.from('public_works').select('*').eq('creator_id',state.user.id)
    .order('created_at',{ascending:false});
    if(error)throw error;mine=(data||[]).map(w=>({...w,creator_name:state.profile.name}));
  }catch(e){worksError=errText(e);mine=state.works.filter(w=>w.creator_id===state.user.id);}
  renderPortfolio({...state.profile},mine,worksError,cfg,true); // unsaved form config, owner-only view
}

/* ===== Feedback ===== */
async function sendFeedback(){
  const msg=$('fb-msg'),text=$('fb-text').value.trim();
  if(!text){msg.textContent='Please write your feedback.';return}
  $('fbBtn').disabled=true;msg.textContent='Sending…';
  try{
    const r=await fetch('https://formsubmit.co/ajax/godsonjireh@gmail.com',{method:'POST',
      headers:{'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify({subject:'We Are Creators Hub feedback',role:$('fb-role').value,
        rating:$('fb-rating').value,message:text,contact:$('fb-contact').value.trim()})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    msg.textContent='Thank you! Your feedback has been received ✓';$('fb-text').value='';
  }catch(e){msg.textContent='Feedback could not be sent. Please try again later.'}
  $('fbBtn').disabled=false;
}

/* ===== Phase 3E/3F project workspace + closure =====
   One private workspace per accepted agreement. All writes go through
   database RPCs (ensure_workspace / submit_delivery / review_delivery /
   add_workspace_note / complete_project / request_cancellation /
   respond_cancellation / report_project_issue / resolve_project_issue /
   submit_project_feedback) that enforce participant, role, state and
   revision-round rules server-side; this UI only presents them.
   Completion needs client confirmation after final approval;
   cancellation needs a reason + mutual acknowledgment; completed and
   cancelled projects are read-only history. No payment, refund,
   escrow or payout happens here; SafeStart stays a demo. */
const wsOpsInFlight=new Set();
let pendingDelivery=null; // idempotent submit retry, per account+enquiry
const WS_STATUS={in_progress:'In progress',in_review:'In review',
  revision_requested:'Revision requested',delivered:'Delivered — all milestones approved',
  cancellation_requested:'Cancellation requested',completed:'Completed',cancelled:'Cancelled',
  not_started:'Not started',approved:'Approved',superseded:'Superseded by a newer version',
  open:'Open',resolved:'Resolved',withdrawn:'Withdrawn'};
async function fetchWorkspace(ctx,e){
  const wr=await sb.rpc('ensure_workspace',{p_enquiry_id:e.id});
  if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return null;
  if(wr.error)throw wr.error;
  const w=Array.isArray(wr.data)?wr.data[0]:wr.data;
  if(!w||!w.id)throw new Error('Workspace could not be opened.');
  const [ms,ds,ev,iss,fb]=await Promise.all([
    sb.from('workspace_milestones').select('*').eq('workspace_id',w.id).order('position'),
    sb.from('workspace_deliveries').select('*').eq('workspace_id',w.id).order('version',{ascending:false}),
    sb.from('workspace_events').select('*').eq('workspace_id',w.id).order('created_at',{ascending:false}).limit(50),
    sb.from('project_issues').select('*').eq('workspace_id',w.id).order('created_at',{ascending:false}),
    sb.from('project_feedback').select('*').eq('workspace_id',w.id).order('created_at')]);
  if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return null;
  const bad=ms.error||ds.error||ev.error;
  if(bad)throw bad;
  const setupNeeded=!!((iss.error&&/project_issues|relation|schema cache/i.test(iss.error.message||''))
    ||(fb.error&&/project_feedback|relation|schema cache/i.test(fb.error.message||'')));
  if((iss.error&&!setupNeeded)||(fb.error&&!setupNeeded))throw iss.error||fb.error;
  projectStatusByEnquiry.set(e.id,w.status);
  return {w,milestones:ms.data||[],deliveries:ds.data||[],events:ev.data||[],
    issues:setupNeeded?[]:(iss.data||[]),feedback:setupNeeded?[]:(fb.data||[]),
    closureSetupNeeded:setupNeeded};
}
function wsEventText(ev,e){
  const d=ev.detail||{};
  const who=ev.actor_id===e.creator_id?e.creator_name
    :ev.actor_id===e.client_id?e.client_name:'Project';
  const map={workspace_created:'Workspace opened from the accepted agreement',
    delivery_submitted:'submitted delivery v'+(d.version||'')+(d.title?' — '+d.title:''),
    delivery_approved:'approved delivery v'+(d.version||''),
    revision_requested:'requested a revision on v'+(d.version||'')+(d.note?' — '+d.note:''),
    status_note:'status note — '+(d.note||''),
    project_completed:'confirmed project completion'+(d.note?' — '+d.note:''),
    cancellation_requested:'requested cancellation — '+(d.reason||''),
    cancellation_accepted:'acknowledged cancellation'+(d.note?' — '+d.note:''),
    cancellation_declined:'declined cancellation; project continues'+(d.note?' — '+d.note:''),
    issue_reported:'reported a project issue ('+(d.category||'other')+') — '+(d.reason||''),
    issue_resolved:'marked a project issue resolved'+(d.note?' — '+d.note:''),
    issue_withdrawn:'withdrew a project issue report',
    feedback_submitted:'left private project feedback',
    milestones_restored:'agreed milestones restored in full'};
  return who+' '+(map[ev.event_type]||ev.event_type.replace(/_/g,' '));
}

function closureHtml(ctx,e,ws){
  const {w,deliveries,issues,feedback}=ws;
  const isCreator=ctx.uid===e.creator_id,isClient=ctx.uid===e.client_id;
  const nameOf=id=>id===e.client_id?e.client_name:id===e.creator_id?e.creator_name:'Participant';
  const openIssues=(issues||[]).filter(i=>i.status==='open');
  let h='<h4>Project closure</h4>'
    +'<p class="muted">SafeStart remains a demonstration — no payment, refund or payout is '
    +'collected, released or settled here.</p>';
  if(ws.closureSetupNeeded)
    return h+'<p class="muted">Closure tools are being set up. Messaging and delivery history above are saved; please check back shortly.</p>';
  if(w.status==='completed'){
    const accepted=deliveries.filter(d=>d.status==='approved');
    h+='<div class="quote-card ws-closure"><div class="quote-head"><b>Project completed ✓</b>'
      +'<span class="badge">completed</span></div>'
      +'<p class="muted">Confirmed by '+esc(nameOf(w.completed_by))+' · '
      +esc(fmtTime(w.completed_at))+'. This record is read-only; agreement, deliveries, '
      +'messages and activity history are retained for both participants.</p>'
      +(w.completion_note?'<p>'+esc(w.completion_note).replace(/\n/g,'<br>')+'</p>':'')
      +(accepted.length?'<p><b>Accepted deliverables</b></p><ul class="ws-events">'
        +accepted.map(d=>'<li>v'+esc(d.version)+' — '+esc(d.title)
          +' <span class="muted">· approved</span></li>').join('')+'</ul>':'')
      +'</div>';
    const mine=(feedback||[]).find(f=>f.author_id===ctx.uid);
    if((feedback||[]).length)
      h+='<h4>Private feedback</h4>'+feedback.map(f=>'<div class="msg"><b>'
        +esc(nameOf(f.author_id))+'</b><p>'+esc(f.feedback).replace(/\n/g,'<br>')
        +'</p><p class="muted">'+esc(fmtTime(f.updated_at||f.created_at))
        +' · private to this project, never published or ranked</p></div>').join('');
    h+='<label>'+(mine?'Update your private feedback':'Leave private feedback (optional)')
      +'<textarea id="ws-feedback" maxlength="2000" placeholder="How did this project go?">'
      +esc(mine?mine.feedback:'')+'</textarea></label>'
      +'<p><button class="btn ghost" id="wsFeedbackBtn" type="button">Save Private Feedback</button></p>'
      +'<p id="ws-feedback-status" role="status"></p>';
  }else if(w.status==='cancelled'){
    h+='<div class="quote-card ws-closure"><div class="quote-head"><b>Project cancelled</b>'
      +'<span class="badge">cancelled</span></div>'
      +'<p class="muted">Requested by '+esc(nameOf(w.cancellation_requested_by))+' · '
      +esc(fmtTime(w.cancellation_requested_at))+'<br>Reason: '
      +esc(w.cancellation_reason||'')+'<br>Acknowledged by '
      +esc(nameOf(w.cancellation_responded_by))+' · '+esc(fmtTime(w.cancelled_at))
      +(w.cancellation_response_note?'<br>Response: '+esc(w.cancellation_response_note):'')
      +'</p><p class="muted">This record is read-only. Agreed history is retained; '
      +'no refund or settlement is performed in Phase 3.</p></div>';
  }else if(w.status==='cancellation_requested'){
    const mine=w.cancellation_requested_by===ctx.uid;
    h+='<div class="quote-card ws-closure"><div class="quote-head"><b>Cancellation requested</b>'
      +'<span class="badge">awaiting acknowledgment</span></div>'
      +'<p>'+esc(nameOf(w.cancellation_requested_by))+' requested cancellation · '
      +esc(fmtTime(w.cancellation_requested_at))+'</p>'
      +'<p><b>Reason:</b> '+esc(w.cancellation_reason||'')+'</p>'
      +'<p class="muted">Delivery submission and review are paused while this is pending; '
      +'messaging stays open so you can talk it through. Cancellation takes effect only '
      +'with mutual acknowledgment.</p>';
    if(mine)h+='<p class="muted">Waiting for '+esc(isCreator?e.client_name:e.creator_name)
      +' to acknowledge or decline. You cannot acknowledge your own request.</p>';
    else h+=(openIssues.length?'<p class="muted">An open project issue must be resolved or withdrawn before cancellation can be acknowledged.</p>':'')
      +'<label>Response note (optional)<textarea id="ws-cancel-note" maxlength="2000"></textarea></label>'
      +'<p><button class="btn primary" id="wsCancelAccept" type="button"'+(openIssues.length?' disabled title="Resolve the open project issue first"':'')+'>Acknowledge Cancellation</button> '
      +'<button class="btn ghost" id="wsCancelDecline" type="button">Decline — Continue Project</button></p>'
      +'<p id="ws-cancel-status" role="status"></p>';
    h+='</div>';
  }else if(w.status==='delivered'){
    if(isClient)
      h+=(openIssues.length?'<p class="muted">An open project issue must be resolved or withdrawn before completion.</p>':'')
        +'<p class="muted">All agreed milestones are approved. Confirm completion to close '
        +'this project into a read-only record.</p>'
        +'<label>Completion note (optional)<textarea id="ws-complete-note" maxlength="2000" placeholder="e.g. Final files received, thank you"></textarea></label>'
        +'<p><button class="btn primary" id="wsComplete" type="button"'+(openIssues.length?' disabled title="Resolve the open project issue first"':'')+'>Confirm Project Completion</button></p>'
        +'<p id="ws-complete-status" role="status"></p>';
    else h+='<p class="muted">All agreed milestones are approved. Waiting for '
      +esc(e.client_name)+' to confirm project completion.</p>';
  }else{
    h+='<details class="chat-quote"><summary>Request cancellation</summary>'
      +'<p class="muted">After agreement, cancellation needs a written reason and mutual '
      +'acknowledgment from the other participant. Agreed history is never deleted.</p>'
      +'<label>Cancellation reason<textarea id="ws-cancel-reason" maxlength="2000" placeholder="Why should this project be cancelled?"></textarea></label>'
      +'<p><button class="btn ghost" id="wsCancelRequest" type="button">Request Cancellation</button></p>'
      +'<p id="ws-cancel-status" role="status"></p></details>';
  }
  if((issues||[]).length)
    h+='<h4>Project issues</h4>'+issues.map(i=>'<div class="msg"><b>'
      +esc(i.category)+' issue</b> <span class="badge">'+esc(WS_STATUS[i.status]||i.status)+'</span>'
      +'<p>'+esc(i.reason).replace(/\n/g,'<br>')+'</p>'
      +'<p class="muted">Reported by '+esc(nameOf(i.reported_by))+' · '+esc(fmtTime(i.created_at))
      +(i.evidence_url&&/^https:\/\//i.test(i.evidence_url)
        ?' · <a href="'+esc(i.evidence_url)+'" target="_blank" rel="noopener noreferrer">Evidence link</a>':'')
      +(i.status!=='open'?' · '+esc(i.status)+' by '+esc(nameOf(i.resolved_by))+' · '
        +esc(fmtTime(i.resolved_at))+(i.resolution_note?' — '+esc(i.resolution_note):''):'')
      +'</p>'
      +(i.status==='open'&&w.status!=='completed'&&w.status!=='cancelled'
        ?'<label>Resolution note (optional)<input id="ws-issue-note-'+esc(i.id)+'" maxlength="2000"></label><p>'
         +(i.reported_by===ctx.uid
           ?'<button class="btn ghost" data-issue-withdraw="'+esc(i.id)+'" type="button">Withdraw Report</button>'
           :'<button class="btn ghost" data-issue-resolve="'+esc(i.id)+'" type="button">Mark Resolved</button>')
         +'</p><p id="ws-issue-status-'+esc(i.id)+'" role="status"></p>':'')
      +'</div>').join('');
  if(w.status!=='completed'&&w.status!=='cancelled')
  h+='<details class="chat-quote"><summary>Report a project issue</summary>'
    +'<p class="muted">Records the reason for both participants and pauses completion / '
    +'cancellation acknowledgment while open. No automatic refund or settlement is performed.</p>'
    +'<label>Category<select id="ws-issue-category">'
    +['delivery','quality','communication','scope','other'].map(c=>'<option>'+c+'</option>').join('')
    +'</select></label>'
    +'<label>Reason<textarea id="ws-issue-reason" maxlength="2000" placeholder="What happened?"></textarea></label>'
    +'<label>Evidence link (optional, https)<input id="ws-issue-evidence" maxlength="1000" placeholder="https://…"></label>'
    +'<p><button class="btn ghost" id="wsIssueReport" type="button">Report Issue</button></p>'
    +'<p id="ws-issue-status" role="status"></p></details>';
  return h;
}

function workspaceHtml(ctx,e,ws){
  const {w,milestones,deliveries,events}=ws;
  const approved=milestones.filter(m=>m.status==='approved').length;
  const latest=deliveries[0]||null;
  const isCreator=ctx.uid===e.creator_id,isClient=ctx.uid===e.client_id;
  const revLeft=Math.max(0,(w.revision_rounds_total||0)-(w.revisions_used||0));
  let h='<details class="chat-quote ws-panel" id="tmWorkspace" open>'
    +'<summary>Project Workspace</summary>'
    +'<p class="muted">Private workspace for you and '
    +esc(isCreator?e.client_name:e.creator_name)
    +'. Staging workspace — no payment is collected or released here; SafeStart remains a demonstration until real payments exist.</p>'
    +'<div class="ws-progress"><b>'+approved+' of '+milestones.length+' milestones approved</b>'
    +'<span class="badge">'+esc(WS_STATUS[w.status]||w.status)+'</span>'
    +'<span class="muted">Revision rounds: '+esc(w.revisions_used)+' of '
    +esc(w.revision_rounds_total)+' used</span></div>'
    +'<ol class="ws-milestones">'+milestones.map(m=>
      '<li><span>'+esc(m.title)+'</span><span class="badge">'
      +esc(WS_STATUS[m.status]||m.status)+'</span></li>').join('')+'</ol>';
  if(deliveries.length){
    h+='<h4>Delivery versions</h4>'+deliveries.map(d=>
      '<div class="quote-card ws-delivery"><div class="quote-head"><b>v'+esc(d.version)
      +' — '+esc(d.title)+'</b><span class="badge">'+esc(WS_STATUS[d.status]||d.status)
      +'</span></div><p class="muted">Submitted '+esc(fmtTime(d.created_at))
      +' by '+esc(e.creator_name)+'</p>'
      +(d.note?'<p>'+esc(d.note).replace(/\n/g,'<br>')+'</p>':'')
      +(d.delivery_url&&/^https:\/\//i.test(d.delivery_url)
        ?'<p><a href="'+esc(d.delivery_url)+'" target="_blank" rel="noopener noreferrer">Open private review link</a></p>':'')
      +(d.attachment_path?'<div class="attach-card"><span class="attach-icon" aria-hidden="true">\uD83D\uDCCE</span>'
        +'<span class="attach-info"><b>'+esc(d.attachment_name||'Delivery file')+'</b>'
        +'<small>'+esc([d.attachment_type||'',fmtSize(d.attachment_size)].filter(Boolean).join(' · ')||'Private file')+'</small></span>'
        +'<button class="btn ghost attach-dl" data-attach="'+esc(d.attachment_path)+'">Download</button></div>':'')
      +'</div>').join('');
  }else h+='<p class="muted">No delivery submitted yet. '
    +(isCreator?'Submit the first version below when it is ready for review.'
      :'The creator will submit the first version here.')+'</p>';
  if(isClient&&w.status==='in_review'&&latest&&latest.status==='in_review'){
    h+='<h4>Review v'+esc(latest.version)+'</h4>'
      +'<p class="muted">Approve this exact version, or request a revision with written feedback. '
      +revLeft+' included revision round'+(revLeft===1?'':'s')+' remaining.</p>'
      +'<label>Feedback (required for a revision)<textarea id="ws-review-note" maxlength="4000" placeholder="e.g. 00:15 — adjust the product logo timing"></textarea></label>'
      +'<p><button class="btn primary" id="wsApprove" type="button">Approve v'+esc(latest.version)+'</button> '
      +'<button class="btn ghost" id="wsRevise" type="button">Request Revision</button></p>'
      +'<p id="ws-review-status" role="status"></p>';
  }
  const pending=deliveries.find(d=>d.status==='in_review')||null;
  const openMilestones=milestones.filter(m=>m.status!=='approved');
  if(w.status==='completed'||w.status==='cancelled'){
    h+='<p class="muted">This project is '+esc(w.status)+' and read-only. '
      +'Delivery versions, agreement and activity history remain available below.</p>';
  }else if(w.status==='cancellation_requested'){
    h+='<p class="muted">Delivery submission and review are paused while cancellation '
      +'awaits mutual acknowledgment. Messaging stays open.</p>';
  }else if(isCreator&&w.status==='delivered'){
    h+='<h4>Project delivered</h4><p class="muted">All milestones are approved, so no new delivery versions can be submitted. '
      +'Waiting for the client to confirm completion below.</p>';
  }else if(isCreator&&!openMilestones.length){
    h+='<p class="muted">Every milestone is approved — there is nothing left to submit.</p>';
  }else if(isCreator){
    h+='<h4>Submit delivery version</h4>'
      +'<p class="muted">You stay in control of the creative process. '
      +(pending?'A version is awaiting client review: you can replace it with a newer version for the same milestone, or wait for the review before submitting for a different milestone. '
               :'Submitted versions cannot be edited, and approved milestones cannot be reopened.')
      +'</p>'
      +'<label>Milestone<select id="ws-milestone">'
      +milestones.map(m=>{
        const approved=m.status==='approved';
        const blockedByPending=pending&&pending.milestone_id!==m.id;
        const dis=approved||blockedByPending;
        const label=m.position+'. '+m.title+(approved?' (approved)':blockedByPending?' (review pending on another milestone)':'');
        return '<option value="'+esc(m.id)+'"'+(dis?' disabled':'')
          +(pending&&pending.milestone_id===m.id?' selected':'')+'>'+esc(label)+'</option>';
      }).join('')
      +'</select></label>'
      +'<label>Title<input id="ws-title" maxlength="300" placeholder="e.g. First cut"></label>'
      +'<label>Private review link (https)<input id="ws-url" maxlength="1000" placeholder="https://…"></label>'
      +'<label>Delivery notes<textarea id="ws-note" maxlength="4000" placeholder="What changed, what to check"></textarea></label>'
      +'<label>Attach delivery file (optional, max 10 MB)<input id="ws-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.mp4,.mov,.mp3,.wav,.txt,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"></label>'
      +'<p><button class="btn primary" id="wsSubmit" type="button">Submit Delivery</button></p>'
      +'<p id="ws-submit-status" role="status"></p>';
  }
  h+=closureHtml(ctx,e,ws);
  if(isCreator&&!['completed','cancelled','cancellation_requested'].includes(w.status)){
    h+='<h4>Status note</h4><label>Progress update for the client<textarea id="ws-status-note" maxlength="2000"></textarea></label>'
      +'<p><button class="btn ghost" id="wsNoteBtn" type="button">Add Status Note</button></p>'
      +'<p id="ws-note-status" role="status"></p>';
  }
  if(events.length)
    h+='<h4>Activity</h4><ul class="ws-events">'+events.map(ev=>
      '<li>'+esc(wsEventText(ev,e))+' <span class="muted">· '+esc(fmtTime(ev.created_at))+'</span></li>').join('')+'</ul>';
  return h+'</details>';
}
function bindWorkspace(box,ctx,e,ws){
  bindAttachButtons(box,ctx,e);
  const reload=()=>{if(isCurrentAuthContext(ctx)&&openThreadId===e.id)refreshOpenThread(ctx,e).catch(()=>openThread(e));};
  const review=async(decision)=>{
    const rctx=captureAuthContext(false);
    if(!rctx||rctx.uid!==ctx.uid||rctx.uid!==e.client_id||openThreadId!==e.id)return;
    const latest=ws.deliveries[0];if(!latest)return;
    const noteEl=$('ws-review-note'),st=$('ws-review-status');
    const note=noteEl?noteEl.value.trim():'';
    if(decision==='revision_requested'&&!note){
      if(st)st.textContent='Written feedback is required to request a revision.';return;}
    const opKey='review:'+rctx.uid+':'+e.id;
    if(wsOpsInFlight.has(opKey))return;
    wsOpsInFlight.add(opKey);
    if(st)st.textContent='Saving review…';
    try{
      const r=await sb.rpc('review_delivery',
        {p_delivery_id:latest.id,p_decision:decision,p_note:note||null});
      if(!isCurrentAuthContext(rctx)||openThreadId!==e.id)return;
      if(r.error){if(st)st.textContent='Review could not be saved: '+errText(r.error);return;}
      reload();
    }catch(err){
      if(isCurrentAuthContext(rctx)&&openThreadId===e.id&&st)
        st.textContent='Review could not be saved: '+errText(err);
    }finally{wsOpsInFlight.delete(opKey);}
  };
  const ap=$('wsApprove');if(ap)ap.onclick=()=>review('approved');
  const rv=$('wsRevise');if(rv)rv.onclick=()=>review('revision_requested');
  const submit=$('wsSubmit');
  if(submit)submit.onclick=async()=>{
    const sctx=captureAuthContext(false);
    if(!sctx||sctx.uid!==ctx.uid||sctx.uid!==e.creator_id||openThreadId!==e.id)return;
    const st=$('ws-submit-status');
    const title=$('ws-title').value.trim(),url=$('ws-url').value.trim(),
      note=$('ws-note').value.trim(),milestoneId=$('ws-milestone').value||null,
      file=$('ws-file').files[0]||null;
    if(!title){st.textContent='Add a delivery title.';return;}
    if(!url&&!file){st.textContent='Add a private review link or attach the delivery file.';return;}
    if(url&&!/^https:\/\/[^\s]+$/i.test(url)){st.textContent='Delivery link must be a valid https link.';return;}
    const prob=attachmentProblem(file);if(prob){st.textContent=prob;return;}
    const opKey='submit:'+sctx.uid+':'+e.id;
    if(wsOpsInFlight.has(opKey))return;
    // Idempotent retry: same form content reuses the submission id (and
    // uploaded path), so an ambiguous network failure cannot duplicate.
    const fileSig=file?[file.name,file.size,file.lastModified||0].join(':'):'';
    const key=JSON.stringify([sctx.uid,e.id,milestoneId,title,url,note,fileSig]);
    if(!pendingDelivery||pendingDelivery.key!==key)
      pendingDelivery={key,uid:sctx.uid,enquiryId:e.id,
        submissionId:(crypto.randomUUID?crypto.randomUUID()
          :'d'+Date.now()+'-'+Math.random().toString(16).slice(2)),
        path:null,uploaded:false};
    const pending=pendingDelivery;
    wsOpsInFlight.add(opKey);submit.disabled=true;st.textContent='Submitting…';
    try{
      if(file&&!pending.uploaded){
        if(!pending.path)
          pending.path=e.id+'/'+sctx.uid+'/'+pending.submissionId+'.'
            +file.name.split('.').pop().toLowerCase();
        const up=await sb.storage.from('project-attachments')
          .upload(pending.path,file,{contentType:attachmentMime(file),upsert:false});
        if(up.error&&!/already exists|duplicate/i.test(up.error.message||''))throw up.error;
        pending.uploaded=true;
      }
      if(!isCurrentAuthContext(sctx)||openThreadId!==e.id)return;
      const r=await sb.rpc('submit_delivery',{
        p_enquiry_id:e.id,p_milestone_id:milestoneId,p_title:title,
        p_delivery_url:url||null,p_note:note||null,
        p_attachment_path:pending.uploaded?pending.path:null,
        p_attachment_name:file?file.name:null,
        p_attachment_type:file?attachmentMime(file):null,
        p_attachment_size:file?file.size:null,
        p_client_submission_id:pending.submissionId});
      if(!isCurrentAuthContext(sctx)||openThreadId!==e.id)return;
      if(r.error){st.textContent='Delivery could not be submitted: '+errText(r.error)
        +' Your form is kept — try again.';return;}
      pendingDelivery=null;reload();
    }catch(err){
      if(isCurrentAuthContext(sctx)&&openThreadId===e.id)
        st.textContent='Delivery could not be submitted: '+errText(err)
          +' Your form is kept — try again.';
    }finally{wsOpsInFlight.delete(opKey);submit.disabled=false;}
  };

  // Phase 3F closure actions: DB RPCs enforce role/state; inline confirm first
  // for terminal transitions; form text kept on failure.
  const closureAction=async(key,statusId,confirmText,rpcName,args,anchor,confirmLabel)=>{
    const actx=captureAuthContext(false),st=statusId?$(statusId):null;
    if(!actx||actx.uid!==ctx.uid||openThreadId!==e.id){
      if(st)st.textContent='Account changed — action not taken.';return;}
    // Token of the cancellation request being responded to: a stale
    // response must never be applied over a newer request.
    const cancelToken=ws.w.cancellation_request_id||null; // immutable DB request id
    if(confirmText&&!await inlineConfirm(anchor,confirmText,confirmLabel))return;
    if(!isCurrentAuthContext(actx)||openThreadId!==e.id){
      if(st)st.textContent='Account changed — action not taken.';return;}
    const opKey=key+':'+actx.uid+':'+e.id;
    if(wsOpsInFlight.has(opKey))return; // repeated clicks: one RPC only
    const gen=(closureGenByEnquiry.get(e.id)||0)+1;
    closureGenByEnquiry.set(e.id,gen);
    wsOpsInFlight.add(opKey);if(st)st.textContent='Saving…';
    if(anchor)anchor.disabled=true;
    try{
      const r=await sb.rpc(rpcName,args);
      if(!isCurrentAuthContext(actx)||openThreadId!==e.id)return;
      if(r.error){if(st)st.textContent='Could not save: '+errText(r.error)+' Your text is kept — try again.';
        if(anchor&&document.contains(anchor))anchor.disabled=false;return;}
      if(gen!==closureGenByEnquiry.get(e.id))return; // newer action owns the UI
      // Fetch latest enquiry + workspace from Supabase; never reopen stale e.
      // If a newer cancellation request appeared meanwhile, fresh state wins.
      await refreshOpenThread(actx,e);
    }catch(err){
      if(isCurrentAuthContext(actx)&&openThreadId===e.id&&st)
        st.textContent='Could not save: '+errText(err)+' Your text is kept — try again.';
      if(anchor&&document.contains(anchor))anchor.disabled=false;
    }finally{wsOpsInFlight.delete(opKey);}
  };
  const completeBtn=$('wsComplete');
  if(completeBtn)completeBtn.onclick=()=>closureAction('complete','ws-complete-status',
    'Confirm project completion? The project becomes a read-only record for both participants. No payment is collected or released.',
    'complete_project',{p_enquiry_id:e.id,
      p_note:($('ws-complete-note')?$('ws-complete-note').value.trim():'')||null},
    completeBtn,'Yes, Complete Project');
  const cancelReq=$('wsCancelRequest');
  if(cancelReq)cancelReq.onclick=()=>{
    const reason=$('ws-cancel-reason')?$('ws-cancel-reason').value.trim():'';
    const st=$('ws-cancel-status');
    if(!reason){if(st)st.textContent='A written cancellation reason is required.';return;}
    closureAction('cancel-request','ws-cancel-status',
      'Request cancellation? The other participant must acknowledge before it takes effect. Delivery and review pause while pending.',
      'request_cancellation',{p_enquiry_id:e.id,p_reason:reason},
      cancelReq,'Yes, Request Cancellation');
  };
  const cancelAccept=$('wsCancelAccept');
  if(cancelAccept)cancelAccept.onclick=()=>closureAction('cancel-respond','ws-cancel-status',
    'Acknowledge cancellation? The project becomes a read-only cancelled record. No refund or settlement is performed.',
    'respond_cancellation',{p_enquiry_id:e.id,p_accept:true,p_request_id:ws.w.cancellation_request_id||null,
      p_note:($('ws-cancel-note')?$('ws-cancel-note').value.trim():'')||null},
    cancelAccept,'Yes, Acknowledge Cancellation');
  const cancelDecline=$('wsCancelDecline');
  if(cancelDecline)cancelDecline.onclick=()=>closureAction('cancel-respond','ws-cancel-status',
    'Decline cancellation and continue the project?',
    'respond_cancellation',{p_enquiry_id:e.id,p_accept:false,p_request_id:ws.w.cancellation_request_id||null,
      p_note:($('ws-cancel-note')?$('ws-cancel-note').value.trim():'')||null},
    cancelDecline,'Yes, Continue Project');
  const issueBtn=$('wsIssueReport');
  if(issueBtn)issueBtn.onclick=()=>{
    const reason=$('ws-issue-reason')?$('ws-issue-reason').value.trim():'';
    const evidence=$('ws-issue-evidence')?$('ws-issue-evidence').value.trim():'';
    const st=$('ws-issue-status');
    if(!reason){if(st)st.textContent='A written issue reason is required.';return;}
    if(evidence&&!/^https:\/\/[^\s]+$/i.test(evidence)){
      if(st)st.textContent='Evidence link must be a valid https link.';return;}
    closureAction('issue-report','ws-issue-status',null,'report_project_issue',
      {p_enquiry_id:e.id,p_category:$('ws-issue-category').value,
       p_reason:reason,p_evidence_url:evidence||null},issueBtn);
  };
  box.querySelectorAll('[data-issue-resolve],[data-issue-withdraw]').forEach(el=>{
    el.onclick=()=>{
      const id=el.dataset.issueResolve||el.dataset.issueWithdraw;
      const action=el.dataset.issueResolve?'resolved':'withdrawn';
      const noteEl=$('ws-issue-note-'+id);
      closureAction('issue-'+action,'ws-issue-status-'+id,
        action==='resolved'?'Mark this project issue resolved?':'Withdraw your issue report?',
        'resolve_project_issue',{p_issue_id:id,p_action:action,
          p_note:(noteEl?noteEl.value.trim():'')||null},
        el,action==='resolved'?'Yes, Mark Resolved':'Yes, Withdraw Report');
    };
  });
  const feedbackBtn=$('wsFeedbackBtn');
  if(feedbackBtn)feedbackBtn.onclick=()=>{
    const text=$('ws-feedback')?$('ws-feedback').value.trim():'';
    const st=$('ws-feedback-status');
    if(!text){if(st)st.textContent='Write your private feedback first.';return;}
    closureAction('feedback','ws-feedback-status',null,'submit_project_feedback',
      {p_enquiry_id:e.id,p_feedback:text},feedbackBtn);
  };

  const noteBtn=$('wsNoteBtn');
  if(noteBtn)noteBtn.onclick=async()=>{
    const nctx=captureAuthContext(false);
    if(!nctx||nctx.uid!==ctx.uid||nctx.uid!==e.creator_id||openThreadId!==e.id)return;
    const st=$('ws-note-status'),note=$('ws-status-note').value.trim();
    if(!note){st.textContent='Write the status note first.';return;}
    const opKey='note:'+nctx.uid+':'+e.id;
    if(wsOpsInFlight.has(opKey))return;
    wsOpsInFlight.add(opKey);st.textContent='Saving…';
    try{
      const r=await sb.rpc('add_workspace_note',{p_enquiry_id:e.id,p_note:note});
      if(!isCurrentAuthContext(nctx)||openThreadId!==e.id)return;
      if(r.error){st.textContent='Note could not be saved: '+errText(r.error);return;}
      reload();
    }catch(err){
      if(isCurrentAuthContext(nctx)&&openThreadId===e.id)
        st.textContent='Note could not be saved: '+errText(err);
    }finally{wsOpsInFlight.delete(opKey);}
  };
}
async function loadWorkspacePanel(ctx,e){
  const slot=$('tmWorkspaceSlot');if(!slot)return;
  slot.innerHTML='<details class="chat-quote ws-panel" open><summary>Project Workspace</summary>'
    +'<p class="muted">Loading workspace…</p></details>';
  try{
    const ws=await fetchWorkspace(ctx,e);
    if(!ws||!isCurrentAuthContext(ctx)||openThreadId!==e.id)return;
    const slot2=$('tmWorkspaceSlot');if(!slot2)return;
    slot2.innerHTML=workspaceHtml(ctx,e,ws);
    bindWorkspace(slot2,ctx,e,ws);
  }catch(err){
    if(!isCurrentAuthContext(ctx)||openThreadId!==e.id)return;
    const slot2=$('tmWorkspaceSlot');if(!slot2)return;
    slot2.innerHTML='<details class="chat-quote ws-panel" open><summary>Project Workspace</summary>'
      +'<p class="muted">Workspace could not be loaded: '+esc(errText(err))
      +' This is a loading problem, not an empty workspace. Messaging below still works.</p>'
      +'<button class="btn ghost" id="wsRetry" type="button">Try Again</button></details>';
    const rb=$('wsRetry');if(rb)rb.onclick=()=>loadWorkspacePanel(ctx,e);
  }
}

/* ===== Wiring ===== */
function bindNav(root=document){
  root.querySelectorAll('[data-nav]').forEach(el=>el.onclick=e=>{e.preventDefault();show(el.dataset.nav)});
}
function init(){
  $('catChips').innerHTML=CATS.map(c=>`<button class="chip${c==='All Work'?' active':''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $('sideCats').innerHTML=CATS.slice(1).map(c=>`<button data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  document.querySelectorAll('[data-cat]').forEach(el=>el.onclick=()=>{
    state.cat=el.dataset.cat;state.query='';state.feedShow=12;$('search').value='';
    document.querySelectorAll('#catChips .chip').forEach(ch=>ch.classList.toggle('active',ch.dataset.cat===state.cat));
    show('home');renderFeed();
  });
  $('pub-cat').innerHTML=CATS.slice(1).map(c=>`<option>${esc(c)}</option>`).join('');
  $('search').addEventListener('input',e=>{state.query=e.target.value.trim().toLowerCase();state.feedShow=12;
    if(state.query){state.cat='All Work'; // search is global: a selected category must not hide name/skill results
      document.querySelectorAll('#catChips .chip').forEach(ch=>ch.classList.toggle('active',ch.dataset.cat==='All Work'));}
    if($('view-home').hidden)show('home');renderFeed()});
  const wireFilter=(id,key)=>{const el=$(id);if(el)el.addEventListener('change',()=>{
    state.filters[key]=el.value;state.feedShow=12;if($('view-home').hidden)show('home');renderFeed();});};
  wireFilter('flt-skill','skill');wireFilter('flt-availability','availability');
  wireFilter('flt-language','language');wireFilter('flt-city','city');
  wireFilter('flt-rate','rate');wireFilter('flt-sort','sort');
  const fc=$('flt-clear');if(fc)fc.onclick=clearDiscoveryFilters;
  const fm=$('feedMore');if(fm)fm.onclick=()=>{state.feedShow+=12;renderFeed();};
  document.querySelectorAll('.role').forEach(el=>el.onclick=()=>{
    state.role=el.dataset.role;
    document.querySelectorAll('.role').forEach(r=>r.classList.toggle('active',r.dataset.role===state.role));
    const ru=$('rg-username'),rl=ru&&ru.closest('label'),rm=$('rg-username-msg');
    const showU=state.role==='Creator';
    if(rl){rl.hidden=!showU;rl.style.display=showU?'':'none';}
    if(rm){rm.hidden=!showU;rm.style.display=showU?'':'none';}
  });
  const wireUsernameCheck=(inputId,msgId,ownUsername)=>{
    const input=$(inputId),msg=$(msgId);if(!input||!msg)return;
    let timer=null,seq=0;
    input.addEventListener('input',()=>{
      clearTimeout(timer);const my=++seq;const u=normalizeUsername(input.value);
      if(!u){msg.textContent=msgId==='st-username-msg'&&state.profile&&state.profile.username?'Your portfolio link: '+profileShareUrl(state.profile.username):'';return}
      const problem=usernameProblem(u);if(problem){msg.textContent=problem;return}
      if(ownUsername&&state.profile&&u===state.profile.username){msg.textContent='This is your current username ✓';return}
      msg.textContent='Checking availability…';
      timer=setTimeout(async()=>{const ok=await usernameAvailable(u);
        if(my!==seq)return;
        msg.textContent=ok===true?'@'+u+' is available ✓':ok===false?'@'+u+' is already taken.':'Could not check availability right now — saving will verify it.';
      },400);
    });
  };
  wireUsernameCheck('rg-username','rg-username-msg',false);
  wireUsernameCheck('st-username','st-username-msg',true);
  const bdS=$('bdSaveBtn');if(bdS)bdS.onclick=()=>saveBuilder(false);
  const bdP=$('bdPublishBtn');if(bdP)bdP.onclick=()=>saveBuilder(true);
  const bdV=$('bdPreviewBtn');if(bdV)bdV.onclick=previewBuilder;
  // Track unsaved edits continuously, so leaving and returning to the
  // Builder (not only via Preview) never silently discards them.
  document.querySelectorAll('#view-builder input,#view-builder textarea,#view-builder select').forEach(el=>{
    el.addEventListener('input',snapshotBuilderForm);
    el.addEventListener('change',snapshotBuilderForm);
  });
  $('siBtn').onclick=signIn;$('rgBtn').onclick=register;$('googleBtn').onclick=google;
  $('forgotBtn').onclick=openRecovery;$('rcSendBtn').onclick=sendRecovery;$('rcUpdateBtn').onclick=updatePassword;$('logoutBtn').onclick=logout;const mOut=$('mobileLogoutBtn');if(mOut)mOut.onclick=logout;const fb=$('fbBtn');if(fb)fb.onclick=sendFeedback;$('pubBtn').onclick=publish;$('stBtn').onclick=saveSettings;const stPass=$('stPassBtn');if(stPass)stPass.onclick=changePassword;
  const mine=()=>{if(requireAuth())openProfile(state.user.id)};
  $('myProfileBtn').onclick=mine;$('mobileProfileBtn').onclick=mine;
  bindNav();
  // Never await Supabase calls inside onAuthStateChange (auth lock deadlock risk): defer all work.
  sb.auth.onAuthStateChange((event)=>{setTimeout(()=>{if(event==='PASSWORD_RECOVERY'){isRecoverySession=true;show('recovery');$('rc-msg').textContent='Set your new password below.'}if(event==='SIGNED_OUT')isRecoverySession=false;refreshAuth()},0)});
  const sharedUser=new URLSearchParams(location.search).get('u');
  checkRecoveryHash();refreshAuth().then(async()=>{await loadCreators();await loadWorks();
    if(await resumePendingDiscuss())return;
    if(sharedUser)await openProfileByUsername(sharedUser);});
}
document.addEventListener('DOMContentLoaded',init);
