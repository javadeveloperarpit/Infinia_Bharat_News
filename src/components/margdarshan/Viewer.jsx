import { useEffect, useRef, useState } from "react";
import { ChevronLeft,ChevronRight, Copy, Eye, Flag, Heart, MessageCircle, Pause, Play,
  RotateCcw, Send, Share2, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { call, elapsed, media, message } from "./client";
import {siteConfig} from "@/config/site";
import {statusTitle} from "@/lib/bhakti";
import { Avatar, Dialog, QuoteCard } from "./Pieces";

function Comments({story,me,session,patch,report}){
  const [rows,setRows]=useState([]),[reply,setReply]=useState(null);
  const [body,setBody]=useState(""),[busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true),[err,setErr]=useState("");
  const input=useRef(null);
  const path="/stories/"+story.id+"/comments";
  async function refresh(){
    const data=await call(path);
    setRows(data.comments);patch(story.id,{comments:data.comments.length});
  }
  useEffect(()=>{
    let live=true;
    call(path).then(data=>{if(live)setRows(data.comments)})
      .catch(e=>{if(live)setErr(message(e))}).finally(()=>{if(live)setLoading(false)});
    return ()=>{live=false};
  },[path,story.comments]);
  async function change(id){
    if(busy || (!id && !body.trim()))return;
    if(id && !window.confirm("टिप्पणी और इसके जवाब हटाएँ?"))return;
    setBusy(true);setErr("");
    try{
      const s=await session();
      if(id)await call(path+"/"+id,"DELETE",null,s);
      else {
        await call(path,"POST",{body:body.trim(),parent:reply?.id},s);
        setBody("");
      }
      setReply(null);await refresh();
    }catch(e){setErr(message(e))}
    finally{setBusy(false)}
  }
  const line=c=><div className={"mg-comment"+(c.parent?" mg-indent":"")} key={c.id}>
    <b>{c.name}</b>{c.actor===story.owner && <small> · लेखक</small>}
    <p>{c.body}</p><div className="mg-row">
      {!c.parent && <button onClick={()=>{setReply(c);input.current?.focus()}}>जवाब दें</button>}
      {(me && (me.id===c.actor || me.id===story.owner || me.role==="admin")) &&
        <button disabled={busy} onClick={()=>change(c.id)}>हटाएँ</button>}
      {me?.id!==c.actor && <button onClick={()=>report(c.id)}>रिपोर्ट</button>}
    </div>
  </div>;
  return <>
    <div className="mg-thread">
      {loading?"लोड हो रहा है…":rows.length===0?"पहली टिप्पणी आप करें।":
        rows.filter(c=>!c.parent).map(c=><div key={c.id}>{line(c)}
          {rows.filter(r=>r.parent===c.id).map(line)}</div>)}
    </div>
    {reply && <button className="mg-row" onClick={()=>setReply(null)}>{reply.name} को जवाब <X size={14}/></button>}
    {err && <p role="alert">{err}</p>}
    <form className="mg-row mg-write" onSubmit={e=>{e.preventDefault();change()}}>
      <input ref={input} required disabled={busy} maxLength={400} value={body}
        placeholder={me?"टिप्पणी लिखें…":"टिप्पणी लिखें · Google लॉग इन"} aria-label="टिप्पणी"
        onChange={e=>setBody(e.target.value)}/>
      <button className="mg-primary" disabled={!body.trim()||busy} aria-label="भेजें"><Send size={17}/></button>
    </form>
  </>;
}

export default function Viewer({story,now,me,session,patch,close,move,hasPrev,hasNext,removed,initialComments=false,inline=false}){
  const [sheet,setSheet]=useState(initialComments?"टिप्पणियाँ":""),[paused,setPaused]=useState(inline && story.mime.startsWith("video/"));
  const [held,setHeld]=useState(false),[muted,setMuted]=useState(false);
  const [progress,setProgress]=useState(0),[fault,setFault]=useState(false);
  const [ready,setReady]=useState(!story.mime),[busy,setBusy]=useState(false);
  const [note,setNote]=useState("");
  const video=useRef(null),start=useRef(null),passed=useRef(0),next=useRef(null);
  const isVideo=story.mime.startsWith("video/");
  const stop=paused || held || Boolean(sheet) || busy || fault;
  const path="/stories/"+story.id;
  const page="/status/"+story.id;
  const link=siteConfig.url+page;
  const shareTitle=statusTitle(story);
  const src=inline?page+"/media":media(story.id);
  const own=Boolean(removed && me && (me.id===story.owner || me.role==="admin"));
  const duration=Math.max(8000,story.caption.length*90);
  useEffect(()=>{next.current=()=>move(1)},[move]);
  useEffect(()=>{
    function keys(e){
      if(sheet || busy || inline)return;
      if(e.key==="ArrowLeft" && hasPrev)move(-1);
      if(e.key==="ArrowRight")move(1);
      if(e.code==="Space" && e.target.tagName!=="BUTTON"){e.preventDefault();setPaused(v=>!v)}
    }
    function hidden(){if(document.hidden && (!inline || isVideo))setPaused(true)}
    document.addEventListener("keydown",keys);
    document.addEventListener("visibilitychange",hidden);
    return ()=>{document.removeEventListener("keydown",keys);document.removeEventListener("visibilitychange",hidden)};
  },[move,hasPrev,sheet,busy,inline]);
  useEffect(()=>{
    if(isVideo){
      const v=video.current;
      if(stop)v?.pause();
      else v?.play().catch(e=>{if(e.name!=="AbortError")setPaused(true)});
      return;
    }
    if(inline || stop || !ready)return;
    let last=performance.now();
    const timer=setInterval(()=>{
      const t=performance.now();passed.current+=t-last;last=t;
      setProgress(Math.min(1,passed.current/duration));
      if(passed.current>=duration){clearInterval(timer);next.current?.()}
    },80);
    return ()=>clearInterval(timer);
  },[stop,ready,isVideo,duration,inline]);
  useEffect(()=>{
    if(!note)return;
    const t=setTimeout(()=>setNote(""),3500);return ()=>clearTimeout(t);
  },[note]);
  async function like(){
    if(busy)return;
    setBusy(true);
    try {
      const s=await session();
      const data=await call(path+"/likes",story.liked?"DELETE":"PUT",null,s);
      patch(story.id,{likes:data.likes,liked:data.liked});
    }catch(e){setNote(message(e))}finally{setBusy(false)}
  }
  async function report(target=""){
    const reason=window.prompt("रिपोर्ट का कारण बताएं (180 अक्षर तक)");
    if(!reason?.trim())return;
    try{
      await call(path+"/reports","POST",{target,reason:reason.trim().slice(0,180)},await session());
      setNote("रिपोर्ट एडमिन को भेजी गई।");
    }catch(e){setNote(message(e))}
  }
  async function remove(){
    if(!window.confirm("यह स्टेटस, लाइक और सभी टिप्पणियाँ हटा दें?"))return;
    try{await call(path,"DELETE",null,await session());removed(story.id)}
    catch(e){setNote(message(e))}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(link);setNote("लिंक कॉपी हुआ।")}
    catch{window.prompt("लिंक कॉपी करें",link)}
  }
  function toggle(){
    if(paused && isVideo && !sheet && !fault && !busy){
      video.current?.play().catch(e=>{if(e.name!=="AbortError")setPaused(true)});
    }
    setPaused(v=>!v);
  }
  function release(e){
    const from=start.current; start.current=null;setHeld(false);
    if(!from)return;
    const dx=e.clientX-from.x,dy=e.clientY-from.y;
    if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)){
      if(dx<0 || hasPrev)move(dx<0?1:-1);
    } else if(Math.abs(dx)<12 && Math.abs(dy)<12 && performance.now()-from.time<300){
      if(!inline || isVideo)toggle();
    }
  }
  const stage=<div className="mg-stage">
      <div className="mg-progress"><i style={{width:progress*100+"%"}}/></div>
      <header className="mg-view-head">
        <Avatar person={story}/>
        <div><b>{story.topic}</b><small>{elapsed(story.created,now)}</small></div>
        {isVideo && <button className="mg-icon" aria-label={muted?"आवाज़ चालू करें":"म्यूट करें"}
          onClick={()=>setMuted(m=>!m)}>{muted?<VolumeX/>:<Volume2/>}</button>}
        {(!inline || isVideo) && <button className="mg-icon" aria-label={paused?"चलाएँ":"रोकें"} onClick={toggle}>
          {paused?<Play/>:<Pause/>}</button>}
        <button className="mg-icon" aria-label="बंद करें" onClick={close}><X/></button>
      </header>
      <div className="mg-screen">
        <div className="mg-touch" onPointerDown={e=>{
          if(fault || !e.isPrimary || e.button!==0)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current={x:e.clientX,y:e.clientY,time:performance.now()};setHeld(true);
        }} onPointerUp={release} onPointerCancel={()=>{start.current=null;setHeld(false)}}>
          {fault?<div className="mg-fault">मीडिया नहीं खुला।<button onClick={()=>{setFault(false);setPaused(false);setReady(false)}}><RotateCcw size={15}/> फिर चलाएँ</button></div>:
           isVideo?<video ref={video} src={src} poster={inline?page+"/cover":story.thumb} preload={inline?"metadata":"auto"} muted={muted} playsInline autoPlay={!stop}
             onLoadedData={()=>setReady(true)} onError={()=>setFault(true)}
             onTimeUpdate={e=>{const v=e.currentTarget;if(v.duration)setProgress(v.currentTime/v.duration)}}
             onEnded={()=>inline?setPaused(true):move(1)}/>:
           story.mime?<img src={src} draggable={false} alt={story.caption || story.topic+" की तस्वीर"}
             onLoad={()=>setReady(true)} onError={()=>setFault(true)}/>:
           <QuoteCard {...story}/>}
          {!ready && !paused && !fault && <span className="mg-load">लोड हो रहा है…</span>}
          {paused && (!inline||isVideo) && !fault && !sheet && <span className="mg-play"><Play fill="currentColor"/></span>}
        </div>
        {hasPrev && <button className="mg-skip mg-back" aria-label="पिछला" onClick={()=>move(-1)}><ChevronLeft/></button>}
        {hasNext && <button className="mg-skip mg-fwd" aria-label="अगला" onClick={()=>move(1)}><ChevronRight/></button>}
      </div>
      {story.mime && (story.caption || story.source) && <div className="mg-caption">
        {story.caption}{story.source && <small>— {story.source}</small>}</div>}
      <div className="mg-actions">
        <button aria-label="पसंद" aria-pressed={!!story.liked} disabled={busy} onClick={like}>
          <Heart fill={story.liked?"currentColor":"none"}/>{story.likes}</button>
        <button aria-label="टिप्पणियाँ" onClick={()=>setSheet("टिप्पणियाँ")}><MessageCircle/>{story.comments}</button>
        <button aria-label="शेयर" onClick={()=>setSheet("शेयर करें")}><Share2/></button>
        <span title="लॉग इन किए हुए दर्शक"><Eye size={17}/>{story.views}</span>
        {own?<button aria-label="हटाएँ" onClick={remove}><Trash2 size={18}/></button>:
          <button aria-label="रिपोर्ट करें" onClick={()=>report()}><Flag size={18}/></button>}
      </div>
      {sheet && <div className="mg-sheet">
        <header className="mg-heading"><b>{sheet}</b><button className="mg-icon" aria-label="वापस"
          onClick={()=>setSheet("")}><X size={19}/></button></header>
        {sheet==="टिप्पणियाँ"?<Comments {...{story,me,session,patch,report}}/>:
          <div className="mg-share">
            {typeof navigator.share==="function" && <button onClick={async()=>{
              try{await navigator.share({title:shareTitle,text:shareTitle,url:link})}
              catch(e){if(e.name!=="AbortError")await copy()}
            }}><Share2/> फोन से शेयर करें</button>}
            <a href={"https://wa.me/?text="+encodeURIComponent(shareTitle+"\n"+link)}
              target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <button onClick={copy}><Copy size={18}/> लिंक कॉपी करें</button>
            <small>लिंक स्टेटस की मूल अवधि तक ही खुलेगा।</small>
          </div>}
      </div>}
      {note && <div className="mg-toast" role="status">{note}</div>}
    </div>;
  return inline?<div className="ib-standalone">{stage}</div>:
    <Dialog title={story.topic+" का स्टेटस"} viewer onClose={()=>sheet?setSheet(""):close()}>{stage}</Dialog>;
}
