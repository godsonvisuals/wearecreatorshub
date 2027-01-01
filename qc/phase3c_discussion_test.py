#!/usr/bin/env python3
"""Phase 3C discussion/messaging + 3B edge fixes.
Node harness on real app.js (rate lakh ranges, reserved-keyword search,
attachment validation) + source checks + live anon probe (messages must
never be anon-readable: 401/403, or 404 before migration)."""
import json, pathlib, subprocess, tempfile, urllib.request, urllib.error
ROOT=pathlib.Path(__file__).resolve().parent.parent
src=(ROOT/"rebuild"/"app.js").read_text(); checks=[]
def check(n,ok): checks.append((n,bool(ok)))
for needle in ["project_messages","project-attachments","createSignedUrl","client_msg_id",
               "attachmentProblem","Open Discussion","Save Draft Brief","discussion_status",
               "isCurrentAuthContext(ctx)||openThreadId","fetchMessagePage","Load older messages",
               "markLoadedRead","syncUnreadBadge","pendingMessage","queueOrphanUpload",
               "my_unread_counts","never silently discard".lower() if False else "NEVER silently discard"]:
    check(f"source {needle}", needle in src)
check("no 200-cap history", "limit(200)" not in src)
check("no silent brief fallback", "brief core still sends" not in src)
mig=(ROOT/"db"/"migrations"/"2027-01-01-phase3c-qc-corrections.sql").read_text()
for needle in ["project_messages_attachment_ck","allowed_mime_types","my_unread_counts",
               "enquiries read party","enquiries insert client only",
               "project_messages_before_insert","not exists (select 1 from public.project_messages"]:
    check(f"migration {needle}", needle in mig)
sim=subprocess.run(['node',str(ROOT/"qc"/"phase3c_qc_sim_test.js")],capture_output=True,text=True)
print(sim.stdout.strip())
check("3C QC simulation", sim.returncode==0)
check("no hire wording in thread", "Hire" not in src.split("Phase 3C")[1].split("Settings persistence")[0])
harness=r"""
global.window={supabase:{createClient:()=>({auth:{onAuthStateChange(){}}})}};
const els={};const mkEl=()=>({textContent:'',innerHTML:'',hidden:false,value:'',querySelectorAll:()=>[],classList:{toggle(){},add(){},remove(){}}});
global.document={getElementById:id=>els[id]||(els[id]=mkEl()),querySelectorAll:()=>[],addEventListener(){},body:mkEl()};
global.location={origin:'https://x',pathname:'/staging/',search:'',hash:''};
global.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
"""+src+r"""
const out={};
out.lakh=['1-2 lakh','1.5-2 lakh','₹1-2 lakhs','2 to 3 lakh','1 lakh-2 lakh','2-1 lakh','5-10k','1-2'].map(r=>parseInrRate(r));
out.reserved=['constructor','toString','valueOf','hasOwnProperty','proto','__proto__','editor'].map(q=>{
  try{return searchMatch('Video Editing constructor toString',q)}catch(e){return 'ERR:'+e.message}});
out.attach=[
 attachmentProblem({name:'brief.pdf',size:1000,type:'application/pdf'}),
 attachmentProblem({name:'evil.exe',size:1000,type:'application/octet-stream'}),
 attachmentProblem({name:'big.mp4',size:11*1024*1024,type:'video/mp4'}),
 attachmentProblem({name:'x.png',size:100,type:'text/html'}),
 attachmentProblem(null)];
console.log(JSON.stringify(out));
"""
with tempfile.NamedTemporaryFile('w',suffix='.js',delete=False) as f:
    f.write(harness); path=f.name
r=subprocess.run(['node',path],capture_output=True,text=True)
check("node harness runs", r.returncode==0)
if r.returncode==0:
    out=json.loads(r.stdout.strip().splitlines()[-1])
    check("shared lakh suffix ranges", out['lakh']==[100000,150000,100000,200000,100000,None,5000,1])
    check("reserved keyword search safe", out['reserved']==[True,True,False,False,False,False,True])
    check("attachment validation", out['attach'][0]=='' and all(out['attach'][1:4]) and out['attach'][4]=='')
else:
    print(r.stderr[-500:])
# live anon probe
key='sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa'
req=urllib.request.Request('https://xeipjbfdqdfwfnjoueur.supabase.co/rest/v1/project_messages?select=id&limit=1',
    headers={'apikey':key,'Authorization':'Bearer '+key})
try:
    with urllib.request.urlopen(req,timeout=20) as resp: status=resp.status
except urllib.error.HTTPError as e: status=e.code
except Exception as e: status=0
check(f"anon messages denied (HTTP {status}; 404=pre-migration)", status in (401,403,404))
for label,url,method in [
  ("enquiries","https://xeipjbfdqdfwfnjoueur.supabase.co/rest/v1/enquiries?select=id&limit=1","GET"),
  ("unread rpc","https://xeipjbfdqdfwfnjoueur.supabase.co/rest/v1/rpc/my_unread_counts","POST")]:
    req=urllib.request.Request(url,data=b'{}' if method=='POST' else None,method=method,
        headers={'apikey':key,'Authorization':'Bearer '+key,'Content-Type':'application/json'})
    st=0
    for _attempt in range(3):  # transient network = retry, then BLOCKED-ish 0
        try:
            with urllib.request.urlopen(req,timeout=20) as resp: st=resp.status
            break
        except urllib.error.HTTPError as e: st=e.code;break
        except Exception: st=0
    check(f"anon {label} denied (HTTP {st})", st in (401,403,404))
for n,ok in checks: print(('PASS' if ok else 'FAIL'),n)
print(f"{sum(ok for _,ok in checks)}/{len(checks)} PASS")
raise SystemExit(0 if all(ok for _,ok in checks) else 1)
