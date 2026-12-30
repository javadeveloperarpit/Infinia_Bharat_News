"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Clock3, Eye, Flag, Heart, MessageCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/features/auth/auth.context";
import { call, message } from "@/components/margdarshan/client";
import { staffSession, alertReaders } from "@/components/margdarshan/staff";
import { Kind, Dialog } from "@/components/margdarshan/Pieces";
import Composer from "@/components/margdarshan/Composer";
import Viewer from "@/components/margdarshan/Viewer";
import "@/components/margdarshan/status.css";
import "./panel.css";

function Reports({session,close,open,refresh}){
  const [list,setList]=useState(null),[error,setError]=useState("");
  const load=useCallback(async()=>{
    try{setList((await call("/reports","GET",null,await session())).reports)}
    catch(e){setError(message(e))}
  },[session]);
  useEffect(()=>{void load()},[load]);
  async function handle(r,remove){
    if(remove && !window.confirm("रिपोर्ट की गई सामग्री हटा दें?"))return;
    try{
      const target="/stories/"+r.story+(r.target?"/comments/"+r.target:"");
      await call(remove?target:"/reports/"+r.id,"DELETE",null,await session());
      if(remove)alertReaders();
      await load();await refresh();
    }catch(e){setError(message(e))}
  }
  return <Dialog title="रिपोर्ट की समीक्षा" onClose={close}>
    <div className="mg-form">
      {error && <p role="alert">{error}</p>}
      {!list?"लोड हो रहा है…":list.length===0?"कोई लंबित रिपोर्ट नहीं है।":list.map(r=>
        <div className="mg-comment" key={r.id}><b>{r.name} · {r.target?"टिप्पणी":"स्टेटस"}</b>
          <p>{r.excerpt}</p><small>कारण — {r.reason}</small>
          <div className="mg-row"><button onClick={()=>open(r.story)}>देखें</button>
            <button onClick={()=>handle(r,true)}>सामग्री हटाएँ</button>
            <button onClick={()=>handle(r,false)}>रिपोर्ट खारिज करें</button></div>
        </div>)}
    </div>
  </Dialog>;
}

function remaining(expires,now){
  const minutes=Math.max(0,Math.ceil((expires-now)/60000));
  if(minutes<60)return minutes+" मिनट शेष";
  return Math.floor(minutes/60)+" घंटे "+(minutes%60)+" मिनट शेष";
}
const date=time=>new Date(time).toLocaleString("hi-IN",{
  day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"
});

