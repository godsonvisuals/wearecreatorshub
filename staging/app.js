'use strict';
/* ===== Config ===== */
const SUPABASE_URL='https://xeipjbfdqdfwfnjoueur.supabase.co';
const SUPABASE_KEY='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const CATS=['All Work','Video Editing','AI Commercials','Animation','Design','Wedding Films','Music Video','Photography','Motion Graphics','Color Grading','Thumbnail Design','3D & VFX','Web Design','Art','Script Writing'];

/* ===== State (auth only from Supabase session) ===== */
const state={user:null,profile:null,profileError:'',works:[],creators:[],cat:'All Work',query:'',role:'Creator'};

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
  const m=String(link).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]+)/);
  if(m)return 'https://img.youtube.com/vi/'+m[1]+'/hqdefault.jpg';
  const d=String(link).match(/drive\.google\.com\/file\/d\/([\w-]+)/);
  if(d)return 'https://drive.google.com/thumbnail?id='+d[1]+'&sz=w640';
  return '';
}
function embedFor(link){
  const m=String(link).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]+)/);
  if(m)return 'https://www.youtube.com/embed/'+m[1];
  const v=String(link).match(/vimeo\.com\/(\d+)/);
  if(v)return 'https://player.vimeo.com/video/'+v[1];
  const d=String(link).match(/drive\.google\.com\/file\/d\/([\w-]+)/);
  if(d)return 'https://drive.google.com/file/d/'+d[1]+'/preview';
  return null;
}
const $=id=>document.getElementById(id);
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
 creative:{label:'Creative',sub:'Play / Studio',mode:'light',accent:'#FF6433'},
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
function pfOnAccent(hex){const n=parseInt(hex.slice(1),16),r=n>>16&255,g=n>>8&255,b=n&255;
 return (0.299*r+0.587*g+0.114*b)>150?'#171717':'#FFFFFF';}
function safeImageUrl(raw){try{const u=new URL(String(raw||'').trim());
 return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return ''}}
function pfWrapClass(p){return 'pf-wrap pf-theme-'+pfThemeOf(p)+' pf-mode-'+pfModeOf(p)
 +' pf-layout-'+pfLayoutOf(p)+(pfFontOf(p)?' pf-font-'+pfFontOf(p):'');}
function pfWrapStyle(p){const a=pfAccentOf(p);return '--pf-accent:'+a+';--pf-on-accent:'+pfOnAccent(a);}

let enquiryInFlight=false;
let publishInFlight=false;
let isRecoverySession=false; // true only from a recovery link / PASSWORD_RECOVERY event
let refreshAuthPromise=null,refreshAuthQueued=false;
const ENQUIRY_DUPLICATE_WINDOW_MS=15000; // accidental-duplicate guard only: exact repeats are allowed again after 15s
const sentEnquiryKeys=new Map(); // enquiry key -> timestamp (ms) of last successful send, per account; cleared on logout
let creatorsError='';
const errText=e=>(e&&e.message)?e.message:'Network error — please check your connection and try again.';
function syncCreatorNames(){ // keep work cards in step with the freshest known profile names
  const names=new Map(state.creators.map(c=>[c.id,c.name]));
  if(state.profile)names.set(state.profile.id,state.profile.name);
  state.works.forEach(w=>{if(names.has(w.creator_id))w.creator_name=names.get(w.creator_id)});
}

