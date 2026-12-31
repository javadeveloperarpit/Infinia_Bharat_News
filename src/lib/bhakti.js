export const sectionName = "भक्ति और मार्गदर्शन";
export const genres = ["भजन", "आरती", "मंत्र", "कीर्तन", "प्रवचन", "कथा", "अन्य"];
export const isID = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
export const textOf = (s="", n=120) => {
  const t = String(s || "").replace(/\s+/g," ").trim();
  return t.length <= n ? t : Array.from(t).slice(0,n-1).join("").trimEnd()+"…";
};
export function statusTitle(s) {
  const label = s.mime?.startsWith("video/") ? "वीडियो" : s.mime ? "तस्वीर" : "सुविचार";
  return textOf(s.caption || s.source,76) || (s.topic+" • "+label);
}

export const defaultCover="/bhakti-cover.jpg";
export const mediaNames={file:"Direct",hls:"HLS",youtube:"YouTube",audiomack:"Audiomack",vimeo:"Vimeo",
  soundcloud:"SoundCloud",spotify:"Spotify",facebook:"Facebook",instagram:"Instagram",drive:"Google Drive"};

function asUrl(raw){
  if(typeof raw!=="string" || raw.length>2000 || /[\\\r\n\t]/.test(raw))return null;
  try{
    const s=raw.trim();
    const u=new URL(/^(?:(?:www|music|m)\.)?(?:youtube\.com|youtu\.be)\//i.test(s)?"https://"+s:s);
    const h=u.hostname;
    if(u.protocol!=="https:" || u.username || u.password || u.port ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h) ||
      /(^|\.)(localhost|local|internal|test|invalid|onion|home\.arpa)$/i.test(h))return null;
    return u;
  }catch{return null}
}
const isHost=(host,domain)=>host===domain||host.endsWith("."+domain);
function simpleUrl(u){
  if(!u || u.hash)return "";
  // Only public cache/version parameters. Never store access tokens in Firestore.
  for(const [key,value] of u.searchParams){
    if(!/^(v|ver|version|alt|raw|dl|download|format|width|height|quality|w|h|q|fm|auto|fit|id)$/i.test(key)
      || !/^[\w.,-]{0,128}$/.test(value))return "";
  }
  return u.href;
}
export function directLink(raw,kind){
  if(kind==="cover"){
    const u=asUrl(raw);
    return u && /\.(jpe?g|webp|png)$/i.test(u.pathname) ? simpleUrl(u) : "";
  }
  const m=sourceOf(raw,kind);
  return m && !m.embed && m.kind===kind ? m.url : "";
}
export function validListenSource(m){
  return m?.kind==="audio" && (!m.embed || m.provider==="audiomack");
}
export function sourceOf(raw,hint="auto"){
  const u=asUrl(raw);
  if(!u)return null;
  const h=u.hostname, path=u.pathname.replace(/\/+$/,""), q=u.searchParams;
  const frame=(provider,kind,url,embed,cover="")=>({provider,kind,url,embed,cover});
  if(isHost(h,"audiomack.com")){
    if(!["audiomack.com","www.audiomack.com","m.audiomack.com"].includes(h))return null;
    const match=path.match(/^\/(?:embed\/)?([\w-]+)\/song\/([\w-]+)$/)
      || path.match(/^\/embed\/song\/([\w-]+)\/([\w-]+)$/);
    if(!match)return null;
    const route="/"+match[1]+"/song/"+match[2];
    return frame("audiomack","audio","https://audiomack.com"+route,
      "https://audiomack.com/embed"+route);
  }
  const yt=["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com",
    "youtu.be","www.youtu.be","www.youtube-nocookie.com","youtube-nocookie.com"];
  if(yt.includes(h)){
    const id=h.endsWith("youtu.be")?path.slice(1):path==="/watch"?q.get("v"):
      path.match(/^\/(?:embed|shorts|live|v)\/([\w-]+)$/)?.[1];
    if(!/^[\w-]{11}$/.test(id||""))return null;
    return frame("youtube","video","https://www.youtube.com/watch?v="+id,
      "https://www.youtube-nocookie.com/embed/"+id+"?playsinline=1",
      "https://i.ytimg.com/vi/"+id+"/hqdefault.jpg");
  }
  if(["vimeo.com","www.vimeo.com","player.vimeo.com"].includes(h)){
    const id=path.match(/^\/(?:video\/)?(\d{1,15})$/)?.[1];
    if(!id || q.has("h"))return null;
    return frame("vimeo","video","https://vimeo.com/"+id,"https://player.vimeo.com/video/"+id);
  }
  if(["soundcloud.com","www.soundcloud.com","m.soundcloud.com"].includes(h)){
    if(!/^\/[\w-]+\/(?:sets\/)?[\w-]+$/.test(path))return null;
    const url="https://soundcloud.com"+path;
    return frame("soundcloud","audio",url,"https://w.soundcloud.com/player/?url="+encodeURIComponent(url)+"&auto_play=false");
  }
  if(h==="open.spotify.com"){
    const part=path.match(/^\/(?:intl-[\w-]+\/)?(?:embed\/)?((?:track|episode|album|playlist|show)\/[a-zA-Z0-9]{22})$/)?.[1];
    return part?frame("spotify","audio","https://open.spotify.com/"+part,"https://open.spotify.com/embed/"+part):null;
  }
  if(h==="drive.google.com"){
    const id=path.match(/^\/file\/d\/([\w-]{10,180})(?:\/(?:view|preview|edit))?$/)?.[1] ||
      (path==="/open"?q.get("id"):"");
    if(!/^[\w-]{10,180}$/.test(id||"") || q.has("resourcekey"))return null;
    const url="https://drive.google.com/file/d/"+id;
    return frame("drive",hint==="audio"?"audio":"video",url+"/view",url+"/preview");
  }
  if(["facebook.com","www.facebook.com","m.facebook.com","web.facebook.com"].includes(h)){
    const v=path==="/watch"?q.get("v"):path.match(/^\/(?:[\w.%-]+\/videos|reel)\/(\d+)$/)?.[1];
    if(!/^\d{5,25}$/.test(v||""))return null;
    const url="https://www.facebook.com"+(path==="/watch"?"/watch/?v="+v:path+"/");
    return frame("facebook","video",url,"https://www.facebook.com/plugins/video.php?href="+encodeURIComponent(url)+"&show_text=false");
  }
  if(["instagram.com","www.instagram.com"].includes(h)){
    const slug=path.match(/^\/((?:reel|p|tv)\/[\w-]{5,35})(?:\/embed)?$/)?.[1];
    if(!slug)return null;
    const url="https://www.instagram.com/"+slug+"/";
    return frame("instagram","video",url,url+"embed/");
  }
  if(["youtube.com","youtu.be","youtube-nocookie.com","vimeo.com","facebook.com","fb.watch",
    "instagram.com","spotify.com","spotify.link","soundcloud.com","drive.google.com",
    "tiktok.com","x.com","twitter.com"].some(d=>isHost(h,d)))return null;
  const url=simpleUrl(u);
  if(!url)return null;
  const hls=/\.m3u8$/i.test(path);
  let kind=/\.(mp3|m4a|oga|ogg|wav|aac|opus|flac|weba)$/i.test(path)?"audio":
    /\.(mp4|webm|m4v|mov|ogv)$/i.test(path)?"video":"";
  if(!kind && (hint==="audio" || hint==="video") && !/\.[a-z0-9]{1,8}$/i.test(path))kind=hint;
  if(hls)kind=hint==="audio"?"audio":"video";
  if(!kind)return null;
  return {provider:hls?"hls":"file",kind,url,embed:"",cover:""};
}
export function automaticCover(raw){
  const m=sourceOf(raw);
  if(m?.cover)return m.cover;
  if(!m || m.kind!=="video")return "";
  const u=new URL(m.url);
  if(u.hostname!=="res.cloudinary.com" || !/^\/[^/]+\/video\/upload\//.test(u.pathname) ||
    !/\.(mp4|m4v|mov|webm)$/i.test(u.pathname))return "";
  u.pathname=u.pathname.replace(/\.[^.]+$/,".jpg");
  return u.href;
}
export const frameOptions=Object.freeze({
  wide:16/9,tall:9/16,square:1,portrait45:4/5,classic:4/3,portrait34:3/4,cinema:21/9
});
export function validRatio(value){
  return typeof value==="number" && Number.isFinite(value) && value>=.25 && value<=4 ? value : 0;
}
export function isFrame(mode){
  return typeof mode==="string" && Object.hasOwn(frameOptions,mode);
}
export function parseTrack(input){
  const field=(s,n)=>{
    if(s==null)return "";
    if(typeof s!=="string" || s.trim().length>n)throw Error("शीर्षक, नाम या परिचय की लंबाई जाँचें।");
    return s.trim();
  };
  const title=field(input?.title,120),artist=field(input?.artist,90),description=field(input?.description,1200);
  const category=input?.category;
  const src=sourceOf(input?.url,input?.kind);
  if(!title || !genres.includes(category))throw Error("शीर्षक और श्रेणी जाँचें।");
  if(!src || (["audio","video"].includes(input.kind) && input.kind!==src.kind))
    throw Error("मीडिया लिंक और फ़ाइल का प्रकार जाँचें। अपने आप पहचानें विकल्प चुन सकते हैं।");
  const custom=field(input.cover,2000), audio=field(input.listenUrl,2000);
  const cover=custom?directLink(custom,"cover"):automaticCover(src.url)||defaultCover;
  if(!cover)throw Error("JPG, PNG या WebP का सार्वजनिक कवर लिंक दें।");
  const extra=audio?sourceOf(audio,"audio"):null;
  if(audio && (src.kind!=="video" || !validListenSource(extra) || extra.url===src.url))
    throw Error("अलग ऑडियो में सार्वजनिक Audiomack गीत या सीधे ऑडियो का लिंक दें।");
  const embedded=src.kind==="video" && !!src.embed;
  const frameMode=embedded && isFrame(input.frameMode)?input.frameMode:"auto";
  const autoRatio=embedded && frameMode==="auto"?validRatio(input.autoRatio):0;
  return {title,artist,description,category,kind:src.kind,url:src.url,cover,
    listenUrl:extra?.url||"",frameMode,autoRatio};
}
