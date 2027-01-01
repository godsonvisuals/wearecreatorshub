#!/usr/bin/env python3
"""Phase 2 final correction source checks (no DB writes)."""
import pathlib, re, subprocess, sys, tempfile
ROOT = pathlib.Path(__file__).resolve().parent.parent / "rebuild"
app = (ROOT/"app.js").read_text(); html=(ROOT/"index.html").read_text(); css=(ROOT/"style.css").read_text()
checks=[]
def check(n,ok): checks.append((n,bool(ok)))
check("preview sharing disabled", "Sharing is disabled in draft preview" in app)
check("builder appearance fields", all(f'id="bd-{x}"' in html for x in
 ["theme","theme-mode","accent-custom","theme-accent","theme-font","theme-layout","theme-sections","cover-url","logo-url"]))
bd_ids=re.findall(r'id="(bd-[^"]+)"',html)
check("builder 23 original + 9 appearance fields", len([i for i in bd_ids if i not in
 ("bd-form","bd-status","bd-msg","bdSaveBtn","bdPreviewBtn","bdPublishBtn")])==32)
check("snapshot includes selects", "#view-builder select" in app)
check("publish applies appearance, draft does not", "...cfg.appearance" in app and "draft appearance never touches" in app)
check("settings theme goes to draft", "Theme saved to your portfolio draft" in app)
check("owner controls independent of discuss", "const ownerBtns=own?" in app)
check("logo/cover onerror fallback", app.count('onerror="this.remove()"')>=4)
check("thumb placeholder", "thumb-ph" in app and "thumb-ph" in css)
check("vimeo oembed thumb", "vimeo.com/api/oembed.json" in app)
check("youtube live/embed thumb", "live\\/|embed\\/" in app)
check("pending discuss resume", "resumePendingDiscuss" in app and "wach_pending_discuss" in app)
check("work back to portfolio", "origin.username" in app and "origin.profileId" in app)
check("no duplicate pfDiscuss id", 'id="pfDiscuss"' not in app and "pf-discuss-btn" in app)
ids=re.findall(r'id="([^"]+)"',html); check("no duplicate static ids", len(ids)==len(set(ids)))
check("invalid portfolio noindex + stale clear", "Portfolio not found — We Are Creators" in app and "noindex,nofollow" in app)
check("network vs empty distinct", "not an empty portfolio" in app and "pfRetry" in app)
check("staging noindex", 'content="noindex,nofollow"' in html and "Disallow: /" in (ROOT/"robots.txt").read_text())
check("dummy noindex", "dummycreator" in app)
check("no hire CTA", "Hire Me" not in app.replace("never Hire Me",""))
# contrast harness: every theme accent (safe-adjusted) vs bg, on-accent vs accent
harness=r"""
global.window={supabase:{createClient:()=>({auth:{onAuthStateChange(){}}})}};
const els={};const mk=()=>({textContent:'',innerHTML:'',hidden:false,value:'',style:{},classList:{toggle(){},add(){},remove(){}},querySelectorAll:()=>[],closest:()=>null});
global.document={getElementById:id=>els[id]||(els[id]=mk()),querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},body:mk(),head:mk(),createElement:()=>mk()};
global.location={origin:'https://x',pathname:'/staging/',search:'',hash:''};
global.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
""" + app + r"""
const out={};
for(const [k,t] of Object.entries(PF_THEMES))for(const mode of ['light','dark']){
 const p={theme:k,theme_mode:mode};const a=pfSafeAccent(p);
 out[k+'-'+mode]={accent:a,vsBg:pfContrast(a,mode==='light'?'#F7F5EF':'#171717'),on:pfContrast(a,pfOnAccent(a))};}
// worst custom colours
for(const c of ['#FFFF00','#FFFFFF','#000000','#FF6433','#00FF00'])for(const mode of ['light','dark']){
 const p={theme:'cinematic',theme_mode:mode,theme_accent:c};const a=pfSafeAccent(p);
 out['custom-'+c+'-'+mode]={accent:a,vsBg:pfContrast(a,mode==='light'?'#F7F5EF':'#171717'),on:pfContrast(a,pfOnAccent(a))};}
const cfg=pfConfig({sections:{hero:{on:true,title:'T'}},appearance:{theme:'premium',theme_accent:'#123456',cover_url:'javascript:alert(1)',logo_url:'https://x/y.png'}});
out.cfg={theme:cfg.appearance.theme,cover:cfg.appearance.cover_url,logo:cfg.appearance.logo_url};
console.log(JSON.stringify(out));
"""
with tempfile.NamedTemporaryFile("w",suffix=".js",delete=False) as f: f.write(harness); path=f.name
r=subprocess.run(["node",path],capture_output=True,text=True,timeout=60)
check("node harness runs",r.returncode==0)
if r.returncode: print(r.stderr[-1500:])
else:
 import json; out=json.loads(r.stdout.strip().splitlines()[-1])
 for k,v in out.items():
  if isinstance(v,dict) and "vsBg" in v:
   check(f"contrast AA {k} {v['accent']}", v["vsBg"]>=4.5 and v["on"]>=4.5)
 check("appearance sanitised (js cover dropped)", out["cfg"]=={"theme":"premium","cover":None,"logo":"https://x/y.png"})
for n,ok in checks: print("PASS" if ok else "FAIL",n)
print(f"{sum(o for _,o in checks)}/{len(checks)} PASS")
sys.exit(0 if all(o for _,o in checks) else 1)
