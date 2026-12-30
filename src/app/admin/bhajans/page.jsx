"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowUpRight,Music2,Play,RefreshCw} from "lucide-react";
import {useAuth} from "@/features/auth/auth.context";
import {staffSession} from "@/components/margdarshan/staff";
import {Cover} from "@/components/bhakti/Collection";
import {parseTrack,directLink,automaticCover,genres} from "@/lib/bhakti";
import "./manage.css";

const blank={kind:"video",title:"",artist:"",category:"भजन",description:"",url:"",cover:""};
async function api(method="GET",data,after=""){
  const s=await staffSession();
  const res=await fetch("/api/bhajans"+(after?"?after="+encodeURIComponent(after):""),{
    method,cache:"no-store",headers:{"Authorization":"Bearer "+s.token,"x-ibn-panel":"staff","Content-Type":"application/json"},
    body:data?JSON.stringify(data):undefined
  });
  const result=await res.json().catch(()=>({}));
  if(!res.ok || (method==="GET" && !Array.isArray(result.items)))throw Error(result.error||"सेवा उपलब्ध नहीं है।");
  return result;
}
function Catalog(){
  const [draft,setDraft]=useState(blank), [items,setItems]=useState([]),[next,setNext]=useState(null);
  const [err,setErr]=useState(""),[note,setNote]=useState(""),[ok,setOk]=useState("");
  const [art,setArt]=useState({src:"",valid:false});
  const [busy,setBusy]=useState(false),[ready,setReady]=useState(false);
  const seq=useRef(0),top=useRef(null);
  const load=useCallback(async(after="")=>{
    const n=++seq.current;setBusy(true);setErr("");
    try{
      const data=await api("GET",null,after);
      if(n!==seq.current)return;
      setItems(rows=>after?[...rows,...data.items.filter(t=>!rows.some(r=>r.id===t.id))]:data.items);
      setNext(data.next);setReady(true);
    }catch(e){if(n===seq.current)setErr(e.message)}
    finally{if(n===seq.current)setBusy(false)}
  },[]);
  useEffect(()=>{void load();return ()=>{seq.current++}},[load]);
  const media=directLink(draft.url,draft.kind);
  const cover=directLink(draft.cover,"cover") || automaticCover(media) || "/bhakti-cover.jpg";
  useEffect(()=>{
    const image=new Image();
    image.referrerPolicy="no-referrer";
    image.onload=()=>setArt({src:cover,valid:true});
    image.onerror=()=>setArt({src:cover,valid:false});
    image.src=cover;
    return ()=>{image.onload=null;image.onerror=null};
  },[cover]);
  const badArt=Boolean(draft.cover.trim() && !directLink(draft.cover,"cover")) ||
    (art.src===cover && !art.valid);
  const readyArt=art.src===cover && art.valid && !badArt;
  const field=k=>({value:draft[k],onChange:e=>{
    const value=e.target.value;
    setDraft(row=>({...row,[k]:value}));
    if(k==="kind" || (k==="url" && directLink(value,draft.kind)!==media))setOk("");
    setNote("");setErr("");
  }});
  function reset(){setDraft(blank);setOk("");setErr("")}
  function edit(item){
    setDraft({...item,cover:item.cover==="/bhakti-cover.jpg" || item.cover===automaticCover(item.url)?"":item.cover});
    setErr("");setNote("");if(item.url!==media)setOk("");top.current?.scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    setBusy(true);setErr("");setNote("");
    try{
      const v=parseTrack(draft);
      if(!readyArt || art.src!==v.cover)throw Error("कवर इमेज की जाँच करें।");
      if(ok!==v.url)throw Error("प्लेयर में फ़ाइल की जाँच पूरी होने दें।");
      await api(draft.id?"PUT":"POST",{...draft,cover:draft.cover.trim()});
      reset();setNote("संग्रह अपडेट हो गया। होमपेज पर बदलाव में एक मिनट लग सकता है।");
      await load();
    }catch(e){setErr(e.message)}finally{setBusy(false)}
  }
  async function remove(item){
    if(!confirm("इसे वेबसाइट के संग्रह से हटाएँ? मूल फ़ाइल आपके होस्ट पर रहेगी।"))return;
    setBusy(true);setNote("");setErr("");
    try{
      await api("DELETE",{id:item.id});
      if(item.id===draft.id)reset();
      setNote("वेबसाइट से हटाया गया।");await load();
    }catch(e){setErr(e.message)}finally{setBusy(false)}
  }
  const playerProps={src:media,controls:true,preload:"metadata",onLoadedMetadata:()=>{
    setOk(media);setErr("");
  },onError:()=>{setOk("");setErr("फ़ाइल नहीं चली। लिंक, अनुमति और मीडिया फ़ॉर्मैट जाँचें।")}};
  return <section className="ib-manage" ref={top}>
    <div className="ibm-line"><h1>भजन और सत्संग</h1>
      <a href="/bhajans" target="_blank" rel="noopener noreferrer">संग्रह खोलें <ArrowUpRight size={16}/></a></div>
    <p>ये रिकॉर्डिंग अपने आप नहीं हटेंगी। केवल अपनी या अनुमति वाली सामग्री प्रकाशित करें।</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy||!ready}>
        <h2>{draft.id?"रिकॉर्डिंग बदलें":"नई रिकॉर्डिंग"}</h2>
        <div className="ibm-pair">
          <label>मीडिया<select {...field("kind")}><option value="video">वीडियो</option><option value="audio">ऑडियो</option></select></label>
          <label>श्रेणी<select {...field("category")}>{genres.map(g=><option key={g}>{g}</option>)}</select></label>
        </div>
        <label>सीधा मीडिया लिंक<input {...field("url")} type="url" required placeholder={draft.kind==="video"?"https://…/bhajan.mp4":"https://…/aarti.mp3"}/></label>
        <small>स्थायी HTTPS लिंक दें। MP4, WebM, MP3 या M4A बेहतर हैं। निजी या समयबद्ध लिंक न दें।</small>
        <label>शीर्षक<input {...field("title")} required maxLength={120} placeholder="जैसे संध्या आरती"/></label>
        <label>गायक या वक्ता<input {...field("artist")} maxLength={90}/></label>
        <label>कवर का लिंक · वैकल्पिक<input type="url" {...field("cover")} placeholder="https://…/cover.jpg"/></label>
        <small>Cloudinary वीडियो का फ़्रेम अपने आप आएगा। दूसरे होस्ट के लिए 1200 × 630 की तस्वीर दें।</small>
        <label>परिचय<textarea {...field("description")} maxLength={1200} rows={3}/></label>
        <div className="ibm-line">
          <button disabled={!ready || busy || !media || !readyArt || ok!==media} type="submit">{draft.id?"बदलाव सेव करें":"प्रकाशित करें"}</button>
          <button type="button" onClick={reset}>रीसेट</button>
        </div>
      </fieldset>
      <aside>
        <small>प्रकाशन से पहले जाँचें</small>
        <div className="ibm-player">
          {media && draft.kind==="video"?<video key={media} playsInline poster={cover} {...playerProps}/>:
            <><Cover item={{cover}} loading="eager"/>{media&&<audio key={media} {...playerProps}/>}</>}
        </div>
        <h2>{draft.title||"रिकॉर्डिंग का शीर्षक"}</h2><small>{draft.category} · {draft.artist || "कलाकार"}</small>
        {media && draft.kind==="video" && <><p>शेयर कवर</p><div className="ibm-still"><Cover item={{cover}} loading="eager"/></div></>}
        {draft.url && !media && <p role="alert">सीधा फ़ाइल लिंक जाँचें। URL में ? या # नहीं होना चाहिए।</p>}
        {media && <p>{ok===media?"✓ मीडिया खुल गया। एक बार चलाकर भी देखें।":"मीडिया की जाँच हो रही है…"}</p>}
        {badArt && <p role="alert">कवर नहीं खुला। JPG, PNG या WebP की सार्वजनिक लिंक डालें।</p>}
      </aside>
    </form>
    {err && <p role="alert">{err}</p>}{note&&<p role="status">{note}</p>}
    <div className="ibm-line"><h2>प्रकाशित संग्रह</h2><button disabled={busy} onClick={()=>load()}><RefreshCw size={15}/> रीफ़्रेश</button></div>
    {items.map(item=><div key={item.id} className="ibm-item">
      <a href={"/bhajans/"+item.id}><Cover item={item}/></a>
      <div><b>{item.title}</b><small>{item.kind==="audio"?<Music2 size={14}/>:<Play size={14}/>} {item.category} · {item.artist}</small></div>
      {item.canEdit&&<div className="ibm-line">
        <button disabled={busy} onClick={()=>edit(item)}>बदलें</button>
        <button disabled={busy} onClick={()=>remove(item)}>हटाएँ</button>
      </div>}
    </div>)}
    {next&&<button disabled={busy} onClick={()=>load(next)}>और देखें</button>}
    {!items.length&&ready&&!busy&&<p>पहली रिकॉर्डिंग ऊपर जोड़ें।</p>}
  </section>;
}
export default function Page(){
  const {user,loading}=useAuth();
  if(loading||!user)return null;
  return <Catalog key={user.uid}/>;
}
