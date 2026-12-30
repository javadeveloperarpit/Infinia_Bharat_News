"use client";
import {useEffect,useState} from "react";
import {Headphones, Play, ArrowUpRight, Music2, Library, Share2, CirclePlay, Flower2, Search} from "lucide-react";
import {genres} from "@/lib/bhakti";
import "./bhakti.css";

export function Cover({item,loading="lazy"}){
  return <img key={item.cover} src={item.cover||"/bhakti-cover.jpg"} alt="" loading={loading}
    decoding="async" referrerPolicy="no-referrer"
    onError={e=>{const img=e.currentTarget;if(!img.dataset.fallback){img.dataset.fallback="1";img.src="/bhakti-cover.jpg"}}}/>;
}

export function Tile({item}){
  const Icon=item.kind==="audio"?Headphones:Play;
  return <a className="ib-tile" href={"/bhajans/"+item.id}>
    <div className="ib-cover"><Cover item={item}/><span><Icon size={13}/>{item.category}</span>
      <i><Play size={15} fill="currentColor"/></i></div>
    <div className="ib-caption"><b>{item.title}</b>
      <small>{item.artist || (item.kind==="audio"?"ऑडियो":"वीडियो")}</small>
    </div>
  </a>;
}

export function Shelf({initial,skipFetch=false}){
  const [items,setItems]=useState(initial || []);
  useEffect(()=>{
    if(skipFetch)return;
    const controller=new AbortController();
    fetch("/api/bhajans",{signal:controller.signal}).then(r=>r.ok?r.json():null)
      .then(data=>{if(data?.items)setItems(data.items)}).catch(()=>{});
    return ()=>controller.abort();
  },[skipFetch]);
  if(!items.length)return null;
  return <div className="ib-shelf">
    <div className="ib-row"><h2><Music2 size={19}/> भजन और सत्संग</h2>
      <a href="/bhajans">पूरा संग्रह <ArrowUpRight size={15}/></a></div>
    <div className="ib-strip">{items.map(item=><Tile key={item.id} item={item}/>)}</div>
  </div>;
}

export function LibraryGrid({items,next,after}){
  const [query,setQuery]=useState(""),[category,setCategory]=useState("");
  const results=items.filter(m=>(!category || m.category===category) &&
    (m.title+" "+m.artist+" "+m.category).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="ib-filters">
      <label><Search size={17}/><input type="search" placeholder="इस पृष्ठ में खोजें" aria-label="इस पृष्ठ में खोजें"
        value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div>{["",...genres.filter(g=>items.some(t=>t.category===g))].map(g=>
        <button key={g} aria-pressed={category===g} onClick={()=>setCategory(g)}>{g||"सभी"}</button>)}</div>
    </div>
    <div className="ib-grid">{results.map(item=><Tile key={item.id} item={item}/>)}</div>
    {!results.length && <p className="ib-empty">{items.length?"यहाँ कोई मेल नहीं मिला।":"संग्रह में अभी कोई रिकॉर्डिंग नहीं है।"}</p>}
    <div className="ib-row">{after?<a href="/bhajans">शुरू में जाएँ</a>:<span/>}
      {next && <a href={"/bhajans?after="+next}>अगला पृष्ठ →</a>}</div>
  </>;
}

export function TrackPlayer({item,next}){
  const [note,setNote]=useState(""),[failed,setFailed]=useState(false);
  const url="/bhajans/"+item.id;
  const showLink=()=>new URL(url,window.location.origin).href;
  async function share(){
    try{
      if(navigator.share)await navigator.share({title:item.title,text:item.title,url:showLink()});
      else {await navigator.clipboard.writeText(showLink());setNote("लिंक कॉपी हो गया।")}
    }catch(e){if(e.name!=="AbortError")window.prompt("लिंक कॉपी करें",showLink())}
  }
  return <article className={"ib-player ib-"+item.kind}>
    <div className="ib-media">
      {item.kind==="video" ?
        <video controls playsInline preload="metadata" poster={item.cover} src={item.url}
          onError={()=>setFailed(true)} aria-label={item.title}/> :
        <><Cover item={item} loading="eager"/>
          <audio controls preload="metadata" src={item.url} onError={()=>setFailed(true)}
            aria-label={item.title}/></>}
    </div>
    <div className="ib-detail">
      <div className="ib-kicker"><Flower2 size={17}/>{item.category}</div>
      <h1>{item.title}</h1>
      {item.artist && <p className="ib-credit">{item.artist}</p>}
      {item.description && <p>{item.description}</p>}
      {failed && <p role="alert">रिकॉर्डिंग नहीं खुली। <a href={item.url} target="_blank" rel="noopener noreferrer">मूल फ़ाइल खोलें</a></p>}
      <div className="ib-tools">
        <button onClick={share}><Share2 size={16}/> शेयर करें</button>
        <a href="/bhajans"><Library size={16}/> संग्रह</a>
      </div>
      {note && <small role="status">{note}</small>}
      {next && <a className="ib-next" href={"/bhajans/"+next.id}><CirclePlay size={23}/>
        <span><small>आगे सुनें</small><b>{next.title}</b></span></a>}
    </div>
  </article>;
}
