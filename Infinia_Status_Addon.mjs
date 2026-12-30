import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomBytes } from "node:crypto";

function install(files) {
  const args=process.argv.slice(2);
  const write=args.length===1 && args[0]==="--write";
  if (args.length && !write) throw new Error("Use no arguments to preview or --write to create new files.");
  if(Number(process.versions.node.split(".")[0])<24) throw new Error("Please use Node.js 24 for the bundled local server.");
  const root=process.cwd();
  for(const expected of ["package.json","src/app/(website)/page.tsx","src/lib/firebase/firebase.ts",
    "src/lib/firebase/firebase-comments.ts","src/lib/firebase/firebase-comments-admin.ts",
    "src/services/comments/comments-auth.service.ts"]){
    if(!existsSync(expected))throw new Error("Run in the Infinia Bharat News project root. Missing "+expected);
  }
  const newFiles=[];
  let conflicts=false;
  for (const [name,contents] of Object.entries(files)){
    let dir=root;
    for (const part of name.split("/")){
      dir=join(dir,part);
      if(existsSync(dir) && lstatSync(dir).isSymbolicLink())throw new Error("Cannot write through a symlink: "+name);
    }
    if(existsSync(name)){
      const same=readFileSync(name,"utf8").replaceAll("\r\n","\n")===contents;
      if(!same)conflicts=true;
      console.log(same?"Already installed":"CONFLICT",name);
    }else{
      console.log("New",name);newFiles.push([name,contents]);
    }
  }
  const localEnv=".env.development.local";
  const safeIgnore=existsSync(".gitignore") && /^\/?\.env\*\s*$/m.test(readFileSync(".gitignore","utf8"));
  const makeEnv=safeIgnore && !existsSync(localEnv);
  if(makeEnv) console.log("New",localEnv,"(random local key only)");
  else console.log("Keep your existing config. Check STATUS_SECRET and NEXT_PUBLIC_STATUS_API in",localEnv);
  if(conflicts)throw new Error("Conflicting files detected. Nothing changed. Use the manual guide to merge.");
  if(!write){
    console.log("Preview only. To add new files, run node Infinia_Status_Addon.mjs --write");
    return;
  }
  for(const [name,contents] of newFiles){
    mkdirSync(dirname(resolve(root,name)),{recursive:true});
    writeFileSync(name,contents,{flag:"wx"});
  }
  if(makeEnv)writeFileSync(localEnv,
    "STATUS_SECRET="+randomBytes(32).toString("hex")+"\nNEXT_PUBLIC_STATUS_API=http://127.0.0.1:8787\n",
    {flag:"wx",mode:0o600});
  console.log("New source files:",newFiles.length,". All existing files left untouched.");
  console.log("Terminal 1: node --env-file=.env.development.local status-worker/local.mjs");
  console.log("Terminal 2: npm run dev");
  console.log("Open http://localhost:3000/status . See the guide for optional home and menu edits.");
}

const files=Object.create(null);

// src/app/(website)/status/page.jsx
files["src/app/(website)/status/page.jsx"]=`import Margdarshan from "@/components/margdarshan/Margdarshan";

export const metadata = {
  title: "मार्गदर्शन | 24 घंटे के स्टेटस",
  description: "लेखकों के विचार, श्लोक, प्रेरक तस्वीरें और वीडियो।",
  robots: { index: false, follow: false },
  alternates: { canonical: "/status" },
};

export default function StatusPage() {
  return <main className="container-news"><Margdarshan full /></main>;
}
`;

// src/app/api/status-session/route.js
files["src/app/api/status-session/route.js"]=`// Only this server endpoint receives Firebase ID tokens. No media passes through Next.
import { createHmac } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

// Resolve the main app by name. The reader project may have initialized first.
function mainProject() {
  return getApps().find(app=>app.name==="[DEFAULT]") || initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\\\n/g,"\\n"),
    })
  });
}

export const runtime = "nodejs";
const respond = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request) {
  const secret = process.env.STATUS_SECRET;
  if (!secret || secret.length < 32) return respond({ error: "STATUS_SECRET missing" }, 503);
  const token = request.headers.get("Authorization")?.match(/^Bearer (\\S+)$/)?.[1];
  if (!token) return respond({ error: "Login required" }, 401);
  const staff = request.headers.get("X-Login") === "staff";
  let user, name, photo = "", role = "reader";
  try {
    if (staff) {
      const main=mainProject();
      const adminAuth=getAuth(main), adminDb=getFirestore(main);
      user = await adminAuth.verifyIdToken(token, true);
      const profile = (await adminDb.collection("users").doc(user.uid).get()).data();
      if (!profile || profile.status !== "active" ||
          !["author","editor","admin","superadmin"].includes(profile.role)) {
        return respond({ error: "Active author account required" }, 403);
      }
      role = ["admin","superadmin"].includes(profile.role) ? "admin" : "author";
      name = profile.name || user.name || "लेखक";
      photo = String(profile.photo || profile.photoURL || "");
      if (!/^https:\\/\\//i.test(photo) || photo.length > 640) photo = "";
    } else {
      mainProject();
      const { commentsAdminAuth } = await import("@/lib/firebase/firebase-comments-admin");
      user = await commentsAdminAuth.verifyIdToken(token, true);
      if (user.firebase.sign_in_provider !== "google.com" || !user.email_verified) {
        return respond({ error: "Google login required" }, 403);
      }
      name = user.name || "पाठक";
    }
  } catch {
    return respond({ error: "Login verify नहीं हुआ। दोबारा लॉग इन करें।" }, 401);
  }
  const sign = value => createHmac("sha256", secret).update(value).digest("base64url");
  const profile = {
    id: sign("actor:"+ (staff ? "staff:" : "reader:") + user.uid),
    name: String(name).trim().slice(0, 70), role, photo
  };
  const payload = Buffer.from(JSON.stringify({
    ...profile, aud: "infinia-status-v1", exp: Date.now()+180000
  })).toString("base64url");
  return respond({ profile, token: payload+"."+sign("status:"+payload) });
}
`;

// src/components/margdarshan/Composer.jsx
files["src/components/margdarshan/Composer.jsx"]=`import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { login, message, publish, topics, themes } from "./client";
import { Dialog, QuoteCard } from "./Pieces";

export default function Composer({close,done}){
  const [file,setFile]=useState(null),[url,setUrl]=useState("");
  const [caption,setCaption]=useState(""),[source,setSource]=useState("");
  const [topic,setTopic]=useState(topics[0]),[theme,setTheme]=useState(themes[0]);
  const [busy,setBusy]=useState(false),[progress,setProgress]=useState(0);
  const [error,setError]=useState(""),[valid,setValid]=useState(false);
  const abort=useRef(null);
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
    if(!f.size || f.size>(video?25:5)*1024*1024){
      setError("वीडियो 25 MB, फोटो 5 MB तक।");return;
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
      const session=await login(false,true);
      if(!session || session.profile.role==="reader") throw new Error("लेखक के रूप में लॉग इन करें।");
      const story=await publish(file,{caption:caption.trim(),source:source.trim(),topic,theme},
        session,setProgress,controller.signal);
      if(!controller.signal.aborted)done(story.id);
    }catch(err){setError(message(err));setBusy(false)}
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
        <small>{file?file.name+" · "+(file.size/1048576).toFixed(1)+" MB":"MP4 / WebM · 25 MB तक   |   JPG / PNG / WebP · 5 MB तक"}</small>
        <label>विषय<select value={topic} onChange={e=>setTopic(e.target.value)}>
          {topics.map(t=><option key={t}>{t}</option>)}</select></label>
        <label>{file?"कैप्शन":"आपका विचार"} · {caption.length}/{max}
          <textarea rows={3} value={caption} maxLength={max} required={!file}
            onChange={e=>setCaption(e.target.value)} placeholder="आज क्या साझा करना चाहेंगे?"/></label>
        <label>स्रोत या श्रेय (वैकल्पिक)
          <input value={source} maxLength={100} placeholder="जैसे श्रीमद्भगवद्गीता, अध्याय 2, श्लोक 47"
            onChange={e=>setSource(e.target.value)}/></label>
        <small>सिर्फ अपनी या अनुमति वाली सामग्री डालें। यह सार्वजनिक रहेगी और 24 घंटे बाद हट जाएगी।</small>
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
`;

