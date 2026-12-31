"use client";
import {useEffect,useRef,useState} from "react";
import {Headphones,MonitorPlay,ExternalLink} from "lucide-react";
import {sourceOf,mediaNames,defaultCover,validListenSource,frameOptions,isFrame,validRatio} from "@/lib/bhakti";
import "./player.css";

function Native({entry,listen,cover,title,position,player,report,onRatio}){
  const asAudio=listen||entry.kind==="audio";
  const Tag=asAudio?"audio":"video";
  const [error,setError]=useState(false);
  const [hint,setHint]=useState("");
  const url=entry.url;
  const hls=entry.provider==="hls";
  function fail(){
    report?.(url,false);
    setError(true);
  }
  useEffect(()=>{
    if(!hls)return;
    const el=player.current;
    let engine,disposed=false;
    if(el.canPlayType("application/vnd.apple.mpegurl"))el.src=url;
    else import("hls.js").then(({default:Hls})=>{
      if(disposed)return;
      if(!Hls.isSupported()){fail();return}
      engine=new Hls({maxBufferLength:25});
      engine.on(Hls.Events.ERROR,(_,e)=>{if(e.fatal && !disposed){engine.stopLoad();fail()}});
      engine.loadSource(url);
      engine.attachMedia(el);
    }).catch(()=>{if(!disposed)fail()});
    return ()=>{disposed=true;engine?.destroy();el.removeAttribute("src");el.load()};
  },[hls,url]);
  function measure(el){
    if(!asAudio && el.videoWidth>0 && el.videoHeight>0){
      onRatio(el.videoWidth/el.videoHeight);
    }
  }
  function ready(e){
    const el=e.currentTarget;
    if(!asAudio && !el.videoWidth){fail();return}
    measure(el);
    setError(false);
    report?.(url,true);
    const prev=position.current;
    if(!prev || prev.url!==url)return;
    position.current=null;
    try{
      if(Number.isFinite(el.duration))el.currentTime=Math.min(prev.time,el.duration);
      el.volume=prev.volume;el.muted=prev.muted;el.playbackRate=prev.speed;
    }catch{}
    if(prev.play)el.play().catch(()=>setHint("आगे सुनने के लिए प्ले दबाएँ।"));
  }
  return <div className={"ibn-native"+(asAudio?" ibn-listening":"")}>
    {asAudio && <img className="ibn-poster" src={cover||defaultCover} alt=""
      onError={e=>{if(!e.currentTarget.dataset.fallback){e.currentTarget.dataset.fallback="1";e.currentTarget.src=defaultCover}}}/>}
    <Tag ref={player} controls preload="metadata" src={hls?undefined:url}
      onResize={asAudio?undefined:e=>measure(e.currentTarget)}
      {...(asAudio?{}:{playsInline:true,poster:cover})} aria-label={title}
      onLoadedMetadata={ready} onPlaying={()=>setHint("")} onError={fail}/>
    {hint && <p role="status">{hint}</p>}
    {error && <p role="alert">{listen?"इस ब्राउज़र में ऑडियो नहीं खुला। वीडियो पर लौटें या अलग MP3 जोड़ें।":"लिंक, फ़ाइल फ़ॉर्मैट या प्लेबैक की अनुमति जाँचें।"}</p>}
  </div>;
}
function Player({item,source,extra,report}){
  const [listen,setListen]=useState(false);
  const position=useRef(null), player=useRef(null);
  const switchable=source.kind==="video" && (!source.embed || !!extra);
  const entry=listen && extra?extra:source;
  const title=item.title||"भजन और सत्संग";
  const [nativeRatio,setNativeRatio]=useState(16/9);
  const video=!listen && entry.kind==="video";
  const chosen=isFrame(item.frameMode)?frameOptions[item.frameMode]:0;
  const auto=validRatio(item.autoRatio);
  // Instagram includes its own post header and controls. Keep the existing auto layout.
  const ratio=!video?0:!entry.embed?nativeRatio:
    chosen || auto || (entry.provider==="instagram"?0:entry.provider==="tiktok"?9/16:16/9);
  function choose(next){
    if(next===listen)return;
    const el=player.current;
    position.current=null;
    if(el){
      if(!extra && !source.embed)position.current={url:source.url,time:el.currentTime||0,
        play:!el.paused && !el.ended,volume:el.volume,muted:el.muted,speed:el.playbackRate};
      el.pause();
    }
    setListen(next);
  }
  return <div className="ibn-player-box">
    {switchable && <div className="ibn-modes" role="group" aria-label="देखें या सुनें">
      <button type="button" aria-pressed={!listen} onClick={()=>choose(false)}><MonitorPlay size={16}/>वीडियो देखें</button>
      <button type="button" aria-pressed={listen} onClick={()=>choose(true)}><Headphones size={16}/>सिर्फ़ सुनें</button>
    </div>}
    <div className={"ibn-screen ibn-"+entry.provider+(ratio?" ibn-sized":"")}
      style={ratio?{"--ibn-ratio":String(ratio)}:undefined}>
      {entry.embed?<iframe key={entry.embed} title={title+" • "+mediaNames[entry.provider]}
        src={entry.embed} referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
        style={entry.provider==="audiomack"?{height:252}:entry.provider==="apple"?{height:450}:undefined}
        onLoad={()=>{if(entry.kind==="audio")report?.(entry.url,true)}}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write; web-share"/>:
        <Native key={entry.url+String(listen)} {...{entry,listen,title,position,player,report}}
          onRatio={setNativeRatio} cover={item.cover}/>}
    </div>
    {entry.embed && <a className="ibn-out" target="_blank" rel="noopener noreferrer" href={entry.url}>
      {mediaNames[entry.provider]} पर खोलें <ExternalLink size={14}/></a>}
    {listen && extra && <small>अलग ऑडियो रिकॉर्डिंग</small>}
  </div>;
}
export function MediaPlayer({item,report}){
  const source=sourceOf(item.url,item.kind);
  const secondary=sourceOf(item.listenUrl,"audio");
  if(!source)return <p role="alert">मीडिया लिंक उपलब्ध नहीं है।</p>;
  if(source.kind==="link")return <div className="ibn-player-box">
    <img src={item.cover||defaultCover} alt="" style={{display:"block",width:"100%",aspectRatio:"1200 / 630",objectFit:"cover"}}/>
    <div style={{display:"grid",justifyItems:"center",padding:"18px 12px",gap:8,textAlign:"center"}}>
      <small style={{color:"#ffe8c0",overflowWrap:"anywhere",maxWidth:"100%"}}>{new URL(source.url).hostname}</small>
      <a href={source.url} target="_blank" rel="noopener noreferrer nofollow"
        style={{display:"inline-flex",alignItems:"center",gap:8,borderRadius:30,padding:"10px 18px",fontWeight:700,background:"#ffe0a8",color:"#361328"}}>
        मूल साइट पर खोलें <ExternalLink size={16}/>
      </a>
    </div>
  </div>;
  const extra=validListenSource(secondary)?secondary:null;
  return <Player key={source.url+"|"+source.kind+"|"+(extra?.url||"")} {...{source,extra,item,report}}/>;
}
