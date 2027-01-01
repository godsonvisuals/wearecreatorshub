#!/usr/bin/env python3
"""Search regression: name/@username/headline/skill/work searches must find
creators and works (founder report 2027-01-01: 'editor'/'godson' found nothing).
Runs the real app.js in node with DOM stubs and fixture rows shaped like the
live staging data (Soft Soul Melodies = editor headline, no work; Vilvah work)."""
import pathlib, subprocess, sys, tempfile

APP = pathlib.Path(__file__).resolve().parent.parent / "rebuild" / "app.js"
src = APP.read_text()
checks = []
def check(name, ok): checks.append((name, bool(ok)))

check("synonym editor->editing", "editor:['editing'" in src)
check("creator results in feed", "matchedCreators()" in src and "creator(s)" in src)
check("search resets category", "search is global" in src)
check("no hire word in search UI", "Hire" not in src.split("renderFeed")[1].split("openWork")[0])

harness = r"""
global.window={supabase:{createClient:()=>({auth:{onAuthStateChange(){}}})}};
const els={};
const mkEl=()=>({textContent:'',innerHTML:'',hidden:false,value:'',querySelectorAll:()=>[],classList:{toggle(){},add(){},remove(){}}});
global.document={getElementById:id=>els[id]||(els[id]=mkEl()),querySelectorAll:()=>[],addEventListener(){},body:mkEl()};
global.location={origin:'https://x',pathname:'/staging/',search:'',hash:''};
""" + src + r"""
state.creators=[
 {id:'c1',name:'Soft Soul Melodies',username:'naanthandahero',headline:'senoir editor, all in all',skills:'video editing and yellame',about:'ippothaiku onnum illa',category:null,city:'CBE',show_city:true,languages:'Tamil, english',available:true},
 {id:'c2',name:'prabhu a. godson',username:'devakumarraja',headline:'Senior creator',skills:'animation',about:'solrathuku onnum illa',category:null,city:'CBE',show_city:true,languages:'yellame',available:true}];
state.works=[{id:'w1',creator_id:'c2',creator_name:'prabhu a. godson',category:'Video Editing',
 title:'Vilvah Deo Shot | Lavender & Sage – Commercial Film | Direction & Editing by Godson Prabhu',
 about:'yellam',contribution:'All in all',credits:'@godsonvisuals',available:true}];
const run=q=>{state.query=q;state.cat='All Work';renderFeed();
  return {creators:matchedCreators().map(c=>c.name),works:filteredWorks().map(w=>w.id),msg:els.feedMsg.textContent,html:els.grid.innerHTML};};
const out={};
for(const q of ['editor','godson','soft soul','@naanthandahero','naanthandahero','vilvah','video editor','senior editor','animation','commercial film','zzzqqq',''])out[q]=run(q);
console.log(JSON.stringify(out));
"""
with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
    f.write(harness); path = f.name
r = subprocess.run(["node", path], capture_output=True, text=True, timeout=60)
check("node harness runs", r.returncode == 0)
if r.returncode:
    print(r.stderr[-2000:])
else:
    import json; out = json.loads(r.stdout.strip().splitlines()[-1])
    check("'editor' finds Soft Soul creator", "Soft Soul Melodies" in out["editor"]["creators"])
    check("'editor' finds Vilvah work (Editing synonym)", out["editor"]["works"] == ["w1"])
    check("'godson' finds creator + work", "prabhu a. godson" in out["godson"]["creators"] and out["godson"]["works"] == ["w1"])
    check("'soft soul' name finds creator with no work", out["soft soul"]["creators"] == ["Soft Soul Melodies"])
    check("'@naanthandahero' username finds creator", out["@naanthandahero"]["creators"] == ["Soft Soul Melodies"])
    check("'vilvah' work title finds work", out["vilvah"]["works"] == ["w1"])
    check("'video editor' multi-word finds creator+work", "Soft Soul Melodies" in out["video editor"]["creators"] and out["video editor"]["works"] == ["w1"])
    check("'senior editor' matches 'senoir editor' typo", "Soft Soul Melodies" in out["senior editor"]["creators"])
    check("'animation' skill finds creator+work", "prabhu a. godson" in out["animation"]["creators"] and out["animation"]["works"] == ["w1"])
    check("'commercial film' finds work", out["commercial film"]["works"] == ["w1"])
    check("nonsense finds nothing, clear message", not out["zzzqqq"]["creators"] and not out["zzzqqq"]["works"] and "No creator or work" in out["zzzqqq"]["msg"])
    check("empty query = plain feed, no creator cards", out[""]["works"] == ["w1"] and "data-creator" not in out[""]["html"])
    check("creator card rendered in grid", "data-creator" in out["editor"]["html"])

for name, ok in checks: print(("PASS" if ok else "FAIL"), name)
print(f"{sum(o for _,o in checks)}/{len(checks)} PASS")
sys.exit(0 if all(o for _, o in checks) else 1)
