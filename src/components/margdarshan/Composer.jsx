import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { message, topics, themes } from "./client";
import { publish, staffSession } from "./staff";
import { Dialog, QuoteCard } from "./Pieces";

export default function Composer({close,done}){
  const [file,setFile]=useState(null),[url,setUrl]=useState("");
  const [caption,setCaption]=useState(""),[source,setSource]=useState("");
  const [topic,setTopic]=useState(topics[0]),[theme,setTheme]=useState(themes[0]);
  const [busy,setBusy]=useState(false),[progress,setProgress]=useState(0);
  const [error,setError]=useState(""),[valid,setValid]=useState(false);
  const abort=useRef(null);
  const pending=useRef(null);
  useEffect(()=>()=>abort.current?.abort(),[]);
  useEffect(()=>{
    if(!file) return;
    const local=URL.createObjectURL(file);
    setUrl(local);
    return ()=>URL.revokeObjectURL(local);
  },[file]);
  function choose(f){
    if(!f)return;
    const video=f.type.startsWith("video/");
    if(!["video/mp4","video/webm","image/jpeg","image/png","image/webp"].includes(f.type)){
      setError("MP4, WebM, JPG, PNG या WebP फ़ाइल चुनें।");return;
    }
    if(!f.size || f.size>(video?15:4)*1024*1024){
      setError("वीडियो 15 MB, फोटो 4 MB तक।");return;
    }
    setError("");setValid(false);setUrl("");setFile(f);
  }
  function bad(){setValid(false);setError("प्रीव्यू नहीं खुला। दूसरी फ़ाइल चुनें।")}
  function leave(){
    if(busy && !window.confirm("अपलोड रोकना है?"))return;
    abort.current?.abort();close();
  }
  async function submit(e){
    e.preventDefault();
    if(busy || (file?!valid:!caption.trim()))return;
    const controller=new AbortController();
    abort.current=controller;
    setBusy(true);setError("");setProgress(0);
    try{
      const session=await staffSession();
      const meta={caption:caption.trim(),source:source.trim(),topic,theme};
      const key=JSON.stringify(meta);
      if(!pending.current || pending.current.file!==file || pending.current.key!==key)
        pending.current={file,key,id:crypto.randomUUID().replaceAll("-","")};
      const story=await publish(file,{...meta,id:pending.current.id},
        session,setProgress,controller.signal);
      if(!controller.signal.aborted)done(story.id);
    }catch(err){if(file && err.restart)pending.current=null;setError(message(err));setBusy(false)}
  }
  const max=file?200:450;
  return <Dialog title="नया स्टेटस" onClose={leave}>
    <form onSubmit={submit} className="mg-form">
      <fieldset disabled={busy}>
        <div className="mg-preview">
          {file && url ? file.type.startsWith("video/") ?
            <video key={url} controls playsInline src={url} onLoadedData={()=>setValid(true)}
              onError={bad} preload="auto"/> :
            <img key={url} src={url} alt="अपलोड का प्रीव्यू" onLoad={()=>setValid(true)} onError={bad}/> :
            <QuoteCard caption={caption||"आज का विचार लिखें…"} source={source} theme={theme}/>}
        </div>
        <div className="mg-row">
          <label className="mg-pick"><ImagePlus size={18}/>{file?"फ़ाइल बदलें":"वीडियो या फोटो चुनें"}
            <input type="file" accept="video/mp4,video/webm,image/jpeg,image/webp,image/png"
              onChange={e=>{choose(e.target.files?.[0]);e.target.value=""}}/>
          </label>
          {file?<button type="button" className="mg-icon" aria-label="फ़ाइल हटाएँ"
            onClick={()=>{setFile(null);setError("");setValid(false)}}><Trash2 size={18}/></button>:
            <div className="mg-row">{themes.map((t,i)=><button type="button" className={"mg-dot mg-"+t}
              key={t} aria-pressed={theme===t} aria-label={["केसरिया","नीला","हरा","गुलाबी"][i]}
              onClick={()=>setTheme(t)}>{theme===t && <Check size={14}/>}</button>)}</div>}
        </div>
        <small>{file?file.name+" · "+(file.size/1048576).toFixed(1)+" MB":"MP4 / WebM · 15 MB तक   |   JPG / PNG / WebP · 4 MB तक"}</small>
        <label>विषय<select value={topic} onChange={e=>setTopic(e.target.value)}>
          {topics.map(t=><option key={t}>{t}</option>)}</select></label>
        <label>{file?"कैप्शन":"आपका विचार"} · {caption.length}/{max}
          <textarea rows={3} value={caption} maxLength={max} required={!file}
            onChange={e=>setCaption(e.target.value)} placeholder="आज क्या साझा करना चाहेंगे?"/></label>
        <label>स्रोत या श्रेय (वैकल्पिक)
          <input value={source} maxLength={100} placeholder="जैसे श्रीमद्भगवद्गीता, अध्याय 2, श्लोक 47"
            onChange={e=>setSource(e.target.value)}/></label>
        <small>सिर्फ अपनी या अनुमति वाली सामग्री डालें। प्रकाशित होते ही यह सभी पाठकों को 24 घंटे के लिए दिखेगी।</small>
        {error && <p role="alert">{error}</p>}
        {caption.length>max && <p role="alert">कैप्शन छोटा करें।</p>}
        <button type="submit" className="mg-primary" disabled={busy || (file?!valid:!caption.trim()) || caption.length>max}>
          {busy?<><LoaderCircle size={17} className="mg-spin"/>{progress===100?"सेव हो रहा है…":"अपलोड "+progress+"%"}</>:"स्टेटस प्रकाशित करें"}
        </button>
        {busy && <progress value={progress} max="100"/>}
      </fieldset>
    </form>
  </Dialog>;
}