// src/components/margdarshan/Margdarshan.jsx
files["src/components/margdarshan/Margdarshan.jsx"]=`"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { ArrowUpRight, Clock3, Flag, Heart, LogOut, MessageCircle, Plus, RefreshCw } from "lucide-react";
import { auth } from "@/lib/firebase/firebase";
import { commentsAuth } from "@/lib/firebase/firebase-comments";
import { api, call, elapsed, forget, login, media, message, readSeen, topics, writeSeen } from "./client";
import { Avatar, Dialog, Kind } from "./Pieces";
import Composer from "./Composer";
import Viewer from "./Viewer";
import "./status.css";

function StaffLogin({close}){
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);
  return <Dialog title="लेखक लॉग इन" onClose={close}>
    <form className="mg-form" onSubmit={async e=>{
      e.preventDefault();
      const fields=new FormData(e.currentTarget);
      setBusy(true);
      try {
        await signInWithEmailAndPassword(auth,String(fields.get("email")).trim(),String(fields.get("password")));
        close();
      } catch {setError("ईमेल और पासवर्ड जाँचें।")}
      finally {setBusy(false)}
    }}>
      <label>ईमेल<input type="email" name="email" required autoComplete="username"/></label>
      <label>पासवर्ड<input type="password" name="password" required autoComplete="current-password"/></label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="mg-primary">लॉग इन करें</button>
    </form>
  </Dialog>;
}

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

export default function Margdarshan({full=false}){
  const [stories,setStories]=useState([]),[me,setMe]=useState(null);
  const [filter,setFilter]=useState("सभी"),[seen,setSeen]=useState({});
  const [now,setNow]=useState(0),[loading,setLoading]=useState(true);
  const [modal,setModal]=useState(""),[current,setCurrent]=useState("");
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
  const refresh=useCallback(async(focus)=>{
    const n=++sequence.current;
    let s=null, authIssue="";
    try{
      try{s=await login()}catch(e){authIssue=message(e)}
      if(n!==sequence.current)return;
      setMe(s?.profile||null);
      const result=await call("/stories","GET",null,s);
      if(n!==sequence.current)return;
      offset.current=result.serverTime-Date.now();
      setNow(result.serverTime);setStories(result.stories);setError(authIssue);
      setSeen(readSeen());
      let id=focus;
      if(full && !linked.current){
        linked.current=true;
        id=id || new URLSearchParams(window.location.search).get("s");
      }
      if(id){
        if(result.stories.some(item=>item.id===id)) {setFilter("सभी");setCurrent(id)}
        else setNotice("यह स्टेटस समाप्त हो गया है या हटा दिया गया है।");
      }
    } catch(e){if(n===sequence.current)setError(message(e))}
    finally{if(n===sequence.current)setLoading(false)}
  },[full]);

  useEffect(()=>{
    if(!api)return;
    let a=false,b=false;
    function changed(){if(a && b){forget();void refresh()}}
    const offA=onAuthStateChanged(auth,()=>{a=true;changed()});
    const offB=onAuthStateChanged(commentsAuth,()=>{b=true;changed()});
    function visible(){
      setNow(clock());
      if(!document.hidden)void refresh();
    }
    document.addEventListener("visibilitychange",visible);
    window.addEventListener("pageshow",visible);
    return ()=>{
      sequence.current++;offA();offB();
      document.removeEventListener("visibilitychange",visible);
      window.removeEventListener("pageshow",visible);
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
  const visible=live.filter(s=>filter==="सभी" || s.topic===filter || (filter==="मेरे" && s.owner===me?.id));
  const authors=new Map();
  for(const s of visible){
    if(!authors.has(s.owner))authors.set(s.owner,[]);
    authors.get(s.owner).unshift(s);
  }
  const ordered=Array.from(authors.values()).flat();
  const pos=ordered.findIndex(s=>s.id===current);
  const story=ordered[pos];
  const canPost=me && me.role!=="reader";
  const close=useCallback(()=>{
    setCurrent("");setModal("");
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
  const open=id=>{setNotice("");setModal("");setCurrent(id)};
  function move(step){
    if(ordered[pos+step])open(ordered[pos+step].id);
    else if(step>0)close();
  }
  async function logout(){
    try{await signOut(auth.currentUser?auth:commentsAuth);setFilter("सभी");close()}
    catch(e){setError(message(e))}
  }
  if(!api)return full?<p className="mg-setup">मार्गदर्शन की सेवा अभी कॉन्फ़िगर नहीं है।</p>:null;
  if(!full && !canPost && !live.length)return null;
  return <section className={"mg-root"+(full?" mg-page":" container-news")} aria-label="मार्गदर्शन">
    <div className="mg-top">
      <div className="mg-title">
        <div className="mg-mark" aria-hidden="true">म</div>
        <div>{full?<h1>मार्गदर्शन</h1>:<h2>मार्गदर्शन</h2>}
          <small><Clock3 size={12}/> लेखकों के स्टेटस · 24 घंटे</small>
        </div>
      </div>
      {full?<div className="mg-tools">
        {canPost && <button className="mg-primary" onClick={()=>setModal("new")}><Plus size={17}/>नया स्टेटस</button>}
        {me?.role==="admin" && <button className="mg-icon" title="रिपोर्ट" aria-label="रिपोर्ट" onClick={()=>setModal("reports")}><Flag size={17}/></button>}
        <button className="mg-icon" title="रीफ़्रेश" aria-label="रीफ़्रेश" onClick={()=>refresh()}><RefreshCw size={17}/></button>
        {!canPost && <button className="mg-link" onClick={()=>setModal("login")}>लेखक लॉग इन</button>}
        {(me || auth.currentUser || commentsAuth.currentUser) &&
          <button className="mg-icon" onClick={logout} title="लॉग आउट" aria-label="लॉग आउट"><LogOut size={17}/></button>}
      </div>:<a href="/status" className="mg-link">सभी देखें <ArrowUpRight size={15}/></a>}
    </div>
    {full && <div className="mg-topics">
      {["सभी",...(canPost?["मेरे"]:[]),...topics].map(t=>
        <button key={t} aria-pressed={filter===t} onClick={()=>setFilter(t)}>{t}</button>)}
    </div>}
    {full && me && <small className="mg-user">{me.name} · {canPost?"लेखक खाता":"पाठक खाता"}</small>}
    {full && error && <p role="alert">{error}</p>}
    {notice && <p role="status" className="mg-notice">{notice}</p>}
    <div className="mg-rings">
      {canPost && <button className="mg-ring" onClick={()=>setModal("new")}>
        <span className="mg-create"><Plus/></span><span>मेरा स्टेटस</span></button>}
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
    {modal==="login" && <StaffLogin close={close}/>}
    {modal==="new" && canPost && <Composer close={close} done={id=>{close();void refresh(id)}}/>}
    {modal==="reports" && me?.role==="admin" && <Reports {...{session,close,refresh}}
      open={id=>{setFilter("सभी");open(id)}}/>}
    {story && <Viewer key={story.id} {...{story,now,me,session,patch,close,move}}
      hasPrev={pos>0} hasNext={pos<ordered.length-1}
      removed={id=>{close();setStories(all=>all.filter(s=>s.id!==id));setNotice("स्टेटस हटा दिया गया।")}}/>}
  </section>;
}
`;

// src/components/margdarshan/Pieces.jsx
files["src/components/margdarshan/Pieces.jsx"]=`import { useEffect, useRef } from "react";
import { X, Quote, Play, Image as ImageIcon } from "lucide-react";

export function Avatar({person}){
  return <span className="mg-avatar">
    {Array.from(person.name)[0]}
    {person.photo && <img alt="" src={person.photo} referrerPolicy="no-referrer"
      onError={e=>{e.currentTarget.hidden=true}}/>}
  </span>;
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
`;

