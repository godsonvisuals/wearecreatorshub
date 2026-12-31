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
let enquiryInFlight=false;

/* ===== UI navigation ===== */
function show(view){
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
  if(view==='creators')renderCreators();
}
function requireAuth(next){
  if(state.user)return true;
  show('signin');$('si-msg').textContent='Please sign in first.';return false;
}

/* ===== Auth ===== */
async function refreshAuth(){
  const {data}=await sb.auth.getUser();
  state.user=data.user||null;state.profile=null;state.profileError='';
  if(state.user){
    const {data:p,error:pe}=await sb.from('profiles').select('*').eq('id',state.user.id).maybeSingle();
    if(pe)state.profileError='Profile could not be loaded: '+pe.message;
    state.profile=p||null;
    if(!state.profile&&!pe){ // first login after email verification / Google OAuth: create from preserved metadata
      const md=state.user.user_metadata||{};
      let intended='';try{intended=localStorage.getItem('wach_intended_role')||''}catch{}
      const role=['Creator','Client'].includes(md.role)?md.role:(['Creator','Client'].includes(intended)?intended:'Creator');
      const name=md.name||md.full_name||state.user.email?.split('@')[0]||'Creator';
      const {data:np,error:ie}=await sb.from('profiles').insert({id:state.user.id,name,role,city:md.city||''}).select().single();
      if(ie||!np){state.profile=null;state.profileError='Profile setup failed'+(ie?': '+ie.message:'')+'. Please sign out and try again, or contact support via Give Feedback.';}
      else{state.profile=np;try{localStorage.removeItem('wach_intended_role')}catch{}}
    }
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
  const {error}=await sb.auth.signInWithPassword({email,password:pass});
  if(error){msg.textContent=error.message;return} // no local login state on failure
  await refreshAuth();show('home');
}
async function register(){
  const name=$('rg-name').value.trim(),email=$('rg-email').value.trim(),
        city=$('rg-city').value.trim(),pass=$('rg-pass').value,msg=$('rg-msg');
  if(!name||!email.includes('@')||pass.length<8){msg.textContent='Name, valid email and 8+ character password required.';return}
  const {data,error}=await sb.auth.signUp({email,password:pass,options:{data:{name,role:state.role,city},emailRedirectTo:location.origin+location.pathname}});
  if(error){msg.textContent=error.message;return}
  if(data.user&&data.session){
    const {error:pe}=await sb.from('profiles').insert({id:data.user.id,name,role:state.role,city});
    if(pe){msg.textContent='Account created but profile failed: '+pe.message;return}
    await refreshAuth();show('home');
  }else msg.textContent='Account created as '+state.role+'. Check your email to confirm — your name and role are preserved — then sign in.';
}
async function google(){try{localStorage.setItem('wach_intended_role',state.role)}catch{}await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}})}
function clearSettingsFields(){
  ['st-name','st-city','st-lang','st-rate'].forEach(id=>{const el=$(id);if(el)el.value=''});
  ['st-available','st-showcity','st-showrates'].forEach(id=>{const el=$(id);if(el)el.checked=false});
  const msg=$('st-msg');if(msg)msg.textContent='';
}
function clearPasswordFields(){
  ['si-pass','rg-pass','rc-pass','rc-pass2'].forEach(id=>{const el=$(id);if(el)el.value=''});
}
function clearLocalAuth(){state.user=null;state.profile=null;state.profileError='';clearSettingsFields();clearPasswordFields();try{localStorage.removeItem('wach_intended_role');Object.keys(localStorage).filter(k=>/^sb-xeipjbfdqdfwfnjoueur-auth-token/.test(k)).forEach(k=>localStorage.removeItem(k))}catch{}renderAuth()}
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
  const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
  $('rcSendBtn').disabled=false;
  msg.textContent=error?error.message:'Password reset email sent. Open the link in that email to set a new password.';
}
async function updatePassword(){
  const pass=$('rc-pass').value,pass2=$('rc-pass2').value,msg=$('rc-msg');
  if(pass.length<8){msg.textContent='New password must be at least 8 characters.';return}
  if(pass!==pass2){msg.textContent='Passwords do not match.';return}
  const {data}=await sb.auth.getSession();
  if(!data.session){msg.textContent='Recovery link is invalid or expired. Request a new reset email above.';return}
  $('rcUpdateBtn').disabled=true;
  const {error}=await sb.auth.updateUser({password:pass});
  $('rcUpdateBtn').disabled=false;
  if(error){msg.textContent='Password update failed: '+error.message;return}
  $('rc-pass').value='';$('rc-pass2').value='';
  history.replaceState(null,'',location.pathname);
  const signOutError=await attemptSignOut();clearLocalAuth();
  show('signin');$('si-msg').textContent='Password updated ✓ Sign in with your new password.'+(signOutError?' Note: server sign-out failed ('+signOutError.message+'); please sign out again after signing in.':'');
}
function checkRecoveryHash(){
  const h=new URLSearchParams(location.hash.replace(/^#/,''));const q=new URLSearchParams(location.search);
  const err=h.get('error_description')||q.get('error_description');
  if(h.get('type')==='recovery'||q.get('type')==='recovery'){show('recovery');$('rc-msg').textContent='Set your new password below.';return true}
  if(err){show('recovery');$('rc-msg').textContent='Recovery link problem: '+err+'. Request a new reset email.';return true}
  return false;
}

/* ===== Works ===== */
async function loadWorks(){
  const {data,error}=await sb.from('public_works').select('*').order('created_at',{ascending:false});
  if(error){$('feedMsg').textContent='Could not load work: '+error.message;return}
  state.works=data||[];renderFeed();
}
async function loadCreators(){
  const {data}=await sb.from('public_profiles').select('*').eq('role','Creator').order('created_at',{ascending:false});
  state.creators=data||[];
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
function openWork(id){
  const w=state.works.find(x=>String(x.id)===String(id));if(!w)return;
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
  if(!requireAuth())return;
  if(!isCreator()){$('pub-msg').textContent='Only creator accounts can publish work.';return}
  const link=safeWorkUrl($('pub-link').value),title=$('pub-title').value.trim(),cat=$('pub-cat').value;
  if(!link){$('pub-msg').textContent='Paste a valid YouTube, Vimeo or Google Drive link.';return}
  if(!title||!cat){$('pub-msg').textContent='Title and category are required.';return}
  $('pubBtn').disabled=true;
  const {error}=await sb.from('works').insert({creator_id:state.user.id,creator_name:state.profile.name,
    title,category:cat,link,thumb:safeThumbUrl(thumbFor(link)),contribution:$('pub-contrib').value.trim(),
    credits:$('pub-credits').value.trim(),about:$('pub-about').value.trim()});
  $('pubBtn').disabled=false;
  if(error){$('pub-msg').textContent='Publish failed: '+error.message;return} // no temp item, no false success
  $('pub-msg').textContent='Work published ✦';await loadWorks();show('home');
}
async function deleteWork(id){
  if(!confirm('Delete this work?'))return;
  const {error}=await sb.from('works').delete().eq('id',id).eq('creator_id',state.user.id);
  if(error){alert(error.message);return}
  await loadWorks();show('home');
}
async function editWork(w){
  const title=prompt('New title',w.title);if(!title||!title.trim())return;
  const {error}=await sb.from('works').update({title:title.trim()}).eq('id',w.id).eq('creator_id',state.user.id);
  if(error){alert(error.message);return}
  await loadWorks();openWork(w.id);
}

/* ===== Profile (creator_id only) ===== */
async function openProfile(creatorId){
  let p=state.creators.find(c=>c.id===creatorId);
  if(!p){const {data}=await sb.from('public_profiles').select('*').eq('id',creatorId).maybeSingle();p=data;}
  if(!p){alert('Profile not found');return}
  const mine=state.works.filter(w=>w.creator_id===p.id);
  const own=state.user&&state.user.id===p.id,client=p.role==='Client';
  $('view-profile').innerHTML=`<button class="link" data-nav="home">← Back</button>
   <h2>${esc(p.name)}</h2><p class="muted">${esc(p.role)}${p.show_city&&p.city?' · '+esc(p.city):''}
   ${p.available&&!client?' · <span style="color:#C8F539">● Available now</span>':''}</p>
   ${client?`<div class="rate"><div><b>Client</b><span>Looking for creative talent</span></div></div>
     ${own?'<button class="btn primary" data-nav="enquiries">Project Enquiries</button>':''}`
     :`<div class="rate">${p.show_rates&&p.rate?`<div><b>${esc(p.rate)}</b><span>Starting rate</span></div>`:''}
       ${p.languages?`<div><b>${esc(p.languages)}</b><span>Languages</span></div>`:''}</div>
       ${!own&&(!state.profile||isClient())?'<button class="btn primary" id="pDiscuss">Discuss Project</button>':''}`}
   ${own?'<button class="btn ghost" data-nav="settings">Edit Profile / Settings</button>':''}
   ${client?'':`<h3>Portfolio</h3><div class="grid">${mine.length?mine.map(cardHtml).join(''):'<p class="muted">No work published yet.</p>'}</div>`}`;
  show('profile');bindNav($('view-profile'));
  $('view-profile').querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>openWork(el.dataset.work));
  const d=$('pDiscuss');if(d)d.onclick=()=>openDiscuss(p.id,p.name);
}
function renderCreators(){
  $('creatorList').innerHTML=state.creators.length?state.creators.map(c=>
   `<button class="card" data-creator="${esc(c.id)}"><div class="info"><div class="tag">${esc(c.category||'Creator')}</div>
    <h3>${esc(c.name)}</h3><p class="muted">${c.show_city?esc(c.city||''):''}${c.available?' · ● Available':''}</p></div></button>`).join('')
   :'<p class="muted">First creators are joining soon.</p>';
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
    const need=$('dq-need').value.trim();
    if(!need){$('dq-status').textContent='Tell us what you need.';return}
    enquiryInFlight=true;$('dqBtn').disabled=true;$('dq-status').textContent='Sending…';
    const {data:dup,error:dupErr}=await sb.from('enquiries').select('id')
      .eq('client_id',state.user.id).eq('creator_id',creatorId).eq('need',need).limit(1);
    if(dupErr){enquiryInFlight=false;$('dqBtn').disabled=false;$('dq-status').textContent='Enquiry failed: '+dupErr.message;return}
    if(dup&&dup.length){enquiryInFlight=false;$('dqBtn').disabled=false;$('dq-status').textContent='This enquiry was already sent to this creator.';return}
    const {error}=await sb.from('enquiries').insert({client_id:state.user.id,creator_id:creatorId,
      client_name:state.profile.name,creator_name:creatorName,need,budget:$('dq-budget').value,
      timeline:$('dq-time').value,message:$('dq-msg').value.trim()});
    enquiryInFlight=false;
    if(error){$('dqBtn').disabled=false;$('dq-status').textContent='Enquiry failed: '+error.message;return}
    $('view-discuss').innerHTML='<h2>Enquiry <em>sent.</em></h2><p class="muted">The creator will review and send a quotation.</p>';
  };
}
async function loadEnquiries(){
  const box=$('enquiryList');
  if(!state.user){box.innerHTML='<p class="muted">Sign in to see your enquiries.</p>';return}
  const {data,error}=await sb.from('enquiries').select('*').order('created_at',{ascending:false});
  if(error){box.innerHTML='<p class="muted">Could not load: '+esc(error.message)+'</p>';return}
  box.innerHTML=data.length?data.map(e=>`<div class="msg"><b>${esc(e.client_name)} → ${esc(e.creator_name)}</b>
    <p>${esc(e.need)} · ${esc(e.budget)} · ${esc(e.timeline)}</p><p class="muted">${esc(e.message||'')}</p>
    ${e.reply?'<p>Reply: '+esc(e.reply)+'</p>':''}${e.quotation?'<p>Quotation: '+esc(e.quotation)+'</p>':''}
    ${e.creator_id===state.user.id?`<button class="btn ghost" data-reply="${esc(e.id)}">Reply / Quotation</button>`:''}</div>`).join('')
    :'<p class="muted">No enquiries yet.</p>';
  box.querySelectorAll('[data-reply]').forEach(el=>el.onclick=async()=>{
    const reply=prompt('Reply');if(reply===null)return;
    const quotation=prompt('Quotation (optional)','')||'';
    const {error}=await sb.from('enquiries').update({reply,quotation}).eq('id',el.dataset.reply);
    if(error)alert(error.message);else loadEnquiries();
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
  $('st-name').value=p.name||'';$('st-city').value=p.city||'';$('st-lang').value=p.languages||'';
  $('st-rate').value=p.rate||'';$('st-available').checked=!!p.available;
  $('st-showcity').checked=p.show_city!==false;$('st-showrates').checked=p.show_rates!==false;
}
async function saveSettings(){
  if(!requireAuth())return;
  const patch={name:$('st-name').value.trim(),city:$('st-city').value.trim(),languages:$('st-lang').value.trim(),
    rate:$('st-rate').value.trim(),available:$('st-available').checked,
    show_city:$('st-showcity').checked,show_rates:$('st-showrates').checked};
  if(!patch.name){$('st-msg').textContent='Name required.';return}
  $('stBtn').disabled=true;
  const {data:rows,error}=await sb.from('profiles').update(patch).eq('id',state.user.id).select('id,name,available,show_city,show_rates');
  $('stBtn').disabled=false;
  if(error){$('st-msg').textContent='Save failed: '+error.message;return}
  if(!rows||!rows.length){$('st-msg').textContent='Save failed: no profile row was updated.';return}
  const {error:we}=await sb.from('works').update({creator_name:patch.name,available:patch.available}).eq('creator_id',state.user.id);
  await refreshAuth();await loadCreators();await loadWorks();
  const ok=state.profile&&state.profile.name===patch.name&&state.profile.available===patch.available;
  $('st-msg').textContent=ok?('Settings saved ✓'+(we?' (work cards will sync on next publish)':'')):'Saved, but verification did not match — please reopen Settings.';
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
  });
  $('siBtn').onclick=signIn;$('rgBtn').onclick=register;$('googleBtn').onclick=google;
  $('forgotBtn').onclick=openRecovery;$('rcSendBtn').onclick=sendRecovery;$('rcUpdateBtn').onclick=updatePassword;$('logoutBtn').onclick=logout;const mOut=$('mobileLogoutBtn');if(mOut)mOut.onclick=logout;const fb=$('fbBtn');if(fb)fb.onclick=sendFeedback;$('pubBtn').onclick=publish;$('stBtn').onclick=saveSettings;
  const mine=()=>{if(requireAuth())openProfile(state.user.id)};
  $('myProfileBtn').onclick=mine;$('mobileProfileBtn').onclick=mine;
  bindNav();
  // Never await Supabase calls inside onAuthStateChange (auth lock deadlock risk): defer all work.
  sb.auth.onAuthStateChange((event)=>{setTimeout(()=>{if(event==='PASSWORD_RECOVERY'){show('recovery');$('rc-msg').textContent='Set your new password below.'}refreshAuth()},0)});
  checkRecoveryHash();refreshAuth().then(async()=>{await loadCreators();await loadWorks();});
}
document.addEventListener('DOMContentLoaded',init);
