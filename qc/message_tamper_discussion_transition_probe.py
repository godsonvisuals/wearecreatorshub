"""BUG-01 message tampering + BUG-02 closed-discussion reopen probe.
Staging dummy accounts only. Password from env STAGING_TEST_PASSWORD (required).
Expect FAIL before 2027-01-01-message-tamper-discussion-transition-enforcement.sql,
PASS after. Exit 1 if any check fails."""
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
    print("ENQUIRY", label, s, b[:160])
    return rows(b)[0]["id"] if s in (200, 201) and rows(b) else None
def msg(enq, u, body):
    s, b = req("POST", "/rest/v1/project_messages",
               {"enquiry_id": enq, "sender_id": u["id"], "body": body,
                "client_msg_id": str(uuid.uuid4())}, u["tok"], "return=representation")
    print("MSG", s, b[:160]); return rows(b)[0] if s in (200, 201) and rows(b) else None
def patch(table, rid, body, u):
    return req("PATCH", f"/rest/v1/{table}?id=eq.{rid}", body, u["tok"], "return=representation")
def get(table, rid, u):
    s, b = req("GET", f"/rest/v1/{table}?id=eq.{rid}", tok=u["tok"])
    r = rows(b); return r[0] if r else None
def blocked(name, table, rid, body, u, field=None, expect=None):
    s, b = patch(table, rid, body, u)
    ok = s in (400, 401, 403) or (s == 200 and rows(b) == [])
    if ok and field is not None:
        cur = get(table, rid, cl) or get(table, rid, ca)
        ok = cur is not None and cur.get(field) == expect
    check(name, ok, f"http={s} {b[:140]}")

# ---- BUG-01: message tampering ----
e1 = enquiry("Tamper transition probe A"); assert e1
m1 = msg(e1, cl, "original client message"); assert m1
m2 = msg(e1, ca, "original creator message"); assert m2
blocked("recipient body edit blocked", "project_messages", m1["id"], {"body": "tampered"}, ca, "body", "original client message")
blocked("sender body edit blocked", "project_messages", m1["id"], {"body": "tampered2"}, cl, "body", "original client message")
blocked("recipient attachment metadata edit blocked", "project_messages", m1["id"],
        {"attachment_name": "hack.pdf", "attachment_type": "application/pdf", "attachment_size": 10}, ca, "attachment_name", m1.get("attachment_name"))
blocked("recipient created_at edit blocked", "project_messages", m1["id"],
        {"created_at": "2020-01-01T00:00:00Z"}, ca, "created_at", m1["created_at"])
blocked("recipient sender_id edit blocked", "project_messages", m1["id"], {"sender_id": ca["id"]}, ca, "sender_id", cl["id"])
e_other = enquiry("Tamper transition probe other"); assert e_other
blocked("recipient enquiry_id edit blocked", "project_messages", m1["id"], {"enquiry_id": e_other}, ca, "enquiry_id", e1)
blocked("outsider body edit blocked", "project_messages", m1["id"], {"body": "outsider"}, cb, "body", "original client message")
blocked("sender read_at on own message blocked", "project_messages", m2["id"],
        {"read_at": "2027-01-01T00:00:00Z"}, ca, "read_at", None)
s, b = patch("project_messages", m1["id"], {"read_at": "2027-01-01T00:00:00Z"}, ca)
check("recipient read_at update allowed", s == 200 and bool(rows(b)) and rows(b)[0].get("read_at"), f"http={s} {b[:140]}")
blocked("read_at cannot be cleared", "project_messages", m1["id"], {"read_at": None}, ca)
cur = get("project_messages", m1["id"], cl)
check("read_at persisted after clear attempt", bool(cur and cur.get("read_at")), cur and cur.get("read_at"))
s, b = req("DELETE", f"/rest/v1/project_messages?id=eq.{m1['id']}", tok=ca["tok"])
check("message delete blocked/no-op", get("project_messages", m1["id"], cl) is not None, f"http={s}")

