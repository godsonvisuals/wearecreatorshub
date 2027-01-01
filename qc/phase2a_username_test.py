#!/usr/bin/env python3
"""Phase 2A username probes (staging only, dummy accounts).
Run AFTER applying db/migrations/2027-01-01-phase2a-username-identity.sql.
Password from env CLOSURE_PROBE_PASSWORD. Restores dummy usernames to NULL."""
import json,os,sys,urllib.request,urllib.error
URL='https://xeipjbfdqdfwfnjoueur.supabase.co'
KEY='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa'
PW=os.environ.get('CLOSURE_PROBE_PASSWORD','')
def req(path,method='GET',data=None,token=None):
    r=urllib.request.Request(URL+path,method=method,
        data=json.dumps(data).encode() if data is not None else None,
        headers={'apikey':KEY,'Authorization':'Bearer '+(token or KEY),
                 'Content-Type':'application/json','Prefer':'return=representation'})
    try:
        with urllib.request.urlopen(r,timeout=30) as x:
            b=x.read();return x.status,(json.loads(b) if b else None)
    except urllib.error.HTTPError as e:
        b=e.read();return e.code,(json.loads(b) if b else None)
    except Exception as e:return 0,str(e)
def login(email):
    s,d=req('/auth/v1/token?grant_type=password','POST',{'email':email,'password':PW})
    assert s==200,(email,s,d);return d['access_token'],d['user']['id']
results=[]
def check(name,cond,detail=''):
    results.append(cond);print(('PASS' if cond else 'FAIL'),name,detail)
def main():
    if not PW:print('Set CLOSURE_PROBE_PASSWORD');return 2
    ta,ia=login('hub.staging.creator.a@gmail.com')
    tb,ib=login('hub.staging.creator.b@gmail.com')
    u='phase2a_probe_a'
    try:
        s,d=req('/rest/v1/rpc/username_available','POST',{'candidate':u})
        check('rpc available before claim',s==200 and d is True,f'{s} {d}')
        s,d=req('/rest/v1/rpc/username_available','POST',{'candidate':'admin'})
        check('rpc reserved rejected',s==200 and d is False,f'{s} {d}')
        s,d=req(f'/rest/v1/profiles?id=eq.{ia}','PATCH',{'username':u,'headline':'Probe Headline','skills':'Editing'},ta)
        check('creator.a claims username+headline+skills',s==200 and d and d[0]['username']==u,f'{s}')
        s,d=req('/rest/v1/rpc/username_available','POST',{'candidate':u.upper()})
        check('rpc taken (case-insensitive)',s==200 and d is False,f'{s} {d}')
        s,d=req(f'/rest/v1/profiles?id=eq.{ib}','PATCH',{'username':u.upper()},tb)
        check('creator.b duplicate diff-case blocked',s>=400,f'{s}')
        s,d=req(f'/rest/v1/public_profiles?select=id,username,headline,skills&username=eq.{u}')
        check('public share lookup ?u=',s==200 and len(d)==1 and d[0]['headline']=='Probe Headline',f'{s} {d}')
        s,d=req(f'/rest/v1/profiles?id=eq.{ib}','PATCH',{'username':'bad name!'},tb)
        check('invalid format blocked',s>=400,f'{s}')
    finally:
        req(f'/rest/v1/profiles?id=eq.{ia}','PATCH',{'username':None,'headline':None,'skills':None},ta)
        req(f'/rest/v1/profiles?id=eq.{ib}','PATCH',{'username':None},tb)
        print('cleanup: dummy usernames restored NULL')
    print(f"{sum(results)}/{len(results)} PASS")
    return 0 if all(results) else 1
if __name__=='__main__':sys.exit(main())