// src/components/margdarshan/Viewer.jsx
files["src/components/margdarshan/Viewer.jsx"]=`import { useEffect, useRef, useState } from "react";
import { ChevronLeft,ChevronRight, Copy, Eye, Flag, Heart, MessageCircle, Pause, Play,
  RotateCcw, Send, Share2, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { call, elapsed, media, message } from "./client";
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
  },[path]);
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

export default function Viewer({story,now,me,session,patch,close,move,hasPrev,hasNext,removed}){
  const [sheet,setSheet]=useState(""),[paused,setPaused]=useState(false);
  const [held,setHeld]=useState(false),[muted,setMuted]=useState(true);
  const [progress,setProgress]=useState(0),[fault,setFault]=useState(false);
  const [ready,setReady]=useState(!story.mime),[busy,setBusy]=useState(false);
  const [note,setNote]=useState("");
  const video=useRef(null),start=useRef(null),passed=useRef(0),next=useRef(null);
  const isVideo=story.mime.startsWith("video/");
  const stop=paused || held || Boolean(sheet) || fault;
  const path="/stories/"+story.id;
  const link=window.location.origin+"/status?s="+story.id;
  const own=me && (me.id===story.owner || me.role==="admin");
  const duration=Math.max(8000,story.caption.length*90);
  useEffect(()=>{next.current=()=>move(1)},[move]);
  useEffect(()=>{
    function keys(e){
      if(sheet)return;
      if(e.key==="ArrowLeft" && hasPrev)move(-1);
      if(e.key==="ArrowRight")move(1);
      if(e.code==="Space" && e.target.tagName!=="BUTTON"){e.preventDefault();setPaused(v=>!v)}
    }
    function hidden(){if(document.hidden)setPaused(true)}
    document.addEventListener("keydown",keys);
    document.addEventListener("visibilitychange",hidden);
    return ()=>{document.removeEventListener("keydown",keys);document.removeEventListener("visibilitychange",hidden)};
  },[move,hasPrev,sheet]);
  useEffect(()=>{
    if(isVideo){
      const v=video.current;
      if(stop)v?.pause();
      else v?.play().catch(e=>{if(e.name!=="AbortError")setPaused(true)});
      return;
    }
    if(stop || !ready)return;
    let last=performance.now();
    const timer=setInterval(()=>{
      const t=performance.now();passed.current+=t-last;last=t;
      setProgress(Math.min(1,passed.current/duration));
      if(passed.current>=duration){clearInterval(timer);next.current?.()}
    },80);
    return ()=>clearInterval(timer);
  },[stop,ready,isVideo,duration]);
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
  function release(e){
    const from=start.current; start.current=null;setHeld(false);
    if(!from)return;
    const dx=e.clientX-from.x,dy=e.clientY-from.y;
    if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)){
      if(dx<0 || hasPrev)move(dx<0?1:-1);
    } else if(Math.abs(dx)<12 && Math.abs(dy)<12 && performance.now()-from.time<300){
      setPaused(v=>!v);
    }
  }
  return <Dialog title={story.name+" का स्टेटस"} viewer onClose={()=>sheet?setSheet(""):close()}>
    <div className="mg-stage">
      <div className="mg-progress"><i style={{width:progress*100+"%"}}/></div>
      <header className="mg-view-head">
        <Avatar person={story}/>
        <div><b>{story.name}</b><small>{story.topic} · {elapsed(story.created,now)}</small></div>
        {isVideo && <button className="mg-icon" aria-label={muted?"आवाज़ चालू करें":"म्यूट करें"}
          onClick={()=>setMuted(m=>!m)}>{muted?<VolumeX/>:<Volume2/>}</button>}
        <button className="mg-icon" aria-label={paused?"चलाएँ":"रोकें"} onClick={()=>setPaused(p=>!p)}>
          {paused?<Play/>:<Pause/>}</button>
        <button className="mg-icon" aria-label="बंद करें" onClick={close}><X/></button>
      </header>
      <div className="mg-screen">
        <div className="mg-touch" onPointerDown={e=>{
          if(fault || !e.isPrimary || e.button!==0)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current={x:e.clientX,y:e.clientY,time:performance.now()};setHeld(true);
        }} onPointerUp={release} onPointerCancel={()=>{start.current=null;setHeld(false)}}>
          {fault?<div className="mg-fault">मीडिया नहीं खुला।<button onClick={()=>{setFault(false);setPaused(false);setReady(false)}}><RotateCcw size={15}/> फिर चलाएँ</button></div>:
           isVideo?<video ref={video} src={media(story.id)} muted={muted} playsInline autoPlay={!stop}
             onLoadedData={()=>setReady(true)} onError={()=>setFault(true)}
             onTimeUpdate={e=>{const v=e.currentTarget;if(v.duration)setProgress(v.currentTime/v.duration)}}
             onEnded={()=>move(1)}/>:
           story.mime?<img src={media(story.id)} draggable={false} alt={story.caption||"लेखक की तस्वीर"}
             onLoad={()=>setReady(true)} onError={()=>setFault(true)}/>:
           <QuoteCard {...story}/>}
          {!ready && !fault && <span className="mg-load">लोड हो रहा है…</span>}
          {paused && !fault && !sheet && <span className="mg-play"><Play fill="currentColor"/></span>}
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
              try{await navigator.share({title:"मार्गदर्शन • "+story.name,url:link})}
              catch(e){if(e.name!=="AbortError")await copy()}
            }}><Share2/> फोन से शेयर करें</button>}
            <a href={"https://wa.me/?text="+encodeURIComponent("मार्गदर्शन • "+story.name+" "+link)}
              target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <button onClick={copy}><Copy size={18}/> लिंक कॉपी करें</button>
            <small>लिंक स्टेटस की मूल अवधि तक ही खुलेगा।</small>
          </div>}
      </div>}
      {note && <div className="mg-toast" role="status">{note}</div>}
    </div>
  </Dialog>;
}
`;

// src/components/margdarshan/client.js
files["src/components/margdarshan/client.js"]=`import { auth } from "@/lib/firebase/firebase";
import { commentsAuth } from "@/lib/firebase/firebase-comments";
import { signInToComments } from "@/services/comments/comments-auth.service";

export const api = (process.env.NEXT_PUBLIC_STATUS_API || "").replace(/\\/+$/, "");
export const topics = ["विचार","गीता","प्रेरणा","भक्ति","जीवन","अन्य"];
export const themes = ["sun","night","leaf","rose"];
export const media = id => api + "/media/" + id;
let cached;
export function forget(){ cached=undefined }

async function result(r){
  const json=await r.json().catch(()=>({}));
  if(!r.ok) throw Object.assign(new Error(json.error || "सेवा से कनेक्ट नहीं हुआ।"),{status:r.status});
  return json;
}
export async function login(prompt=false,force=false){
  if(!auth.currentUser && !commentsAuth.currentUser && prompt) await signInToComments();
  const account=auth.currentUser || commentsAuth.currentUser;
  if(!account) return null;
  if(!force && cached?.account===account && cached.until>Date.now()) return cached;
  const staff=account===auth.currentUser;
  const token=await account.getIdToken();
  const data=await result(await fetch("/api/status-session",{
    method:"POST",cache:"no-store",
    headers:{Authorization:"Bearer "+token, "X-Login":staff?"staff":"reader"}
  }));
  if(account!==(auth.currentUser || commentsAuth.currentUser)) throw new Error("खाता बदल गया।");
  cached={...data,account,until:Date.now()+120000};
  return cached;
}
export async function call(path,method="GET",body,session=null){
  if(!api) throw new Error("NEXT_PUBLIC_STATUS_API सेट करें।");
  if(method!=="GET" && !session) throw new Error("पहले लॉग इन करें।");
  const headers={};
  if(session) headers.Authorization="Bearer "+session.token;
  if(body) headers["Content-Type"]="application/json";
  return result(await fetch(api+path,{method,headers,cache:"no-store",
    body:body?JSON.stringify(body):undefined}));
}
export function publish(file,meta,session,progress,signal){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    xhr.open("POST",api+"/stories");
    xhr.timeout=300000;
    xhr.setRequestHeader("Authorization","Bearer "+session.token);
    xhr.setRequestHeader("X-Story",encodeURIComponent(JSON.stringify(meta)));
    if(file) xhr.setRequestHeader("Content-Type",file.type);
    xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(e.loaded/e.total*100))};
    xhr.onload=()=>{
      let value;
      try {value=JSON.parse(xhr.responseText)} catch {value={}}
      if(xhr.status===201 && value.id) resolve(value);
      else reject(new Error(value.error || "फ़ाइल अपलोड नहीं हुई।"));
    };
    xhr.onerror=xhr.ontimeout=()=>reject(new Error("नेटवर्क जाँचें। दोबारा भेजने से पहले अपने स्टेटस देखें।"));
    xhr.onabort=()=>reject(new Error("अपलोड रोका गया।"));
    signal.addEventListener("abort",()=>xhr.abort(),{once:true});
    if(signal.aborted) return reject(new Error("अपलोड रोका गया।"));
    xhr.send(file || null);
  });
}
export const message=e=>e?.code?.startsWith("auth/")?
  "लॉग इन पूरा नहीं हुआ। खाता और पॉप-अप अनुमति जाँचें।":e.message||"फिर कोशिश करें।";
export const elapsed=(time,now)=>{
  const m=Math.max(0,Math.floor((now-time)/60000));
  return m<1?"अभी":m<60?m+" मिनट पहले":Math.floor(m/60)+" घंटे पहले";
};
export function readSeen(){
  try {return JSON.parse(localStorage.getItem("ibn.seen.1")||"{}")||{}} catch {return {}}
}
export function writeSeen(id,expires,now){
  const seen=Object.fromEntries(Object.entries(readSeen()).filter(([,end])=>end>now));
  seen[id]=expires;
  try {localStorage.setItem("ibn.seen.1",JSON.stringify(seen))} catch {}
  return seen;
}
`;