# ---- BUG-02: discussion transitions ----
blocked("client cannot decline (creator action)", "enquiries", e1, {"discussion_status": "declined"}, cl, "discussion_status", "discussing")
blocked("creator cannot withdraw (client action)", "enquiries", e1, {"discussion_status": "withdrawn"}, ca, "discussion_status", "discussing")
blocked("participant cannot change creator_id", "enquiries", e1, {"creator_id": cb["id"]}, cl, "creator_id", ca["id"])
s, b = patch("enquiries", e1, {"reply": "creator reply ok", "quotation": "legacy quote"}, ca)
check("creator legacy reply/quotation allowed while discussing", s == 200 and bool(rows(b)), f"http={s} {b[:140]}")
blocked("client cannot edit creator reply", "enquiries", e1, {"reply": "client hack"}, cl, "reply", "creator reply ok")
s, b = patch("enquiries", e1, {"discussion_status": "withdrawn"}, cl)
check("client withdraw allowed", s == 200 and rows(b) and rows(b)[0].get("discussion_status") == "withdrawn", f"http={s} {b[:140]}")
blocked("withdrawn cannot reopen by client", "enquiries", e1, {"discussion_status": "discussing"}, cl, "discussion_status", "withdrawn")
blocked("withdrawn cannot reopen by creator", "enquiries", e1, {"discussion_status": "discussing"}, ca, "discussion_status", "withdrawn")
blocked("withdrawn cannot move to declined", "enquiries", e1, {"discussion_status": "declined"}, ca, "discussion_status", "withdrawn")
blocked("closed discussion reply edit blocked", "enquiries", e1, {"reply": "after close"}, ca, "reply", "creator reply ok")
e2 = enquiry("Tamper transition probe B decline"); assert e2
s, b = patch("enquiries", e2, {"discussion_status": "declined"}, ca)
check("creator decline allowed", s == 200 and rows(b) and rows(b)[0].get("discussion_status") == "declined", f"http={s} {b[:140]}")
blocked("declined cannot reopen by creator", "enquiries", e2, {"discussion_status": "discussing"}, ca, "discussion_status", "declined")
blocked("declined cannot reopen by client", "enquiries", e2, {"discussion_status": "discussing"}, cl, "discussion_status", "declined")
# insert directly as withdrawn must not be possible
s, b = req("POST", "/rest/v1/enquiries",
           {"client_id": cl["id"], "creator_id": ca["id"], "need": "insert withdrawn probe",
            "budget": "₹5,000–15,000", "timeline": "1–2 weeks", "discussion_status": "withdrawn"},
           cl["tok"], "return=representation")
check("insert with discussion_status=withdrawn blocked", s in (400, 401, 403), f"http={s} {b[:140]}")

# ---- Preserve quotation/agreement + post-agreement messaging ----
e3 = enquiry("Tamper transition probe C agreement"); assert e3
qbody = {"enquiry_id": e3, "creator_id": ca["id"], "version": 0, "status": "issued", "currency": "INR",
         "line_items": [{"description": "Dummy service", "amount_minor": 1000000}], "total_minor": 1000000,
         "deliverables": "dummy", "milestones": "dummy", "revision_rounds": 2, "deadline": "2027-01-15",
         "expires_at": "2027-01-20T23:59:59+05:30", "inclusions": "x", "exclusions": "y",
         "rights_terms": "x", "source_file_terms": "x", "note": "dummy"}
s, b = req("POST", "/rest/v1/quotations", qbody, ca["tok"], "return=representation")
q = rows(b)[0] if s in (200, 201) and rows(b) else None
check("quotation issue preserved", q is not None, f"http={s} {b[:160]}")
if q:
    s, b = req("POST", "/rest/v1/rpc/accept_quotation", {"p_quotation_id": q["id"]}, cl["tok"])
    check("quotation accept preserved", s == 200, f"http={s} {b[:160]}")
    m3 = msg(e3, ca, "post agreement message")
    check("messaging after agreement preserved", m3 is not None)
    if m3:
        s, b = patch("project_messages", m3["id"], {"read_at": "2027-01-01T00:00:00Z"}, cl)
        check("read_at after agreement preserved", s == 200 and bool(rows(b)), f"http={s} {b[:120]}")
        blocked("post-agreement body tamper blocked", "project_messages", m3["id"], {"body": "tampered"}, cl, "body", "post agreement message")
print("RESULT", "PASS" if not fails else f"FAIL ({len(fails)}): " + "; ".join(fails))
sys.exit(1 if fails else 0)
