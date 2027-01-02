"""Phase 3E project workspace live probe (staging dummy accounts only).
Password from env STAGING_TEST_PASSWORD (required, never hardcode).
Expect FAIL/BLOCKED before 2027-01-02-phase3e-workspace.sql is applied
(tables/RPCs missing), PASS after. Exit 1 if any check fails.
Covers: workspace only after agreement, milestones from snapshot,
creator submit/versioning/idempotency, client approve/revision,
revision-round limit, stale-version review rejected, wrong-role and
outsider attacks, direct-API tamper/delete blocked, anon nothing,
preservation (messaging, agreement immutable, no-close-after-agreement).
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
    return req("POST", f"/rest/v1/rpc/{name}", body, u["tok"] if u else None)
def agreed(label, revisions=1):
    e = enquiry(label); assert e
    qbody = {"enquiry_id": e, "creator_id": ca["id"], "version": 0, "status": "issued",
             "currency": "INR",
             "line_items": [{"description": "Dummy service", "amount_minor": 1000000}],
             "total_minor": 1000000, "deliverables": "Master film",
             "milestones": "First cut\nFinal delivery",
             "revision_rounds": revisions, "deadline": "2027-01-15",
             "expires_at": "2027-01-20T23:59:59+05:30", "inclusions": "x",
             "exclusions": "y", "rights_terms": "x", "source_file_terms": "x",
             "note": "dummy"}
    s, b = req("POST", "/rest/v1/quotations", qbody, ca["tok"], "return=representation")
    q = rows(b)[0] if s in (200, 201) and rows(b) else None
    assert q, f"quote issue {s} {b[:160]}"
    s, b = rpc("accept_quotation", {"p_quotation_id": q["id"]}, cl)
    assert s == 200, f"accept {s} {b[:160]}"
    return e
def submit(e, u, title, sub_id=None, milestone=None, url="https://example.com/review"):
    return rpc("submit_delivery", {
        "p_enquiry_id": e, "p_milestone_id": milestone, "p_title": title,
        "p_delivery_url": url, "p_note": "dummy notes",
        "p_attachment_path": None, "p_attachment_name": None,
        "p_attachment_type": None, "p_attachment_size": None,
        "p_client_submission_id": sub_id or str(uuid.uuid4())}, u)

# ---- Workspace without agreement must be blocked ----
e0 = enquiry("Phase3E probe no agreement"); assert e0
s, b = rpc("ensure_workspace", {"p_enquiry_id": e0}, cl)
check("workspace without agreement blocked", s in (400, 401, 403, 404),
      f"http={s} {b[:140]}")

# ---- Agreed project: workspace + milestones from snapshot ----
e = agreed("Phase3E probe workspace", revisions=1)
s, b = rpc("ensure_workspace", {"p_enquiry_id": e}, cb)
check("outsider ensure_workspace blocked", s in (400, 401, 403),
      f"http={s} {b[:140]}")
s, b = rpc("ensure_workspace", {"p_enquiry_id": e}, cl)
w = obj(b)
check("client opens workspace after agreement", s == 200 and bool(w and w.get("id") and w.get("enquiry_id") == e),
      f"http={s} {b[:160]}")
if not w or not w.get("id") or w.get("enquiry_id") != e:
    print("RESULT FAIL/BLOCKED (workspace unavailable — migration not applied yet)")
    sys.exit(1)
wid = w["id"]
check("workspace revision rounds from agreement", w.get("revision_rounds_total") == 1,
      f"total={w.get('revision_rounds_total')}")
s, b = rpc("ensure_workspace", {"p_enquiry_id": e}, ca)
check("ensure_workspace idempotent (same workspace)",
      s == 200 and obj(b) and obj(b).get("id") == wid, f"http={s}")
s, b = req("GET", f"/rest/v1/workspace_milestones?workspace_id=eq.{wid}&order=position", tok=cl["tok"])
ms = rows(b)
check("milestones derived from agreed plan",
      [m.get("title") for m in ms] == ["First cut", "Final delivery"],
      f"http={s} {[m.get('title') for m in ms]}")
s, b = req("GET", f"/rest/v1/project_workspaces?id=eq.{wid}", tok=cb["tok"])
check("outsider cannot read workspace", s == 200 and rows(b) == [], f"http={s} {b[:100]}")
s, b = req("GET", f"/rest/v1/project_workspaces?id=eq.{wid}")
check("anon cannot read workspace", s in (401, 403) or rows(b) == [], f"http={s}")

# ---- Wrong-role submit / direct tamper ----
s, b = submit(e, cl, "Client trying to submit")
check("client cannot submit delivery (creator only)", s in (400, 401, 403),
      f"http={s} {b[:140]}")
s, b = submit(e, cb, "Outsider submit")
check("outsider cannot submit delivery", s in (400, 401, 403), f"http={s}")

# ---- Creator submit v1 + idempotent retry ----
sub1 = str(uuid.uuid4())
s, b = submit(e, ca, "First cut", sub1, ms[0]["id"] if ms else None)
d1 = obj(b)
check("creator submits delivery v1", s == 200 and d1 and d1.get("version") == 1
      and d1.get("status") == "in_review", f"http={s} {b[:160]}")
s, b = submit(e, ca, "First cut", sub1, ms[0]["id"] if ms else None)
check("duplicate submit idempotent (same version)",
      s == 200 and obj(b) and obj(b).get("id") == (d1 or {}).get("id"), f"http={s}")
s, b = req("PATCH", f"/rest/v1/workspace_deliveries?id=eq.{d1['id']}",
           {"title": "hacked"}, ca["tok"], "return=representation")
check("delivery edit blocked (immutable)", s in (400, 401, 403) or rows(b) == [],
      f"http={s} {b[:120]}")
s, b = req("DELETE", f"/rest/v1/workspace_deliveries?id=eq.{d1['id']}", tok=ca["tok"])
check("delivery delete blocked", s in (400, 401, 403), f"http={s}")
s, b = req("POST", "/rest/v1/workspace_deliveries",
           {"workspace_id": wid, "version": 99, "title": "direct insert",
            "delivery_url": "https://example.com/x", "submitted_by": ca["id"],
            "client_submission_id": str(uuid.uuid4())},
           ca["tok"], "return=representation")
check("direct delivery insert blocked (RPC only)", s in (400, 401, 403), f"http={s}")

# ---- Wrong-role review, then revision (uses the 1 included round) ----
s, b = rpc("review_delivery", {"p_delivery_id": d1["id"], "p_decision": "approved",
                               "p_note": None}, ca)
check("creator cannot approve own delivery", s in (400, 401, 403), f"http={s}")
s, b = rpc("review_delivery", {"p_delivery_id": d1["id"], "p_decision": "approved",
                               "p_note": None}, cb)
check("outsider cannot review", s in (400, 401, 403), f"http={s}")
s, b = rpc("review_delivery", {"p_delivery_id": d1["id"],
                               "p_decision": "revision_requested", "p_note": ""}, cl)
check("revision without feedback blocked", s in (400, 401, 403), f"http={s}")
s, b = rpc("review_delivery", {"p_delivery_id": d1["id"],
                               "p_decision": "revision_requested",
                               "p_note": "00:15 adjust logo timing"}, cl)
check("client requests revision with feedback",
      s == 200 and obj(b) and obj(b).get("status") == "revision_requested",
      f"http={s} {b[:140]}")
s, b = rpc("review_delivery", {"p_delivery_id": d1["id"], "p_decision": "approved",
                               "p_note": None}, cl)
check("stale/double review rejected", s in (400, 401, 403), f"http={s}")

# ---- v2, revision limit exhausted, approve ----
s, b = submit(e, ca, "First cut v2", milestone=ms[0]["id"] if ms else None)
d2 = obj(b)
check("creator submits v2", s == 200 and d2 and d2.get("version") == 2, f"http={s}")
s, b = rpc("review_delivery", {"p_delivery_id": d2["id"],
                               "p_decision": "revision_requested",
                               "p_note": "one more"}, cl)
check("revision beyond included rounds blocked", s in (400, 401, 403),
      f"http={s} {b[:160]}")
s, b = rpc("review_delivery", {"p_delivery_id": d2["id"], "p_decision": "approved",
                               "p_note": "good"}, cl)
check("client approves v2", s == 200 and obj(b) and obj(b).get("status") == "approved",
      f"http={s} {b[:140]}")

# ---- Final milestone -> delivered ----
s, b = submit(e, ca, "Final delivery", milestone=ms[1]["id"] if len(ms) > 1 else None)
d3 = obj(b)
check("creator submits final version", s == 200 and d3 and d3.get("version") == 3,
      f"http={s}")
s, b = rpc("review_delivery", {"p_delivery_id": d3["id"], "p_decision": "approved",
                               "p_note": None}, cl)
check("client approves final", s == 200, f"http={s}")
s, b = req("GET", f"/rest/v1/project_workspaces?id=eq.{wid}", tok=cl["tok"])
w2 = rows(b)[0] if rows(b) else {}
check("workspace delivered when all milestones approved",
      w2.get("status") == "delivered" and w2.get("revisions_used") == 1,
      f"status={w2.get('status')} used={w2.get('revisions_used')}")
s, b = req("GET", f"/rest/v1/workspace_events?workspace_id=eq.{wid}&order=created_at",
           tok=ca["tok"])
ev = [x.get("event_type") for x in rows(b)]
check("audit timeline retained", "workspace_created" in ev
      and ev.count("delivery_submitted") == 3 and "revision_requested" in ev
      and ev.count("delivery_approved") == 2, f"events={ev}")
s, b = req("GET", f"/rest/v1/workspace_deliveries?workspace_id=eq.{wid}", tok=cb["tok"])
check("outsider cannot read deliveries", s == 200 and rows(b) == [], f"http={s}")

# ---- Preservation ----
def msg(u, body):
    s, b = req("POST", "/rest/v1/project_messages",
               {"enquiry_id": e, "sender_id": u["id"], "body": body,
                "client_msg_id": str(uuid.uuid4())}, u["tok"], "return=representation")
    return rows(b)[0] if s in (200, 201) and rows(b) else None
check("post-agreement messaging preserved", msg(cl, "workspace msg") is not None
      and msg(ca, "creator reply") is not None)
s, b = req("PATCH", f"/rest/v1/enquiries?id=eq.{e}",
           {"discussion_status": "withdrawn"}, cl["tok"], "return=representation")
check("withdraw after agreement still blocked", s in (400, 401, 403), f"http={s}")
s, b = req("GET", f"/rest/v1/agreements?enquiry_id=eq.{e}&select=id,status,total_minor",
           tok=cl["tok"])
check("agreement intact", s == 200 and len(rows(b)) == 1
      and rows(b)[0].get("total_minor") == 1000000, f"http={s} {b[:120]}")
print("RESULT", "PASS" if not fails else f"FAIL ({len(fails)}): " + "; ".join(fails))
sys.exit(1 if fails else 0)