function Dashboard(){
  const [me,setMe]=useState(null),[stories,setStories]=useState([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [modal,setModal]=useState(""),[current,setCurrent]=useState(""),[now,setNow]=useState(0);
  const [comments,setComments]=useState(false);
  const offset=useRef(0),seq=useRef(0);
  const close=()=>{setModal("");setCurrent("");setComments(false)};
  function open(id,thread=false){setModal("");setCurrent(id);setComments(thread)}
  const refresh=useCallback(async()=>{
    const n=++seq.current;
    setBusy(true);setError("");
    try{
      const access=await staffSession();
      const data=await call("/stories","GET",null,access);
      if(n!==seq.current)return;
      setMe(access.profile);offset.current=data.serverTime-Date.now();
      setStories(data.stories);setNow(data.serverTime);
    }catch(e){
      if(n===seq.current){
        setMe(null);
        setError(message(e));
      }
    }finally{if(n===seq.current)setBusy(false)}
  },[]);
  useEffect(()=>{
    void refresh();
    function visible(){if(!document.hidden){setNow(Date.now()+offset.current);void refresh()}}
    const timer=setInterval(()=>{if(!document.hidden)void refresh()},600000);
    document.addEventListener("visibilitychange",visible);
    return ()=>{seq.current++;clearInterval(timer);document.removeEventListener("visibilitychange",visible)};
  },[refresh]);
  useEffect(()=>{
    if(!stories.length)return;
    const tick=Math.min(60000,...stories.map(s=>s.expires-Date.now()-offset.current));
    const timeout=setTimeout(()=>{
      const time=Date.now()+offset.current;
      setNow(time);setStories(all=>all.filter(s=>s.expires>time));
    },Math.max(10,tick));
    return ()=>clearTimeout(timeout);
  },[stories,now]);
  const visible=stories.filter(s=>s.expires>now && (me?.role==="admin" || s.owner===me?.id));
  const pos=visible.findIndex(s=>s.id===current);
  const story=visible[pos];
  function patch(id,fields){
    setStories(all=>all.map(s=>s.id===id?{...s,...fields}:s));
  }
  function published(){
    close();alertReaders();
    setNotice("स्टेटस प्रकाशित हो गया है। सभी पाठक इसे अगले 24 घंटे देख सकते हैं।");
    void refresh();
  }
  function removed(id){
    close();alertReaders();setStories(all=>all.filter(s=>s.id!==id));
    setNotice("स्टेटस सार्वजनिक सूची से हटा दिया गया है।");
  }
  async function remove(id){
    if(!window.confirm("इस स्टेटस को सभी पाठकों के लिए हटाएँ? इसके लाइक और टिप्पणियाँ भी हट जाएँगी।"))return;
    setError("");setBusy(true);
    try{await call("/stories/"+id,"DELETE",null,await staffSession());removed(id)}
    catch(e){setError(message(e))}
    finally{setBusy(false)}
  }
  function move(step){
    const dest=visible[pos+step];
    if(dest)open(dest.id);else close();
  }
  const own=visible.filter(s=>s.owner===me?.id).length;
  const sum=k=>visible.reduce((n,s)=>n+s[k],0);
  return <section className="mg-root ibn-sm">
    <header className="sm-head">
      <div><span className="sm-tag">INFINIA BHARAT NEWS</span>
        <h2>मार्गदर्शन स्टेटस</h2>
        <p>वीडियो, फोटो या विचार प्रकाशित करें। हर स्टेटस 24 घंटे तक सार्वजनिक रहेगा।</p>
      </div>
      <div className="sm-buttons">
        <a href="/status" target="_blank" rel="noopener noreferrer" className="sm-quiet">
          पब्लिक पेज <ArrowUpRight size={16}/></a>
        <button className="mg-primary" disabled={!me || busy || own>=12} onClick={()=>setModal("new")}>
          <Plus size={18}/> नया स्टेटस</button>
      </div>
    </header>
    {notice && <p className="sm-success" role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!me && <button className="sm-quiet" disabled={busy} onClick={()=>refresh()}>
      <RefreshCw size={16}/>{busy?"खाता जाँच रहे हैं…":"दोबारा लोड करें"}</button>}
    {me && <>
      <div className="sm-metrics">
        {[[Clock3,"सक्रिय स्टेटस",visible.length],[Eye,"लॉग इन किए हुए व्यू",sum("views")],
          [Heart,"लाइक",sum("likes")],[MessageCircle,"टिप्पणियाँ",sum("comments")]].map(([Icon,title,n])=>
          <div key={title}><Icon size={18}/><span>{title}</span><strong>{n}</strong></div>)}
      </div>
      <div className="sm-collection">
        <div className="sm-toolbar">
          <div><h3>{me.role==="admin"?"सभी प्रकाशित स्टेटस":"आपके प्रकाशित स्टेटस"}</h3>
            <small>{me.name} · आपकी अपलोड सीमा {own}/12</small>
          </div>
          <div className="sm-buttons">
            {me.role==="admin" && <button className="sm-quiet" onClick={()=>setModal("reports")}><Flag size={16}/> रिपोर्ट</button>}
            <button className="sm-quiet" disabled={busy} onClick={()=>refresh()}><RefreshCw size={16}/> रीफ़्रेश</button>
          </div>
        </div>
        {!visible.length && <div className="sm-empty">
          <b>अभी कोई सक्रिय स्टेटस नहीं है।</b>
          <p>“नया स्टेटस” चुनें। प्रकाशित करते ही यह होमपेज और मार्गदर्शन में दिखाई देगा।</p>
        </div>}
        {visible.map(s=><article className="sm-entry" key={s.id}>
          <button className={"sm-preview mg-"+s.theme} aria-label="प्रीव्यू" onClick={()=>open(s.id)}><Kind mime={s.mime}/>
            {s.mime && <img key={s.thumb||s.id} alt="" src={s.thumb || "/status/"+s.id+"/cover"}
              loading="lazy" decoding="async" referrerPolicy="no-referrer"
              onError={e=>{
                const img=e.currentTarget;
                if(s.thumb && !img.dataset.retry){img.dataset.retry="1";img.src="/status/"+s.id+"/cover"}
                else img.hidden=true;
              }}/>}
          </button>
          <div className="sm-info">
            <small>{s.name} · {s.topic} · {s.mime.startsWith("video/")?"वीडियो":s.mime?"फोटो":"विचार"}</small>
            <button onClick={()=>open(s.id)}>{s.caption || s.source || "स्टेटस देखें"}</button>
            <small>{date(s.created)} से {date(s.expires)} तक</small>
          </div>
          <div className="sm-stats"><b>{remaining(s.expires,now)}</b>
            <div><Eye size={14}/>{s.views}<Heart size={14}/>{s.likes}<MessageCircle size={14}/>{s.comments}</div>
          </div>
          <div className="sm-buttons">
            <button className="sm-quiet" onClick={()=>open(s.id,true)}>टिप्पणियाँ</button>
            <button className="sm-quiet sm-trash" disabled={busy} onClick={()=>remove(s.id)} aria-label="स्टेटस हटाएँ"><Trash2 size={16}/></button>
          </div>
        </article>)}
      </div>
      {modal==="new" && <Composer close={close} done={published}/>}
      {modal==="reports" && me.role==="admin" &&
        <Reports session={staffSession} close={close} open={open} refresh={refresh}/>}
      {story && <Viewer key={story.id} {...{story,now,me,patch,close,move,removed}}
        session={staffSession} initialComments={comments} hasPrev={pos>0} hasNext={pos<visible.length-1}/>}
    </>}
  </section>;
}

export default function StatusAdminPage(){
  const {user,loading}=useAuth();
  if(loading || !user)return null;
  return <Dashboard key={user.uid}/>;
}
