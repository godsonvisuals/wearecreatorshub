// Phase 3F final correction regression (SIMULATION + static checks).
// Not a browser test and not a DB test: verifies the refresh logic
// contract in rebuild/app.js. Live browser/DB evidence is separate.
const fs=require('fs'),path=require('path');
const app=fs.readFileSync(path.join(__dirname,'..','rebuild','app.js'),'utf8');
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n);};

// 1. Fresh enquiry fetch, never stale reopen after closure
ok('fetchFreshEnquiry queries enquiries by id',
  /from\('enquiries'\)\.select\('\*'\)\.eq\('id',id\)/.test(app));
ok('closureAction refreshes from server (refreshOpenThread)',
  /gen!==closureGenByEnquiry\.get\(e\.id\)[\s\S]{0,400}refreshOpenThread\(actx,e\)/.test(app));
ok('closureAction does not reopen stale e directly',
  !/closureAction[\s\S]{0,2000}reload\(\);/.test(app.slice(app.indexOf('const closureAction'),app.indexOf('const completeBtn'))));
ok('openThread fetches fresh enquiry when not _fresh',
  /opts&&opts\._fresh[\s\S]{0,300}fetchFreshEnquiry\(ctx,e\.id\)/.test(app));

// 2. Composer/actions removed on terminal state
ok('closed includes workspace completed/cancelled',
  /wsSt==='completed'\|\|wsSt==='cancelled'/.test(app));
ok('composer only rendered when not closed',
  /closed\?'<p class="muted">This project is/.test(app)&&app.includes('chat-composer'));
ok('issue report form hidden on terminal',
  app.includes("w.status!=='completed'&&w.status!=='cancelled'")&&app.includes('Report a project issue'));

// 3. Refresh reloads everything
ok('refresh button uses refreshOpenThread',
  /tmRefresh[\s\S]{0,600}refreshOpenThread\(ctx,e,opts\)/.test(app));
ok('refreshOpenThread fetches agreed/workspace + unread',
  /refreshOpenThread[\s\S]{0,900}fetchAgreedEnquiryIds[\s\S]{0,400}fetchUnreadCounts/.test(app));
ok('openThread refetches messages+quotations+agreement',
  /fetchMessagePage\(ctx,e,0\)[\s\S]{0,300}fetchQuotations\(ctx,e\)/.test(app));

// 4. Surfaces sync
ok('syncProjectSurfaces updates list label + dashboard',
  /syncProjectSurfaces[\s\S]{0,300}syncEnquiryStatusLabel[\s\S]{0,200}loadDashboard\(\)/.test(app));
ok('list label uses fresh displayStatus (decline restores)',
  /fresh\?displayStatus\(fresh\)/.test(app));

// 5. Stale cancellation / repeated clicks
ok('closure generation guard present',/closureGenByEnquiry/.test(app));
ok('cancellation token captured',/cancelToken/.test(app));
ok('repeated clicks guarded by wsOpsInFlight + anchor disabled',
  /wsOpsInFlight\.has\(opKey\)\)return; \/\/ repeated clicks/.test(app)&&/anchor\.disabled=true/.test(app));
ok('thread refresh generation guard',/threadRefreshGen/.test(app));

// 6. Issue permissions + conflicting actions disabled
ok('complete disabled while issue open',
  app.includes('wsComplete')&&app.includes("openIssues.length?' disabled"));
ok('cancel-accept disabled while issue open',
  app.includes('wsCancelAccept')&&app.includes("openIssues.length?' disabled"));
ok('reporter withdraws, other resolves (only correct button)',
  /reported_by===ctx\.uid[\s\S]{0,200}data-issue-withdraw[\s\S]{0,200}data-issue-resolve/.test(app));

// 7. Preservation: no native popups, history retained text, read receipts
ok('no native confirm/alert/prompt',!/(^|[^.\w])(confirm|alert|prompt)\(/.test(app));
ok('read receipts retained in bubbles',/Read \\u2713\\u2713/.test(app));
ok('terminal history retained copy',/history are retained|history is retained/.test(app));

// Logic simulation: stale object vs fresh object
function displayStatusSim(e,wsSt,agreed){
  if(wsSt==='completed'||wsSt==='cancelled')return wsSt;
  if(wsSt==='cancellation_requested')return 'cancellation requested';
  if(e.discussion_status==='completed'||e.discussion_status==='cancelled')return e.discussion_status;
  return agreed?'agreed':e.discussion_status;
}
const stale={discussion_status:'discussing'};
ok('sim: stale object alone would show agreed (bug)',
  displayStatusSim(stale,'in_progress',true)==='agreed');
ok('sim: fresh completed enquiry shows completed',
  displayStatusSim({discussion_status:'completed'},'completed',true)==='completed');
ok('sim: decline restores agreed label',
  displayStatusSim({discussion_status:'discussing'},'in_progress',true)==='agreed');
ok('sim: cancelled shows cancelled',
  displayStatusSim({discussion_status:'cancelled'},'cancelled',true)==='cancelled');

console.log(`\nRESULT ${fail?'FAIL':'PASS'} (${pass}/${pass+fail}) [simulation+static only]`);
process.exit(fail?1:0);
