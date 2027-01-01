#!/usr/bin/env python3
"""Dummy creator (@dummycreator) full-column test, staging only.
Cycles every theme/font/mode/layout/section-order/accent/cover/logo value and
publishes a builder config with ALL 12 sections + every text field, verifying
each step through the anon public_profiles view (what ?u= visitors read).
Leaves the final all-sections published state live for founder visual check.
Password via CLOSURE_PROBE_PASSWORD env."""
import json,os,time,urllib.request,urllib.error,datetime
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
 except Exception as e:
  # transient network flake: same-value PATCH/GET retry is idempotent here
  for wait in (2,4,8):
   time.sleep(wait)
   try:
    with urllib.request.urlopen(r,timeout=30) as x:return x.status,json.loads(x.read() or b'null')
   except urllib.error.HTTPError as e2:
    try:return e2.code,json.loads(e2.read() or b'null')
    except Exception:return e2.code,None
   except Exception:continue
  return 0,str(e)
res=[]
def check(n,c,d=''):res.append(bool(c));print('PASS' if c else 'FAIL',n,d)
pw=os.environ['CLOSURE_PROBE_PASSWORD']
s,d=req('/auth/v1/token?grant_type=password','POST',{'email':'creator.a@gmail.com','password':pw})
tok=d.get('access_token');uid=d['user']['id']
check('dummy creator login',bool(tok),f'{s}')
def patch(body):
 s,d=req(f'/rest/v1/profiles?id=eq.{uid}','PATCH',body,tok);return s,d
def anon():
 s,d=req('/rest/v1/public_profiles?select=*&username=eq.dummycreator')
 return s,(d[0] if isinstance(d,list) and d else {})
# --- every theme ---
for t in ['minimal','cinematic','creative','premium','gallery','professional']:
 s,_=patch({'theme':t});sa,a=anon()
 check(f'theme {t} public',s in (200,301) and a.get('theme')==t,f'{s}/{sa} {a.get("theme")}')
# --- every font (+ default null) ---
for f in ['modern','editorial','classic','bold','mono',None]:
 s,_=patch({'theme_font':f});sa,a=anon()
 check(f'font {f or "default"} public',s in (200,301) and a.get('theme_font')==f,f'{s} {a.get("theme_font")}')
# --- modes / layouts / section order / accent ---
for m in ['light','dark',None]:
 s,_=patch({'theme_mode':m});sa,a=anon()
 check(f'mode {m or "default"} public',s in (200,301) and a.get('theme_mode')==m,f'{s} {a.get("theme_mode")}')
for l in ['grid','large','list']:
 s,_=patch({'theme_layout':l});sa,a=anon()
 check(f'layout {l} public',s in (200,301) and a.get('theme_layout')==l,f'{s} {a.get("theme_layout")}')
for so in ['work-about','about-work']:
 s,_=patch({'theme_sections':so});sa,a=anon()
 check(f'section order {so} public',s in (200,301) and a.get('theme_sections')==so,f'{s} {a.get("theme_sections")}')
for acc in ['#FF6433','#2563EB','#D4AF37']:
 s,_=patch({'theme_accent':acc});sa,a=anon()
 check(f'accent {acc} public',s in (200,301) and a.get('theme_accent')==acc,f'{s} {a.get("theme_accent")}')
# --- cover + logo ---
logo='https://godsonvisuals.github.io/wearecreatorshub/staging/logo.png'
s,_=patch({'cover_url':logo,'logo_url':logo});sa,a=anon()
check('cover_url public',s in (200,301) and a.get('cover_url')==logo,f'{s}')
check('logo_url public',s in (200,301) and a.get('logo_url')==logo,f'{s}')
s,_=patch({'cover_url':None,'logo_url':None});sa,a=anon()
check('cover/logo clear public',s in (200,301) and not a.get('cover_url') and not a.get('logo_url'),f'{s}')
# --- identity columns ---
s,_=patch({'headline':'Dummy Headline — All Columns Test','skills':'Video Editing, Motion Graphics, Thumbnails',
 'about':'Dummy creator about text for full-column testing.','languages':'Tamil, English','city':'Coimbatore',
 'category':'Video Editing','available':True,'show_city':True,'show_rates':True,'rate':'5000'})
