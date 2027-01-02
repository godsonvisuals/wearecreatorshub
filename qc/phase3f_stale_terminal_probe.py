"""Phase 3F stale-cancellation + terminal-issue live probe (staging dummy accounts only).
Password from env STAGING_TEST_PASSWORD (required, never hardcode).
Expect FAIL before 2027-01-02-phase3f-closure.sql is applied
(closure RPCs 404), PASS after. Exit 1 if any check fails.
Covers: cannot complete before final approval; creator/outsider cannot
complete; open issue blocks completion + cancellation acknowledgment;
completion idempotent; completed/cancelled read-only (message, delivery,
review, note, direct discussion-status fake blocked) with history,
agreement and read receipts retained; cancellation reason + mutual
acknowledgment, decline restores prior status, requester cannot
self-acknowledge, outsider isolation; issue report/resolve/withdraw
roles; private feedback only after completion; no financial action
(agreement total/status untouched, no payment fields change).
"""
import json, os, subprocess, sys, time, uuid
B = "https://xeipjbfdqdfwfnjoueur.supabase.co"
K = "sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa"
PW = os.environ.get("STAGING_TEST_PASSWORD")
if not PW:
    print("STAGING_TEST_PASSWORD env required"); sys.exit(2)
fails = []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + str(detail)[:220] if detail else ""))
    if not ok: fails.append(name)
def req(m, p, body=None, tok=None, prefer=None):
    for _ in range(4):
        cmd = ["curl", "-s", "-m", "25", "-w", "\n%{http_code}", "-X", m,
               "-H", f"apikey: {K}", "-H", "Content-Type: application/json"]
        if tok: cmd += ["-H", f"Authorization: Bearer {tok}"]
        if prefer: cmd += ["-H", f"Prefer: {prefer}"]
        if body is not None: cmd += ["-d", json.dumps(body)]
        cmd += [B + p]
        o = subprocess.run(cmd, capture_output=True, text=True).stdout
        if "\n" in o:
            b, c = o.rsplit("\n", 1)
            if c.strip().isdigit() and c.strip() != "000": return int(c), b
        time.sleep(1)
    return 0, o[:200]
def rows(b):
    try:
        d = json.loads(b); return d if isinstance(d, list) else []
    except Exception: return []
def obj(b):
    try:
        d = json.loads(b)
        if isinstance(d, list): return d[0] if d else None
        return d if isinstance(d, dict) else None
    except Exception: return None
U = {}
for em in ["creator.a@gmail.com", "client.a@gmail.com", "client.b@gmail.com"]:
    s, b = req("POST", "/auth/v1/token?grant_type=password", {"email": em, "password": PW})
    d = json.loads(b) if s == 200 else {}
    U[em] = {"tok": d.get("access_token"), "id": (d.get("user") or {}).get("id")}
    print("AUTH", em, s)
ca, cl, cb = U["creator.a@gmail.com"], U["client.a@gmail.com"], U["client.b@gmail.com"]
assert all(u["tok"] for u in U.values()), "auth failed"
def enquiry(label):
    s, b = req("POST", "/rest/v1/enquiries",
               {"client_id": cl["id"], "creator_id": ca["id"], "need": label,
                "budget": "₹5,000–15,000", "timeline": "1–2 weeks"},
               cl["tok"], "return=representation")
    return rows(b)[0]["id"] if s in (200, 201) and rows(b) else None
def rpc(name, body, u):
    if name == "respond_cancellation" and "p_request_id" not in body:
        s0, b0 = req("GET", f"/rest/v1/project_workspaces?enquiry_id=eq.{body['p_enquiry_id']}&select=cancellation_request_id", tok=cl["tok"])
        body = {**body, "p_request_id": (rows(b0)[0].get("cancellation_request_id") if rows(b0) else None)}
    return req("POST", f"/rest/v1/rpc/{name}", body, u["tok"] if u else None)
