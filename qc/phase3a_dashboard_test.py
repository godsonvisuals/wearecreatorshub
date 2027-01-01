#!/usr/bin/env python3
"""Phase 3A probes: client dashboard + private saved creators (staging).
Anon must get nothing from saved_creators. With CLOSURE_PROBE_PASSWORD,
dummy Client A saves/removes/restores a creator and Client B + a Creator
must not see or write that row. Restores the row to removed at the end."""
import json,os,pathlib,urllib.request,urllib.error,time
URL='https://xeipjbfdqdfwfnjoueur.supabase.co';KEY='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa'
def req(p,method='GET',body=None,token=None):
 r=urllib.request.Request(URL+p,method=method,
  data=json.dumps(body).encode() if body is not None else None,
  headers={'apikey':KEY,'Authorization':'Bearer '+(token or KEY),
           'Content-Type':'application/json','Prefer':'return=representation'})
 try:
  with urllib.request.urlopen(r,timeout=30) as x:
   t=x.read();return x.status,(json.loads(t) if t else None)
 except urllib.error.HTTPError as e:
  try:return e.code,json.loads(e.read() or b'null')
  except Exception:return e.code,None
 except Exception as e:return 0,str(e)
res=[]
def check(n,c,d=''):res.append(bool(c));print('PASS' if c else 'FAIL',n,d)
s,d=req('/rest/v1/saved_creators?select=*')
check('anon saved_creators denied/empty',s in (401,403) or d==[],f'{s}')
src=pathlib.Path('rebuild/app.js').read_text();idx=pathlib.Path('rebuild/index.html').read_text()
for n,needle in [('dashboard view','view-dashboard'),('saved view','view-saved'),
 ('client-only guard',"(view==='dashboard'||view==='saved')&&!isClient()"),
 ('real enquiry counts','Awaiting creator reply'),('next action','enquiryNextAction'),
 ('no fake projects','No projects yet'),('save toggle','toggleSaved'),
 ('remove/restore','removed_at'),('private note','Creators cannot see who saved them'),
 ('auth generation','authGeneration'),('capture context','captureAuthContext(true)'),
 ('stale discard','isCurrentAuthContext(ctx)'),('clear private DOM','clearPrivateClientDom'),
 ('duplicate op guard','savedOpsInFlight'),('dashboard ctx uid',"eq('client_id',ctx.uid)") ]:
 check('source: '+n,needle in src or needle in idx,'')
pw=os.environ.get('CLOSURE_PROBE_PASSWORD')
if not pw:
 print('BLOCKED auth isolation checks: set CLOSURE_PROBE_PASSWORD')
else:
 def login(email):
  for _ in range(3): # network flake retry (login is idempotent)
   s,d=req('/auth/v1/token?grant_type=password','POST',{'email':email,'password':pw})
   if isinstance(d,dict) and d.get('access_token'):
    return d['access_token'],(d.get('user') or {}).get('id')
   time.sleep(2)
  return None,None
 ta,ua=login('client.a@gmail.com');tb,ub=login('client.b@gmail.com')
 tc,uc=login('creator.a@gmail.com')
 check('dummy logins',all([ta,tb,tc]),'')
 s,creators=req('/rest/v1/public_profiles?select=id,username&limit=1')
 cid=creators[0]['id'] if s==200 and creators else None
 check('public creator available',bool(cid),f'{s}')
 if ta and cid:
  s,d=req('/rest/v1/saved_creators?on_conflict=client_id,creator_id','POST',
          {'client_id':ua,'creator_id':cid,'removed_at':None},ta)
  check('client A save (upsert dedup)',s in (200,201),f'{s}')
  s,d=req(f'/rest/v1/saved_creators?select=*&client_id=eq.{ua}',token=ta)
  check('client A sees own saved row',s==200 and any(r['creator_id']==cid and not r['removed_at'] for r in d),f'{s}')
  s,d=req(f'/rest/v1/saved_creators?select=*&client_id=eq.{ua}',token=tb)
  check('client B cannot see client A shortlist',s==200 and d==[],f'{s} {d}')
  s,d=req(f'/rest/v1/saved_creators?select=*',token=tc)
  check('creator cannot see saved rows',s==200 and d==[],f'{s}')
  s,d=req('/rest/v1/saved_creators','POST',{'client_id':uc,'creator_id':cid},tc)
  check('creator cannot save',s in (401,403),f'{s}')
  s,d=req('/rest/v1/saved_creators','POST',{'client_id':ua,'creator_id':ub},ta)
  check('cannot save a Client profile',s in (401,403),f'{s}')
  s,d=req(f'/rest/v1/saved_creators?client_id=eq.{ua}&creator_id=eq.{cid}','PATCH',
          {'removed_at':'2027-01-01T00:00:00Z'},ta)
  check('client A remove (soft)',s==200 and d and d[0]['removed_at'],f'{s}')
  s,d=req(f'/rest/v1/saved_creators?client_id=eq.{ua}&creator_id=eq.{cid}','PATCH',
          {'removed_at':None},tb)
  check('client B cannot restore A row',s==200 and d==[],f'{s}')

  s,d=req(f'/rest/v1/saved_creators?select=*&client_id=eq.{ua}&creator_id=eq.{cid}',token=ta)
  check('unique pair: exactly one row after upserts',s==200 and len(d)==1,f'{s} {len(d) if isinstance(d,list) else d}')
  s,d=req(f'/rest/v1/saved_creators?client_id=eq.{ua}&creator_id=eq.{cid}','PATCH',
          {'removed_at':None},tb)
  check('client B cannot modify A saved row (direct API)',s==200 and d==[],f'{s}')
  s,d=req(f'/rest/v1/saved_creators?client_id=eq.{ua}&creator_id=eq.{cid}','DELETE',token=tb)
  check('client B cannot delete A saved row (direct API)',s in (200,204) and (d==[] or d is None),f'{s}')
  s,ae=req(f'/rest/v1/enquiries?select=id,client_id&client_id=eq.{ua}',token=ta)
  s2,be=req(f'/rest/v1/enquiries?select=id,client_id&client_id=eq.{ua}',token=tb)
  check('client B cannot read A enquiries (direct API)',s2==200 and be==[],f'{s2}')
  if isinstance(ae,list) and ae:
   eid=ae[0]['id']
   s,d=req(f'/rest/v1/enquiries?id=eq.{eid}','PATCH',{'reply':'tamper'},tb)
   check('client B cannot modify A enquiry (direct API)',s==200 and d==[],f'{s}')
  else:
   print('BLOCKED enquiry modify check: client A has no enquiry row')
print(f"{sum(res)}/{len(res)} PASS")