sa,a=anon()
for col in ['headline','skills','about','languages','city','category','available','rate']:
 check(f'identity {col} public',a.get(col) not in (None,''),f'{a.get(col)}')
check('no phone/company/draft leak',all(k not in a for k in ('phone','company','portfolio_draft')),'')
# --- builder: ALL 12 sections + every field ---
cfg={'v':1,'sections':{
 'hero':{'on':True,'title':'DUMMY CREATOR — ALL SECTIONS TEST','sub':'Every builder column published'},
 'featured':{'on':True},'collections':{'on':True},
 'about':{'on':True,'text':'About section text from Portfolio Builder.'},
 'skills':{'on':True},
 'services':{'on':True,'text':'Video Editing\nMotion Graphics\nThumbnail Design'},
 'experience':{'on':True,'text':'10+ years media experience (dummy test).'},
 'credits':{'on':True,'text':'Credits: Dummy Creator — Editor, Client — Producer'},
 'testimonials':{'on':True,'text':'“Great work!” — Dummy Client'},
 'resume':{'on':True,'url':'https://godsonvisuals.github.io/'},
 'social':{'on':True,'text':'Instagram | https://instagram.com/godson_visuals\nYouTube | https://www.youtube.com/@miliandfriendsworld\nPortfolio | https://godsonvisuals.github.io/'},
 'discuss':{'on':True}}}
# draft-only first: must stay invisible
draft=json.loads(json.dumps(cfg));draft['sections']['hero']['title']='DRAFT ONLY — NOT PUBLIC'
s,_=patch({'portfolio_draft':draft});sa,a=anon()
check('draft-only invisible to anon','DRAFT ONLY' not in json.dumps(a),f'{s}')
# publish all
now=datetime.datetime.now(datetime.timezone.utc).isoformat()
s,_=patch({'portfolio_draft':cfg,'portfolio_published':cfg,'portfolio_published_at':now})
sa,a=anon();pub=a.get('portfolio_published') or {};secs=pub.get('sections') or {}
check('publish all-sections',s in (200,301) and bool(secs),f'{s}')
for k in ['hero','featured','collections','about','skills','services','experience','credits','testimonials','resume','social','discuss']:
 check(f'builder section {k} on public',(secs.get(k) or {}).get('on') is True,'')
for k,f in [('hero','title'),('hero','sub'),('about','text'),('services','text'),('experience','text'),
            ('credits','text'),('testimonials','text'),('resume','url'),('social','text')]:
 check(f'builder {k}.{f} exact public',(secs.get(k) or {}).get(f)==cfg['sections'][k][f],'')
# section off toggle reflects too, then back on for final visible state
off=json.loads(json.dumps(cfg));off['sections']['testimonials']['on']=False;off['sections']['discuss']['on']=False
s,_=patch({'portfolio_draft':off,'portfolio_published':off,'portfolio_published_at':now});sa,a=anon()
osecs=(a.get('portfolio_published') or {}).get('sections') or {}
check('section OFF reflects public',osecs.get('testimonials',{}).get('on') is False and osecs.get('discuss',{}).get('on') is False,f'{s}')
# final visible state: premium + editorial + large + about-work, all sections on, cover/logo set
s,_=patch({'theme':'premium','theme_mode':'dark','theme_font':'editorial','theme_layout':'large',
 'theme_sections':'about-work','theme_accent':'#D4AF37','cover_url':logo,'logo_url':logo,
 'portfolio_draft':cfg,'portfolio_published':cfg,
 'portfolio_published_at':datetime.datetime.now(datetime.timezone.utc).isoformat()})
sa,a=anon()
check('final state public (premium/editorial/large/about-work/all-on)',
 s in (200,301) and a.get('theme')=='premium' and a.get('theme_font')=='editorial'
 and a.get('theme_layout')=='large' and a.get('theme_sections')=='about-work'
 and all((v or {}).get('on') for v in ((a.get('portfolio_published') or {}).get('sections') or {}).values()),f'{s}')
print(f"{sum(res)}/{len(res)} PASS")
