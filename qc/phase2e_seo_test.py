#!/usr/bin/env python3
"""Phase 2E SEO/sharing/QC probes.
Source: meta/OG/Twitter/canonical/JSON-LD defaults, per-portfolio setSeo,
draft-preview noindex, share buttons, builder SEO fields, robots/sitemap.
Live: staging page meta (FAILs before deploy by design = deploy proof).
Auth (dummy creator.a): SEO text in draft only must NOT be public; after
publish it must be in anon public_profiles; originals restored exactly."""
import json,os,pathlib,urllib.request,urllib.error
BASE=pathlib.Path(__file__).resolve().parent.parent
URL='https://xeipjbfdqdfwfnjoueur.supabase.co';KEY='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa'
LIVE='https://godsonvisuals.github.io/wearecreatorshub/staging/'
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
for n,needle in [('meta description','name="description"'),('robots','name="robots"'),
 ('canonical','rel="canonical"'),('og title','og:title'),('og image','og:image'),
 ('twitter card','twitter:card'),('json-ld','seo-jsonld'),('theme-color','theme-color'),
 ('preconnect supabase','rel="preconnect" href="https://xeipjbfdqdfwfnjoueur'),
 ('builder seo title','bd-seo-title'),('builder seo desc','bd-seo-desc')]:
 check('source index: '+n,needle in idx)
for n,needle in [('setSeo','function setSeo'),('resetSeo','function resetSeo'),
 ('preview noindex',"robots:'noindex,nofollow'"),('person jsonld',"'@type':'Person'"),
 ('native share','navigator.share'),('whatsapp share','wa.me/?text='),
 ('linkedin share','linkedin.com/sharing'),('x share','twitter.com/intent'),
 ('seo config whitelist','cfg.seo.title'),('seo length cap',"slice(0,160)")]:
 check('source app: '+n,needle in src)
check('robots.txt exists',(BASE/'rebuild/robots.txt').exists())
check('sitemap.xml exists',(BASE/'rebuild/sitemap.xml').exists())
# live staging (pre-deploy FAIL expected for new meta)
try:
 html=urllib.request.urlopen(LIVE,timeout=30).read().decode('utf-8','ignore')
except Exception as e:html='';print('live fetch error',e)
check('live: og:title meta (needs deploy)','og:title' in html)
check('live: canonical (needs deploy)','rel="canonical"' in html)
check('live: builder seo field (needs deploy)','bd-seo-title' in html)
# anon privacy basics
s,d=req('/rest/v1/public_profiles?select=username,portfolio_published&username=eq.dummycreator')
check('anon dummy portfolio readable',s==200 and d and d[0]['username']=='dummycreator',f'{s}')
s,d=req('/rest/v1/public_profiles?select=portfolio_draft&limit=1')
check('draft NOT in public view',s>=400,f'{s}')
s,d=req('/rest/v1/profiles?select=id&limit=1')
check('anon base profiles blocked',s>=400,f'{s}')
# auth: draft seo private, published seo public, restore
pw=os.environ.get('CLOSURE_PROBE_PASSWORD',__import__('os').environ.get('STAGING_TEST_PASSWORD',''))
s,auth=req('/auth/v1/token?grant_type=password','POST',{'email':'creator.a@gmail.com','password':pw})
if s==200 and auth.get('access_token'):
 tok=auth['access_token'];uid=auth['user']['id']
 s,rows=req(f'/rest/v1/profiles?select=portfolio_draft,portfolio_published,portfolio_published_at&id=eq.{uid}',token=tok)
 orig=rows[0] if isinstance(rows,list) and rows and isinstance(rows[0],dict) else None
 if orig is None: check('dummy profile fetch (network)',False,f'{s} {rows}'); orig={}
 try:
  if not orig: raise RuntimeError('skip mutation, no originals')
  cfg=json.loads(json.dumps(orig.get('portfolio_published') or {}))
  cfg.setdefault('sections',{});cfg['seo']={'title':'SEO DRAFT ONLY TITLE','desc':'draft seo desc'}
  s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',{'portfolio_draft':cfg},tok)
  s2,d=req('/rest/v1/public_profiles?select=portfolio_published&username=eq.dummycreator')
  pub=json.dumps(d[0]['portfolio_published']) if d else ''
  check('draft SEO not public',s in (200,204) and 'SEO DRAFT ONLY' not in pub,f'{s}/{s2}')
  cfg['seo']={'title':'Dummy Creator — SEO Test','desc':'Published SEO description test.'}
  s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',
          {'portfolio_draft':cfg,'portfolio_published':cfg},tok)
  s2,d=req('/rest/v1/public_profiles?select=portfolio_published&username=eq.dummycreator')
  seo=(d[0]['portfolio_published'] or {}).get('seo',{}) if d else {}
  check('published SEO public',seo.get('title')=='Dummy Creator — SEO Test',f'{s}/{s2} {seo}')
 except RuntimeError as e: print(e)
 finally:
  if orig: s,_=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',
          {'portfolio_draft':orig.get('portfolio_draft'),
           'portfolio_published':orig.get('portfolio_published'),
           'portfolio_published_at':orig.get('portfolio_published_at')},tok)
  print('restore dummy originals:',s)
else:
 check('dummy auth',False,f'{s}')
print(f"{sum(res)}/{len(res)} PASS")
