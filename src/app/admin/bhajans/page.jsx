"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowUpRight,Music2,Play,RefreshCw} from "lucide-react";
import {useAuth} from "@/features/auth/auth.context";
import {staffSession} from "@/components/margdarshan/staff";
import {Cover} from "@/components/bhakti/Collection";
import {MediaPlayer} from "@/components/bhakti/MediaPlayer";
import {sourceOf,mediaNames,parseTrack,directLink,automaticCover,genres,defaultCover,validListenSource} from "@/lib/bhakti";
import {isFrame, validRatio} from "@/lib/bhakti";
import {shortMedia,mediaPaste} from "@/lib/bhakti";
import "./manage.css";

const blank={kind:"auto",listenUrl:"",title:"",artist:"",category:"भजन",description:"",url:"",cover:""};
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
  const [err,setErr]=useState(""),[note,setNote]=useState(""),[verified,setVerified]=useState("");
  const [tested,setTested]=useState({});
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
  const src=sourceOf(draft.url,draft.kind);
  const audio=src?.kind==="video"?draft.listenUrl.trim():"";
  const extra=sourceOf(audio,"audio");
  const secondaryOk=!audio || (validListenSource(extra) && extra.url!==src?.url);
  const cover=directLink(draft.cover,"cover") || automaticCover(draft.url) || defaultCover;
  const matched=src && (draft.kind==="auto" || draft.kind===src.kind);
  const [probe,setProbe]=useState({url:"",ratio:0});
  const isEmbed=matched && src.kind==="video" && !!src.embed;
  const frameMode=isEmbed && isFrame(draft.frameMode)?draft.frameMode:"auto";
  const probeUrl=isEmbed && frameMode==="auto" &&
    ["facebook","youtube","vimeo"].includes(src.provider) && !validRatio(draft.autoRatio)
    ?src.url:"";
  useEffect(()=>{
    if(!probeUrl || probe.url===probeUrl)return;
    const ac=new AbortController();
    const deadline=setTimeout(()=>{
      ac.abort();
      setProbe({url:probeUrl,ratio:0});
    },7000);
    const timer=setTimeout(async()=>{
      let ratio=0;
      try{
        const session=await staffSession();
        if(ac.signal.aborted)return;
        const response=await fetch("/api/bhajans?frame="+encodeURIComponent(probeUrl),{
          signal:ac.signal,cache:"no-store",
          headers:{"x-ibn-panel":"staff",Authorization:"Bearer "+session.token}
        });
        if(response.ok)ratio=validRatio((await response.json()).ratio);
      }catch{/* Manual frame settings are still available. */}
      clearTimeout(deadline);
      if(!ac.signal.aborted)setProbe({url:probeUrl,ratio});
    },400);
    return ()=>{clearTimeout(timer);clearTimeout(deadline);ac.abort()};
  },[probeUrl,probe.url]);
  const checking=!!probeUrl && probe.url!==probeUrl;
  const autoRatio=isEmbed && frameMode==="auto"
    ?validRatio(draft.autoRatio) || (probe.url===probeUrl?probe.ratio:0):0;
  const sizedDraft={...draft,frameMode,autoRatio};
  const preview=matched?{...sizedDraft,kind:src.kind,url:src.url,cover,listenUrl:secondaryOk?audio:""}:null;
  const stamp=preview?JSON.stringify([src.url,src.kind,audio,frameMode,autoRatio]):"";
  const audioReady=!audio || (secondaryOk && tested[extra.url]);
  const primaryReady=matched && (src.kind==="link" || (src.embed && src.provider!=="audiomack") || tested[src.url]);
  const minimum=primaryReady && audioReady && secondaryOk && !checking;
  function report(url,valid){
    setTested(old=>({...old,[url]:valid}));
    if(!valid)setVerified("");
  }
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
    setDraft(row=>{
      const next={...row,[k]:value};
      if(k==="url" && value!==row.url){
        next.frameMode="auto";
        next.autoRatio=0;
      }
      if(k==="url" || k==="kind"){
        if(k==="url")next.kind="auto";
        next.listenUrl="";
      }
      return next;
    });
    if(["kind","url","listenUrl"].includes(k))setVerified("");
    setNote("");setErr("");
  }});
  function reset(){setDraft(blank);setVerified("");setTested({});setErr("");setNote("")}
  function edit(item){
    const mode=sourceOf(item.url)?.kind===item.kind?"auto":item.kind;
    setDraft({...blank,...item,kind:mode,listenUrl:item.listenUrl||"",
      cover:item.cover===defaultCover || item.cover===automaticCover(item.url)?"":item.cover});
    setVerified("");setErr("");setNote("");top.current?.scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    setBusy(true);setErr("");setNote("");
    try{
      const v=parseTrack(draft);
      if(!readyArt || art.src!==v.cover)throw Error("कवर इमेज की जाँच करें।");
      if(!minimum || !stamp || verified!==stamp)throw Error("प्रकाशित करने से पहले आवाज़ और प्लेबैक जाँचें।");
      await api(draft.id?"PUT":"POST",{...sizedDraft,cover:draft.cover.trim()});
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
  return <section className="ib-manage" ref={top}>
    <div className="ibm-line"><h1>भजन और सत्संग</h1>
      <a href="/bhajans" target="_blank" rel="noopener noreferrer">संग्रह खोलें <ArrowUpRight size={16}/></a></div>
    <p>ये रिकॉर्डिंग अपने आप नहीं हटेंगी। केवल अपनी या अनुमति वाली सामग्री प्रकाशित करें।</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy||!ready}>
        <h2>{draft.id?"रिकॉर्डिंग बदलें":"नई रिकॉर्डिंग"}</h2>
        <div className="ibm-pair">
          <label>मीडिया<select {...field("kind")}><option value="auto">अपने आप पहचानें</option>
            <option value="video">वीडियो</option><option value="audio">ऑडियो</option><option value="link">मूल साइट पर खोलें ↗</option></select></label>
          <label>श्रेणी<select {...field("category")}>{genres.map(g=><option key={g}>{g}</option>)}</select></label>
        </div>
        <label>वीडियो या ऑडियो लिंक<input {...field("url")} onPaste={e=>pasteMedia(e,field("url"))} required maxLength={2000}
          placeholder="YouTube, Audiomack, MP4, MP3, Spotify…" autoComplete="off"/></label>
        <small>ऐप से कॉपी किया लिंक पेस्ट करें। सीधी फ़ाइल का प्रकार न मिले तो ऊपर वीडियो या ऑडियो चुनें।</small>
        {matched && <small className="ibn-source">{mediaNames[src.provider]} · {src.kind==="link"?"मूल साइट पर खुलेगा":src.kind==="video"?"वीडियो":"ऑडियो"}</small>}
        {draft.url && !matched && <ShareHint key={draft.url} raw={draft.url} setDraft={setDraft} setVerified={setVerified}/> }
        {matched && src.kind==="video" && <>
          {isEmbed && <label>वीडियो का फ़्रेम
            <select value={frameMode} onChange={e=>{
              const value=e.target.value;
              setDraft(row=>({...row,frameMode:value,autoRatio:0}));
              setVerified("");setNote("");setErr("");
            }}>
              <option value="auto">Auto · अपने आप</option>
              <option value="wide">Landscape · 16:9</option>
              <option value="tall">Portrait · 9:16</option>
              <option value="square">Square · 1:1</option>
              <option value="portrait45">Portrait · 4:5</option>
              <option value="classic">Landscape · 4:3</option>
              <option value="portrait34">Portrait · 3:4</option>
              <option value="cinema">Cinema · 21:9</option>
            </select>
            <small aria-live="polite">{frameMode!=="auto"?"यह फ़्रेम सिर्फ़ इसी वीडियो पर लागू होगा।":
              checking?"वीडियो का अनुपात जाँच रहे हैं…":autoRatio?
              "अनुपात मिला · "+(autoRatio>1.02?"लैंडस्केप":autoRatio<.98?"पोर्ट्रेट":"स्क्वेयर")+" ("+autoRatio.toFixed(2)+" : 1)":
              "अनुपात नहीं मिला। प्रीव्यू सही न दिखे तो ऊपर से फ़्रेम चुनें।"}</small>
          </label>}
          <label>अलग ऑडियो लिंक · वैकल्पिक<input {...field("listenUrl")} onPaste={e=>pasteMedia(e,field("listenUrl"))} maxLength={2000}
            type="url" placeholder="Spotify, SoundCloud, Audiomack या https://…/bhajan.mp3"/></label>
          <small>{src.embed?"सिर्फ़ सुनें के लिए Audiomack, Spotify, Apple Music, SoundCloud या अलग ऑडियो फ़ाइल का लिंक दें।":
            "सीधे वीडियो की आवाज़ उसी फ़ाइल से सुन सकते हैं। कम डेटा के लिए अलग MP3 दें।"}</small>
          {!secondaryOk && <ShareHint key={"audio"+draft.listenUrl} raw={draft.listenUrl} setDraft={setDraft} setVerified={setVerified} audio/>}
        </>}
        <label>शीर्षक<input {...field("title")} required maxLength={120} placeholder="जैसे संध्या आरती"/></label>
        <label>गायक या वक्ता<input {...field("artist")} maxLength={90}/></label>
        <label>कवर का लिंक · वैकल्पिक<input type="url" {...field("cover")} placeholder="https://…/cover.jpg"/></label>
        <small>YouTube और Cloudinary वीडियो का कवर अपने आप आएगा। अपना कवर देने के लिए 1200 × 630 की तस्वीर का लिंक डालें।</small>
        <label>परिचय<textarea {...field("description")} maxLength={1200} rows={3}/></label>
        {preview && <label className="ibn-check"><input type="checkbox"
          checked={verified===stamp} disabled={!minimum} onChange={e=>setVerified(e.target.checked?stamp:"")}/>
          {src.kind==="link"?"मैंने मूल पेज खोला और सार्वजनिक लिंक जाँच लिया है।":"मैंने प्रीव्यू में प्लेबैक और आवाज़ जाँच ली है।"}</label>}
        <div className="ibm-line">
          <button disabled={!ready || busy || !readyArt || !minimum || !stamp || verified!==stamp} type="submit">{draft.id?"बदलाव सेव करें":"प्रकाशित करें"}</button>
          <button type="button" onClick={reset}>रीसेट</button>
        </div>
      </fieldset>
      <aside>
        <small>प्रकाशन से पहले जाँचें</small>
        {preview?<MediaPlayer item={preview} report={report}/>:<Cover item={{cover}} loading="eager"/>}
        <h2>{draft.title||"रिकॉर्डिंग का शीर्षक"}</h2>
        <small>{draft.category} · {draft.artist || "कलाकार"}</small>
        {preview && <><p>शेयर कवर</p><div className="ibn-cover"><Cover item={{cover}} loading="eager"/></div></>}
        {preview && (src.provider==="audiomack" || extra?.provider==="audiomack") &&
          <p>Audiomack में ▶ दबाकर आवाज़ जाँचें। प्लेयर न चले तो नीचे दिए लिंक से मूल गीत खोलें।</p>}
        {preview && <p>{src.kind==="link"?"यह लिंक मूल वेबसाइट पर खुलेगा। प्रकाशन से पहले उसे खोलकर जाँचें।":src.embed?"प्ले दबाकर देखें। अगर अनुमति या लॉगिन माँगे तो दूसरा लिंक चुनें।":
          primaryReady?"फ़ाइल मिली। प्ले दबाकर आवाज़ जाँचें।":"मीडिया की जाँच हो रही है…"}</p>}
        {audio && secondaryOk && !audioReady && <p>ऊपर सिर्फ़ सुनें दबाकर अलग ऑडियो भी जाँचें।</p>}
        {badArt && <p role="alert">कवर नहीं खुला। JPG, PNG या WebP की सार्वजनिक लिंक डालें।</p>}
      </aside>
    </form>
    {err && <p role="alert">{err}</p>}{note&&<p role="status">{note}</p>}
    <div className="ibm-line"><h2>प्रकाशित संग्रह</h2><button disabled={busy} onClick={()=>load()}><RefreshCw size={15}/> रीफ़्रेश</button></div>
    {items.map(item=><div key={item.id} className="ibm-item">
      <a href={"/bhajans/"+item.id}><Cover item={item}/></a>
      <div><b>{item.title}</b><small>{item.kind==="link"?<ArrowUpRight size={14}/>:item.kind==="audio"?<Music2 size={14}/>:<Play size={14}/>} {item.category} · {item.artist}</small></div>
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

// Normalize app share text only in the two media inputs. Never alter the cover field.
function pasteMedia(event,field){
  const raw=event.clipboardData?.getData("text/plain");
  if(!raw)return;
  const value=mediaPaste(raw);
  if(value===raw || !/^https:\/\//i.test(value))return;
  event.preventDefault();
  field.onChange({target:{value}});
}

function ShareHint({raw,setDraft,audio=false,setVerified}){
  const shared=shortMedia(raw);
  const short=shared?.url;
  const [problem,setProblem]=useState("");
  const [attempt,retry]=useState(0);
  const field=audio?"listenUrl":"url";
  useEffect(()=>{
    if(!short)return;
    const ac=new AbortController();
    const deadline=setTimeout(()=>{
      ac.abort();
      setProblem("जवाब आने में देर हुई।");
    },11000);
    const timer=setTimeout(async()=>{
      try{
        const session=await staffSession();
        if(ac.signal.aborted)return;
        const response=await fetch("/api/bhajans/resolve",{
          signal:ac.signal,cache:"no-store",method:"POST",body:short,
          headers:{"Content-Type":"text/plain","x-ibn-panel":"staff",Authorization:"Bearer "+session.token}
        });
        const data=await response.json().catch(()=>({}));
        if(ac.signal.aborted)return;
        const media=sourceOf(data.url);
        if(!response.ok || !media?.embed){
          setProblem(data.error||"लिंक की जाँच नहीं हो सकी।");
          return;
        }
        if(audio && !validListenSource(media)){
          setProblem("यह वीडियो है। अलग ऑडियो के लिए गाने का लिंक दें।");
          return;
        }
        setDraft(row=>row[field]===raw?
          {...row,[field]:media.url,...(audio?{}:{kind:"auto"})}:row);
      }catch{
        if(!ac.signal.aborted)setProblem("नेटवर्क और एडमिन लॉग इन जाँचें।");
      }finally{clearTimeout(deadline)}
    },350);
    return ()=>{clearTimeout(timer);clearTimeout(deadline);ac.abort()};
  },[raw,short,field,attempt,audio,setDraft]);

  if(short && !problem)return <small role="status">शेयर लिंक से मीडिया का पता ढूँढ रहे हैं…</small>;
  const external=!audio && !short && sourceOf(raw,"link");
  const href=short || external?.url;
  return <div role="alert">
    <strong>{problem || (audio?"ऑडियो लिंक जाँचें। गाने या ऑडियो फ़ाइल का सार्वजनिक लिंक दें।":
       external?"यह लिंक अपने आप नहीं चल सका।":"लिंक जाँचें। सार्वजनिक HTTPS लिंक दें।")}</strong>
    {short && <p>मूल ऐप की जगह ब्राउज़र में खोलें और एड्रेस बार का पूरा सार्वजनिक लिंक पेस्ट करें।</p>}
    {external && <p>सीधी फ़ाइल के लिए ऊपर वीडियो या ऑडियो चुनें। दूसरे पेज के लिए आप बाहर खुलने वाला लिंक जोड़ सकते हैं।</p>}
    <div className="ibm-line">
      {href && <a target="_blank" rel="noopener noreferrer" href={href}>{new URL(href).hostname} पर जाँचें ↗</a>}
      {short && <button type="button" onClick={()=>{setProblem("");retry(n=>n+1)}}>दोबारा जाँचें</button>}
      {external && <button type="button" onClick={()=>{
        setVerified("");
        setDraft(row=>row.url===raw?{...row,kind:"link",listenUrl:""}:row);
      }}>मूल साइट का लिंक जोड़ें</button>}
    </div>
  </div>;
}