// src/components/margdarshan/status.css
files["src/components/margdarshan/status.css"]=`/* Status styles are scoped to mg-* elements. */
.mg-root{--wine:#730708;--ink:#281d20;--gold:#ecca6d;--line:#eadfe0;--faint:#f9f5f3;position:relative;color:var(--ink);font:15px/1.55 "Noto Sans Devanagari",Arial,sans-serif;padding-block:18px;border-bottom:1px solid var(--line)}
.mg-root button,.mg-root a,.mg-pick{cursor:pointer;transition:background-color .15s,transform .18s}
.mg-root button:disabled{cursor:wait;opacity:.55}
.mg-root :is(button,a,input,textarea,select):focus-visible,.mg-pick:focus-within{outline:3px solid #ca8a04;outline-offset:3px}
.mg-root [role=alert]{color:#ae1531;font-size:14px}
.mg-root :is(p,h1,h2){margin:0}
.mg-root small{font-size:12px}
.mg-page{min-height:55vh;padding:26px 0 64px;border:none}
.mg-top,.mg-title,.mg-row,.mg-tools,.mg-heading,.mg-actions,.mg-by,.mg-label,.mg-count,.mg-view-head,.mg-actions>*{display:flex;align-items:center;gap:10px}
.mg-top,.mg-heading,.mg-actions{justify-content:space-between}
.mg-top,.mg-tools{flex-wrap:wrap;gap:10px}
.mg-title :is(h1,h2){font-size:23px;font-weight:850;line-height:1.35;color:var(--wine)}
.mg-title h1{font-size:30px}
.mg-mark{display:grid;place-items:center;color:var(--gold);background:var(--wine);width:43px;height:43px;font-size:27px;border-radius:50% 50% 50% 12%;font-weight:900;box-shadow:inset 0 0 0 3px var(--wine),inset 0 0 0 4px #ecc96d80}
.mg-title small,.mg-link,.mg-primary,.mg-pick,.mg-icon,.mg-share>*{display:inline-flex;align-items:center;justify-content:center;gap:6px}
.mg-title small,.mg-user{color:#75686b}
.mg-primary,.mg-link,.mg-pick{font-size:14px;font-weight:700;border-radius:40px}
.mg-primary{padding:10px 18px;color:#fff;background:var(--wine);min-height:42px}
.mg-link,.mg-pick{color:var(--wine);padding:9px 12px;background:#f9ece9}
.mg-pick{position:relative;overflow:hidden}
.mg-pick input[type=file]{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer}
.mg-icon,.mg-skip,.mg-play,.mg-create,.mg-dot,.mg-actions button,.mg-fault button{display:inline-grid;place-items:center;align-content:center;justify-content:center;flex-shrink:0;border-radius:50%;width:38px;height:38px}
.mg-icon{background:var(--faint)}
.mg-icon svg{width:19px}
.mg-root button:not(:disabled):hover,.mg-link:hover,.mg-pick:hover{filter:brightness(.94)}
.mg-rings,.mg-topics{display:flex;align-items:start;overflow-x:auto;overscroll-behavior-inline:contain;gap:12px;padding:14px 4px 2px;scroll-snap-type:x proximity}
.mg-rings:empty{display:none}
.mg-topics{padding-block:18px 10px;gap:8px}
.mg-topics button{white-space:nowrap;flex-shrink:0;padding:6px 17px;border-radius:30px;background:white;border:1px solid var(--line);font-size:14px}
.mg-topics button[aria-pressed=true]{background:var(--ink);color:white;border-color:var(--ink)}
.mg-ring{display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;width:82px;gap:7px;flex-shrink:0;scroll-snap-align:start;font-weight:650;font-size:13px}
.mg-ring>span:last-child,.mg-by b,.mg-view-head b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;display:block}
.mg-outline,.mg-create{position:relative;border-radius:50%;width:70px;height:70px;padding:3px}
.mg-outline{background:conic-gradient(from 95deg,#8c0728,#c32035,#ffc761,#8c0728)}
.mg-outline.mg-seen{background:#d5cfd1}
.mg-outline i{position:absolute;right:-1px;bottom:0;display:grid;place-items:center;font:700 11px Arial,sans-serif;min-width:21px;height:21px;background:#3b1517;border:2px solid white;color:white;border-radius:30px}
.mg-create{border:2px dashed #c08576;color:var(--wine);background:#fff4ef}
.mg-avatar{width:36px;height:36px;border-radius:50%;flex-shrink:0;background:#f5e4c5;color:#7b322a;display:grid;place-items:center;position:relative;overflow:hidden;font-weight:800}
.mg-avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.mg-avatar img[hidden]{display:none}
.mg-outline .mg-avatar{height:100%;width:100%;border:3px solid #fff;font-size:23px}
.mg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:16px;margin-top:22px}
.mg-card{position:relative;isolation:isolate;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;text-align:left;overflow:hidden;aspect-ratio:4/5;width:100%;color:white;border-radius:18px;box-shadow:0 6px 22px #42121e13;padding:17px;gap:14px}
.mg-card:hover{transform:translateY(-3px)}
.mg-card>img,.mg-card:after{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1}
.mg-card:after{content:"";background:linear-gradient(180deg,#19091625,transparent 18%,#16091655 42%,#100910e0)}
.mg-label{margin-bottom:auto;background:#1e101659;border:1px solid #ffffff45;padding:4px 10px;font-size:12px;border-radius:24px;gap:5px}
.mg-excerpt{font-weight:700;font-size:clamp(15px,1.35vw,20px);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;overflow-wrap:anywhere;text-shadow:0 1px 7px #1f121b88}
.mg-by,.mg-view-head>div{min-width:0;max-width:100%;font-size:14px}
.mg-by>span:last-child{min-width:0}
.mg-by small,.mg-view-head small,.mg-caption small{display:block;color:#efddce}
.mg-count{gap:6px;font-size:12px}
.mg-count svg:nth-child(2){margin-left:8px}
.mg-empty,.mg-setup,.mg-notice{padding:32px 16px;text-align:center;background:#fff;border:1px dashed #d8c5c1;border-radius:14px;color:#705659;margin-top:16px}
.mg-notice{padding:8px 16px}
.mg-dialog{position:fixed;inset:0;margin:auto;padding:0;border:none;background:#fff;color:var(--ink);max-width:min(94vw,475px);width:100%;max-height:94dvh;overscroll-behavior:contain;border-radius:22px;box-shadow:0 25px 80px #0005}
.mg-dialog::backdrop{background:#130d16c9;backdrop-filter:blur(8px)}
.mg-dialog.mg-full{background:#100d11;color:white;max-width:min(100vw,485px);overflow:hidden}
.mg-heading{padding:12px 18px;background:white;color:var(--ink);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:2;font-size:18px}
.mg-form,.mg-form fieldset{display:grid;gap:13px;min-width:0}
.mg-form{padding:18px;overflow-wrap:anywhere}
.mg-form label:not(.mg-pick){display:grid;gap:5px;color:#55434a;font-weight:650;font-size:13px}
.mg-form small,.mg-share small,.mg-comment small{color:#786771}
.mg-form .mg-row{flex-wrap:wrap;gap:7px}
.mg-form :is(input:not([type=file]),textarea,select),.mg-write input{padding:10px 12px;background:#fff;border:1px solid #d9d1d1;color:#20191e;width:100%;min-width:0;border-radius:10px;font-size:16px;font-weight:400}
.mg-form progress{width:100%;accent-color:var(--wine)}
.mg-preview{min-height:160px;border-radius:16px;overflow:hidden;background:#130e11}
.mg-preview :is(img,video){max-height:34dvh;min-height:160px;object-fit:contain;width:100%;display:block}
.mg-preview .mg-quote{min-height:170px;max-height:34dvh;font-size:19px;padding:20px}
.mg-dot{height:25px;width:25px;color:white;box-shadow:0 0 0 2px white}
.mg-dot[aria-pressed=true]{outline:1px solid var(--ink);outline-offset:2px}
.mg-sun{background:radial-gradient(ellipse at 86% -6%,#ffc15c 0%,transparent 48%),linear-gradient(155deg,#ce5526,#75131b 68%,#3f0d27)}
.mg-night{background:radial-gradient(ellipse at 18% 0,#4b7095,transparent 55%),linear-gradient(155deg,#1b3558,#17102e)}
.mg-leaf{background:radial-gradient(ellipse at 86% 5%,#b5bb66,transparent 48%),linear-gradient(160deg,#2e785a,#0c322e)}
.mg-rose{background:radial-gradient(ellipse at 86% -6%,#ffa3a3,transparent 52%),linear-gradient(145deg,#ae3c66,#3c1348)}
.mg-stage{position:relative;isolation:isolate;display:flex;flex-direction:column;height:min(94dvh,880px);padding:10px 0 5px;background:#100d11}
.mg-progress{background:#ffffff40;height:3px;margin:0 12px;border-radius:2px;overflow:hidden;flex-shrink:0}
.mg-progress i{height:100%;background:#fff;display:block;transition:width .1s linear}
.mg-view-head{padding:12px 14px;gap:8px;flex-shrink:0}
.mg-view-head>div{margin-right:auto}
.mg-view-head .mg-icon{background:#ffffff12;width:34px;height:34px}
.mg-screen{position:relative;flex:1;min-height:0;background:black}
.mg-touch,.mg-touch>video,.mg-touch>img,.mg-quote{width:100%;height:100%;object-fit:contain}
.mg-touch{touch-action:pan-y;user-select:none;-webkit-user-select:none;overflow:hidden;cursor:pointer}
.mg-quote{color:#fff9f2;padding:38px 44px;display:flex;flex-direction:column;align-items:center;gap:20px;text-align:center;overflow:auto;overflow-wrap:anywhere;font-size:clamp(22px,5.6vw,31px);line-height:1.6;font-weight:650;white-space:pre-wrap}
.mg-quote>*{flex-shrink:0;max-width:100%}
.mg-quote svg{margin-top:auto;color:#ffe7a8}
.mg-quote>*:last-child{margin-bottom:auto}
.mg-quote[data-long=true]{font-size:18px}
.mg-quote small{font-size:15px;color:#ffebcb}
.mg-skip,.mg-play,.mg-load{position:absolute;top:50%;transform:translateY(-50%);background:#15111866;color:white}
.mg-skip{height:44px;width:32px;border-radius:14px}
.mg-back{left:5px}.mg-fwd{right:5px}
.mg-play,.mg-load{left:50%;transform:translate(-50%,-50%);pointer-events:none}
.mg-play{width:60px;height:60px;background:#17131cc4}
.mg-load{font-size:13px;padding:7px 14px;border-radius:24px}
.mg-caption{padding:12px 16px 3px;white-space:pre-wrap;max-height:18dvh;overflow:auto;overflow-wrap:anywhere}
.mg-actions{padding:8px 15px;gap:7px}
.mg-actions button,.mg-actions span{display:inline-flex;gap:6px;min-width:36px;width:auto;font-size:14px}
.mg-actions span{color:#d1cacf;margin-left:auto}
.mg-actions button{padding-inline:6px;min-height:42px}
.mg-actions button[aria-pressed=true]{color:#ff637f}
.mg-sheet,.mg-toast{position:absolute;left:0;right:0;bottom:0;background:white;color:var(--ink);z-index:3;padding:0 15px max(14px,env(safe-area-inset-bottom));border-radius:20px 20px 0 0;box-shadow:0 -14px 70px #0005}
.mg-sheet{max-height:78%;display:flex;flex-direction:column;gap:10px;overflow:auto}
.mg-sheet .mg-heading{padding:9px 0}
.mg-thread{overflow-y:auto;overscroll-behavior:contain;min-height:92px;max-height:48dvh;font-size:14px}
.mg-comment{padding:11px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.mg-comment p{margin:4px 0;white-space:pre-wrap}
.mg-comment .mg-row{font-size:12px;color:var(--wine);font-weight:650}
.mg-indent{margin-left:16px;border-left:2px solid var(--line);padding-left:12px}
.mg-write{flex-shrink:0}
.mg-share{display:grid;gap:10px}
.mg-share :is(a,button){background:var(--faint);padding:12px;color:var(--wine);border-radius:12px;font-weight:700}
.mg-toast{bottom:15%;border-radius:16px;padding:10px 18px;margin:auto;max-width:85%;text-align:center;pointer-events:none;z-index:5}
.mg-fault{display:grid;height:100%;align-content:center;justify-items:center;gap:8px}
.mg-fault button{display:flex;gap:5px;width:auto}
.mg-spin{animation:mg-rotate 1s linear infinite}
@keyframes mg-rotate{to{transform:rotate(1turn)}}
@media(max-width:600px){
 .mg-page{padding-top:15px}.mg-title h1{font-size:25px}
 .mg-grid{grid-template-columns:1fr 1fr;gap:10px}
 .mg-card{aspect-ratio:3/4;padding:12px;gap:8px;border-radius:14px}
 .mg-card .mg-avatar{height:27px;width:27px}
 .mg-by{font-size:12px;gap:6px}.mg-by small{font-size:10px}
 .mg-label{font-size:11px;padding:3px 7px}.mg-excerpt{-webkit-line-clamp:2}
 .mg-dialog.mg-full{border-radius:0;width:100vw;max-height:100dvh;height:100dvh}
 .mg-stage{height:100dvh;padding-top:max(10px,env(safe-area-inset-top));padding-bottom:env(safe-area-inset-bottom)}
 .mg-tools{gap:5px}.mg-primary,.mg-pick{padding-inline:12px}
 .mg-ring{width:72px}.mg-rings{gap:8px}.mg-outline,.mg-create{width:62px;height:62px}
}
@media(max-width:355px){.mg-grid{grid-template-columns:1fr}.mg-card{aspect-ratio:1.2}.mg-view-head{gap:4px}}
@media(prefers-reduced-motion:reduce){.mg-root *{transition:none!important;animation:none!important}}
`;