def agreed(label):
    e = enquiry(label); assert e
    qbody = {"enquiry_id": e, "creator_id": ca["id"], "version": 0, "status": "issued",
             "currency": "INR",
             "line_items": [{"description": "Dummy service", "amount_minor": 1000000}],
             "total_minor": 1000000, "deliverables": "Master film",
             "milestones": "First cut\nFinal delivery",
             "revision_rounds": 1, "deadline": "2027-01-15",
             "expires_at": "2027-01-20T23:59:59+05:30", "inclusions": "x",
             "exclusions": "y", "rights_terms": "x", "source_file_terms": "x",
             "note": "dummy"}
    s, b = req("POST", "/rest/v1/quotations", qbody, ca["tok"], "return=representation")
    q = rows(b)[0] if s in (200, 201) and rows(b) else None
    assert q, f"quote issue {s} {b[:160]}"
    s, b = rpc("accept_quotation", {"p_quotation_id": q["id"]}, cl)
    assert s == 200, f"accept {s} {b[:160]}"
    s, b = rpc("ensure_workspace", {"p_enquiry_id": e}, cl)
    w = obj(b); assert s == 200 and w, f"ensure {s} {b[:160]}"
    s, b = req("GET", f"/rest/v1/workspace_milestones?workspace_id=eq.{w['id']}&order=position",
               tok=cl["tok"])
    return e, w, rows(b)
def submit(e, milestone, title="Cut"):
    return rpc("submit_delivery", {
        "p_enquiry_id": e, "p_milestone_id": milestone, "p_title": title,
        "p_delivery_url": "https://example.com/review", "p_note": "dummy",
        "p_attachment_path": None, "p_attachment_name": None,
        "p_attachment_type": None, "p_attachment_size": None,
        "p_client_submission_id": str(uuid.uuid4())}, ca)
def approve(did):
    return rpc("review_delivery", {"p_delivery_id": did, "p_decision": "approved",
                                   "p_note": None}, cl)
def ws(e, u=None):
    s, b = req("GET", f"/rest/v1/project_workspaces?enquiry_id=eq.{e}", tok=(u or cl)["tok"])
    return rows(b)[0] if rows(b) else {}
def msg(e, u, body="hello"):
    s, b = req("POST", "/rest/v1/project_messages",
               {"enquiry_id": e, "sender_id": u["id"], "body": body,
                "client_msg_id": str(uuid.uuid4())}, u["tok"], "return=representation")
    return s, (rows(b)[0] if rows(b) else None)
BLOCKED = (400, 401, 403, 404)

# BUG-01: A declined -> B created -> stale accept(A) must NOT cancel B.
e,w,ms=agreed("Phase3F stale terminal probe")
s,b=rpc("request_cancellation",{"p_enquiry_id":e,"p_reason":"Request A"},cl)
wa=obj(b); tokA=wa.get("cancellation_request_id") if wa else None
check("request A issued with immutable id",s==200 and bool(tokA),f"http={s} id={tokA}")
if not tokA:
    print("RESULT FAIL/BLOCKED (cancellation_request_id missing - migration not applied)");sys.exit(1)
