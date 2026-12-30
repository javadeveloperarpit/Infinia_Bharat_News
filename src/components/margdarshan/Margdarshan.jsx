"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { ArrowUpRight, Headphones, Flower2, Heart, LogOut, MessageCircle, RefreshCw } from "lucide-react";
import { commentsAuth } from "@/lib/firebase/firebase-comments";
import { call, elapsed, forget, login, message, readSeen, topics, writeSeen } from "./client";
import { Avatar, Kind } from "./Pieces";
import Viewer from "./Viewer";
import "./status.css";
import {sectionName,statusTitle} from "@/lib/bhakti";
import {Shelf} from "@/components/bhakti/Collection";
import "@/components/bhakti/bhakti.css";

export default function Margdarshan({full=false,detailId="",initialStories=[],serverNow=0,initialTracks}){
  const [stories,setStories]=useState(initialStories),[me,setMe]=useState(null);
  const [filter,setFilter]=useState("सभी"),[seen,setSeen]=useState({});
  const [now,setNow]=useState(serverNow),[loading,setLoading]=useState(!serverNow);
  const [current,setCurrent]=useState(detailId);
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
      if(full && !detailId && !linked.current){
        linked.current=true;
        id=new URLSearchParams(window.location.search).get("s");
      }
      if(id){
        if(result.stories.some(item=>item.id===id)) {setFilter("सभी");setCurrent(id)}
        else setNotice("यह स्टेटस समाप्त हो गया है या हटा दिया गया है।");
      }
    } catch(e){if(n===sequence.current)setError(message(e))}
    finally{if(n===sequence.current)setLoading(false)}
  },[full,detailId]);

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
  const categories = new Map();
  for (const s of visible) {
    if (!categories.has(s.topic)) categories.set(s.topic, []);
    categories.get(s.topic).unshift(s);
  }
  const ordered = Array.from(categories.values()).flat();
  const pos=ordered.findIndex(s=>s.id===current);
  const story=ordered[pos];
  const close=useCallback(()=>{
    if(detailId){window.location.assign("/status");return}
    setCurrent("");
    if(full && new URLSearchParams(window.location.search).has("s")){
      const url=new URL(window.location.href);
      url.searchParams.delete("s");
      history.replaceState(history.state,"",url.toString());
    }
  },[full,detailId]);
  useEffect(()=>{
    if(!current || !story)return;
    setSeen(writeSeen(current,story.expires,clock()));
    if(me?.id && me.id!==story.owner){
      login().then(s=>s && call("/stories/"+current+"/views","PUT",null,s))
        .then(data=>{if(data)patch(current,{views:data.views})}).catch(()=>{});
    }
  },[current,story?.expires,story?.owner,me?.id,clock,patch]);
  useEffect(()=>{
    if(!detailId && current && pos===-1){
      close();setNotice("यह स्टेटस अब उपलब्ध नहीं है।");
    }
  },[current,pos,close,detailId]);
  const open=id=>{
    setNow(clock());setNotice("");setCurrent(id);
  };
  function move(step){
    if(detailId){if(ordered[pos+step])window.location.assign("/status/"+ordered[pos+step].id);return}
    if(ordered[pos+step])open(ordered[pos+step].id);
    else if(step>0)close();
  }
  async function logout(){
    try{await signOut(commentsAuth);setFilter("सभी");close()}
    catch(e){setError(message(e))}
  }
  if(detailId){
    if(!story)return <section className="ib-bhakti ib-empty">
      <h1>यह स्टेटस अब उपलब्ध नहीं है।</h1><a href="/status">और विचार देखें</a>
    </section>;
    return <section className="mg-root ib-bhakti ib-single">
      <div className="ib-copy">
        <a className="ib-kicker" href="/status"><Flower2 size={17}/> {sectionName}</a>
        <h1>{statusTitle(story)}</h1>
        {story.source && <p>{story.source}</p>}
        <div className="ib-tools"><a href="/bhajans"><Headphones size={16}/> भजन सुनें</a>
          <a href="/status">सभी विचार</a></div>
      </div>
      <Viewer inline key={story.id} {...{story,now,me,session,patch,close,move}}
        hasPrev={pos>0} hasNext={pos<ordered.length-1}/>
    </section>;
  }
  const Heading=full?"h1":"h2";
  return <div className={full?"":"container-news"}>
    <section className="mg-root ib-bhakti" aria-label={sectionName}>
    <div className="ib-banner">
      <div className="ib-copy">
        <div className="ib-kicker"><Flower2 size={17}/> आस्था <i/></div>
        <Heading>{sectionName}</Heading>
        <div className="ib-tools">
          <a href="/bhajans"><Headphones size={17}/> भजन सुनें</a>
          {!full?<a href="/status">सभी विचार <ArrowUpRight size={15}/></a>:
            <button onClick={()=>refresh()} aria-label="रीफ़्रेश"><RefreshCw size={16}/></button>}
          {full && me && <button onClick={logout} aria-label="लॉग आउट"><LogOut size={16}/></button>}
        </div>
      </div>
    {full && error && <p role="alert">{error}</p>}
    {notice && <p role="status" className="mg-notice">{notice}</p>}
    <div className="mg-rings">
      {Array.from(categories.entries()).map(([topic,group])=>{
        const first = group.find(s=>!seen[s.id]);
        const latest = group[group.length-1];
        return (
          <button key={topic} className="mg-ring" title={topic}
            aria-label={topic + " · " + group.length + " स्टेटस"}
            onClick={()=>open((first || group[0]).id)}>
            <span className={"mg-outline" + (first ? "" : " mg-seen")}>
              <Avatar person={latest}/>
              {group.length > 1 && <i>{group.length}</i>}
            </span>
            <span>{topic}</span>
          </button>
        );
      })}
    </div>
    </div>
    {!full && <Shelf initial={initialTracks} skipFetch={!!initialTracks}/>}
    {full && <div className="mg-topics">
      {["सभी",...topics].map(t=>
        <button key={t} aria-pressed={filter===t} onClick={()=>setFilter(t)}>{t}</button>)}
    </div>}
    {full && !visible.length && !error && <div className="mg-empty">
      {loading?"स्टेटस लोड हो रहे हैं…":filter==="सभी"?"अभी कोई स्टेटस नहीं है।":"इस विषय पर अभी कोई स्टेटस नहीं है।"}
    </div>}
    {full && <div className="mg-grid">
      {visible.map(s=><a href={"/status/"+s.id} key={s.id} onClick={e=>{
        if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;
        e.preventDefault();open(s.id);
      }} className={"mg-card mg-"+s.theme}>
        {s.thumb && <img key={s.thumb} src={s.thumb} loading="lazy" alt=""
          decoding="async" onError={e=>{e.currentTarget.hidden=true}}/>}
        <span className="mg-label"><Kind mime={s.mime}/>{s.topic}</span>
        <span className="mg-excerpt">{s.caption || (s.mime.startsWith("video/")?"वीडियो देखें":"फ़ोटो देखें")}</span>
        <span className="mg-by"><small>{elapsed(s.created,now)}</small></span>
        <span className="mg-count"><Heart size={14}/>{s.likes}<MessageCircle size={14}/>{s.comments}</span>
      </a>)}
    </div>}
    {full && <Shelf initial={initialTracks} skipFetch={!!initialTracks}/>}
    {story && <Viewer key={story.id} {...{story,now,me,session,patch,close,move}}
      hasPrev={pos>0} hasNext={pos<ordered.length-1}
      />}
  </section></div>;
}
