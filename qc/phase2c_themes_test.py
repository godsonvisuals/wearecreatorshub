#!/usr/bin/env python3
"""Phase 2C theme probes: source gating + anon public theme data path (staging).
Pre-migration, the public_profiles theme-column probe FAILs by design (proof the
migration is needed); post-migration expect all PASS. Optional auth checks with
CLOSURE_PROBE_PASSWORD set: invalid theme rejected, valid theme save+restore."""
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
src=(BASE/'rebuild/app.js').read_text();idx=(BASE/'rebuild/index.html').read_text();css=(BASE/'rebuild/style.css').read_text()
for t in ['minimal','cinematic','creative','premium','gallery','professional']:
 check(f'source theme {t}',f"pf-theme-{t}" in css and t in src,'')
for n,needle in [('free label','All themes and customization are free'),('theme picker','st-theme-grid'),
 ('light/dark','st-theme-mode'),('brand colour','st-theme-accent'),('fonts','st-theme-font'),
 ('layout','st-theme-layout'),('section order','st-theme-sections'),('cover/logo','st-cover-url'),
 ('client hides themes',"themeBox.hidden=isClient"),('default cinematic preserves 2B',"pfThemeOf"),
 ('accent whitelist','[0-9a-fA-F]{6}'),('pre-migration save fallback','themeDeferred')]:
 check('source: '+n,needle in src or needle in idx,'')
s,d=req('/rest/v1/public_profiles?select=id,username,theme,theme_mode,theme_accent,theme_font,theme_layout,theme_sections,cover_url,logo_url&username=not.is.null&limit=5')
check('anon public_profiles theme columns (needs migration)',s==200 and isinstance(d,list),f'{s}')
s,d=req('/rest/v1/public_profiles?select=*&username=eq.naanthandahero')
check('no phone/company leak',s==200 and d and 'phone' not in d[0] and 'company' not in d[0],f'{s}')
pw=os.environ.get('CLOSURE_PROBE_PASSWORD')
if pw:
 s,d=req('/auth/v1/token?grant_type=password','POST',{'email':'creator.a@gmail.com','password':pw})
 tok=d.get('access_token') if isinstance(d,dict) else None;uid=(d.get('user') or {}).get('id') if isinstance(d,dict) else None
 check('dummy creator login',bool(tok),f'{s}')
 if tok:
  s0,d0=req(f'/rest/v1/profiles?select=theme&id=eq.{uid}',token=tok)
  orig=d0[0].get('theme') if isinstance(d0,list) and d0 else None
  s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'theme':'not-a-theme'},tok)
  check('invalid theme rejected by DB',s>=400,f'{s}')
  s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'theme_accent':'red;evil'},tok)
  check('invalid accent rejected by DB',s>=400,f'{s}')
  s,d=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'theme':'gallery','theme_mode':'light'},tok)
  check('valid theme save',s==200 and d and d[0].get('theme')=='gallery',f'{s}')
  req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'theme':orig,'theme_mode':None},tok)
  s,d=req(f'/rest/v1/profiles?select=theme,theme_mode&id=eq.{uid}',token=tok)
  check('theme restored after probe',s==200 and d and d[0].get('theme')==orig,f'{s}')
print(f"{sum(res)}/{len(res)} PASS")