// status-worker/.gitignore
files["status-worker/.gitignore"]=`.dev.vars*
.wrangler/
.env*
node_modules/
.local-status/
`;

// status-worker/local.mjs
files["status-worker/local.mjs"]=`// Development only. Node 24. Run from the Next project root.
// node --env-file=.env.local status-worker/local.mjs
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { fileURLToPath,pathToFileURL } from "node:url";
import { join } from "node:path";
import { readFileSync, mkdirSync, createReadStream, createWriteStream } from "node:fs";
import { open, rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import worker from "./worker.mjs";

const root=fileURLToPath(new URL(".",import.meta.url));
export function localEnv(folder,secret){
  mkdirSync(join(folder,"stories"),{recursive:true});
  const db=new DatabaseSync(join(folder,"status.sqlite"));
  db.exec("PRAGMA foreign_keys=ON;");
  db.exec(readFileSync(join(root,"schema.sql"),"utf8"));
  const path=key=>{
    if(!/^stories\\/[0-9a-f-]{36}$/.test(key))throw new Error("Unexpected media key");
    return join(folder,key);
  };
  return {
    STATUS_SECRET:secret,
    ALLOWED_ORIGINS:"http://localhost:3000,http://127.0.0.1:3000",
    close:()=>db.close(),
    DB:{
      prepare(sql){
        const s=db.prepare(sql);
        return {bind(...args){return {
          async first(){return s.get(...args)||null},
          async all(){return {results:s.all(...args)}},
          async run(){return {meta:s.run(...args)}}
        }}};
      }
    },
    MEDIA:{
      async put(key,body){
        await pipeline(Readable.fromWeb(body),createWriteStream(path(key),{flags:"wx"}));
        return stat(path(key));
      },
      async get(key,options){
        const f=path(key),r=options?.range;
        try{await stat(f)}catch{return null}
        return {
          async arrayBuffer(){
            const fh=await open(f,"r");
            try{
              const buffer=new Uint8Array(r.length);
              const {bytesRead}=await fh.read(buffer,0,r.length,r.offset);
              return buffer.slice(0,bytesRead).buffer;
            }finally{await fh.close()}
          },
          get body(){
            return Readable.toWeb(createReadStream(f,r?{start:r.offset,end:r.offset+r.length-1}:{}));
          }
        };
      },
      async delete(keys){
        for(const k of [keys].flat())await rm(path(k),{force:true});
      }
    }
  };
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.env.STATUS_SECRET || process.env.STATUS_SECRET.length<32)throw new Error("Set STATUS_SECRET in .env.local");
  const env=localEnv(join(root,".local-status"),process.env.STATUS_SECRET);
  const clean=()=>worker.scheduled({},env).catch(e=>console.error("Cleanup",e.message));
  await clean();
  setInterval(clean,60000);
  createServer(async(req,res)=>{
    try{
      const init={method:req.method,headers:req.headers};
      if(!["GET","HEAD"].includes(req.method) && Number(req.headers["content-length"])>0){
        init.duplex="half";init.body=Readable.toWeb(req);
      }
      const request=new Request("http://127.0.0.1:8787"+req.url,init);
      const response=await worker.fetch(request,env);
      res.writeHead(response.status,Object.fromEntries(response.headers.entries()));
      if(response.body)await pipeline(Readable.fromWeb(response.body),res);
      else res.end();
    }catch{if(!res.headersSent)res.writeHead(500);res.end()}
  }).listen(8787,"127.0.0.1",()=>console.log("Local status API  http://127.0.0.1:8787/stories"));
}
`;

