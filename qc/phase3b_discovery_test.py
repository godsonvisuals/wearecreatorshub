#!/usr/bin/env python3
"""Phase 3B discovery filters: real app.js in node with fixtures (same-name
creators, hidden city/rate, filter combos, pagination, sort) + live anon
public_profiles probe (hidden fields must already be masked by the view)."""
import json, pathlib, subprocess, sys, tempfile, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "rebuild" / "app.js").read_text()
html = (ROOT / "rebuild" / "index.html").read_text()
checks = []
def check(name, ok): checks.append((name, bool(ok)))

for fid in ["flt-skill","flt-availability","flt-language","flt-city","flt-rate","flt-sort","flt-clear","feedMore"]:
    check(f"filter control {fid}", f'id="{fid}"' in html)
check("no paid boosting copy", "no paid boosting" in html)
check("hidden fields guard in code", "c.show_city" in src and "publicRate" in src)

harness = r"""
global.window={supabase:{createClient:()=>({auth:{onAuthStateChange(){}}})}};
const els={};
const mkEl=()=>({textContent:'',innerHTML:'',hidden:false,value:'',querySelectorAll:()=>[],classList:{toggle(){},add(){},remove(){}}});
global.document={getElementById:id=>els[id]||(els[id]=mkEl()),querySelectorAll:()=>[],addEventListener(){},body:mkEl()};
global.location={origin:'https://x',pathname:'/staging/',search:'',hash:''};
""" + src + r"""
state.creators=[
 {id:'a1',name:'Creator A',username:'creator_a',headline:'Video Editor',skills:'Video Editing, Motion Graphics',category:'Video Editing',city:'Coimbatore',show_city:true,languages:'Tamil, English',available:true,rate:'4000',show_rates:true,created_at:'2027-01-01T01:00:00Z'},
 {id:'a2',name:'Creator A',username:'creator_a2',headline:'Designer',skills:'Design',category:'Design',city:'SecretCity',show_city:false,languages:'English',available:false,rate:'900',show_rates:false,created_at:'2027-01-01T02:00:00Z'},
 {id:'b1',name:'Studio B',username:'studio_b',headline:'Animator',skills:'Animation',category:'Animation',city:'Chennai',show_city:true,languages:'Tamil',available:true,rate:'20000',show_rates:true,created_at:'2027-01-01T03:00:00Z'}];
state.works=[
 {id:'w1',creator_id:'a1',creator_name:'Creator A',category:'Video Editing',title:'Launch Film',created_at:'2027-01-01T04:00:00Z'},
 {id:'w2',creator_id:'b1',creator_name:'Studio B',category:'Animation',title:'Cartoon',created_at:'2027-01-01T05:00:00Z'}];
const reset=()=>{state.query='';state.cat='All Work';state.feedShow=12;
 state.filters={skill:'',availability:'',language:'',city:'',rate:'',sort:'relevance'};};
const run=fn=>{reset();fn();return{creators:matchedCreators().map(c=>c.id),works:filteredWorks().map(w=>w.id)};};
const out={};
out.sameName=run(()=>{state.query='creator a';});
out.skill=run(()=>{state.filters.skill='Motion Graphics';});
out.avail=run(()=>{state.filters.availability='available';});
out.lang=run(()=>{state.filters.language='tamil';});
out.city=run(()=>{state.filters.city='Coimbatore';});
out.hiddenCity=run(()=>{state.filters.city='SecretCity';});
out.rate=run(()=>{state.filters.rate='5000';});
out.combo=run(()=>{state.filters.skill='Video Editing';state.filters.availability='available';state.filters.language='English';state.filters.city='Coimbatore';state.filters.rate='5000';});
out.cat=run(()=>{state.cat='Animation';});
out.recent=run(()=>{state.filters.sort='recent';state.filters.availability='available';});
// pagination: 15 works, page 12 -> Show more reveals rest
reset();state.works=Array.from({length:15},(_,i)=>({id:'p'+i,creator_id:'a1',creator_name:'Creator A',category:'Video Editing',title:'Work '+i,created_at:'2027-01-01T00:00:'+String(i).padStart(2,'0')+'Z'}));
state.feedLoading=false;renderFeed();
out.page1={cards:(els.grid.innerHTML.match(/data-work/g)||[]).length,moreHidden:els.feedMore.hidden,msg:els.feedMsg.textContent};
state.feedShow+=12;renderFeed();
out.page2={cards:(els.grid.innerHTML.match(/data-work/g)||[]).length,moreHidden:els.feedMore.hidden};
// error vs empty
reset();state.works=[];state.creators=[];state.worksError='Could not load work: network';state.feedLoading=false;renderFeed();
out.errorMsg=els.feedMsg.textContent;
state.worksError='';renderFeed();out.emptyMsg=els.feedMsg.textContent;
// clear filters
state.query='x';state.filters.skill='Design';clearDiscoveryFilters();
out.cleared={query:state.query,skill:state.filters.skill,cat:state.cat};
// --- 3B QC corrections: rate parsing ---
const rates=['5000','₹5,000','Rs. 5,000','INR5000','5000 INR','₹1,00,000','100,000',
 '5K','5.5k','₹5K onwards','5000+','₹5,000/-','5000 per project','1.5 lakh',
 '5000-10000','₹5,000 – ₹10,000','5k to 10k','5-10K','₹5,000-10k',
 '$500','USD 500','500 dollars','€400','AED 2000','₹5000 USD',
 '5000-10000-15000','10000-5000','5,00','abc','5.5','-5000','9876543210','',null,7500];
out.rates=rates.map(r=>parseInrRate(r));
out.hiddenRate=publicRate({rate:'₹5,000',show_rates:false});
out.foreignCard=creatorCardHtml({id:'f1',name:'Foreign',category:'Design',rate:'$500',show_rates:true,available:true});
out.rangeCard=creatorCardHtml({id:'r1',name:'Range',category:'Design',rate:'₹5,000 – ₹10,000',show_rates:true,available:true});
// rate filter uses starting (lower) bound; foreign/ambiguous excluded
state.creators=[
 {id:'r1',name:'Range',skills:'Design',category:'Design',languages:'Tamil',available:true,rate:'₹5,000 – ₹10,000',show_rates:true,created_at:'2027-01-01T01:00:00Z'},
 {id:'f1',name:'Foreign',skills:'Design',category:'Design',languages:'Tamil',available:true,rate:'$100',show_rates:true,created_at:'2027-01-01T02:00:00Z'},
 {id:'k1',name:'KRate',skills:'Design',category:'Design',languages:'Tamil',available:true,rate:'25K',show_rates:true,created_at:'2027-01-01T03:00:00Z'}];
state.works=[];
out.rateCap5k=run(()=>{state.filters.rate='5000';});
out.rateCap25k=run(()=>{state.filters.rate='25000';});
// --- filter state synchronization: option disappears -> state+dropdown+page reset ---
reset();state.filters.skill='Design';state.filters.city='Chennai';state.feedShow=24;
document.getElementById('flt-skill').value='Design';document.getElementById('flt-city').value='Chennai';
state.creators=[{id:'x1',name:'X',skills:'Animation',category:'Animation',city:'Madurai',show_city:true,languages:'Tamil',available:true,created_at:'2027-01-01T01:00:00Z'}];
syncDiscoveryOptions();
out.syncGone={skill:state.filters.skill,city:state.filters.city,
 skillEl:document.getElementById('flt-skill').value,cityEl:document.getElementById('flt-city').value,feedShow:state.feedShow};
// option still present -> selection preserved, pagination untouched
state.filters.skill='Animation';state.feedShow=24;syncDiscoveryOptions();
out.syncKept={skill:state.filters.skill,skillEl:document.getElementById('flt-skill').value,feedShow:state.feedShow};
// invalid static filter value resets too
state.filters.rate='999';state.feedShow=24;syncDiscoveryOptions();
out.syncRate={rate:state.filters.rate,feedShow:state.feedShow};
// --- Unicode / multilingual search ---
state.creators=[
 {id:'t1',name:'தமிழ் படைப்பாளி',username:'tamil_creator',headline:'வீடியோ எடிட்டர்',skills:'தமிழ், வீடியோ எடிட்டிங்',category:'Video Editing',city:'கோயம்புத்தூர்',show_city:true,languages:'தமிழ், English',available:true,created_at:'2027-01-01T01:00:00Z'},
 {id:'h1',name:'हिंदी निर्माता',username:'hindi_creator',headline:'संपादक',skills:'हिंदी',category:'Video Editing',city:'दिल्ली',show_city:true,languages:'हिंदी',available:true,created_at:'2027-01-01T02:00:00Z'},
 {id:'j1',name:'José Studio',username:'jose_studio',headline:'Designer',skills:'Design',category:'Design',city:'Chennai',show_city:true,languages:'English',available:true,created_at:'2027-01-01T03:00:00Z'}];
state.works=[{id:'tw',creator_id:'t1',creator_name:'தமிழ் படைப்பாளி',category:'Video Editing',title:'திருமண வீடியோ',created_at:'2027-01-01T04:00:00Z'}];
out.uni={};
for(const q of ['தமிழ்','கோயம்புத்தூர்','திருமண','हिंदी','दिल्ली','jose','josé','தமிழ் editor','tamil_creator','zzz'])
  out.uni[q]=run(()=>{state.query=q;});
out.uniSkill=run(()=>{state.filters.skill='தமிழ்';});
out.uniLang=run(()=>{state.filters.language='हिंदी';});
console.log(JSON.stringify(out));
"""
with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
    f.write(harness); path = f.name
