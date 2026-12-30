import { useEffect, useRef } from "react";
import { X, Quote, Play, Image as ImageIcon } from "lucide-react";

export function Avatar({person}) {
  return (
    <span className={"mg-avatar mg-" + person.theme}
      aria-hidden="true" style={{color:"#fff"}}>
      <Kind mime={person.mime}/>
      {person.thumb && (
        <img key={person.thumb} src={person.thumb} alt=""
          loading="lazy" decoding="async" referrerPolicy="no-referrer"
          onError={e=>{e.currentTarget.hidden=true}} />
      )}
    </span>
  );
}
export function Kind({mime}){
  const Icon=!mime?Quote:mime.startsWith("video")?Play:ImageIcon;
  return <Icon size={16} aria-hidden="true"/>;
}
export function Dialog({title,onClose,children,viewer=false}){
  const ref=useRef(null);
  useEffect(()=>{
    const node=ref.current;
    const old=document.body.style.overflow;
    document.body.style.overflow="hidden";
    node.showModal();
    return ()=>{node.close();document.body.style.overflow=old};
  },[]);
  return <dialog ref={ref} className={"mg-dialog"+(viewer?" mg-full":"")} aria-label={title}
    onCancel={e=>{e.preventDefault();onClose()}}
    onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
    <div className="mg-inside">
      {!viewer && <header className="mg-heading"><strong>{title}</strong>
        <button className="mg-icon" aria-label="बंद करें" onClick={onClose}><X/></button></header>}
      {children}
    </div>
  </dialog>;
}
export function QuoteCard({caption,source,theme}){
  return <div className={"mg-quote mg-"+theme} data-long={caption.length>145}>
    <Quote aria-hidden="true" size={30} fill="currentColor"/>
    <p>{caption}</p>
    {source && <small>— {source}</small>}
  </div>;
}
