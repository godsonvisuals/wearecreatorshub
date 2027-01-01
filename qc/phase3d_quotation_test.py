#!/usr/bin/env python3
"""Phase 3D quotation & agreement probes: source checks + live anon denial.
Authenticated accept/issue flow needs the 3D migration applied first."""
import json, pathlib, re, subprocess, urllib.request, urllib.error
ROOT = pathlib.Path(__file__).resolve().parent.parent
app = (ROOT/'rebuild/app.js').read_text(); css = (ROOT/'rebuild/style.css').read_text()
idx = (ROOT/'rebuild/index.html').read_text()
mig = (ROOT/'db/migrations/2027-01-01-phase3d-qc-corrections.sql').read_text()
repair = (ROOT/'db/migrations/2027-01-01-phase3d-schema-repair.sql').read_text()
checks = []
def ck(name, ok): checks.append((name, bool(ok)))
ck('strict comma grouping money parsing', 'Malformed groups' in app and 'digits.length>9' in app)
ck('line items Description | amount + total', 'parseQuoteItems' in app and 'total_minor:r.total' in app)
ck('creator-only issue form', "ctx.uid===e.creator_id&&!closed&&!qdata.agreement" in app)
ck('client accept via atomic RPC', "sb.rpc('accept_quotation'" in app)
ck('request changes + decline', 'changes_requested' in app and 'data-q-decline' in app)
ck('agreement snapshot card, no payment claim', 'Agreement accepted' in app and 'No payment has been collected' in app)
ck('expired quote cannot be accepted in UI', "q.status==='issued'&&!expired" in app)
ck('pre-migration setup note, chat preserved', 'Quotations are being set up' in app and 'chat-composer' in app)
ck('account isolation guards', 'quoteOpsInFlight' in app and app.count('isCurrentAuthContext(ictx)') >= 1)
ck('draft kept on failure', 'Your draft is kept' in app)
ck('dashboard issued-quote count/next action', 'issuedQuoteFor' in app)
ck('cache-bust versions bumped', 'app.js?v=5a626163' in idx and 'style.css?v=6ec75c28' in idx)
ck('quote styles charcoal+lime, mobile', '.agreement-card{border-color:#C8F539' in css and '@media(max-width:640px){.quote-card' in css)
ck('migration: one issued + one accepted', 'quotations_one_issued_idx' in mig and 'quotations_one_accepted_idx' in mig)
ck('migration: server version + supersede', "max(version),0) + 1" in mig and "status = 'superseded'" in mig)
ck('migration: items sum = total enforced', 'line items do not add up' in mig)
ck('migration: immutable terms trigger', 'quotation terms are immutable' in mig)
ck('migration: accept only via RPC', "app.accepting_quotation" in mig)
ck('migration: agreements no direct insert grant', 'grant select on table public.agreements' in mig)
ck('migration: idempotent accept + expiry/participant checks',
   'idempotent retry' in mig and 'this quotation has expired' in mig
   and 'only the assigned client can accept' in mig)
ck('migration: participant RLS both tables', mig.count('read participants') >= 2)
ck('closed discussion: no respond buttons', '&&!hasAgreement&&!closed' in app and 'Quotation actions are closed' in app)
ck('closed discussion: respond/issue guards', app.count("threadStatus(e)!=='discussing'")>=3)
ck('deadline past/invalid rejected UI', 'validFutureDate(f.deadline,true)' in app and 'not in the past' in app)
ck('accept validates returned + persisted agreement', 'validAgreementRow(r.data,e,qid)' in app and "from('agreements')" in app and 'chk.data.id!==agreed.id' in app)
ck('migration: closed blocks quote transitions', mig.count('discussion is closed; quotation actions')>=2)
ck('migration: past deadline rejected DB', 'delivery deadline cannot be in the past' in mig)
ck('migration: accept closed/current/expiry', "coalesce(e.discussion_status,'discussing') <> 'discussing'" in mig and 'this quotation is no longer current' in mig)
ck('schema mismatch not masked as setup', "qe.code==='PGRST205'" in app and 'never be masked as setup-in-progress' in app)
ck('repair: aborts if wrong-schema rows exist', 'aborting repair, no changes made' in repair)
ck('repair: drops wrong schema only when empty', 'drop table public.quotations cascade' in repair and "column_name='version'" in repair)
ck('repair: contains full correct schema', 'line_items jsonb' in repair and 'snapshot jsonb' in repair and 'accept_quotation' in repair)
# money math mirror of parseMoneyMinor/parseQuoteItems
def minor(raw):
    m = re.fullmatch(r'(0|[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})*,\d{3})(?:\.(\d{1,2}))?', raw.strip())
    return int(m.group(1).replace(',',''))*100 + int((m.group(2) or '').ljust(2, '0') or 0) if m else None
ck('math: 20000 + 5000.50 = 2500050 minor', minor('20000') + minor('5,000.50') == 2500050)
ck('math: rejects 3-decimals/negative/text', minor('1.234') is None and minor('-5') is None and minor('abc') is None)
ck('math: Indian grouping, malformed rejected', minor('1,00,000')==10000000 and minor('15,00') is None and minor('1,0,00') is None)
# live anon must be denied (404 pre-migration or 401 after)
for tbl in ('quotations', 'agreements'):
    req = urllib.request.Request(
        f'https://xeipjbfdqdfwfnjoueur.supabase.co/rest/v1/{tbl}?select=id&limit=1',
        headers={'apikey': 'sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa',
                 'Authorization': 'Bearer sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa'})
    rows = None; code = 0
    for _attempt in range(3):  # transient network drop = retry, not FAIL
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                code = r.status; rows = json.loads(r.read() or b'[]')
            break
        except urllib.error.HTTPError as e: code = e.code; break
        except Exception: code = 0
    print(f'live anon {tbl}: HTTP {code} rows={None if rows is None else len(rows)}')
    # Denied outright (401/404) or RLS-filtered to zero rows (200 []) both
    # prove anon sees nothing; 200 with rows would be a leak.
    ck(f'live anon {tbl} sees nothing', code in (401, 404) or (code == 200 and rows == []))
passed = sum(1 for _, ok in checks if ok)
for name, ok in checks: print(('PASS' if ok else 'FAIL'), name)
print(f'Phase 3D probes {passed}/{len(checks)} PASS')
raise SystemExit(0 if passed == len(checks) else 1)