r = subprocess.run(["node", path], capture_output=True, text=True, timeout=60)
check("node harness runs", r.returncode == 0)
if r.returncode:
    print(r.stderr[-2000:])
else:
    out = json.loads(r.stdout.strip().splitlines()[-1])
    check("same-name creators distinct ids", out["sameName"]["creators"] == ["a2", "a1"] or set(out["sameName"]["creators"]) == {"a1", "a2"})
    check("skill filter creator+work", out["skill"] == {"creators": ["a1"], "works": ["w1"]})
    check("availability filter", set(out["avail"]["creators"]) == {"a1", "b1"})
    check("language filter", set(out["lang"]["creators"]) == {"a1", "b1"})
    check("public city filter", out["city"]["creators"] == ["a1"])
    check("hidden city never matches", out["hiddenCity"]["creators"] == [])
    check("rate filter disclosed only (hidden 900 excluded)", out["rate"]["creators"] == ["a1"])
    check("filter combination", out["combo"] == {"creators": ["a1"], "works": ["w1"]})
    check("category filter", out["cat"]["creators"] == ["b1"] and out["cat"]["works"] == ["w2"])
    check("recent sort deterministic", out["recent"]["creators"] == ["b1", "a1"])
    check("pagination page1 12 + more visible", out["page1"]["cards"] == 12 and out["page1"]["moreHidden"] is False)
    check("pagination page2 all 15 + more hidden", out["page2"]["cards"] == 15 and out["page2"]["moreHidden"] is True)
    check("error vs empty distinct", "loading problem" in out["errorMsg"] and "No work found" in out["emptyMsg"])
    check("clear filters resets", out["cleared"] == {"query": "", "skill": "", "cat": "All Work"})
    check("INR amounts/commas/K/lakh parse", out["rates"][:14] == [5000,5000,5000,5000,5000,100000,100000,5000,5500,5000,5000,5000,5000,150000])
    check("ranges use lower bound, never concatenated", out["rates"][14:19] == [5000,5000,5000,5000,5000])
    check("foreign currencies excluded", out["rates"][19:25] == [None]*6)
    check("ambiguous/invalid rates excluded", out["rates"][25:34] == [None]*9)
    check("numeric rate kept", out["rates"][34] == 7500)
    check("hidden rate still private", out["hiddenRate"] is None)
    check("foreign rate never displayed as INR", "₹" not in out["foreignCard"])
    check("range card shows starting rate", "₹5,000+" in out["rangeCard"])
    check("rate cap uses starting bound, foreign excluded", out["rateCap5k"]["creators"] == ["r1"])
    check("K shorthand within cap", set(out["rateCap25k"]["creators"]) == {"r1","k1"})
    check("disappeared option resets state+dropdown+pagination",
          out["syncGone"] == {"skill":"","city":"","skillEl":"","cityEl":"","feedShow":12})
    check("surviving option preserved", out["syncKept"] == {"skill":"Animation","skillEl":"Animation","feedShow":24})
    check("invalid static rate resets", out["syncRate"] == {"rate":"","feedShow":12})
    check("Tamil search finds creator+work", out["uni"]["தமிழ்"]["creators"] == ["t1"] and out["uni"]["தமிழ்"]["works"] == ["tw"])
    check("Tamil city + work title search", out["uni"]["கோயம்புத்தூர்"]["creators"] == ["t1"] and out["uni"]["திருமண"]["works"] == ["tw"])
    check("Hindi search finds creator", out["uni"]["हिंदी"]["creators"] == ["h1"] and out["uni"]["दिल्ली"]["creators"] == ["h1"])
    check("Latin diacritic folding", out["uni"]["jose"]["creators"] == ["j1"] and out["uni"]["josé"]["creators"] == ["j1"])
    check("mixed Tamil+English synonym search", out["uni"]["தமிழ் editor"]["creators"] == ["t1"])
    check("username search preserved", out["uni"]["tamil_creator"]["creators"] == ["t1"])
    check("Unicode skill/language filters", out["uniSkill"]["creators"] == ["t1"] and out["uniLang"]["creators"] == ["h1"])

# Live anon probe: public view must mask hidden city/rate (no private leak)
try:
    key = "sb_publishable_8WcCTKEHUUX20ks0uTTvFA_lSGIbSMa"
    req = urllib.request.Request(
        "https://xeipjbfdqdfwfnjoueur.supabase.co/rest/v1/public_profiles?select=id,name,username,city,show_city,rate,show_rates",
        headers={"apikey": key, "Authorization": "Bearer " + key})
    rows = json.loads(urllib.request.urlopen(req, timeout=20).read())
    leak = [x for x in rows if (not x.get("show_city") and x.get("city")) or (not x.get("show_rates") and x.get("rate"))]
    check(f"live anon public_profiles masked ({len(rows)} rows)", not leak)
except Exception as e:
    check(f"live anon probe BLOCKED ({type(e).__name__})", False)

for name, ok in checks: print(("PASS" if ok else "FAIL"), name)
print(f"{sum(o for _,o in checks)}/{len(checks)} PASS")
sys.exit(0 if all(o for _, o in checks) else 1)
