#!/usr/bin/env python3
"""Phase 2D builder probes: source gating + draft privacy / publish visibility.
Pre-migration the portfolio_published probe FAILs by design (migration proof).
Auth checks (CLOSURE_PROBE_PASSWORD): draft saved by owner must NOT appear in
anon public_profiles; published config must; originals restored after."""
import json,os,pathlib,urllib.request,urllib.error
BASE=pathlib.Path(__file__).resolve().parent.parent
URL='https://xeipjbfdqdfwfnjoueur.supabase.co';KEY='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa'
def req(p,method='GET',body=None,token=None):
 r=urllib.request.Request(URL+p,method=method,
  data=json.dumps(body).encode() if body is not None else None,
  headers={'apikey':KEY,'Authorization':'Bearer '+(token or KEY),'Content-Type':'application/json','Prefer':'return=representation'})
 try:
  with urllib.request.urlopen(r,timeout=30) as x:return x.status,json.loads(x.read() or b'null')
 except urllib.error.HTTPError as e:
  try:return e.code,json.loads(e.read() or b'null')
  except Exception:return e.code,None
 except Exception as e:return 0,str(e)
res=[]
def check(n,c,d=''):res.append(bool(c));print('PASS' if c else 'FAIL',n,d)
src=(BASE/'rebuild/app.js').read_text();idx=(BASE/'rebuild/index.html').read_text()
for n,needle in [('builder view','view-builder'),('save draft','bdSaveBtn'),('preview','bdPreviewBtn'),
 ('publish','bdPublishBtn'),('owner-only guard',"view==='builder'&&!isCreator()"),
 ('draft private note','Only you can see it until you publish'),
 ('preview banner','Draft preview — only you can see this'),
 ('sections','PF_SECTION_KEYS'),('config whitelist','pfConfig'),
 ('resume https','Resume link must be a valid https URL'),
 ('social format','Label | https://'),('pre-migration guard','builderReady'),
 ('unsaved preview snapshot','snapshotBuilderForm(); // Back to Builder restores'),
 ('back restores unsaved','restoreBuilderForm()'),
 ('unsaved restored message','Unsaved changes restored'),
 ('save clears snapshot','builderUnsavedSnapshot=null;builderReturnFromPreview=false; // saved state'),
 ('client no builder',"bb.hidden=!isCreator()")]:
 check('source: '+n,needle in src or needle in idx,'')
for sec in ['hero','featured','collections','about','skills','services','experience','credits','testimonials','resume','social','discuss']:
 check(f'section {sec}',f'bd-{sec}-on' in idx,'')
s,d=req('/rest/v1/public_profiles?select=id,username,portfolio_published&username=not.is.null&limit=5')
check('anon public_profiles published column (needs migration)',s==200 and isinstance(d,list),f'{s}')
s,d=req('/rest/v1/public_profiles?select=portfolio_draft&limit=1')
check('draft NOT in public view',s>=400,f'{s}')
s,d=req('/rest/v1/profiles?select=id&limit=1')
check('anon base profiles blocked',s in (401,403),f'{s}')
s,d=req('/rest/v1/public_profiles?select=*&username=eq.naanthandahero')
check('no phone/company/draft leak',s==200 and d and 'phone' not in d[0] and 'company' not in d[0] and 'portfolio_draft' not in d[0],f'{s}')
pw=os.environ.get('CLOSURE_PROBE_PASSWORD')
if pw:
 s,d=req('/auth/v1/token?grant_type=password','POST',{'email':'creator.a@gmail.com','password':pw})
 tok=d.get('access_token') if isinstance(d,dict) else None;uid=(d.get('user') or {}).get('id') if isinstance(d,dict) else None
 check('dummy creator login',bool(tok),f'{s}')
 if tok:
  s0,d0=req(f'/rest/v1/profiles?select=portfolio_draft,portfolio_published,portfolio_published_at,username&id=eq.{uid}',token=tok)
  orig=d0[0] if isinstance(d0,list) and d0 and isinstance(d0[0],dict) and d0[0].get('username') else None
  if orig is None: check('orig fetch before mutation (network guard)',False,f'{s0}')
  marker='phase2d-probe-draft-only'
  if orig is not None:
   cfg={'v':1,'sections':{'hero':{'on':True,'title':marker,'sub':''}}}
   s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'portfolio_draft':cfg},tok)
   check('owner saves draft',s==200,f'{s}')
   s,d=req(f"/rest/v1/public_profiles?select=portfolio_published&username=eq.{orig.get('username')}")
   check('draft invisible to anon',marker not in json.dumps(d),f'{s}')
   s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'portfolio_published':cfg},tok)
   check('owner publishes',s==200,f'{s}')
   s,d=req(f"/rest/v1/public_profiles?select=portfolio_published&username=eq.{orig.get('username')}")
   check('published visible to anon',marker in json.dumps(d),f'{s}')
   s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'portfolio_draft':'not-an-object'},tok)
   check('invalid config rejected by DB',s>=400,f'{s}')
   req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',
       {'portfolio_draft':orig.get('portfolio_draft'),'portfolio_published':orig.get('portfolio_published'),
        'portfolio_published_at':orig.get('portfolio_published_at')},tok)
   s,d=req(f'/rest/v1/profiles?select=portfolio_draft,portfolio_published&id=eq.{uid}',token=tok)
   check('restored after probe',s==200 and d and d[0].get('portfolio_published')==orig.get('portfolio_published'),f'{s}')
print(f"{sum(res)}/{len(res)} PASS")
