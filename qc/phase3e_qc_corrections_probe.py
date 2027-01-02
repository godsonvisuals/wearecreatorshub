"""Phase 3E independent-QC corrections probe (staging dummy accounts only).
Password from env STAGING_TEST_PASSWORD (required, never hardcode).
Expect FAIL before 2027-01-02-phase3e-qc-corrections.sql is applied:
delivered-workspace submit, approved-milestone resubmit, cross-milestone
pending supersede, fake attachment path and >20 milestone truncation all
succeed today. PASS after. Covers attachment upload/signed-url/isolation,
referenced-file delete protection, idempotent retry after delivered,
messaging/agreement preservation.
"""
import json, os, subprocess, sys, time, uuid
B = "https://xeipjbfdqdfwfnjoueur.supabase.co"
K = "sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa"
PW = os.environ.get("STAGING_TEST_PASSWORD")
if not PW:
    print("STAGING_TEST_PASSWORD env required"); sys.exit(2)
fails = []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + str(detail)[:240] if detail else ""))
    if not ok: fails.append(name)
def req(m, p, body=None, tok=None, prefer=None, raw=None, ctype="application/json"):
    for _ in range(4):
        cmd = ["curl", "-s", "-m", "25", "-w", "\n%{http_code}", "-X", m,
               "-H", f"apikey: {K}", "-H", f"Content-Type: {ctype}"]
        if tok: cmd += ["-H", f"Authorization: Bearer {tok}"]
        if prefer: cmd += ["-H", f"Prefer: {prefer}"]
        if raw is not None: cmd += ["--data-binary", raw]
        elif body is not None: cmd += ["-d", json.dumps(body)]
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
def agreed(label, milestones="First cut\nFinal delivery", revisions=2):
    e = enquiry(label); assert e
    qbody = {"enquiry_id": e, "creator_id": ca["id"], "version": 0, "status": "issued",
             "currency": "INR",
             "line_items": [{"description": "Dummy service", "amount_minor": 1000000}],
             "total_minor": 1000000, "deliverables": "Master film",
             "milestones": milestones, "revision_rounds": revisions,
             "deadline": "2027-01-15", "expires_at": "2027-01-20T23:59:59+05:30",
             "inclusions": "x", "exclusions": "y", "rights_terms": "x",
             "source_file_terms": "x", "note": "dummy"}
    s, b = req("POST", "/rest/v1/quotations", qbody, ca["tok"], "return=representation")
    q = rows(b)[0] if s in (200, 201) and rows(b) else None
    assert q, f"quote issue {s} {b[:160]}"
    s, b = rpc("accept_quotation", {"p_quotation_id": q["id"]}, cl)
    assert s == 200, f"accept {s} {b[:160]}"
    s, b = rpc("ensure_workspace", {"p_enquiry_id": e}, cl)
    w = obj(b); assert s == 200 and w and w.get("id"), f"ensure {s} {b[:160]}"
    s, b = req("GET", f"/rest/v1/workspace_milestones?workspace_id=eq.{w['id']}&order=position",
               tok=cl["tok"])
    return e, w, rows(b)
def submit(e, title, sub_id=None, milestone=None, url="https://example.com/review",
           attach=None, u=None):
    a = attach or {}
    return rpc("submit_delivery", {
        "p_enquiry_id": e, "p_milestone_id": milestone, "p_title": title,
        "p_delivery_url": url, "p_note": "dummy notes",
        "p_attachment_path": a.get("path"), "p_attachment_name": a.get("name"),
        "p_attachment_type": a.get("type"), "p_attachment_size": a.get("size"),
        "p_client_submission_id": sub_id or str(uuid.uuid4())}, u or ca)
def review(did, decision, note=None):
    return rpc("review_delivery", {"p_delivery_id": did, "p_decision": decision,
                                   "p_note": note}, cl)
def milestones(wid):
    s, b = req("GET", f"/rest/v1/workspace_milestones?workspace_id=eq.{wid}&order=position",
               tok=cl["tok"])
    return rows(b)
def deliveries(wid):
    s, b = req("GET", f"/rest/v1/workspace_deliveries?workspace_id=eq.{wid}&order=version",
               tok=cl["tok"])
    return rows(b)
BLOCKED = (400, 401, 403)

# ===== A. Delivered workspace + approved milestone protection =====
e, w, ms = agreed("Phase3E QC delivered protection")
wid = w["id"]
s, b = submit(e, "First cut", milestone=ms[0]["id"]); d1 = obj(b)
check("setup submit m1", s == 200 and d1, f"http={s} {b[:140]}")
s, b = review(d1["id"], "approved")
check("setup approve m1", s == 200, f"http={s} {b[:140]}")
# Approved milestone resubmission must be blocked (pre-fix: succeeds)
s, b = submit(e, "Resubmit approved milestone", milestone=ms[0]["id"])
check("approved milestone resubmission blocked", s in BLOCKED, f"http={s} {b[:160]}")
mnow = milestones(wid)
check("approved milestone stays approved",
      mnow[0].get("status") == "approved", f"status={mnow[0].get('status')}")