// status-worker/schema.sql
files["status-worker/schema.sql"]=`-- Dedicated status database. Times are UTC Unix milliseconds.
CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, photo TEXT NOT NULL,
  topic TEXT NOT NULL, caption TEXT NOT NULL, source TEXT NOT NULL, theme TEXT NOT NULL,
  mime TEXT NOT NULL, bytes INTEGER NOT NULL, ready INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL, expires INTEGER NOT NULL, likes INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS by_expiry ON stories(expires);
CREATE INDEX IF NOT EXISTS by_owner ON stories(owner);
CREATE TABLE IF NOT EXISTS reactions (
  story TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  actor TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('likes','views')),
  PRIMARY KEY(story,actor,kind)
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY, story TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  actor TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL,
  parent TEXT REFERENCES comments(id) ON DELETE CASCADE, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS by_story ON comments(story,created);
CREATE INDEX IF NOT EXISTS by_parent ON comments(parent);
CREATE INDEX IF NOT EXISTS by_actor ON comments(actor,created);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, story TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  actor TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL,
  UNIQUE(story,actor,target)
);
CREATE INDEX IF NOT EXISTS reports_time ON reports(created);
CREATE TRIGGER IF NOT EXISTS reaction_add AFTER INSERT ON reactions BEGIN
  UPDATE stories SET likes=likes+(NEW.kind='likes'), views=views+(NEW.kind='views') WHERE id=NEW.story;
END;
CREATE TRIGGER IF NOT EXISTS reaction_drop AFTER DELETE ON reactions BEGIN
  UPDATE stories SET likes=likes-(OLD.kind='likes'), views=views-(OLD.kind='views') WHERE id=OLD.story;
END;
CREATE TRIGGER IF NOT EXISTS comment_add AFTER INSERT ON comments BEGIN
  UPDATE stories SET comments=comments+1 WHERE id=NEW.story;
END;
CREATE TRIGGER IF NOT EXISTS comment_drop AFTER DELETE ON comments BEGIN
  UPDATE stories SET comments=comments-1 WHERE id=OLD.story;
  DELETE FROM reports WHERE story=OLD.story AND target=OLD.id;
END;
`;

// status-worker/test.mjs
files["status-worker/test.mjs"]=`// Isolated tests use temporary SQLite + actual files. No service credentials.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,rmSync,readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHmac, randomBytes } from "node:crypto";
import { localEnv } from "./local.mjs";
import worker from "./worker.mjs";

const SECRET=randomBytes(32).toString("hex");
function sign(role,id=role,exp=Date.now()+180000){
  const body=Buffer.from(JSON.stringify({id,name:"परीक्षण",photo:"",role,exp,aud:"infinia-status-v1"})).toString("base64url");
  return body+"."+createHmac("sha256",SECRET).update("status:"+body).digest("base64url");
}
const author=sign("author"),reader=sign("reader"),admin=sign("admin"),other=sign("author","someone");
const file=Buffer.concat([Buffer.from("000000186674797069736f6d","hex"),Buffer.alloc(74,42)]);
const sample={topic:"विचार",theme:"sun",caption:"अभ्यास जारी रखें।",source:""};
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),"ibn-status-"));
  const env=localEnv(dir,SECRET);
  t.after(()=>{env.close();rmSync(dir,{recursive:true,force:true})});
  async function req(path,method="GET",token,body,headers={}){
    const h=new Headers({Origin:"http://localhost:3000",...headers});
    if(token)h.set("Authorization","Bearer "+token);
    if(body && !Buffer.isBuffer(body)){
      h.set("Content-Type","application/json");body=JSON.stringify(body);
    }
    if(body)h.set("Content-Length",String(Buffer.byteLength(body)));
    return worker.fetch(new Request("https://local.test"+path,{method,headers:h,body}),env);
  }
  async function post(token=author,data=sample,bytes,type="video/mp4"){
    const h={"X-Story":encodeURIComponent(JSON.stringify(data))};
    if(bytes)h["Content-Type"]=type;
    return req("/stories","POST",token,bytes,h);
  }
  const count=async name=>(await env.DB.prepare("SELECT COUNT(*) AS n FROM "+name).bind().first()).n;
  const files=()=>readdirSync(join(dir,"stories"));
  return {env,req,post,files,count};
}
test("authorization, expiry of credentials, CORS and author-only publishing",async t=>{
  const {req,post}=setup(t);
  assert.equal((await post(null)).status,401);
  assert.equal((await post(reader)).status,403);
  assert.equal((await post(author+"x")).status,401);
  assert.equal((await post(sign("author","a",Date.now()-1))).status,401);
  assert.equal((await req("/stories","GET",null,null,{Origin:"https://wrong.test"})).status,403);
  const preflight=await req("/stories","OPTIONS");
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"),"http://localhost:3000");
  assert.equal((await post(admin)).status,201);
  assert.equal((await post(author)).status,201);
});
test("invalid file types, forged MIME, empty text and caps",async t=>{
  const {req,post,files,count}=setup(t);
  assert.equal((await post(author,sample,file,"text/html")).status,415);
  assert.equal((await post(author,sample,Buffer.alloc(32))).status,415);
  assert.equal((await post(author,{...sample,caption:" "})).status,400);
  assert.equal((await req("/stories","POST",author,null,{"X-Story":encodeURIComponent(JSON.stringify(sample)),
    "Content-Type":"video/mp4","Content-Length":"35000000"})).status,413);
  assert.equal(await count("stories"),0);assert.equal(files().length,0);
  for(let i=0;i<12;i++)assert.equal((await post()).status,201);
  assert.equal((await post()).status,429);
  assert.equal((await post(other)).status,201);
});
test("video streaming, ranges, seeking, invalid ranges and HEAD",async t=>{
  const {req,post}=setup(t);
  const r=await post(author,sample,file);
  assert.equal(r.status,201);
  const {id,created,expires}=await r.json();
  assert.equal(expires-created,86400000);
  const path="/media/"+id;
  const read=await req(path);
  assert.match(read.headers.get("Cache-Control"),/no-store/);
  assert.deepEqual(Buffer.from(await read.arrayBuffer()),file);
  for(const [range,start,end] of [["bytes=4-9",4,10],["bytes=-4",file.length-4,file.length],["bytes=8-",8,file.length]]){
    const part=await req(path,"GET",null,null,{Range:range});
    assert.equal(part.status,206);
    assert.equal(part.headers.get("Content-Range"),"bytes "+start+"-"+(end-1)+"/"+file.length);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()),file.subarray(start,end));
  }
  assert.equal((await req(path,"HEAD")).headers.get("Content-Length"),String(file.length));
  assert.equal((await req(path,"GET",null,null,{Range:"bytes=7777-"})).status,416);
});
test("deduplicate views/likes, unlike, replies, owner and moderator controls",async t=>{
  const {req,post,count}=setup(t);
  const {id}=await (await post()).json();
  const path="/stories/"+id;
  for(const action of ["views","likes"]){
    assert.equal((await req(path+"/"+action,"PUT")).status,401);
    for(let i=0;i<2;i++){
      const data=await (await req(path+"/"+action,"PUT",reader)).json();assert.equal(data[action],1);
    }
  }
  assert.equal((await (await req("/stories","GET",reader)).json()).stories[0].liked,1);
  assert.equal((await (await req(path+"/likes","DELETE",reader)).json()).likes,0);
  assert.equal((await req(path+"/comments","POST",reader,{body:"अच्छा लगा"})).status,201);
  const parent=(await (await req(path+"/comments")).json()).comments[0].id;
  assert.equal((await req(path+"/comments","POST",author,{body:"धन्यवाद",parent})).status,201);
  const another=(await (await post()).json()).id;
  assert.equal((await req("/stories/"+another+"/comments","POST",reader,{body:"Wrong",parent})).status,400);
  assert.equal((await req(path+"/reports","POST",reader,{target:parent,reason:"Spam"})).status,200);
  assert.equal((await req("/reports","GET",author)).status,403);
  assert.equal((await (await req("/reports","GET",admin)).json()).reports.length,1);
  assert.equal((await req(path+"/comments/"+parent,"DELETE",other)).status,403);
  assert.equal((await req(path+"/comments/"+parent,"DELETE",author)).status,200);
  assert.equal(await count("comments"),0);assert.equal(await count("reports"),0);
  assert.equal((await req(path,"DELETE",other)).status,403);
  assert.equal((await req(path,"DELETE",admin)).status,200);
  assert.equal((await req(path,"DELETE",author)).status,410);
});
test("exact 24h cutoff before cleanup, failed storage deletion retry and cascading cleanup",async t=>{
  const {req,post,env,count,files}=setup(t);
  const {id,expires}=await (await post(author,sample,file)).json();
  const path="/stories/"+id;
  await req(path+"/comments","POST",reader,{body:"Ok"});
  await req(path+"/likes","PUT",reader);
  await req(path+"/reports","POST",reader,{reason:"Test"});
  const original=Date.now;
  try {
    Date.now=()=>expires-1;
    assert.equal((await req("/media/"+id,"HEAD")).status,200);
    Date.now=()=>expires;
    assert.equal((await req("/media/"+id,"HEAD")).status,410);
    assert.equal((await req("/media/"+id,"GET",null,null,{Range:"bytes=0-1"})).status,410);
    assert.equal((await req(path+"/comments")).status,410);
    assert.equal((await (await req("/stories")).json()).stories.length,0);
    assert.equal(files().length,1);
    const remove=env.MEDIA.delete;
    env.MEDIA.delete=async()=>{throw new Error("Simulated outage")};
    await assert.rejects(worker.scheduled({},env),/outage/);
    assert.equal(await count("stories"),1);
    env.MEDIA.delete=remove;
    await worker.scheduled({},env);
    for(const n of ["stories","comments","reactions","reports"])assert.equal(await count(n),0);
    assert.equal(files().length,0);
  }finally{Date.now=original}
});
test("image post, early owner deletion and isolation of other assets",async t=>{
  const {req,post,files}=setup(t);
  const png=Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),Buffer.alloc(26)]);
  const {id}=await (await post(author,sample,png,"image/png")).json();
  const otherId=(await (await post(other,sample,file)).json()).id;
  assert.equal((await req("/media/"+id,"HEAD")).headers.get("Content-Type"),"image/png");
  assert.equal((await req("/stories/"+id,"DELETE",author)).status,200);
  assert.deepEqual(files(),[otherId]);
});
`;

