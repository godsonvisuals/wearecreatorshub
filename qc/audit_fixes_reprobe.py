import subprocess,json,time
B="https://xeipjbfdqdfwfnjoueur.supabase.co";K="sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa"
def req(m,p,body=None,tok=None,prefer=None):
 for a in range(4):
  cmd=["curl","-s","-m","25","-w","\n%{http_code}","-X",m,"-H",f"apikey: {K}","-H","Content-Type: application/json"]
  if tok:cmd+=["-H",f"Authorization: Bearer {tok}"]
  if prefer:cmd+=["-H",f"Prefer: {prefer}"]
  if body is not None:cmd+=["-d",json.dumps(body)]
  cmd+=[B+p]
  o=subprocess.run(cmd,capture_output=True,text=True).stdout
  if "\n" in o:
   b,c=o.rsplit("\n",1)
   if c.strip().isdigit() and c.strip()!="000":return int(c),b
  time.sleep(1)
 return 0,o[:200]
users={}
for em in ["creator.a@gmail.com","client.a@gmail.com","client.b@gmail.com"]:
 s,b=req("POST","/auth/v1/token?grant_type=password",{"email":em,"password":__import__("os").environ.get("STAGING_TEST_PASSWORD","")})
 d=json.loads(b) if s==200 else {}
 users[em]={"tok":d.get("access_token"),"id":(d.get("user") or {}).get("id")}
 print("AUTH",em,s,users[em]["id"])
ca,cl,cb=users["creator.a@gmail.com"],users["client.a@gmail.com"],users["client.b@gmail.com"]
assert all(u["tok"] for u in users.values()), "auth blocked"

print("saved existing client.a",req("GET","/rest/v1/saved_creators?select=client_id,creator_id,removed_at",tok=cl["tok"]))
s,b=req("POST","/rest/v1/saved_creators",{"client_id":ca["id"],"creator_id":ca["id"]},ca["tok"],"return=representation")
print("TEST1a creator self-save (expect reject)",s,b[:300])
if s in (200,201): print(" cleanup",req("DELETE",f"/rest/v1/saved_creators?client_id=eq.{ca['id']}&creator_id=eq.{ca['id']}",tok=ca["tok"])[0])
s,b=req("POST","/rest/v1/saved_creators",{"client_id":cl["id"],"creator_id":cb["id"]},cl["tok"],"return=representation")
print("TEST1b client saves client profile (expect reject)",s,b[:300])
if s in (200,201): print(" cleanup",req("DELETE",f"/rest/v1/saved_creators?client_id=eq.{cl['id']}&creator_id=eq.{cb['id']}",tok=cl["tok"])[0])
s0,b0=req("GET",f"/rest/v1/saved_creators?select=client_id,creator_id&client_id=eq.{cl['id']}&creator_id=eq.{ca['id']}",tok=cl["tok"])
existed=s0==200 and len(json.loads(b0))>0
s,b=req("POST","/rest/v1/saved_creators",{"client_id":cl["id"],"creator_id":ca["id"]},cl["tok"],"return=representation")
print("TEST1c client saves creator (expect 201/409, existed=%s)"%existed,s,b[:300])
if s in (200,201) and not existed: print(" cleanup positive",req("DELETE",f"/rest/v1/saved_creators?client_id=eq.{cl['id']}&creator_id=eq.{ca['id']}",tok=cl["tok"])[0])

s,b=req("GET",f"/rest/v1/profiles?select=id,username,theme,portfolio_draft&id=eq.{ca['id']}",tok=ca["tok"])
print("creator profile before",s,b[:400]); orig=json.loads(b)[0] if s==200 and json.loads(b) else {}
for field,val in [("username","BAD NAME!!"),("theme","not-a-theme"),("portfolio_draft","not-json-object")]:
 s,b=req("PATCH",f"/rest/v1/profiles?id=eq.{ca['id']}",{field:val},ca["tok"],"return=representation")
 print(f"TEST2 {field}={val!r} (expect 400)",s,b[:300])
 if s==200: print(" RESTORE",field,req("PATCH",f"/rest/v1/profiles?id=eq.{ca['id']}",{field:orig.get(field)},ca["tok"])[0])
print("creator profile after",req("GET",f"/rest/v1/profiles?select=id,username,theme&id=eq.{ca['id']}",tok=ca["tok"]))

for em,u in users.items(): print("TEST3 my_unread_counts",em,req("POST","/rest/v1/rpc/my_unread_counts",{},u["tok"]))
print("TEST3 anon unread",req("POST","/rest/v1/rpc/my_unread_counts",{})[0])

s,b=req("GET","/rest/v1/quotations?select=id,enquiry_id,version,status,total_minor&status=eq.accepted",tok=cl["tok"])
print("accepted quotes client.a",s,b[:400]); qs=json.loads(b) if s==200 else []
s,b=req("GET","/rest/v1/agreements?select=id,quotation_id,total_minor,status",tok=cl["tok"])
print("agreements before",s,b[:400])
if qs:
 q=qs[0]
 s,b=req("POST","/rest/v1/rpc/accept_quotation",{"p_quotation_id":q["id"]},cl["tok"])
 print("TEST4 accept retry (expect 200 same agreement)",s,b[:700])
 s2,b2=req("GET","/rest/v1/agreements?select=id,quotation_id",tok=cl["tok"])
 print("agreements after",s2,b2[:300])
 print("TEST4b wrong client accept (expect 400)",req("POST","/rest/v1/rpc/accept_quotation",{"p_quotation_id":q["id"]},cb["tok"]))
 print("TEST4c creator accept (expect 400)",req("POST","/rest/v1/rpc/accept_quotation",{"p_quotation_id":q["id"]},ca["tok"])[0])

for em,u in users.items():
 s,b=req("GET","/rest/v1/profiles?select=id,role,company,phone,portfolio_draft&limit=50",tok=u["tok"])
 try:
  rows=json.loads(b); n=len(rows); nn=sum(1 for r in rows if r.get("phone") or r.get("company") or r.get("portfolio_draft"))
 except: n,nn=b[:150],None
 print("TEST5 profiles readable",em,s,"rows",n,"rows_with_private_values",nn)
print("anon profiles",req("GET","/rest/v1/profiles?select=id")[0])
print("anon public_profiles private cols",req("GET","/rest/v1/public_profiles?select=id,company,phone,portfolio_draft&limit=1")[0])
print("client.b isolation enquiries/quotes/agreements/messages",
 [req("GET",f"/rest/v1/{t}?select=id&limit=20",tok=cb["tok"]) for t in ["enquiries","quotations","agreements","project_messages"]])