# If resubmit slipped through pre-fix, approve it so flow can continue
pend = [d for d in deliveries(wid) if d.get("status") == "in_review"]
for d in pend: review(d["id"], "approved")
final_sub = str(uuid.uuid4())
s, b = submit(e, "Final delivery", final_sub, ms[1]["id"]); d2 = obj(b)
check("setup submit final milestone", s == 200 and d2, f"http={s} {b[:140]}")
if d2:
    s, b = review(d2["id"], "approved")
    check("setup approve final", s == 200, f"http={s}")
s, b = req("GET", f"/rest/v1/project_workspaces?id=eq.{wid}", tok=cl["tok"])
wstat = rows(b)[0].get("status") if rows(b) else None
check("workspace delivered", wstat == "delivered", f"status={wstat}")
# New submission after delivered must be blocked (the confirmed FAIL)
s, b = submit(e, "After delivered", milestone=ms[1]["id"])
check("new submission after delivered blocked", s in BLOCKED, f"http={s} {b[:160]}")
s, b = submit(e, "After delivered no milestone")
check("new submission after delivered (no milestone) blocked", s in BLOCKED,
      f"http={s} {b[:160]}")
# Idempotent retry of the final submission still returns existing
s, b = submit(e, "Final delivery", final_sub, ms[1]["id"])
check("idempotent retry after delivered returns existing",
      s == 200 and obj(b) and d2 and obj(b).get("id") == d2.get("id"), f"http={s} {b[:140]}")

# ===== B. Consistent one-pending-review workflow =====
e2, w2, ms2 = agreed("Phase3E QC cross milestone")
s, b = submit(e2, "M1 v1", milestone=ms2[0]["id"]); p1 = obj(b)
check("setup submit m1 pending", s == 200 and p1, f"http={s}")
# Submitting another milestone while review pending must block, not supersede
s, b = submit(e2, "M2 while m1 pending", milestone=ms2[1]["id"])
check("cross-milestone submit while review pending blocked", s in BLOCKED,
      f"http={s} {b[:180]}")
ds = deliveries(w2["id"])
check("pending delivery not superseded by other milestone",
      any(d["id"] == p1["id"] and d.get("status") == "in_review" for d in ds),
      f"{[(d.get('version'), d.get('status')) for d in ds]}")
mnow = milestones(w2["id"])
check("milestone states consistent while pending",
      mnow[0].get("status") == "in_review" and mnow[1].get("status") != "in_review",
      f"{[m.get('status') for m in mnow]}")
# Same-milestone resubmit supersedes own unreviewed version (allowed)
s, b = submit(e2, "M1 v2 same milestone", milestone=ms2[0]["id"]); p2 = obj(b)
check("same-milestone resubmit allowed", s == 200 and p2 and p2.get("version") == 2,
      f"http={s} {b[:140]}")
ds = deliveries(w2["id"])
check("same-milestone old version superseded",
      any(d["id"] == p1["id"] and d.get("status") == "superseded" for d in ds)
      and sum(1 for d in ds if d.get("status") == "in_review") == 1,
      f"{[(d.get('version'), d.get('status')) for d in ds]}")
# Valid revision then resubmit still works
s, b = review(p2["id"], "revision_requested", "fix timing")
check("valid revision request preserved", s == 200, f"http={s}")
s, b = submit(e2, "M1 v3 after revision", milestone=ms2[0]["id"]); p3 = obj(b)
check("resubmit after revision allowed", s == 200 and p3, f"http={s}")
s, b = review(p3["id"], "approved")
check("approve after revision preserved", s == 200, f"http={s}")

# ===== C. Attachment validation + transfer + isolation =====
e3, w3, ms3 = agreed("Phase3E QC attachment", milestones="Only milestone")
fake = {"path": f"{e3}/{ca['id']}/does-not-exist.pdf", "name": "does-not-exist.pdf",
        "type": "application/pdf", "size": 1234}
s, b = submit(e3, "Fake attachment", milestone=ms3[0]["id"], url=None, attach=fake)
check("fake attachment object blocked", s in BLOCKED, f"http={s} {b[:180]}")
# Real upload by creator into project path
content = b"%PDF-1.4 dummy delivery file for phase3e qc\n"
path = f"{e3}/{ca['id']}/{uuid.uuid4()}.pdf"
s, b = req("POST", f"/storage/v1/object/project-attachments/{path}",
           tok=ca["tok"], raw=content, ctype="application/pdf")
check("creator uploads delivery file", s in (200, 201), f"http={s} {b[:140]}")
# Wrong size metadata must block
bad = {"path": path, "name": "delivery.pdf", "type": "application/pdf",
       "size": len(content) + 999}
