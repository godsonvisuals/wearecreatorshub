// Phase 3D QC sim: real parseMoneyMinor/validFutureDate/validAgreementRow from app.js
const fs=require('fs'),path=require('path');
const app=fs.readFileSync(path.join(__dirname,'..','rebuild','app.js'),'utf8');
const slice=app.slice(app.indexOf('function parseMoneyMinor'),app.indexOf('function fmtMoney'));
eval(slice);
let pass=0,fail=0;const ck=(n,c)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL'),n)};
const valid={'15000':1500000,'15,000':1500000,'1,00,000':10000000,'100,000':10000000,
 '10,00,000':100000000,'1,000,000':100000000,'12,34,567':123456700,'15000.50':1500050,
 '15,000.5':1500050,'0.50':50,'999999999':99999999900,' 5000 ':500000};
for(const[k,v]of Object.entries(valid))ck('money valid '+k,parseMoneyMinor(k)===v);
for(const bad of['15,00','1,0,00',',1000','1000,','1,,000','1,00,00','100,00','01','00.50',
 '-5','+5','1.234','15 000','₹15000','15000.','0','0.00','abc','1,0000','1234,567','1,23,45,6'])
  ck('money reject '+bad,parseMoneyMinor(bad)===null);
ck('exact sum 15,000+5,000.50',parseMoneyMinor('15,000')+parseMoneyMinor('5,000.50')===2000050);
const iso=d=>d.toLocaleDateString('en-CA');
ck('deadline today ok',validFutureDate(iso(new Date()),true)===true);
ck('deadline yesterday rejected',validFutureDate(iso(new Date(Date.now()-864e5)),true)===false);
ck('deadline tomorrow ok',validFutureDate(iso(new Date(Date.now()+864e5)),true)===true);
for(const bad of['2027-02-30','2027-13-01','01/02/2027','2027-2-1','','garbage','2027-00-10'])
  ck('date reject '+bad,validFutureDate(bad,true)===false);
const e={id:'e1',client_id:'c1',creator_id:'cr1'};
const good={id:'a1',enquiry_id:'e1',quotation_id:'q1',client_id:'c1',creator_id:'cr1',
 accepted_by:'c1',accepted_at:'2027-01-01T00:00:00Z',snapshot:{total_minor:1500000,currency:'INR'}};
ck('agreement valid row',!!validAgreementRow(good,e,'q1'));
ck('agreement single-item array',!!validAgreementRow([good],e,'q1'));
for(const bad of[null,undefined,{},[],[good,good],'ok',42,
 {...good,quotation_id:'q2'},{...good,enquiry_id:'e2'},{...good,client_id:'x'},
 {...good,snapshot:null},{...good,snapshot:{total_minor:0,currency:'INR'}},
 {...good,accepted_at:null},{...good,id:null}])
  ck('agreement reject '+JSON.stringify(bad)?.slice(0,40),validAgreementRow(bad,e,'q1')===null);
// Live staging shape: signed_at + row total/currency, no accepted_by/at,
// snapshot = to_jsonb(quotation) (version, not quotation_version).
const live={id:'a1',enquiry_id:'e1',quotation_id:'q1',client_id:'c1',creator_id:'cr1',
 signed_at:'2027-01-01T00:00:00Z',created_at:'2027-01-01T00:00:00Z',
 total_minor:1000000,currency:'INR',status:'active',
 snapshot:{version:1,total_minor:1000000,currency:'INR',line_items:[]}};
ck('agreement live staging shape',!!validAgreementRow(live,e,'q1'));
ck('agreement live wrong client rejected',validAgreementRow({...live,client_id:'x'},e,'q1')===null);
ck('agreement live zero total rejected',
  validAgreementRow({...live,total_minor:0,snapshot:{version:1,total_minor:0,currency:'INR'}},e,'q1')===null);
ck('issue inserts status issued (not DB draft default)',app.includes("status:'issued',currency:f.currency"));
ck('respond handler never silent on account/in-flight',
  app.includes('quotation action not sent')&&app.includes('still being saved'));
console.log(`Phase 3D QC sim ${pass}/${pass+fail} PASS`);process.exit(fail?1:0);
