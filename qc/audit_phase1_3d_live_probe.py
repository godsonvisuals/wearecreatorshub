import subprocess,json
B="https://xeipjbfdqdfwfnjoueur.supabase.co";K="sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa"
def req(m,p,body=None,tok=None):
 for a in range(3):
  cmd=["curl","-s","-m","25","-w","\n%{http_code}","-X",m,"-H",f"apikey: {K}","-H","Content-Type: application/json"]
  if tok:cmd+=["-H",f"Authorization: Bearer {tok}"]
  if body is not None:cmd+=["-d",json.dumps(body)]
  cmd+=[B+p]
  o=subprocess.run(cmd,capture_output=True,text=True).stdout
  if "\n" in o:
   b,c=o.rsplit("\n",1)
   if c.strip().isdigit() and c.strip()!="000":return int(c),b
 return 0,o[:200]
toks={}
for em in ["creator.a@gmail.com","client.a@gmail.com","client.b@gmail.com"]:
 s,b=req("POST","/auth/v1/token?grant_type=password",{"email":em,"password":__import__("os").environ.get("STAGING_TEST_PASSWORD","")})
 print("auth",em,s); toks[em]=json.loads(b)["access_token"] if s==200 else None
cols={
"profiles":"id,name,role,category,city,rate,show_city,show_rates,available,languages,username,headline,skills,about,company,phone,theme,theme_mode,theme_accent,theme_font,theme_layout,theme_sections,cover_url,logo_url,portfolio_draft,portfolio_published,portfolio_published_at,created_at",
"works":"id,creator_id,creator_name,title,category,link,credits,about,available,created_at",
"saved_creators":"client_id,creator_id,created_at,removed_at",
"enquiries":"id,client_id,creator_id,need,budget,timeline,message,reply,quotation,project_title,project_type,objective,deliverables,deadline,reference_url,discussion_status,updated_at,created_at",
"project_messages":"id,enquiry_id,sender_id,body,attachment_path,attachment_name,attachment_type,attachment_size,client_msg_id,read_at,created_at",
"quotations":"id,enquiry_id,creator_id,client_id,version,status,line_items,total_minor,currency,deliverables,milestones,revision_rounds,deadline,expires_at,inclusions,exclusions,rights_terms,source_file_terms,note,client_note,accepted_by,accepted_at,created_at,updated_at",
"agreements":"id,enquiry_id,quotation_id,creator_id,client_id,snapshot,accepted_by,accepted_at,signed_at,total_minor,currency,status,created_at",
"public_profiles":"id,name,role,category,available,username,languages,city,rate,show_city,show_rates,created_at,headline,skills,about,theme,theme_mode,theme_accent,theme_font,theme_layout,theme_sections,cover_url,logo_url,portfolio_published,portfolio_published_at,company,phone,portfolio_draft",
"public_works":"id,creator_id,creator_name,title,category,link,credits,about,available,created_at"}
tok=toks["client.a@gmail.com"]
for t,c in cols.items():
 s,b=req("GET",f"/rest/v1/{t}?select={c}&limit=1",tok=tok)
 print("COLS",t,s,b[:260].replace("\n"," "))
for em,t in toks.items():
 if not t:continue
 for tbl in ["enquiries","quotations","agreements","project_messages","saved_creators","profiles"]:
  s,b=req("GET",f"/rest/v1/{tbl}?select=id&limit=20",tok=t)
  try:n=len(json.loads(b))
  except:n=b[:120]
  print("ROWS",em,tbl,s,n)
 print("RPC unread",em,req("POST","/rest/v1/rpc/my_unread_counts",{},t)[0])
print("RPC username taken dummycreator",req("POST","/rest/v1/rpc/username_available",{"candidate":"dummycreator"}))
print("RPC username free",req("POST","/rest/v1/rpc/username_available",{"candidate":"zz_free_987"}))
print("anon quotations/agreements",req("GET","/rest/v1/quotations?select=id")[0],req("GET","/rest/v1/agreements?select=id")[0])
# accept retry idempotency on accepted dummy quote
s,b=req("GET","/rest/v1/quotations?select=id,enquiry_id,version,status,total_minor&order=created_at",tok=tok);print("clientA quotes",s,b[:500])
qs=json.loads(b) if s==200 else []
acc=[q for q in qs if q.get("status")=="accepted"]
if acc:
 print("accept retry",req("POST","/rest/v1/rpc/accept_quotation",{"p_quotation_id":acc[0]["id"]},tok))
s,b=req("GET","/rest/v1/agreements?select=id,enquiry_id,quotation_id,total_minor,currency,status,signed_at",tok=tok);print("clientA agreements",s,b[:500])
# storage
print("bucket list auth",req("GET","/storage/v1/bucket",tok=tok))
print("storage list auth",req("POST","/storage/v1/object/list/project-attachments",{"prefix":"","limit":5},tok))
print("storage list anon",req("POST","/storage/v1/object/list/project-attachments",{"prefix":"","limit":5}))