/* ===== UI navigation ===== */
function show(view){
  if(view!=='portfolio')document.body.classList.remove('portfolio-mode','pf-light');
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
  if(view==='enquiries')loadEnquiries();
  if(view==='settings')fillSettings();
  if(view==='creators'){renderCreators();loadCreators().then(renderCreators);}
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
    await refreshAuth();show('home');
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
      $('rg-pass').value='';await refreshAuth();show('home');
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
  clearSettingsFields();clearPasswordFields();
  state.query='';state.cat='All Work';
  const search=$('search');if(search)search.value='';
  document.querySelectorAll('#catChips .chip').forEach(ch=>ch.classList.toggle('active',ch.dataset.cat==='All Work'));
  const enq=$('enquiryList');if(enq)enq.innerHTML='';
  sentEnquiryKeys.clear(); // repeat-enquiry timestamps never survive logout
  enquiryInFlight=false;publishInFlight=false;isRecoverySession=false;
  renderFeed();
}
function clearLocalAuth(){state.user=null;state.profile=null;state.profileError='';clearDrafts();try{localStorage.removeItem('wach_intended_role');Object.keys(localStorage).filter(k=>/^sb-xeipjbfdqdfwfnjoueur-auth-token/.test(k)).forEach(k=>localStorage.removeItem(k))}catch{}renderAuth()}
async function attemptSignOut(){
  try{const {error}=await sb.auth.signOut();return error||null}
  catch(e){return e instanceof Error?e:new Error(String(e))}
}
async function logout(){
  const out=$('logoutBtn'),mOut=$('mobileLogoutBtn');
  if(out)out.disabled=true;if(mOut)mOut.disabled=true;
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
  try{
    const {data,error}=await sb.from('public_works').select('*').order('created_at',{ascending:false});
    if(error)throw error;
    state.works=data||[];syncCreatorNames();renderFeed();
  }catch(e){$('feedMsg').textContent='Could not load work: '+errText(e);} // keep any works already shown
}
async function loadCreators(){
  try{
    const {data,error}=await sb.from('public_profiles').select('*').eq('role','Creator').order('created_at',{ascending:false});
    if(error)throw error;
    state.creators=data||[];creatorsError='';syncCreatorNames();
  }catch(e){creatorsError='Could not load creators: '+errText(e);$('feedMsg').textContent=creatorsError;}
}
function filteredWorks(){
  return state.works.filter(w=>
    (state.cat==='All Work'||w.category===state.cat)&&
    (!state.query||(w.title+' '+w.creator_name+' '+w.category).toLowerCase().includes(state.query)));
}
function cardHtml(w){
  const thumb=esc(safeThumbUrl(w.thumb)||safeThumbUrl(thumbFor(w.link||'')));
  return `<button class="card" data-work="${esc(w.id)}">
    <div class="thumb" ${thumb?`style="background-image:url('${thumb}')`:''}></div>
    <div class="info"><div class="tag">${esc(w.category)}</div><h3>${esc(w.title)}</h3>
    <p class="muted">${esc(w.creator_name)}${w.available?' · <span style="color:#C8F539">● Available</span>':''}</p></div></button>`;
}
function renderFeed(){
  const list=filteredWorks();
  $('feedMsg').textContent=list.length?list.length+' work(s)':'No work found here yet. Try another category or search.';
  $('grid').innerHTML=list.map(cardHtml).join('');
  $('grid').querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>openWork(el.dataset.work));
}
async function openWork(id){
  let w=state.works.find(x=>String(x.id)===String(id));
  try{ // fresh row so title/creator_name/available are never stale
    const {data,error}=await sb.from('public_works').select('*').eq('id',id).maybeSingle();
    if(error)throw error;
    if(!data){alert('This work is no longer available.');await loadWorks();show('home');return}
    w=data;
    const i=state.works.findIndex(x=>String(x.id)===String(id));
    if(i>=0)state.works[i]=w;else state.works.unshift(w);
    syncCreatorNames();
  }catch(e){if(!w){alert('Could not load this work: '+errText(e));return}} // fall back to cached copy on network failure
  if(!w)return;
  const embed=embedFor(w.link||''),own=state.user&&state.user.id===w.creator_id;
  $('view-work').innerHTML=`<button class="link" data-nav="home">← Back</button>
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
  show('work');bindNav($('view-work'));
  $('wProfile').onclick=()=>openProfile(w.creator_id);
  if(own){$('wDelete').onclick=()=>deleteWork(w.id);$('wEdit').onclick=()=>editWork(w);}
  else if($('wDiscuss'))$('wDiscuss').onclick=()=>openDiscuss(w.creator_id,w.creator_name);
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
async function deleteWork(id){
  if(!confirm('Delete this work?'))return;
  try{
    const {data:rows,error}=await sb.from('works').delete().eq('id',id).eq('creator_id',state.user.id).select('id');
    if(error){alert('Delete failed: '+error.message);return}
    if(!rows||!rows.length){alert('Delete failed: this work was not deleted (it may already be gone).');await loadWorks();show('home');return}
    await loadWorks();show('home');
  }catch(e){alert('Delete failed: '+errText(e));}
}
async function editWork(w){
  const title=prompt('New title',w.title);if(!title||!title.trim())return;
  try{
    const {data:rows,error}=await sb.from('works').update({title:title.trim()}).eq('id',w.id).eq('creator_id',state.user.id).select('id,title');
    if(error){alert('Edit failed: '+error.message);return}
    if(!rows||!rows.length){alert('Edit failed: this work was not updated (it may already be gone).');await loadWorks();show('home');return}
    if(rows[0].title!==title.trim()){alert('Edit saved but verification did not match — please reopen the work.');}
    await loadWorks();openWork(w.id);
  }catch(e){alert('Edit failed: '+errText(e));}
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
    else{alert('Could not load this profile: '+errText(e));return}
  }
  if(!p){alert('Profile not found');return}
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
       ${!own&&(!state.profile||isClient())?'<button class="btn primary" id="pDiscuss">Discuss Project</button>':''}`}
   ${own?'<button class="btn ghost" data-nav="settings">Edit Profile / Settings</button>':''}
   ${client?'':`<h3>Portfolio</h3>${worksError?'<p class="muted">Could not refresh this portfolio: '+esc(worksError)+' Showing the last loaded work.</p>':''}<div class="grid">${mine.length?mine.map(cardHtml).join(''):'<p class="muted">No work published yet.</p>'}</div>`}`;
  show('profile');bindNav($('view-profile'));
  $('view-profile').querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>openWork(el.dataset.work));
  const d=$('pDiscuss');if(d)d.onclick=()=>openDiscuss(p.id,p.name);
  const site=$('pSite');if(site)site.onclick=()=>openPortfolioByUsername(p.username);
  const sh=$('pShare');if(sh)sh.onclick=async()=>{const url=profileShareUrl(p.username);
    try{await navigator.clipboard.writeText(url);sh.textContent='Link Copied ✓';}
    catch{prompt('Copy your portfolio link',url);}};
}
async function openPortfolioByUsername(raw){ // Phase 2B: personal portfolio website, public ?u=username
  const u=normalizeUsername(raw);
  const box=$('view-portfolio');
  const fail=msg=>{document.body.classList.remove('pf-light');document.body.classList.add('portfolio-mode');box.innerHTML='<div class="pf-hero"><p class="tag">We Are Creators</p><h1>Portfolio not found</h1><p class="muted">'+esc(msg)+'</p><button class="btn primary" data-nav="home">Explore Creators</button></div>';show('portfolio');document.body.classList.add('portfolio-mode');bindNav(box);return false;};
  if(!u||usernameProblem(u))return fail('This portfolio address is not valid.');
  let p,mine=[],worksError='';
  try{
    const {data,error}=await sb.from('public_profiles').select('*').eq('username',u).maybeSingle();
    if(error)throw error;
    p=data;
    if(p){const {data:ws,error:we}=await sb.from('public_works').select('*').eq('creator_id',p.id).order('created_at',{ascending:false});
      if(we)worksError=we.message;else mine=(ws||[]).map(w=>({...w,creator_name:p.name}));}
  }catch(e){return fail('Could not load this portfolio: '+errText(e));}
  if(!p)return fail('No creator found for @'+u+'.');
  document.title=p.name+' — We Are Creators';
  const own=state.user&&state.user.id===p.id;
  const cats=['All Work',...new Set(mine.map(w=>w.category).filter(Boolean))];
  const discussBtn=own?'<button class="btn ghost" data-nav="settings">Edit Profile / Settings</button>'
    :isClient()?'<button class="btn primary" id="pfDiscuss">Discuss Project</button>'
    :!state.profile?'<button class="btn primary" id="pfDiscuss">Discuss Project</button>'
    :'<span class="muted">Project discussions are initiated by client accounts.</span>';
  const cover=safeImageUrl(p.cover_url),logo=safeImageUrl(p.logo_url);
  const workSec=`<div class="pf-sec" id="pf-work"><h2>Selected <em>works</em></h2>
    ${worksError?'<p class="muted">Could not refresh selected works: '+esc(worksError)+'</p>':''}
    <div class="chips" id="pfCats">${cats.map((c,i)=>'<button class="chip'+(i===0?' active':'')+'" data-pfcat="'+esc(c)+'">'+esc(c)+'</button>').join('')}</div>
    <div class="grid" id="pfGrid"></div></div>`;
  const aboutSec=`<div class="pf-sec" id="pf-about"><h2>About</h2>
    ${p.about?'<p class="muted">'+esc(p.about)+'</p>':'<p class="muted">Creator on We Are Creators.</p>'}
    <div class="rate">${p.skills?'<div><b>'+esc(p.skills)+'</b><span>Skills</span></div>':''}
    ${p.languages?'<div><b>'+esc(p.languages)+'</b><span>Languages</span></div>':''}
    ${p.show_rates&&p.rate?'<div><b>'+esc(p.rate)+'</b><span>Starting rate</span></div>':''}
    ${p.category?'<div><b>'+esc(p.category)+'</b><span>Category</span></div>':''}</div></div>`;
  box.innerHTML=`<div class="${pfWrapClass(p)}" style="${pfWrapStyle(p)}"><div class="pf-inner">
   <div class="pf-nav"><b>${logo?'<img class="pf-logo" src="'+esc(logo)+'" alt="" referrerpolicy="no-referrer">':''}${esc(p.name)}</b><nav><a class="link" href="#pf-work">Work</a><a class="link" href="#pf-about">About</a>${discussBtn}</nav></div>
   ${cover?'<img class="pf-cover" src="'+esc(cover)+'" alt="" referrerpolicy="no-referrer">':''}
   <div class="pf-hero"><p class="tag">@${esc(p.username)}${p.show_city&&p.city?' · '+esc(p.city):''}${p.available?' · ● Available now':''}</p>
    <h1>${esc(p.name)}</h1>${p.headline?'<p class="pf-head">'+esc(p.headline)+'</p>':''}
    ${p.about?'<p class="muted">'+esc(p.about)+'</p>':''}
    <p>${discussBtn} <button class="btn ghost" id="pfShare">Copy Portfolio Link</button></p></div>
   ${pfSectionsOf(p)==='about-work'?aboutSec+workSec:workSec+aboutSec}
   <div class="pf-foot"><span>Powered by We Are Creators ✦</span><button class="link" data-nav="home">Explore the Hub</button></div>
  </div></div>`;
  document.body.classList.toggle('pf-light',pfModeOf(p)==='light');
  document.body.classList.add('portfolio-mode');show('portfolio');document.body.classList.add('portfolio-mode');bindNav(box);
  const renderWorks=cat=>{const list=cat==='All Work'?mine:mine.filter(w=>w.category===cat);
    $('pfGrid').innerHTML=list.length?list.map(cardHtml).join(''):'<p class="muted">No work published yet.</p>';
    $('pfGrid').querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>openWork(el.dataset.work));};
  renderWorks('All Work');
  box.querySelectorAll('[data-pfcat]').forEach(el=>el.onclick=()=>{box.querySelectorAll('[data-pfcat]').forEach(c=>c.classList.toggle('active',c===el));renderWorks(el.dataset.pfcat);});
  box.querySelectorAll('#pfDiscuss').forEach(d=>d.onclick=()=>{
    if(isClient()){openDiscuss(p.id,p.name);return;}
    // Guest: Discuss Project is client-only — sign in as Client first.
    state.role='Client';document.querySelectorAll('.role').forEach(r=>r.classList.toggle('active',r.dataset.role==='Client'));
    show('signin');$('si-msg').textContent='Sign in with a Client account to discuss a project with '+p.name+'.';});
  const sh=$('pfShare');if(sh)sh.onclick=async()=>{const url=profileShareUrl(p.username);
    try{await navigator.clipboard.writeText(url);sh.textContent='Link Copied ✓';}catch{prompt('Copy portfolio link',url);}};
  return true;
}
async function openProfileByUsername(raw){return openPortfolioByUsername(raw);}
function renderCreators(){
  $('creatorList').innerHTML=(creatorsError?'<p class="muted">'+esc(creatorsError)+'</p>':'')+(state.creators.length?state.creators.map(c=>
   `<button class="card" data-creator="${esc(c.id)}"><div class="info"><div class="tag">${esc(c.category||'Creator')}</div>
    <h3>${esc(c.name)}</h3><p class="muted">${c.username?'@'+esc(c.username)+' · ':''}${c.headline?esc(c.headline)+' · ':''}${c.show_city?esc(c.city||''):''}${c.available?' · ● Available':''}</p></div></button>`).join('')
   :'<p class="muted">First creators are joining soon.</p>');
  $('creatorList').querySelectorAll('[data-creator]').forEach(el=>el.onclick=()=>openProfile(el.dataset.creator));
}

