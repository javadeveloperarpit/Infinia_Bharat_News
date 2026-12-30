"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { ArrowUpRight, Clock3, Heart, LogOut, MessageCircle, RefreshCw } from "lucide-react";
import { commentsAuth } from "@/lib/firebase/firebase-comments";
import { call, elapsed, forget, login, media, message, readSeen, topics, writeSeen } from "./client";
import { Avatar, Kind } from "./Pieces";
import Viewer from "./Viewer";
import "./status.css";

export default function Margdarshan({full=false}){
  const [stories,setStories]=useState([]),[me,setMe]=useState(null);
  const [filter,setFilter]=useState("सभी"),[seen,setSeen]=useState({});
  const [now,setNow]=useState(0),[loading,setLoading]=useState(true);
  const [current,setCurrent]=useState("");
  const [notice,setNotice]=useState(""),[error,setError]=useState("");
  const offset=useRef(0),sequence=useRef(0),linked=useRef(false);
  const clock=useCallback(()=>Date.now()+offset.current,[]);
  const patch=useCallback((id,data)=>{
    setStories(old=>old.map(s=>s.id===id?{...s,...data}:s));
  },[]);
  const session=useCallback(async()=>{
    const s=await login(true);
    if(!s)throw new Error("लॉग इन करें।");
    setMe(s.profile);return s;
  },[]);
  const refresh=useCallback(async()=>{
    const n=++sequence.current;
    let s=null, authIssue="";
    try{
      try{s=await login()}catch(e){authIssue=message(e)}
      if(n!==sequence.current)return;
      setMe(s?.profile||null);
      let result;
      const began=Date.now();
      try {result=await call("/stories","GET",null,s)}
      catch(problem){
        if(!s || problem.status!==401)throw problem;
        forget();
        result=await call("/stories");
      }
      if(n!==sequence.current)return;
      const ended=Date.now();
      offset.current=result.serverTime-Math.floor((began+ended)/2);
      setNow(ended+offset.current);setStories(result.stories);setError(authIssue);
      setSeen(readSeen());
      let id;
      if(full && !linked.current){
        linked.current=true;
        id=new URLSearchParams(window.location.search).get("s");
      }
      if(id){
        if(result.stories.some(item=>item.id===id)) {setFilter("सभी");setCurrent(id)}
        else setNotice("यह स्टेटस समाप्त हो गया है या हटा दिया गया है।");
      }
    } catch(e){if(n===sequence.current)setError(message(e))}
    finally{if(n===sequence.current)setLoading(false)}
  },[full]);

  useEffect(()=>{
    const off=onAuthStateChanged(commentsAuth,()=>{forget();void refresh()});
    function checkFeed(){if(!document.hidden)void refresh()}
    const interval=window.setInterval(checkFeed,300000);
    function signal(e){if(e.key==="ibn.status.changed")checkFeed()}
    window.addEventListener("storage",signal);
    function visible(){
      setNow(clock());
      if(!document.hidden)void refresh();
    }
    document.addEventListener("visibilitychange",visible);
    window.addEventListener("pageshow",restored);
    function restored(e){if(e.persisted)visible()}
    return ()=>{
      sequence.current++;off();clearInterval(interval);
      window.removeEventListener("storage",signal);
      document.removeEventListener("visibilitychange",visible);
      window.removeEventListener("pageshow",restored);
    };
  },[clock,refresh]);

  useEffect(()=>{
    if(!stories.length)return;
    const active=stories.filter(s=>s.expires>now);
    const tick=Math.min(60000,...active.map(s=>s.expires-clock()));
    const timer=setTimeout(()=>{
      const time=clock();
      setNow(time);
      if(stories.some(s=>s.expires<=time))setStories(rows=>rows.filter(s=>s.expires>time));
    },Math.max(10,tick));
    return ()=>clearTimeout(timer);
  },[now,stories,clock]);

  const live=stories.filter(s=>s.expires>now);
  const visible=live.filter(s=>filter==="सभी" || s.topic===filter);
  const authors=new Map();
  for(const s of visible){
    if(!authors.has(s.owner))authors.set(s.owner,[]);
    authors.get(s.owner).unshift(s);
  }
  const ordered=Array.from(authors.values()).flat();
  const pos=ordered.findIndex(s=>s.id===current);
  const story=ordered[pos];
  const close=useCallback(()=>{
    setCurrent("");
    if(full && new URLSearchParams(window.location.search).has("s")){
      const url=new URL(window.location.href);
      url.searchParams.delete("s");
      history.replaceState(history.state,"",url.toString());
    }
  },[full]);
  useEffect(()=>{
    if(!current || !story)return;
    setSeen(writeSeen(current,story.expires,clock()));
    if(me?.id && me.id!==story.owner){
      login().then(s=>s && call("/stories/"+current+"/views","PUT",null,s))
        .then(data=>{if(data)patch(current,{views:data.views})}).catch(()=>{});
    }
  },[current,story?.expires,story?.owner,me?.id,clock,patch]);
  useEffect(()=>{
    if(current && pos===-1){
      close();setNotice("यह स्टेटस अब उपलब्ध नहीं है।");
    }
  },[current,pos,close]);
  const open=id=>{
    setNow(clock());setNotice("");setCurrent(id);
  };
  function move(step){
    if(ordered[pos+step])open(ordered[pos+step].id);
    else if(step>0)close();
  }
  async function logout(){
    try{await signOut(commentsAuth);setFilter("सभी");close()}
    catch(e){setError(message(e))}
  }
  if(!full && !live.length)return null;
  return <section className={"mg-root"+(full?" mg-page":" container-news")} aria-label="मार्गदर्शन">
    <div className="mg-top">
      <div className="mg-title">
        <div className="mg-mark" aria-hidden="true">म</div>
        <div>{full?<h1>मार्गदर्शन</h1>:<h2>मार्गदर्शन</h2>}
          <small><Clock3 size={12}/> आज के स्टेटस · 24 घंटे</small>
        </div>
      </div>
      {full?<div className="mg-tools">
        <button className="mg-icon" title="रीफ़्रेश" aria-label="रीफ़्रेश" onClick={()=>refresh()}><RefreshCw size={17}/></button>
        {me &&
          <button className="mg-icon" onClick={logout} title="लॉग आउट" aria-label="लॉग आउट"><LogOut size={17}/></button>}
      </div>:<a href="/status" className="mg-link">सभी देखें <ArrowUpRight size={15}/></a>}
    </div>
    {full && <div className="mg-topics">
      {["सभी",...topics].map(t=>
        <button key={t} aria-pressed={filter===t} onClick={()=>setFilter(t)}>{t}</button>)}
    </div>}
    {full && me && <small className="mg-user">{me.name} · पाठक खाता</small>}
    {full && error && <p role="alert">{error}</p>}
    {notice && <p role="status" className="mg-notice">{notice}</p>}
    <div className="mg-rings">
      {Array.from(authors.values()).map(group=>{
        const first=group.find(s=>!seen[s.id]);
        const person=group[0];
        return <button key={person.owner} className="mg-ring" title={person.name} onClick={()=>open((first||person).id)}>
          <span className={"mg-outline"+(first?"":" mg-seen")}>
            <Avatar person={person}/><i>{group.length}</i></span><span>{person.name}</span>
        </button>;
      })}
    </div>
    {full && !visible.length && !error && <div className="mg-empty">
      {loading?"स्टेटस लोड हो रहे हैं…":filter==="सभी"?"अभी कोई स्टेटस नहीं है।":"इस विषय पर अभी कोई स्टेटस नहीं है।"}
    </div>}
    {full && <div className="mg-grid">
      {visible.map(s=><button key={s.id} onClick={()=>open(s.id)} className={"mg-card mg-"+s.theme}>
        {s.mime.startsWith("image/") && <img src={media(s.id)} loading="lazy" alt=""/>}
        <span className="mg-label"><Kind mime={s.mime}/>{s.topic}</span>
        <span className="mg-excerpt">{s.caption || (s.mime.startsWith("video/")?"वीडियो देखें":"फ़ोटो देखें")}</span>
        <span className="mg-by"><Avatar person={s}/><span><b>{s.name}</b><small>{elapsed(s.created,now)}</small></span></span>
        <span className="mg-count"><Heart size={14}/>{s.likes}<MessageCircle size={14}/>{s.comments}</span>
      </button>)}
    </div>}
    {story && <Viewer key={story.id} {...{story,now,me,session,patch,close,move}}
      hasPrev={pos>0} hasNext={pos<ordered.length-1}
      />}
  </section>;
}
