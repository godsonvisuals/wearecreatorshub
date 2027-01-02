"""Phase 3F closure/cancellation live probe (staging dummy accounts only).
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

# ============ Completion path ============
e, w, ms = agreed("Phase3F probe completion")
wid = w["id"]
s, b = rpc("complete_project", {"p_enquiry_id": e, "p_note": None}, cl)
check("cannot complete before final approval", s in BLOCKED, f"http={s} {b[:140]}")
if s == 404:
    print("RESULT FAIL/BLOCKED (closure RPCs missing — migration not applied yet)")
    sys.exit(1)
s, b = rpc("submit_project_feedback", {"p_enquiry_id": e, "p_feedback": "early"}, cl)
check("feedback before completion blocked", s in BLOCKED, f"http={s}")
s, b = submit(e, ms[0]["id"], "First cut"); d1 = obj(b)
check("creator submits first cut", s == 200 and d1, f"http={s}")
s, b = approve(d1["id"]); check("client approves first cut", s == 200, f"http={s}")
s, b = rpc("complete_project", {"p_enquiry_id": e, "p_note": None}, cl)
check("cannot complete with milestone outstanding", s in BLOCKED, f"http={s}")
s, b = submit(e, ms[1]["id"], "Final delivery"); d2 = obj(b)
s, b = approve(d2["id"]); check("client approves final", s == 200, f"http={s}")
check("workspace delivered", ws(e).get("status") == "delivered", ws(e).get("status"))
s, b = rpc("request_cancellation", {"p_enquiry_id": e, "p_reason": "changed mind"}, cl)
check("cancellation after delivered blocked (complete instead)", s in BLOCKED, f"http={s} {b[:140]}")
# Open issue blocks completion; roles for resolve/withdraw.
s, b = rpc("report_project_issue",
           {"p_enquiry_id": e, "p_category": "quality",
            "p_reason": "Logo timing still off", "p_evidence_url": "https://example.com/evidence"}, cl)
issue = obj(b)
check("client reports issue with evidence", s == 200 and issue and issue.get("status") == "open",
      f"http={s} {b[:140]}")
s, b = rpc("report_project_issue",
           {"p_enquiry_id": e, "p_category": "bogus", "p_reason": "x",
            "p_evidence_url": None}, cl)
check("invalid issue category blocked", s in BLOCKED, f"http={s}")
s, b = rpc("report_project_issue",
           {"p_enquiry_id": e, "p_category": "other", "p_reason": "x",
            "p_evidence_url": "http://insecure.example.com"}, cl)
check("non-https evidence blocked", s in BLOCKED, f"http={s}")
s, b = rpc("complete_project", {"p_enquiry_id": e, "p_note": None}, cl)
check("open issue blocks completion", s in BLOCKED, f"http={s} {b[:140]}")
s, b = rpc("resolve_project_issue",
           {"p_issue_id": issue["id"], "p_action": "resolved", "p_note": "self"}, cl)
check("reporter cannot self-resolve", s in BLOCKED, f"http={s}")
s, b = rpc("resolve_project_issue",
           {"p_issue_id": issue["id"], "p_action": "withdrawn", "p_note": None}, ca)
check("other participant cannot withdraw report", s in BLOCKED, f"http={s}")
s, b = rpc("resolve_project_issue",
           {"p_issue_id": issue["id"], "p_action": "resolved", "p_note": "fixed"}, cb)
check("outsider cannot resolve issue", s in BLOCKED, f"http={s}")
s, b = req("GET", f"/rest/v1/project_issues?workspace_id=eq.{wid}", tok=cb["tok"])
check("outsider cannot read issues", s == 200 and rows(b) == [], f"http={s}")
s, b = rpc("resolve_project_issue",
           {"p_issue_id": issue["id"], "p_action": "resolved", "p_note": "logo fixed"}, ca)
check("creator resolves issue", s == 200 and obj(b) and obj(b).get("status") == "resolved",
      f"http={s}")
s, b = rpc("resolve_project_issue",
           {"p_issue_id": issue["id"], "p_action": "resolved", "p_note": "again"}, ca)
check("resolve repeat idempotent", s == 200, f"http={s}")
s, b = rpc("complete_project", {"p_enquiry_id": e, "p_note": "done"}, ca)
check("creator cannot complete (client confirms)", s in BLOCKED, f"http={s}")
s, b = rpc("complete_project", {"p_enquiry_id": e, "p_note": "done"}, cb)
check("outsider cannot complete", s in BLOCKED, f"http={s}")
m_before = msg(e, cl, "before completion")[1]
s, b = rpc("complete_project", {"p_enquiry_id": e, "p_note": "All approved"}, cl)
w2 = obj(b)
check("client completes delivered project",
      s == 200 and w2 and w2.get("status") == "completed" and w2.get("completed_at"),
      f"http={s} {b[:160]}")
s, b = rpc("complete_project", {"p_enquiry_id": e, "p_note": "again"}, cl)
check("repeat completion idempotent", s == 200 and obj(b).get("status") == "completed",
      f"http={s}")
# Read-only after completion, history retained.
s, _ = msg(e, cl, "after completion")
check("message after completion blocked", s in BLOCKED, f"http={s}")
s, b = submit(e, None, "Sneaky version")
check("delivery after completion blocked", s in BLOCKED, f"http={s} {b[:120]}")
s, b = rpc("add_workspace_note", {"p_enquiry_id": e, "p_note": "late note"}, ca)
check("status note after completion blocked", s in BLOCKED, f"http={s}")
s, b = req("PATCH", f"/rest/v1/enquiries?id=eq.{e}",
           {"discussion_status": "discussing"}, cl["tok"], "return=representation")
check("completed discussion cannot reopen", s in BLOCKED or rows(b) == [], f"http={s}")
s, b = req("GET", f"/rest/v1/enquiries?id=eq.{e}&select=discussion_status", tok=cl["tok"])
check("discussion status completed", rows(b) and rows(b)[0].get("discussion_status") == "completed",
      f"{rows(b)}")
s, b = req("GET", f"/rest/v1/project_messages?enquiry_id=eq.{e}", tok=ca["tok"])
check("message history retained", s == 200 and len(rows(b)) >= 1, f"rows={len(rows(b))}")
if m_before:
    s, b = req("PATCH", f"/rest/v1/project_messages?id=eq.{m_before['id']}",
               {"read_at": "2027-01-02T00:00:00Z"}, ca["tok"], "return=representation")
    check("read receipt still works on closed history",
          s == 200 and rows(b) and rows(b)[0].get("read_at"), f"http={s}")
s, b = req("GET", f"/rest/v1/workspace_deliveries?workspace_id=eq.{wid}", tok=cl["tok"])
check("delivery history retained", s == 200 and len(rows(b)) == 2, f"rows={len(rows(b))}")
s, b = rpc("request_cancellation", {"p_enquiry_id": e, "p_reason": "undo"}, cl)
check("completed project cannot cancel/resume", s in BLOCKED, f"http={s}")
# Private feedback after completion.
s, b = rpc("submit_project_feedback", {"p_enquiry_id": e, "p_feedback": "Great work"}, cl)
check("client private feedback after completion", s == 200, f"http={s} {b[:120]}")
s, b = rpc("submit_project_feedback", {"p_enquiry_id": e, "p_feedback": "Great work"}, cl)
check("feedback repeat idempotent", s == 200, f"http={s}")
s, b = req("GET", f"/rest/v1/project_feedback?workspace_id=eq.{wid}", tok=cb["tok"])
check("outsider cannot read feedback", s == 200 and rows(b) == [], f"http={s}")
s, b = req("POST", "/rest/v1/project_feedback",
           {"workspace_id": wid, "enquiry_id": e, "author_id": cl["id"],
            "feedback": "direct"}, cl["tok"], "return=representation")
check("direct feedback insert blocked (RPC only)", s in BLOCKED, f"http={s}")
s, b = req("GET", f"/rest/v1/agreements?enquiry_id=eq.{e}&select=status,total_minor", tok=cl["tok"])
check("agreement untouched, no financial action",
      s == 200 and len(rows(b)) == 1 and rows(b)[0].get("total_minor") == 1000000,
      f"{rows(b)}")

# ============ Cancellation: decline restores, accept closes ============
e2, w2x, ms2 = agreed("Phase3F probe cancellation")
s, b = submit(e2, ms2[0]["id"], "First cut"); dd = obj(b)
check("cancel-path first cut submitted (in_review)", s == 200 and dd, f"http={s}")
check("workspace in_review before cancel request", ws(e2).get("status") == "in_review",
      ws(e2).get("status"))
s, b = rpc("request_cancellation", {"p_enquiry_id": e2, "p_reason": "  "}, cl)
check("cancellation without reason blocked", s in BLOCKED, f"http={s}")
s, b = rpc("request_cancellation", {"p_enquiry_id": e2, "p_reason": "Budget dropped"}, cb)
check("outsider cannot request cancellation", s in BLOCKED, f"http={s}")
s, b = rpc("request_cancellation", {"p_enquiry_id": e2, "p_reason": "Budget dropped"}, cl)
check("client requests cancellation with reason",
      s == 200 and obj(b).get("status") == "cancellation_requested", f"http={s}")
s, b = rpc("request_cancellation", {"p_enquiry_id": e2, "p_reason": "Budget dropped"}, cl)
check("cancel request repeat idempotent", s == 200, f"http={s}")
s, b = submit(e2, ms2[1]["id"], "While pending")
check("delivery frozen while cancellation pending", s in BLOCKED, f"http={s}")
s, b = approve(dd["id"])
check("review frozen while cancellation pending", s in BLOCKED, f"http={s}")
s, _ = msg(e2, ca, "can we talk?")
check("messaging stays open while cancellation pending", s in (200, 201), f"http={s}")
s, b = rpc("respond_cancellation", {"p_enquiry_id": e2, "p_accept": True, "p_note": None}, cl)
check("requester cannot self-acknowledge", s in BLOCKED, f"http={s}")
s, b = rpc("respond_cancellation", {"p_enquiry_id": e2, "p_accept": True, "p_note": None}, cb)
check("outsider cannot respond to cancellation", s in BLOCKED, f"http={s}")
s, b = rpc("respond_cancellation",
           {"p_enquiry_id": e2, "p_accept": False, "p_note": "Let us finish"}, ca)
check("creator declines cancellation, status restored",
      s == 200 and obj(b).get("status") == "in_review", f"http={s} {b[:140]}")
s, b = rpc("respond_cancellation",
           {"p_enquiry_id": e2, "p_accept": False, "p_note": "Let us finish"}, ca)
check("decline repeat idempotent", s == 200, f"http={s}")
s, b = approve(dd["id"])
check("review works again after decline", s == 200, f"http={s}")
# Second request by creator; open issue blocks acknowledgment.
s, b = rpc("request_cancellation", {"p_enquiry_id": e2, "p_reason": "Schedule clash"}, ca)
check("creator requests cancellation", s == 200, f"http={s}")
s, b = rpc("report_project_issue",
           {"p_enquiry_id": e2, "p_category": "scope", "p_reason": "Scope dispute",
            "p_evidence_url": None}, cl)
issue2 = obj(b)
check("issue reported during cancellation pending", s == 200 and issue2, f"http={s}")
s, b = rpc("respond_cancellation", {"p_enquiry_id": e2, "p_accept": True, "p_note": None}, cl)
check("open issue blocks cancellation acknowledgment", s in BLOCKED, f"http={s} {b[:140]}")
s, b = rpc("resolve_project_issue",
           {"p_issue_id": issue2["id"], "p_action": "withdrawn", "p_note": None}, cl)
check("reporter withdraws issue", s == 200 and obj(b).get("status") == "withdrawn", f"http={s}")
s, b = rpc("respond_cancellation",
           {"p_enquiry_id": e2, "p_accept": True, "p_note": "Acknowledged"}, cl)
check("client acknowledges cancellation (mutual)",
      s == 200 and obj(b).get("status") == "cancelled" and obj(b).get("cancelled_at"),
      f"http={s} {b[:140]}")
s, b = rpc("respond_cancellation", {"p_enquiry_id": e2, "p_accept": True, "p_note": None}, cl)
check("acknowledge repeat idempotent", s == 200, f"http={s}")
s, _ = msg(e2, cl, "after cancel")
check("message after cancellation blocked", s in BLOCKED, f"http={s}")
s, b = submit(e2, None, "Resume attempt")
check("cancelled project cannot resume silently", s in BLOCKED, f"http={s}")
s, b = rpc("complete_project", {"p_enquiry_id": e2, "p_note": None}, cl)
check("cancelled project cannot complete", s in BLOCKED, f"http={s}")
s, b = req("PATCH", f"/rest/v1/enquiries?id=eq.{e2}",
           {"discussion_status": "completed"}, cl["tok"], "return=representation")
check("direct fake completed status blocked", s in BLOCKED or rows(b) == [], f"http={s}")
s, b = req("GET", f"/rest/v1/enquiries?id=eq.{e2}&select=discussion_status", tok=ca["tok"])
check("discussion status cancelled", rows(b) and rows(b)[0].get("discussion_status") == "cancelled",
      f"{rows(b)}")
s, b = req("GET", f"/rest/v1/workspace_events?workspace_id=eq.{w2x['id']}&order=created_at",
           tok=cl["tok"])
ev = [x.get("event_type") for x in rows(b)]
check("cancellation audit timeline retained",
      ev.count("cancellation_requested") == 2 and "cancellation_declined" in ev
      and "cancellation_accepted" in ev and "issue_reported" in ev
      and "issue_withdrawn" in ev, f"events={ev}")
s, b = req("GET", f"/rest/v1/project_workspaces?id=eq.{w2x['id']}", tok=cb["tok"])
check("outsider cannot read cancelled workspace", s == 200 and rows(b) == [], f"http={s}")
s, b = req("GET", f"/rest/v1/project_workspaces?id=eq.{wid}")
check("anon cannot read workspace", s in (401, 403) or rows(b) == [], f"http={s}")
# Pre-agreement withdraw/decline preserved.
e3 = enquiry("Phase3F probe pre-agreement withdraw"); assert e3
s, b = req("PATCH", f"/rest/v1/enquiries?id=eq.{e3}",
           {"discussion_status": "withdrawn"}, cl["tok"], "return=representation")
check("pre-agreement client withdraw preserved",
      s == 200 and rows(b) and rows(b)[0].get("discussion_status") == "withdrawn", f"http={s}")
print("RESULT", "PASS" if not fails else f"FAIL ({len(fails)}): " + "; ".join(fails))
sys.exit(1 if fails else 0)