/* ===== Enquiries (participant IDs) ===== */
function openDiscuss(creatorId,creatorName){
  if(!requireAuth())return;
  if(!isClient()){alert('Only client accounts can start a project discussion. Creator-to-creator enquiries are not allowed.');return}
  if(state.user.id===creatorId){alert('You cannot discuss a project with yourself.');return}
  $('view-discuss').innerHTML=`<button class="link" data-nav="home">← Back</button>
   <h2>Discuss Project with ${esc(creatorName)}</h2>
   <label>What do you need? *<input id="dq-need"></label>
   <label>Budget<select id="dq-budget"><option>₹2,000–5,000</option><option selected>₹5,000–15,000</option><option>₹15,000–50,000</option><option>₹50,000+</option></select></label>
   <label>Timeline<select id="dq-time"><option>1 week</option><option selected>1–2 weeks</option><option>1 month</option></select></label>
   <label>Message<textarea id="dq-msg"></textarea></label>
   <button class="btn primary" id="dqBtn">Send Enquiry ✦</button><p id="dq-status" role="status"></p>`;
  show('discuss');bindNav($('view-discuss'));
  $('dqBtn').onclick=async()=>{
    if(enquiryInFlight)return;
    if(!isClient()){$('dq-status').textContent='Only client accounts can send enquiries.';return}
    const need=$('dq-need').value.trim(),budget=$('dq-budget').value,
          timeline=$('dq-time').value,message=$('dq-msg').value.trim();
    if(!need){$('dq-status').textContent='Tell us what you need.';return}
    // Accidental-duplicate guard only: block an exact repeat within 15s of the
    // last successful send; a legitimate repeat after that window is allowed.
    const key=JSON.stringify([state.user.id,creatorId,need,budget,timeline,message]);
    const lastSentAt=sentEnquiryKeys.get(key);
    if(lastSentAt!==undefined&&Date.now()-lastSentAt<ENQUIRY_DUPLICATE_WINDOW_MS){$('dq-status').textContent='You just sent this exact enquiry. Please wait a few seconds before sending it again.';return}
    enquiryInFlight=true;$('dqBtn').disabled=true;$('dq-status').textContent='Sending…';
    try{
      const {data:rows,error}=await sb.from('enquiries').insert({client_id:state.user.id,creator_id:creatorId,
        client_name:state.profile.name,creator_name:creatorName,need,budget,timeline,message}).select('id');
      if(error){$('dqBtn').disabled=false;$('dq-status').textContent='Enquiry failed: '+error.message;return}
      if(!rows||!rows.length){$('dqBtn').disabled=false;$('dq-status').textContent='Enquiry failed: no enquiry row was created. Please try again.';return}
      sentEnquiryKeys.set(key,Date.now());
      $('view-discuss').innerHTML='<h2>Enquiry <em>sent.</em></h2><p class="muted">The creator will review and send a quotation.</p>';
    }catch(e){const b=$('dqBtn'),s=$('dq-status');if(b)b.disabled=false;if(s)s.textContent='Enquiry failed: '+errText(e);}
    finally{enquiryInFlight=false;}
  };
}
async function loadEnquiries(){
  const box=$('enquiryList');
  if(!state.user){box.innerHTML='<p class="muted">Sign in to see your enquiries.</p>';return}
  let data;
  try{
    const r=await sb.from('enquiries').select('*').order('created_at',{ascending:false});
    if(r.error)throw r.error;
    data=r.data||[];
  }catch(e){box.innerHTML='<p class="muted">Could not load enquiries: '+esc(errText(e))+'</p>';return}
  box.innerHTML=data.length?data.map(e=>`<div class="msg"><b>${esc(e.client_name)} → ${esc(e.creator_name)}</b>
    <p>${esc(e.need)} · ${esc(e.budget)} · ${esc(e.timeline)}</p><p class="muted">${esc(e.message||'')}</p>
    ${e.reply?'<p>Reply: '+esc(e.reply)+'</p>':''}${e.quotation?'<p>Quotation: '+esc(e.quotation)+'</p>':''}
    ${e.creator_id===state.user.id?`<button class="btn ghost" data-reply="${esc(e.id)}">Reply / Quotation</button>`:''}</div>`).join('')
    :'<p class="muted">No enquiries yet.</p>';
  box.querySelectorAll('[data-reply]').forEach(el=>el.onclick=async()=>{
    const reply=prompt('Reply');if(reply===null)return;
    const quotation=prompt('Quotation (optional)','')||'';
    try{
      const {data:rows,error}=await sb.from('enquiries').update({reply,quotation})
        .eq('id',el.dataset.reply).eq('creator_id',state.user.id).select('id,reply,quotation');
      if(error){alert('Reply failed: '+error.message);return}
      if(!rows||!rows.length){alert('Reply failed: this enquiry was not updated (it may no longer exist).');loadEnquiries();return}
      if(rows[0].reply!==reply||(rows[0].quotation||'')!==quotation)alert('Reply saved but verification did not match — please reopen Enquiries.');
      loadEnquiries();
    }catch(e){alert('Reply failed: '+errText(e));}
  });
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
  if(!isClient)fillThemeSettings(p);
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
  const patch=client
    ?{name:$('st-name').value.trim(),company:$('st-company').value.trim(),city:$('st-city').value.trim(),
      phone:$('st-phone').value.trim(),about:$('st-about').value.trim()}
    :{name:$('st-name').value.trim(),username:normalizeUsername($('st-username').value)||null,
      headline:$('st-headline').value.trim(),skills:$('st-skills').value.trim(),about:$('st-about').value.trim(),
      city:$('st-city').value.trim(),languages:$('st-lang').value.trim(),
      rate:$('st-rate').value.trim(),available:$('st-available').checked,
      show_city:$('st-showcity').checked,show_rates:$('st-showrates').checked,...themeDraft()};
  if(!patch.name){$('st-msg').textContent='Name required.';return}
  if(!client){
    if(state.profile.username&&!patch.username){$('st-msg').textContent='Your username cannot be removed. You can change it to another available username.';return}
    const up=usernameProblem(patch.username||'');if(up){$('st-msg').textContent=up;return}
    if(patch.headline.length>120){$('st-msg').textContent='Headline must be 120 characters or less.';return}
    if(patch.skills.length>300){$('st-msg').textContent='Skills must be 300 characters or less.';return}
    if(patch.cover_url&&!safeImageUrl(patch.cover_url)){$('st-msg').textContent='Cover image must be a valid https URL.';return}
    if(patch.logo_url&&!safeImageUrl(patch.logo_url)){$('st-msg').textContent='Logo image must be a valid https URL.';return}
  }
  $('stBtn').disabled=true;$('st-msg').textContent='Saving…';
  if(!client&&patch.username&&patch.username!==state.profile.username
     &&await usernameAvailable(patch.username)===false){
    $('stBtn').disabled=false;$('st-msg').textContent='That username is already taken. Please choose another.';return;
  }
  let fields=Object.keys(patch),themeDeferred=false;
  const matches=row=>!!row&&fields.every(f=>(row[f]??'')===(patch[f]??'')||String(row[f]??'')===String(patch[f]??''));
  try{
    let {data:rows,error}=await sb.from('profiles').update(patch).eq('id',state.user.id)
      .select('id,'+fields.join(','));
    if(error&&!client&&/theme|cover_url|logo_url|column|schema cache/i.test(error.message)){
      // Theme columns not migrated yet: Phase 1/2A settings must still save.
      const base={...patch};['theme','theme_mode','theme_accent','theme_font','theme_layout','theme_sections','cover_url','logo_url'].forEach(k=>delete base[k]);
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
    $('st-msg').textContent=ok?('Settings saved ✓'+(themeDeferred?' Theme choices will apply once the theme update is live.':'')+(we?' (work cards will sync on next publish: '+errText(we)+')':'')):'Saved, but verification did not match — please reopen Settings and check every field.';
  }catch(e){$('st-msg').textContent='Save failed: '+errText(e);}
  finally{$('stBtn').disabled=false;}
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

/* ===== Wiring ===== */
function bindNav(root=document){
  root.querySelectorAll('[data-nav]').forEach(el=>el.onclick=e=>{e.preventDefault();show(el.dataset.nav)});
}
function init(){
  $('catChips').innerHTML=CATS.map(c=>`<button class="chip${c==='All Work'?' active':''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $('sideCats').innerHTML=CATS.slice(1).map(c=>`<button data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  document.querySelectorAll('[data-cat]').forEach(el=>el.onclick=()=>{
    state.cat=el.dataset.cat;state.query='';$('search').value='';
    document.querySelectorAll('#catChips .chip').forEach(ch=>ch.classList.toggle('active',ch.dataset.cat===state.cat));
    show('home');renderFeed();
  });
  $('pub-cat').innerHTML=CATS.slice(1).map(c=>`<option>${esc(c)}</option>`).join('');
  $('search').addEventListener('input',e=>{state.query=e.target.value.trim().toLowerCase();if($('view-home').hidden)show('home');renderFeed()});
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
  $('siBtn').onclick=signIn;$('rgBtn').onclick=register;$('googleBtn').onclick=google;
  $('forgotBtn').onclick=openRecovery;$('rcSendBtn').onclick=sendRecovery;$('rcUpdateBtn').onclick=updatePassword;$('logoutBtn').onclick=logout;const mOut=$('mobileLogoutBtn');if(mOut)mOut.onclick=logout;const fb=$('fbBtn');if(fb)fb.onclick=sendFeedback;$('pubBtn').onclick=publish;$('stBtn').onclick=saveSettings;const stPass=$('stPassBtn');if(stPass)stPass.onclick=changePassword;
  const mine=()=>{if(requireAuth())openProfile(state.user.id)};
  $('myProfileBtn').onclick=mine;$('mobileProfileBtn').onclick=mine;
  bindNav();
  // Never await Supabase calls inside onAuthStateChange (auth lock deadlock risk): defer all work.
  sb.auth.onAuthStateChange((event)=>{setTimeout(()=>{if(event==='PASSWORD_RECOVERY'){isRecoverySession=true;show('recovery');$('rc-msg').textContent='Set your new password below.'}if(event==='SIGNED_OUT')isRecoverySession=false;refreshAuth()},0)});
  const sharedUser=new URLSearchParams(location.search).get('u');
  checkRecoveryHash();refreshAuth().then(async()=>{await loadCreators();await loadWorks();
    if(sharedUser)await openProfileByUsername(sharedUser);});
}
document.addEventListener('DOMContentLoaded',init);
