#!/usr/bin/env python3
"""Phase 2B portfolio probes: anon public ?u= data path + source gating (staging)."""
import json,pathlib,urllib.request,urllib.error
URL='https://xeipjbfdqdfwfnjoueur.supabase.co';KEY='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa'
def get(p):
 r=urllib.request.Request(URL+p,headers={'apikey':KEY,'Authorization':'Bearer '+KEY})
 try:
  with urllib.request.urlopen(r,timeout=30) as x:return x.status,json.loads(x.read() or b'null')
 except urllib.error.HTTPError as e:return e.code,None
 except Exception as e:return 0,str(e)
res=[]
def check(n,c,d=''):res.append(c);print('PASS' if c else 'FAIL',n,d)
s,d=get('/rest/v1/public_profiles?select=id,name,username,headline,skills,about&username=not.is.null&limit=5')
check('anon public_profiles with username+identity fields',s==200 and isinstance(d,list),f'{s} rows={len(d) if isinstance(d,list) else d}')
if isinstance(d,list) and d:
 u=d[0]['username'];s2,d2=get(f'/rest/v1/public_profiles?select=*&username=eq.{u}')
 check('?u= lookup resolves one creator',s2==200 and len(d2)==1,f'{s2} @{u}')
 check('no phone/company leak',s2==200 and 'phone' not in d2[0] and 'company' not in d2[0],'')
 s3,d3=get(f"/rest/v1/public_works?select=id,title,category&creator_id=eq.{d2[0]['id']}")
 check('selected works public read',s3==200 and isinstance(d3,list),f'{s3} works={len(d3) if isinstance(d3,list) else d3}')
s,d=get('/rest/v1/public_profiles?select=id&username=eq.no_such_creator_xyz')
check('unknown username empty (not-found state)',s==200 and d==[],f'{s}')
src=pathlib.Path('rebuild/app.js').read_text();idx=pathlib.Path('rebuild/index.html').read_text()
for n,needle in [('portfolio view','view-portfolio'),('selected works','Selected <em>works</em>'),('discuss client gate',"isClient()"),('guest to client signin','Sign in with a Client account'),('powered footer','Powered by We Are Creators')]:
 check('source: '+n,needle in src or needle in idx,'')
print(f"{sum(res)}/{len(res)} PASS")