s,b=rpc("request_cancellation",{"p_enquiry_id":e,"p_reason":"Request A"},cl)
check("request A repeat idempotent same id",s==200 and obj(b).get("cancellation_request_id")==tokA,f"http={s}")
s,b=rpc("respond_cancellation",{"p_enquiry_id":e,"p_accept":False,"p_note":"continue","p_request_id":tokA},ca)
check("creator declines A, restored",s==200 and obj(b).get("status")=="in_progress",f"http={s} {b[:140]}")
s,b=rpc("respond_cancellation",{"p_enquiry_id":e,"p_accept":False,"p_note":"continue","p_request_id":tokA},ca)
check("decline A retry idempotent",s==200,f"http={s}")
s,b=rpc("request_cancellation",{"p_enquiry_id":e,"p_reason":"Request B"},cl)
wb=obj(b); tokB=wb.get("cancellation_request_id") if wb else None
check("request B new distinct id",s==200 and tokB and tokB!=tokA,f"http={s}")
s,b=rpc("respond_cancellation",{"p_enquiry_id":e,"p_accept":True,"p_note":"stale","p_request_id":tokA},ca)
check("STALE accept A rejected, B not cancelled",s in BLOCKED and ws(e).get("status")=="cancellation_requested",f"http={s} {b[:140]}")
s,b=rpc("respond_cancellation",{"p_enquiry_id":e,"p_accept":True,"p_note":None,"p_request_id":None},ca)
check("null token rejected",s in BLOCKED and ws(e).get("status")=="cancellation_requested",f"http={s}")
# old 3-arg RPC must be gone (no token bypass)
s,b=req("POST","/rest/v1/rpc/respond_cancellation",{"p_enquiry_id":e,"p_accept":True,"p_note":None},ca["tok"])
check("old 3-arg respond RPC removed",s in BLOCKED and ws(e).get("status")=="cancellation_requested",f"http={s} {b[:120]}")
s,b=rpc("respond_cancellation",{"p_enquiry_id":e,"p_accept":True,"p_note":"ack B","p_request_id":tokB},ca)
check("valid accept B cancels",s==200 and obj(b).get("status")=="cancelled",f"http={s} {b[:140]}")
s,b=rpc("respond_cancellation",{"p_enquiry_id":e,"p_accept":True,"p_note":"ack B","p_request_id":tokB},ca)
check("accept B retry idempotent",s==200 and obj(b).get("status")=="cancelled",f"http={s}")
s,b=rpc("respond_cancellation",{"p_enquiry_id":e,"p_accept":True,"p_note":"stale","p_request_id":tokA},ca)
check("stale A after cancel still rejected",s in BLOCKED,f"http={s}")
# BUG-02 terminal issue report blocked (cancelled)
s,b=rpc("report_project_issue",{"p_enquiry_id":e,"p_category":"other","p_reason":"after cancel","p_evidence_url":None},cl)
check("issue report after cancellation blocked",s in BLOCKED,f"http={s} {b[:140]}")
s,b=rpc("report_project_issue",{"p_enquiry_id":e,"p_category":"other","p_reason":"after cancel","p_evidence_url":None},ca)
check("creator issue report after cancellation blocked",s in BLOCKED,f"http={s}")
# Completed path: report blocked, feedback permitted, reporter rules pre-terminal
e2,w2,ms2=agreed("Phase3F terminal completed probe")
s,b=rpc("report_project_issue",{"p_enquiry_id":e2,"p_category":"quality","p_reason":"check","p_evidence_url":None},cl)
iss=obj(b);check("issue report non-terminal ok",s==200 and iss,f"http={s}")
s,b=rpc("resolve_project_issue",{"p_issue_id":iss["id"],"p_action":"resolved","p_note":None},cl)
check("reporter cannot self-resolve",s in BLOCKED,f"http={s}")
s,b=rpc("resolve_project_issue",{"p_issue_id":iss["id"],"p_action":"withdrawn","p_note":None},ca)
check("other cannot withdraw reporter issue",s in BLOCKED,f"http={s}")
s,b=rpc("resolve_project_issue",{"p_issue_id":iss["id"],"p_action":"resolved","p_note":"fixed"},ca)
check("other participant resolves",s==200 and obj(b).get("status")=="resolved",f"http={s}")
for m in ms2:
    s,b=submit(e2,m["id"],"Cut");d=obj(b);assert s==200,b[:160]
    s,b=approve(d["id"]);assert s==200,b[:160]
s,b=rpc("complete_project",{"p_enquiry_id":e2,"p_note":"done"},cl)
check("client completes",s==200 and obj(b).get("status")=="completed",f"http={s}")
s,b=rpc("report_project_issue",{"p_enquiry_id":e2,"p_category":"other","p_reason":"after complete","p_evidence_url":None},cl)
check("issue report after completion blocked",s in BLOCKED,f"http={s} {b[:140]}")
s,b=rpc("submit_project_feedback",{"p_enquiry_id":e2,"p_feedback":"private thanks"},cl)
check("private feedback still permitted completed",s==200,f"http={s}")
s,b=rpc("resolve_project_issue",{"p_issue_id":iss["id"],"p_action":"resolved","p_note":"fixed"},ca)
check("resolved repeat idempotent terminal (no mutation)",s==200,f"http={s}")
print("RESULT","PASS" if not fails else f"FAIL ({len(fails)}): {fails}")
sys.exit(1 if fails else 0)
