"""Post-migration live re-probe: profiles privacy + dependencies + 4 audit fixes.
Staging dummy accounts only. Run AFTER 2027-01-01-profiles-privacy-own-only.sql.
Expect: each auth user sees ONLY own profiles row; public discovery, username,
saved creators, enquiry insert, messaging, attachment, unread, accept retry OK.
"""
import subprocess, json, time, uuid
B="https://xeipjbfdqdfwfnjoueur.supabase.co";K="sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa"
def req(m,p,body=None,tok=None,prefer=None,raw=None,ctype="application/json"):
 for a in range(4):
  cmd=["curl","-s","-m","25","-w","\n%{http_code}","-X",m,"-H",f"apikey: {K}","-H",f"Content-Type: {ctype}"]
  if tok:cmd+=[ "-H",f"Authorization: Bearer {tok}"]
  if prefer:cmd+=[ "-H",f"Prefer: {prefer}"]
  if raw is not None:cmd+=[ "--data-binary",raw]
  elif body is not None:cmd+=[ "-d",json.dumps(body)]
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
 print("AUTH",em,s)
assert all(u["tok"] for u in users.values()),"auth blocked"
ca,cl,cb=users["creator.a@gmail.com"],users["client.a@gmail.com"],users["client.b@gmail.com"]

# 1 PRIVACY: own-only
for em,u in users.items():
 s,b=req("GET","/rest/v1/profiles?select=id,role,company,phone,portfolio_draft&limit=50",tok=u["tok"])
 rows=json.loads(b) if s==200 else []
 print("PRIVACY",em,s,"rows",len(rows),"own_only",len(rows)==1 and rows[0]["id"]==u["id"])
for em,u,other in [("client.a->creator.a",cl,ca),("creator.a->client.a",ca,cl)]:
 s,b=req("GET",f"/rest/v1/profiles?select=id,phone,company&id=eq.{other['id']}",tok=u["tok"])
 print("PRIVACY other",em,s,b[:120],"(expect [])")
print("PRIVACY anon profiles",req("GET","/rest/v1/profiles?select=id")[0],"(expect 401)")

# 2 DISCOVERY / PORTFOLIO / USERNAME preserved
s,b=req("GET","/rest/v1/public_profiles?select=id,name,username,role&limit=50")
rows=json.loads(b) if s==200 else []
print("DISCOVERY anon public_profiles",s,"creators",len(rows),"all_creator",all(r["role"]=="Creator" for r in rows))
print("DISCOVERY private cols",req("GET","/rest/v1/public_profiles?select=id,company,phone,portfolio_draft&limit=1")[0],"(expect 400)")
s,b=req("GET","/rest/v1/public_profiles?select=id,username&username=eq.dummycreator")
print("PORTFOLIO ?u=dummycreator",s,b[:200])
print("USERNAME taken",req("POST","/rest/v1/rpc/username_available",{"candidate":"dummycreator"}))
print("USERNAME free",req("POST","/rest/v1/rpc/username_available",{"candidate":"zz_free_name_99"}))

# 3 SAVED CREATORS (role helper) + audit fix 1
print("SAVE creator self (expect 403)",req("POST","/rest/v1/saved_creators",{"client_id":ca["id"],"creator_id":ca["id"]},ca["tok"])[0])
print("SAVE client->client (expect 403)",req("POST","/rest/v1/saved_creators",{"client_id":cl["id"],"creator_id":cb["id"]},cl["tok"])[0])
s,b=req("GET",f"/rest/v1/saved_creators?select=client_id&client_id=eq.{cl['id']}&creator_id=eq.{ca['id']}",tok=cl["tok"])
existed=s==200 and len(json.loads(b))>0
s,b=req("POST","/rest/v1/saved_creators",{"client_id":cl["id"],"creator_id":ca["id"]},cl["tok"],"return=representation")
print("SAVE client->creator (expect 201/409)",s,b[:160])
if s in (200,201) and not existed:
 print(" cleanup",req("DELETE",f"/rest/v1/saved_creators?client_id=eq.{cl['id']}&creator_id=eq.{ca['id']}",tok=cl["tok"])[0])