// status-worker/worker.mjs
files["status-worker/worker.mjs"]=`// All media is private in R2. The only public file path is expiry-checked below.
const DAY = 86_400_000;
const TOPICS = ["विचार","गीता","प्रेरणा","भक्ति","जीवन","अन्य"];
const THEMES = ["sun","night","leaf","rose"];
const VIDEO = ["video/mp4","video/webm"];
const IMAGE = ["image/jpeg","image/png","image/webp"];
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const key = id => "stories/" + id;
const query = (env,sql,...params) => env.DB.prepare(sql).bind(...params);
const json = (data,status=200) => Response.json(data,{status});
class Problem extends Error {
  constructor(status,message){super(message);this.status=status}
}
function check(ok,status=400,message="अनुरोध सही नहीं है।"){
  if(!ok) throw new Problem(status,message);
}
function clean(value,max){
  check(typeof value==="string" && value.length<=max);
  return value.trim();
}
const utf8 = new TextEncoder();
function unbase64(value) {
  const b64=value.replace(/-/g,"+").replace(/_/g,"/");
  return Uint8Array.from(atob(b64), c=>c.charCodeAt(0));
}
async function identify(request,env){
  const auth=request.headers.get("Authorization");
  if(!auth) return null;
  check(env.STATUS_SECRET?.length>=32,503,"Server configuration incomplete");
  try {
    const [,body,signature]=auth.match(/^Bearer ([\\w-]{1,4096})\\.([\\w-]{43})$/);
    const k=await crypto.subtle.importKey("raw",utf8.encode(env.STATUS_SECRET),
      {name:"HMAC",hash:"SHA-256"},false,["verify"]);
    if(await crypto.subtle.verify("HMAC",k,unbase64(signature),utf8.encode("status:"+body))){
      const user=JSON.parse(new TextDecoder().decode(unbase64(body)));
      if(user.aud==="infinia-status-v1" && user.exp>Date.now() &&
        typeof user.id==="string" && ["reader","author","admin"].includes(user.role)) return user;
    }
  } catch { /* invalid session */ }
  throw new Problem(401,"दोबारा लॉग इन करें।");
}
function metadata(request){
  const raw=request.headers.get("X-Story") || "";
  check(raw.length<=8500);
  try { return JSON.parse(decodeURIComponent(raw)) || {} }
  catch { throw new Problem(400,"Invalid caption") }
}
async function readBody(request) {
  const size=Number(request.headers.get("Content-Length"));
  check(size>0 && size<=4096,413,"Message too large");
  try {return (await request.json()) || {}}
  catch {throw new Problem(400,"Invalid JSON")}
}
function correctHeader(buf,type){
  const ascii=(at,n)=>String.fromCharCode(...buf.subarray(at,at+n));
  if(buf.length<12) return false;
  switch(type){
    case "image/png":return ascii(0,8)==="\\x89PNG\\r\\n\\x1a\\n";
    case "image/jpeg":return buf[0]===255 && buf[1]===216 && buf[2]===255;
    case "image/webp":return ascii(0,4)==="RIFF" && ascii(8,4)==="WEBP";
    case "video/webm":return ascii(0,4)==="\\x1a\\x45\\xdf\\xa3";
    case "video/mp4":return ascii(4,4)==="ftyp" && !/^(avif|mif1|heic|heix)/.test(ascii(8,4));
    default:return false;
  }
}

// Retain the DB row until object deletion succeeds. A failed operation is
// retried by the next scheduled invocation. Cleanup never touches news assets.
async function purge(env,rows,now) {
  if(!rows.length) return;
  const files=rows.filter(row=>row.mime).map(row=>key(row.id));
  if(files.length) await env.MEDIA.delete(files);
  const marks=rows.map(()=>"?").join(",");
  await query(env,\`DELETE FROM stories WHERE expires<=? AND id IN (\${marks})\`,
    now,...rows.map(row=>row.id)).run();
}
async function cleanup(env){
  const now=Date.now();
  const {results}=await query(env,
    "SELECT id,mime FROM stories WHERE expires<=? ORDER BY expires LIMIT 40",now).all();
  await purge(env,results,now);
}

async function publish(request,env,user){
  check(["author","admin"].includes(user.role),403,"केवल लेखक स्टेटस डाल सकते हैं।");
  const input=metadata(request);
  const caption=clean(input.caption,450),source=clean(input.source,100);
  check(TOPICS.includes(input.topic) && THEMES.includes(input.theme));
  const bytes=Number(request.headers.get("Content-Length")||0);
  const mime=(request.headers.get("Content-Type")||"").split(";")[0].toLowerCase();
  if(mime){
    check(IMAGE.includes(mime)||VIDEO.includes(mime),415,"MP4, WebM, JPG, PNG या WebP चुनें।");
    check(request.body && Number.isInteger(bytes) && bytes>0 &&
      bytes<=(VIDEO.includes(mime)?25:5)*1024*1024,413,"वीडियो 25 MB और फोटो 5 MB तक रखें।");
    check(caption.length<=200,400,"कैप्शन 200 अक्षर तक रखें।");
  } else check(!bytes && caption,400,"विचार लिखें या फ़ाइल चुनें।");

  const id=crypto.randomUUID(), now=Date.now();
  // A single SQL statement reserves a slot before streaming. Expired rows
  // awaiting deletion still count, so an outage cannot trigger unlimited growth.
  const slot=await query(env,\`INSERT INTO stories
    (id,owner,name,photo,topic,caption,source,theme,mime,bytes,created,expires)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?
    WHERE (SELECT count(*) FROM stories)<200 AND (SELECT count(*) FROM stories WHERE owner=?)<12\`,
    id,user.id,user.name,user.photo,input.topic,caption,source,input.theme,mime,bytes,now,now+1800000,user.id).run();
  check(slot.meta.changes===1,429,"स्टेटस सीमा पूरी है। कुछ समय बाद कोशिश करें।");
  try {
    if(mime) {
      const put=await env.MEDIA.put(key(id),request.body,{httpMetadata:{contentType:mime}});
      check(put?.size===bytes,400,"अधूरा अपलोड।");
      const header=await env.MEDIA.get(key(id),{range:{offset:0,length:Math.min(bytes,32)}});
      check(header && correctHeader(new Uint8Array(await header.arrayBuffer()),mime),
        415,"फ़ाइल और चुना गया फॉर्मेट मेल नहीं खाते।");
    }
    const created=Date.now();
    const result=await query(env,\`UPDATE stories SET ready=1,created=?,expires=?
      WHERE id=? AND ready=0 AND expires>?\`,created,created+DAY,id,created).run();
    check(result.meta.changes===1,408,"अपलोड का समय समाप्त हो गया।");
    return json({id,created,expires:created+DAY},201);
  } catch(error) {
    // Do not delete an already-published object if an UPDATE reply was lost.
    try {
      const row=await query(env,"SELECT ready FROM stories WHERE id=?",id).first();
      if(!row?.ready) {
        if(mime) await env.MEDIA.delete(key(id));
        await query(env,"DELETE FROM stories WHERE id=? AND ready=0",id).run();
      }
    } catch {console.warn("Pending status kept for scheduled cleanup")}
    throw error;
  }
}

async function feed(env,user){
  const now=Date.now();
  const {results}=await query(env,\`SELECT s.id,s.owner,s.name,s.photo,s.topic,s.caption,s.source,
    s.theme,s.mime,s.created,s.expires,s.likes,s.comments,s.views,
    EXISTS(SELECT 1 FROM reactions WHERE story=s.id AND actor=? AND kind='likes') AS liked
    FROM stories s WHERE s.ready=1 AND s.expires>? ORDER BY s.created DESC LIMIT 200\`,
    user?.id||"",now).all();
  const serverTime=Date.now();
  return json({serverTime,stories:results.filter(s=>s.expires>serverTime)});
}

async function serveMedia(request,env,row){
  check(row.mime,404);
  const size=row.bytes, header=request.headers.get("Range");
  let start=0,end=size-1;
  const headers=new Headers({"Content-Type":row.mime,"Accept-Ranges":"bytes",
    "Content-Security-Policy":"default-src 'none'; sandbox","Content-Disposition":"inline"});
  if(header){
    const match=header.match(/^bytes=(\\d*)-(\\d*)$/);
    if(!match || (!match[1]&&!match[2])) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+size}});
    if(match[1]){
      start=Number(match[1]);
      if(match[2]) end=Math.min(end,Number(match[2]));
    } else start=Math.max(0,size-Number(match[2]));
    if(start>end || start>=size) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+size}});
    headers.set("Content-Range",\`bytes \${start}-\${end}/\${size}\`);
  }
  headers.set("Content-Length",String(end-start+1));
  let body=null;
  if(request.method!=="HEAD"){
    const file=await env.MEDIA.get(key(row.id),header?{range:{offset:start,length:end-start+1}}:undefined);
    check(file,410,"फ़ाइल उपलब्ध नहीं है।");
    body=file.body;
  }
  check(row.expires>Date.now(),410,"स्टेटस समाप्त हो गया।");
  return new Response(body,{status:header?206:200,headers});
}

async function route(request,env){
  const url=new URL(request.url);
  const method=request.method;
  const path=url.pathname;
  const user=await identify(request,env);
  const admin=user?.role==="admin";
  if(method==="GET" && path==="/stories") return feed(env,user);
  if(method==="POST" && path==="/stories"){
    check(user,401);return publish(request,env,user);
  }
  if(path==="/reports" && method==="GET"){
    check(admin,403);
    const {results}=await query(env,\`SELECT r.id,r.story,r.target,r.reason,r.created,s.name,
      CASE WHEN r.target='' THEN s.caption ELSE c.body END AS excerpt
      FROM reports r JOIN stories s ON s.id=r.story LEFT JOIN comments c ON c.id=r.target
      WHERE s.ready=1 AND s.expires>? ORDER BY r.created DESC LIMIT 100\`,Date.now()).all();
    return json({reports:results});
  }
  if(path.startsWith("/reports/") && method==="DELETE"){
    check(admin,403);check(UUID.test(path.slice(9)));
    await query(env,"DELETE FROM reports WHERE id=?",path.slice(9)).run();
    return json({ok:true});
  }
  const [,base,id,action,child,...extra]=path.split("/");
  check((base==="stories"||base==="media") && UUID.test(id) && !extra.length,404);
  const row=await query(env,\`SELECT id,owner,mime,bytes,expires,comments FROM stories
    WHERE id=? AND ready=1 AND expires>?\`,id,Date.now()).first();
  check(row && row.expires>Date.now(),410,"यह स्टेटस समाप्त हो गया है या हटा दिया गया है।");
  if(base==="media"){
    check(!action && ["GET","HEAD"].includes(method),405);
    return serveMedia(request,env,row);
  }
  const owner=user?.id===row.owner;
  if(method==="GET" && action==="comments"){
    const {results}=await query(env,\`SELECT id,actor,name,body,parent,created FROM comments
      WHERE story=? ORDER BY created,id LIMIT 200\`,id).all();
    check(row.expires>Date.now(),410);
    return json({comments:results});
  }
  check(user,401,"पहले लॉग इन करें।");
  if(!action && method==="DELETE"){
    check(owner||admin,403);
    const now=Date.now();
    await query(env,"UPDATE stories SET ready=0,expires=? WHERE id=?",now,id).run();
    try {await purge(env,[row],now);return json({ok:true})}
    catch {return json({ok:true,pending:true},202)}
  }
  if(action==="likes" || action==="views"){
    if(method==="PUT"){
      await query(env,\`INSERT OR IGNORE INTO reactions(story,actor,kind)
        SELECT id,?,? FROM stories WHERE id=? AND ready=1 AND expires>?\`,user.id,action,id,Date.now()).run();
    } else if(method==="DELETE" && action==="likes"){
      await query(env,"DELETE FROM reactions WHERE story=? AND actor=? AND kind='likes'",id,user.id).run();
    } else throw new Problem(405,"Method");
    const counts=await query(env,\`SELECT likes,views,EXISTS(SELECT 1 FROM reactions
      WHERE story=? AND actor=? AND kind='likes') AS liked FROM stories WHERE id=? AND expires>?\`,
      id,user.id,id,Date.now()).first();
    check(counts,410);
    return json(counts);
  }
  if(action==="comments" && method==="POST"){
    const input=await readBody(request);
    const body=clean(input.body,400),parent=input.parent||null;
    check(body && (!parent || UUID.test(parent)));
    if(parent) check(await query(env,\`SELECT id FROM comments WHERE story=? AND id=? AND parent IS NULL\`,
      id,parent).first(),400,"मूल टिप्पणी उपलब्ध नहीं है।");
    const now=Date.now();
    const result=await query(env,\`INSERT INTO comments(id,story,actor,name,body,parent,created)
      SELECT ?,id,?,?,?,?,? FROM stories WHERE id=? AND ready=1 AND expires>? AND comments<200
      AND (SELECT COUNT(*) FROM comments WHERE actor=? AND created>?)<8\`,
      crypto.randomUUID(),user.id,user.name,body,parent,now,id,now,user.id,now-60000).run();
    check(result.meta.changes===1,429,"टिप्पणी सीमा पूरी है। कुछ देर बाद कोशिश करें।");
    return json({ok:true},201);
  }
  if(action==="comments" && method==="DELETE" && UUID.test(child)){
    const comment=await query(env,"SELECT actor FROM comments WHERE story=? AND id=?",id,child).first();
    check(comment,404);check(admin||owner||comment.actor===user.id,403);
    await query(env,"DELETE FROM comments WHERE story=? AND id=?",id,child).run();
    return json({ok:true});
  }
  if(action==="reports" && method==="POST"){
    const input=await readBody(request);
    const reason=clean(input.reason,180), target=clean(input.target||"",36);
    check(reason && (!target || (UUID.test(target) && await query(env,
      "SELECT id FROM comments WHERE story=? AND id=?",id,target).first())));
    await query(env,\`INSERT OR IGNORE INTO reports(id,story,actor,target,reason,created)
      VALUES(?,?,?,?,?,?)\`,crypto.randomUUID(),id,user.id,target,reason,Date.now()).run();
    return json({ok:true});
  }
  throw new Problem(404,"Unknown endpoint");
}

export default {
  async fetch(request,env){
    const origin=request.headers.get("Origin");
    const allowed=(env.ALLOWED_ORIGINS||"").split(",").map(s=>s.trim()).filter(Boolean);
    if(origin && !allowed.includes(origin)) return new Response(null,{status:403});
    let response;
    try {
      response=request.method==="OPTIONS"?new Response(null,{status:204}):await route(request,env);
    } catch(error) {
      if(!(error instanceof Problem)) console.error("Status request failed",error.name);
      response=json({error:error instanceof Problem ? error.message : "सेवा उपलब्ध नहीं है। फिर कोशिश करें।"},
        error instanceof Problem ? error.status : 503);
    }
    const h=response.headers;
    h.set("Cache-Control","private, no-store, max-age=0");
    h.set("X-Content-Type-Options","nosniff");
    h.set("X-Robots-Tag","noindex, noarchive");
    h.set("Vary","Origin");
    if(origin) h.set("Access-Control-Allow-Origin",origin);
    h.set("Access-Control-Allow-Methods","GET, HEAD, POST, PUT, DELETE, OPTIONS");
    h.set("Access-Control-Allow-Headers","Authorization, Content-Type, X-Story, Range");
    h.set("Access-Control-Expose-Headers","Content-Range, Accept-Ranges, Content-Length");
    h.set("Access-Control-Max-Age","86400");
    return response;
  },
  async scheduled(_event,env){await cleanup(env)}
};
`;

// status-worker/wrangler.toml
files["status-worker/wrangler.toml"]=`name = "infinia-margdarshan"
main = "worker.mjs"
compatibility_date = "2026-06-01"
workers_dev = true

[vars]
ALLOWED_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000"

[[d1_databases]]
binding = "DB"
database_name = "infinia-status"
database_id = "00000000-0000-0000-0000-000000000000"

[[r2_buckets]]
binding = "MEDIA"
bucket_name = "infinia-status-media"

[triggers]
crons = ["* * * * *"]
`;

install(files);
