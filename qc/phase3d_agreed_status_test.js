// Agreed-status UI fix: enquiries.discussion_status stays 'discussing' after
// accept_quotation, so list/header/dashboard must derive 'agreed' from the
// agreements table. Extracts the real helpers from rebuild/app.js.
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'..','rebuild','app.js'),'utf8');
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL')+' '+n);};
// pull the actual code under test
const grab=re=>{const m=src.match(re);if(!m)throw new Error('not found: '+re);return m[0];};
let agreedEnquiryIds=new Set();
eval(grab(/const threadStatus=e=>[^;]+;/).replace('const threadStatus','global.threadStatus'));
eval(grab(/function displayStatus\(e\)\{[^}]+\}/).replace('function displayStatus','global.displayStatus=function'));
eval(grab(/function enquiryNextAction\(e,hasIssuedQuote,hasAgreement\)\{[\s\S]*?\n\}/).replace('function enquiryNextAction','global.enquiryNextAction=function'));
const e={id:'e1',discussion_status:'discussing'};
ok('discussing before agreement',displayStatus(e)==='discussing');
agreedEnquiryIds.add('e1');
ok('agreed after agreement (status column unchanged)',displayStatus(e)==='agreed'&&e.discussion_status==='discussing');
ok('closed stays closed',displayStatus({id:'e2',discussion_status:'withdrawn'})==='withdrawn');
ok('missing status defaults discussing',displayStatus({id:'e3'})==='discussing');
ok('next action agreed',/Agreement accepted/.test(enquiryNextAction(e,true,true)));
ok('next action issued quote',/Review and accept/.test(enquiryNextAction(e,true,false)));
// wiring assertions
ok('list label uses displayStatus+data-status-for',/data-status-for=.*displayStatus\(e\)/.test(src));
ok('thread header uses displayStatus',/Status: '\+esc\(displayStatus\(e\)\)/.test(src));
ok('openThread records agreement+syncs label',/agreedEnquiryIds\.add\(e\.id\);syncEnquiryStatusLabel\(e\.id\)/.test(src));
ok('loadEnquiries fetches agreements',/fetchAgreedEnquiryIds\(ctx\)/.test(src));
ok('dashboard active projects from agreements',/activeProjects=enquiries\.filter\(e=>agreedEnquiryIds\.has\(e\.id\)\)/.test(src));
ok('decline/withdraw hidden when agreed',/qdata\.agreement\?''/.test(src));
ok('agreed set cleared on account switch',/agreedEnquiryIds=new Set\(\);sentEnquiryKeys/.test(src));
ok('fetchAgreed never fakes on error',/if\(r\.error\)return null/.test(src));
console.log(`\n${pass}/${pass+fail} PASS`);process.exit(fail?1:0);
