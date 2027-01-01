"""No enquiry withdrawal/decline after agreement acceptance probe.
Staging dummy accounts only. Password from env STAGING_TEST_PASSWORD (required).
Expect FAIL before 2027-01-01-no-close-after-agreement.sql, PASS after.
Exit 1 if any check fails."""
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
def patch(table, rid, body, u):
    return req("PATCH", f"/rest/v1/{table}?id=eq.{rid}", body, u["tok"], "return=representation")
def get_enquiry(rid, u):
    s, b = req("GET", f"/rest/v1/enquiries?id=eq.{rid}&select=id,discussion_status", tok=u["tok"])
    r = rows(b); return r[0] if r else None
def agreed_enquiry(label):
    e = enquiry(label); assert e
    qbody = {"enquiry_id": e, "creator_id": ca["id"], "version": 0, "status": "issued",
             "currency": "INR",
             "line_items": [{"description": "Dummy service", "amount_minor": 1000000}],
             "total_minor": 1000000, "deliverables": "dummy", "milestones": "dummy",
             "revision_rounds": 2, "deadline": "2027-01-15",
             "expires_at": "2027-01-20T23:59:59+05:30", "inclusions": "x",
             "exclusions": "y", "rights_terms": "x", "source_file_terms": "x",
             "note": "dummy"}
    s, b = req("POST", "/rest/v1/quotations", qbody, ca["tok"], "return=representation")
    q = rows(b)[0] if s in (200, 201) and rows(b) else None
    check(label + ": quotation issue", q is not None, f"http={s} {b[:160]}")
    assert q
    s, b = req("POST", "/rest/v1/rpc/accept_quotation", {"p_quotation_id": q["id"]}, cl["tok"])
    check(label + ": quotation accept (agreement created)", s == 200, f"http={s} {b[:160]}")
    assert s == 200
    return e

# ---- Pre-agreement transitions still allowed (preservation) ----
e_w = enquiry("No-close probe pre-agreement withdraw"); assert e_w
s, b = patch("enquiries", e_w, {"discussion_status": "withdrawn"}, cl)
check("pre-agreement client withdraw allowed",
      s == 200 and rows(b) and rows(b)[0].get("discussion_status") == "withdrawn",
      f"http={s} {b[:140]}")
e_d = enquiry("No-close probe pre-agreement decline"); assert e_d
s, b = patch("enquiries", e_d, {"discussion_status": "declined"}, ca)
check("pre-agreement creator decline allowed",
      s == 200 and rows(b) and rows(b)[0].get("discussion_status") == "declined",
      f"http={s} {b[:140]}")

# ---- Post-agreement withdraw blocked (reported bug) ----
e1 = agreed_enquiry("No-close probe A withdraw after agreement")
s, b = patch("enquiries", e1, {"discussion_status": "withdrawn"}, cl)
cur = get_enquiry(e1, cl)
check("post-agreement client withdraw blocked",
      s in (400, 401, 403) and cur and cur.get("discussion_status") == "discussing",
      f"http={s} status={cur and cur.get('discussion_status')} {b[:140]}")
s, b = patch("enquiries", e1, {"discussion_status": "withdrawn"}, cb)
cur = get_enquiry(e1, cl)
check("post-agreement outsider withdraw blocked/no-op",
      (s in (400, 401, 403) or (s == 200 and rows(b) == []))
      and cur and cur.get("discussion_status") == "discussing",
      f"http={s} status={cur and cur.get('discussion_status')} {b[:140]}")

# ---- Post-agreement decline blocked (separate agreed enquiry) ----
e2 = agreed_enquiry("No-close probe B decline after agreement")
s, b = patch("enquiries", e2, {"discussion_status": "declined"}, ca)
cur = get_enquiry(e2, ca)
check("post-agreement creator decline blocked",
      s in (400, 401, 403) and cur and cur.get("discussion_status") == "discussing",
      f"http={s} status={cur and cur.get('discussion_status')} {b[:140]}")

# ---- Post-agreement messaging preserved on e1 ----
def msg(enq, u, body):
    s, b = req("POST", "/rest/v1/project_messages",
               {"enquiry_id": enq, "sender_id": u["id"], "body": body,
                "client_msg_id": str(uuid.uuid4())}, u["tok"], "return=representation")
    print("MSG", s, b[:160]); return rows(b)[0] if s in (200, 201) and rows(b) else None
m1 = msg(e1, cl, "post agreement client message")
check("post-agreement client messaging preserved", m1 is not None)
m2 = msg(e1, ca, "post agreement creator message")
check("post-agreement creator messaging preserved", m2 is not None)
if m2:
    s, b = patch("project_messages", m2["id"], {"read_at": "2027-01-01T00:00:00Z"}, cl)
    check("post-agreement read_at preserved", s == 200 and bool(rows(b)), f"http={s} {b[:120]}")
s, b = req("GET", f"/rest/v1/agreements?enquiry_id=eq.{e1}&select=id,status,total_minor", tok=cl["tok"])
check("agreement still present/active after close attempts",
      s == 200 and len(rows(b)) == 1 and rows(b)[0].get("status") == "active",
      f"http={s} {b[:160]}")
print("RESULT", "PASS" if not fails else f"FAIL ({len(fails)}): " + "; ".join(fails))
sys.exit(1 if fails else 0)