s, b = submit(e3, "Wrong size attachment", milestone=ms3[0]["id"], url=None, attach=bad)
check("attachment size mismatch blocked", s in BLOCKED, f"http={s} {b[:180]}")
# Wrong mime metadata must block
bad2 = {"path": path, "name": "delivery.pdf", "type": "application/x-msdownload",
        "size": len(content)}
s, b = submit(e3, "Wrong mime attachment", milestone=ms3[0]["id"], url=None, attach=bad2)
check("attachment mime mismatch blocked", s in BLOCKED, f"http={s} {b[:180]}")
# Correct metadata succeeds
good = {"path": path, "name": "delivery.pdf", "type": "application/pdf",
        "size": len(content)}
s, b = submit(e3, "Real attachment delivery", milestone=ms3[0]["id"], url=None, attach=good)
datt = obj(b)
check("real attachment delivery accepted", s == 200 and datt
      and datt.get("attachment_path") == path, f"http={s} {b[:180]}")
# Participant signed URL works; outsider blocked
s, b = req("POST", f"/storage/v1/object/sign/project-attachments/{path}",
           {"expiresIn": 3600}, cl["tok"])
signed = obj(b) or {}
check("client participant signed URL", s == 200 and bool(signed.get("signedURL")),
      f"http={s} {b[:140]}")
if signed.get("signedURL"):
    s2, b2 = req("GET", "/storage/v1" + signed["signedURL"])
    check("signed URL downloads file", s2 == 200 and "dummy delivery" in b2,
          f"http={s2}")
s, b = req("POST", f"/storage/v1/object/sign/project-attachments/{path}",
           {"expiresIn": 3600}, cb["tok"])
check("outsider signed URL blocked", s in BLOCKED + (404,), f"http={s} {b[:140]}")
s, b = req("GET", f"/rest/v1/workspace_deliveries?workspace_id=eq.{w3['id']}", tok=cb["tok"])
check("outsider cannot read deliveries", s == 200 and rows(b) == [], f"http={s}")
# Referenced delivery file cannot be deleted by owner
s, b = req("DELETE", f"/storage/v1/object/project-attachments/{path}", tok=ca["tok"], ctype="text/plain")
still, _ = req("POST", f"/storage/v1/object/sign/project-attachments/{path}",
               {"expiresIn": 60}, cl["tok"])
check("referenced delivery file preserved (delete blocked)",
      still == 200, f"delete_http={s} sign_after={still}")
# Unreferenced own file can still be deleted (message-attachment cleanup path)
path2 = f"{e3}/{ca['id']}/{uuid.uuid4()}.pdf"
req("POST", f"/storage/v1/object/project-attachments/{path2}",
    tok=ca["tok"], raw=content, ctype="application/pdf")
s, b = req("DELETE", f"/storage/v1/object/project-attachments/{path2}", tok=ca["tok"], ctype="text/plain")
gone, _ = req("POST", f"/storage/v1/object/sign/project-attachments/{path2}",
              {"expiresIn": 60}, cl["tok"])
check("unreferenced own file deletable", gone != 200,
      f"delete_http={s} sign_after={gone}")

# ===== D. Milestone truncation =====
many = "\n".join(f"Milestone {i:02d}" for i in range(1, 26))
e4, w4, ms4 = agreed("Phase3E QC many milestones", milestones=many)
check("all 25 agreed milestones preserved (no 20 cap)", len(ms4) == 25,
      f"count={len(ms4)} last={ms4[-1].get('title') if ms4 else None}")
long_title = "Long milestone " + ("x" * 400)
e5, w5, ms5 = agreed("Phase3E QC long milestone", milestones=long_title)
check("long milestone title preserved in full",
      len(ms5) == 1 and ms5[0].get("title") == long_title,
      f"len={len(ms5[0].get('title') or '') if ms5 else 0} expected={len(long_title)}")

# ===== E. Preservation =====
def msg(u, body):
    s, b = req("POST", "/rest/v1/project_messages",
               {"enquiry_id": e, "sender_id": u["id"], "body": body,
                "client_msg_id": str(uuid.uuid4())}, u["tok"], "return=representation")
    return rows(b)[0] if s in (200, 201) and rows(b) else None
check("two-way messaging preserved", msg(cl, "qc msg") is not None
      and msg(ca, "qc reply") is not None)
s, b = req("GET", f"/rest/v1/agreements?enquiry_id=eq.{e}&select=id,status,total_minor",
           tok=cl["tok"])
check("agreement intact", s == 200 and len(rows(b)) == 1
      and rows(b)[0].get("total_minor") == 1000000, f"http={s} {b[:120]}")
s, b = req("GET", f"/rest/v1/workspace_events?workspace_id=eq.{wid}&order=created_at",
           tok=ca["tok"])
ev = [x.get("event_type") for x in rows(b)]
check("activity history retained", "workspace_created" in ev
      and "delivery_approved" in ev, f"events={ev}")
print("RESULT", "PASS" if not fails else f"FAIL ({len(fails)}): " + "; ".join(fails))
sys.exit(1 if fails else 0)
