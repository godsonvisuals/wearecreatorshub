"""Closed discussion + immutable quotation/agreement DB live probe. Staging dummy only."""
import subprocess,json,time,uuid,os
B="https://xeipjbfdqdfwfnjoueur.supabase.co";K="sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa"
PW=os.environ.get("STAGING_TEST_PASSWORD","StagingTest123!")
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
U={}
for em in ["creator.a@gmail.com","client.a@gmail.com","client.b@gmail.com"]:
 s,b=req("POST","/auth/v1/token?grant_type=password",{"email":em,"password":PW})
 d=json.loads(b) if s==200 else {};U[em]={"tok":d.get("access_token"),"id":(d.get("user") or {}).get("id")}
 print("AUTH",em,s)
ca,cl,cb=U["creator.a@gmail.com"],U["client.a@gmail.com"],U["client.b@gmail.com"]
assert all(u["tok"] for u in U.values())
def enquiry(label):
 s,b=req("POST","/rest/v1/enquiries",{"client_id":cl["id"],"creator_id":ca["id"],"need":label,"budget":"₹5,000–15,000","timeline":"1–2 weeks"},cl["tok"],"return=representation")
 print("ENQUIRY",label,s,b[:220]);return json.loads(b)[0]["id"] if s in(200,201) else None
def quote(enq,total=1000000):
 body={"enquiry_id":enq,"creator_id":ca["id"],"version":0,"status":"issued","currency":"INR",
 "line_items":[{"description":"Dummy service","amount_minor":total}],"total_minor":total,
 "deliverables":"dummy","milestones":"dummy","revision_rounds":2,"deadline":"2027-01-15",
 "expires_at":"2027-01-20T23:59:59+05:30","inclusions":"x","exclusions":"y","rights_terms":"x","source_file_terms":"x","note":"dummy"}
 s,b=req("POST","/rest/v1/quotations",body,ca["tok"],"return=representation")
 print("QUOTE issue",s,b[:300]);return json.loads(b)[0] if s in(200,201) and json.loads(b) else None

# A immutable issued terms: creator/client try edit total/line_items/deadline, delete
e1=enquiry("Closed immutable probe A");q1=quote(e1)
if q1:
 for who,u in [("creator",ca),("client",cl),("outsider",cb)]:
  print("IMMUT edit total",who,req("PATCH",f"/rest/v1/quotations?id=eq.{q1['id']}",{"total_minor":1},u["tok"],"return=representation"))
  print("IMMUT edit line_items",who,req("PATCH",f"/rest/v1/quotations?id=eq.{q1['id']}",{"line_items":[{"description":"hack","amount_minor":1}]},u["tok"],"return=representation")[0])
 print("IMMUT delete creator",req("DELETE",f"/rest/v1/quotations?id=eq.{q1['id']}",tok=ca["tok"])[0])
 s,b=req("GET",f"/rest/v1/quotations?select=id,total_minor,status,version&id=eq.{q1['id']}",tok=cl["tok"])
 print("IMMUT verify unchanged",s,b[:220])
 # close discussion (withdraw by client), then: message, new quote, accept, respond-update
 print("CLOSE withdraw",req("PATCH",f"/rest/v1/enquiries?id=eq.{e1}",{"discussion_status":"withdrawn"},cl["tok"],"return=representation"))
 print("CLOSED msg client",req("POST","/rest/v1/project_messages",{"enquiry_id":e1,"sender_id":cl["id"],"body":"after close","client_msg_id":str(uuid.uuid4())},cl["tok"],"return=representation"))
 print("CLOSED msg creator",req("POST","/rest/v1/project_messages",{"enquiry_id":e1,"sender_id":ca["id"],"body":"after close","client_msg_id":str(uuid.uuid4())},ca["tok"])[0])
 print("CLOSED new quote",quote(e1,900000))
 print("CLOSED accept rpc",req("POST","/rest/v1/rpc/accept_quotation",{"p_quotation_id":q1["id"]},cl["tok"]))
 print("CLOSED respond update",req("PATCH",f"/rest/v1/quotations?id=eq.{q1['id']}",{"status":"declined","client_note":"x"},cl["tok"],"return=representation"))
 s,b=req("GET",f"/rest/v1/agreements?select=id&enquiry_id=eq.{e1}",tok=cl["tok"]);print("CLOSED agreements (expect [])",s,b[:120])

# B accepted quotation + agreement immutable
e2=enquiry("Closed immutable probe B accept");q2=quote(e2)
if q2:
 print("ACCEPT",req("POST","/rest/v1/rpc/accept_quotation",{"p_quotation_id":q2["id"]},cl["tok"])[0])
 s,b=req("GET",f"/rest/v1/agreements?select=id,total_minor,status,snapshot&enquiry_id=eq.{e2}",tok=cl["tok"])
 ag=json.loads(b)[0] if s==200 and json.loads(b) else None;print("AGREEMENT",s,str(ag)[:300])
 if ag:
  for who,u in [("creator",ca),("client",cl)]:
   print("AGREEMENT edit total",who,req("PATCH",f"/rest/v1/agreements?id=eq.{ag['id']}",{"total_minor":1},u["tok"],"return=representation"))
   print("AGREEMENT edit snapshot",who,req("PATCH",f"/rest/v1/agreements?id=eq.{ag['id']}",{"snapshot":{"total_minor":1}},u["tok"],"return=representation")[0])
   print("AGREEMENT delete",who,req("DELETE",f"/rest/v1/agreements?id=eq.{ag['id']}",tok=u["tok"])[0])
  print("ACCEPTED quote edit",req("PATCH",f"/rest/v1/quotations?id=eq.{q2['id']}",{"total_minor":1},ca["tok"],"return=representation"))
  s,b=req("GET",f"/rest/v1/agreements?select=id,total_minor&enquiry_id=eq.{e2}",tok=cl["tok"]);print("AGREEMENT verify",s,b[:200])
  s,b=req("GET",f"/rest/v1/quotations?select=id,total_minor,status&id=eq.{q2['id']}",tok=cl["tok"]);print("ACCEPTED quote verify",s,b[:200])