# 4 ENQUIRY insert (creator-role policy via helper) + MESSAGING + ATTACHMENT
s,b=req("POST","/rest/v1/enquiries",{"client_id":cl["id"],"creator_id":ca["id"],
 "need":"Privacy audit dummy enquiry","budget":"₹5,000–15,000","timeline":"1–2 weeks"},
 cl["tok"],"return=representation")
print("ENQUIRY insert client->creator (expect 201)",s,b[:300])
enq=(json.loads(b)[0]["id"] if s in (200,201) and json.loads(b) else None)
if enq:
 mid=str(uuid.uuid4())
 s,b=req("POST","/rest/v1/project_messages",{"enquiry_id":enq,"sender_id":cl["id"],
  "body":"privacy dummy msg","client_msg_id":mid},cl["tok"],"return=representation")
 print("MSG client->creator (expect 201)",s,b[:200])
 s,b=req("POST","/rest/v1/project_messages",{"enquiry_id":enq,"sender_id":ca["id"],
  "body":"privacy dummy reply","client_msg_id":str(uuid.uuid4())},ca["tok"],"return=representation")
 print("MSG creator->client (expect 201)",s,b[:200])
 print("MSG outsider client.b (expect 403)",req("POST","/rest/v1/project_messages",
  {"enquiry_id":enq,"sender_id":cb["id"],"body":"x","client_msg_id":str(uuid.uuid4())},cb["tok"])[0])
 # attachment: upload as client, signed URL as creator, denied for client.b
 path=f"{enq}/{cl['id']}/{mid}.txt"
 s,b=req("POST",f"/storage/v1/object/project-attachments/{path}",tok=cl["tok"],
  raw="dummy attachment",ctype="text/plain")
 print("ATTACH upload client (expect 200)",s,b[:200])
 s,b=req("POST","/rest/v1/project_messages",{"enquiry_id":enq,"sender_id":cl["id"],
  "body":None,"attachment_path":path,"attachment_name":"dummy.txt",
  "attachment_type":"text/plain","attachment_size":16,"client_msg_id":str(uuid.uuid4())},
  cl["tok"],"return=representation")
 print("ATTACH message row (expect 201)",s,b[:200])
 for em,u in [("creator participant",ca),("client.b outsider",cb)]:
  s,b=req("POST",f"/storage/v1/object/sign/project-attachments/{path}",
   {"expiresIn":3600},u["tok"])
  print("ATTACH signed-url",em,s,b[:160])
 print("ENQUIRY withdraw cleanup",req("PATCH",f"/rest/v1/enquiries?id=eq.{enq}",
  {"discussion_status":"withdrawn"},cl["tok"])[0])

# 5 AUDIT FIXES 2-4 retest
for field,val in [("username","BAD NAME!!"),("theme","not-a-theme")]:
 print("CONSTRAINT",field,req("PATCH",f"/rest/v1/profiles?id=eq.{ca['id']}",{field:val},ca["tok"])[0],"(expect 400)")
print("UNREAD creator.a",req("POST","/rest/v1/rpc/my_unread_counts",{},ca["tok"]))
s,b=req("GET","/rest/v1/quotations?select=id,status&status=eq.accepted",tok=cl["tok"])
qs=json.loads(b) if s==200 else []
if qs:
 s,b=req("POST","/rest/v1/rpc/accept_quotation",{"p_quotation_id":qs[0]["id"]},cl["tok"])
 print("ACCEPT retry (expect 200 same agreement)",s,b[:300])
 s,b=req("GET","/rest/v1/agreements?select=id",tok=cl["tok"])
 print("AGREEMENTS count client.a",s,b[:200])
