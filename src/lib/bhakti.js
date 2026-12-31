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
export const mediaNames={external:"वेबसाइट",apple:"Apple Music",tiktok:"TikTok",file:"Direct",hls:"HLS",youtube:"YouTube",audiomack:"Audiomack",vimeo:"Vimeo",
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
  return m?.kind==="audio";
}
function basicSource(raw,hint="auto"){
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
    throw Error("अलग ऑडियो में गाने या ऑडियो फ़ाइल का सार्वजनिक लिंक दें।");
  const embedded=src.kind==="video" && !!src.embed;
  const frameMode=embedded && isFrame(input.frameMode)?input.frameMode:"auto";
  const autoRatio=embedded && frameMode==="auto"?validRatio(input.autoRatio):0;
  return {title,artist,description,category,kind:src.kind,url:src.url,cover,
    listenUrl:extra?.url||"",frameMode,autoRatio};
}

// Clean only media shared by an editor. Never fetch unrecognized URLs on the server.
const providersOnly=["facebook.com","fb.watch","instagram.com","instagr.am","youtube.com","youtu.be","youtube-nocookie.com",
  "soundcloud.com","soundcloud.app.goo.gl","spotify.com","spotify.link","spoti.fi","spotify.app.link",
  "audiomack.com","vimeo.com","google.com","music.apple.com","apple.co","tiktok.com","x.com","twitter.com",
  "dailymotion.com","dai.ly","jiosaavn.com","gaana.com","whatsapp.com","t.me","pin.it","pinterest.com",
  "bit.ly","tinyurl.com","cutt.ly","t.co","is.gd","snapchat.com","amzn.to","amazon.in","amazon.com"];
const shortDomains=new Map([
  ["fb.watch","facebook"],["on.soundcloud.com","soundcloud"],["soundcloud.app.goo.gl","soundcloud"],
  ["spotify.link","spotify"],["spoti.fi","spotify"],["spotify.app.link","spotify"],
  ["vm.tiktok.com","tiktok"],["vt.tiktok.com","tiktok"],["apple.co","apple"],
  ["bit.ly","any"],["tinyurl.com","any"],["cutt.ly","any"],["is.gd","any"],["t.co","any"]
]);

export function mediaPaste(value){
  const s=String(value||"").trim();
  const list=s.match(/https:\/\/[^\s<>"'\u200B-\u200F]+/gi)||[];
  if(list.length===1 && s!==list[0])
    return list[0].replace(/[.,!;:।)\]}>]+$/u,"");
  if(!s.includes("://") && /^[a-z0-9.-]+\//i.test(s)){
    const h=s.split("/")[0].toLowerCase();
    if(providersOnly.some(d=>isHost(h,d)))return "https://"+s;
  }
  return s;
}

function safeMedia(raw){
  if(typeof raw!=="string" || /[\s\\]/.test(raw.trim()))return null;
  const u=asUrl(raw);
  if(!u || u.href.length>2000 || /(?:^|\.)(?:localhost|local|lan|internal|invalid|test|example|home|corp|arpa|onion)$/.test(u.hostname)
    || /\/s-[a-z0-9]{5,}\/?$/i.test(u.pathname) && isHost(u.hostname,"soundcloud.com"))return null;
  for(const k of [...u.searchParams.keys()]){
    if(/(?:secret|auth|token|password|signature|credential|resourcekey|expires|session|^sig$|^key$|^x-amz-|^x-goog-|^hash$|^pwd$|^private)/i.test(k))return null;
    if(/^(utm_.*|si|fbclid|gclid|igsh|igshid|mibextid|ref_src|feature|share_token_id)$/i.test(k))u.searchParams.delete(k);
  }
  return u;
}

// Both client and route use this list. A fetch target is reconstructed from a known host and path.
export function shortMedia(raw){
  const u=safeMedia(raw);
  if(!u)return null;
  const h=u.hostname,p=u.pathname.replace(/\/+$/,"");
  const code=/^\/[\w-]{3,110}$/;
  if(shortDomains.has(h) && code.test(p))
    return {url:"https://"+h+p+(h==="fb.watch" || h.endsWith(".tiktok.com")?"/":""),provider:shortDomains.get(h)};
  if(["www.facebook.com","facebook.com","m.facebook.com","web.facebook.com"].includes(h) &&
    /^\/share\/(?:[vr]\/)?[\w-]{4,100}$/.test(p))
    return {url:"https://www.facebook.com"+p+"/",provider:"facebook"};
  if(["instagram.com","www.instagram.com","m.instagram.com"].includes(h) &&
    /^\/share\/(?:(?:reel|p|tv)\/)?[\w-]{4,100}$/.test(p))
    return {url:"https://www.instagram.com"+p+"/",provider:"instagram"};
  if(h==="open.spotify.com" && /^\/(?:share|s)\/[\w-]{4,120}$/.test(p))
    return {url:"https://open.spotify.com"+p,provider:"spotify"};
  if(["www.tiktok.com","tiktok.com"].includes(h) && /^\/t\/[\w-]{4,60}$/.test(p))
    return {url:"https://www.tiktok.com"+p+"/",provider:"tiktok"};
  return null;
}

function siteOnly(u){
  if(u.hash || /\.(?:exe|bat|cmd|msi|apk|dmg|zip|ps1|scr|js|vbs|jar|sh)$/i.test(u.pathname))return null;
  // External links are an explicit editorial choice. Keep only public navigation parameters.
  for(const [k,v] of u.searchParams){
    if(!/^(id|v|video|song|track|playlist|album|page|p|post|post_id|story_fbid|i|list|t|start|lang|usp|index|q|s|a|item|media|type|lid|pt|ct|mt|ref|share|context|app|src|source|is_from_webapp|sender_device)$/i.test(k) ||
      v.length>180 || /[\\/:@]/.test(v))return null;
  }
  return {provider:"external",kind:"link",url:u.href,cover:"",embed:""};
}

export function sourceOf(raw,hint="auto"){
  const u=safeMedia(raw);
  if(!u)return null;
  if(hint==="link")return siteOnly(u);
  if(shortMedia(u.href))return null;
  const h=u.hostname,p=u.pathname.replace(/\/+$/,""),q=u.searchParams;
  const entry=(provider,kind,url,embed)=>({provider,kind,url,embed,cover:""});
  if(["youtube.com","m.youtube.com","www.youtube.com","music.youtube.com","www.youtube-nocookie.com"].includes(h)){
    if(["/playlist","/embed/videoseries"].includes(p) && /^[\w-]{8,110}$/.test(q.get("list")||"")){
      const id=q.get("list");
      return entry("youtube","video","https://www.youtube.com/playlist?list="+id,
        "https://www.youtube-nocookie.com/embed/videoseries?list="+id+"&playsinline=1");
    }
    if(p==="/watch" && !q.get("v"))return null;
  }
  if(["instagram.com","www.instagram.com","m.instagram.com","instagr.am"].includes(h)){
    const m=p.match(/^\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]{5,35})(?:\/embed)?$/);
    if(!m || p.startsWith("/share/"))return null;
    return basicSource("https://www.instagram.com/"+(m[1]==="reels"?"reel":m[1])+"/"+m[2]+"/");
  }
  if(["facebook.com","www.facebook.com","m.facebook.com","web.facebook.com","fb.com"].includes(h)){
    const reel=p.match(/^\/reels?\/(\d{5,25})$/);
    if(reel)return basicSource("https://www.facebook.com/reel/"+reel[1]+"/");
    const video=p.match(/^\/(?:[\w.-]+\/)?videos\/(?:[\w.%-]+\/)?(\d{5,25})$/);
    const id=video?.[1] || (["/watch","/video.php","/video","/watch/live"].includes(p)?q.get("v"):"");
    if(/^\d{5,25}$/.test(id||"")){
      if(/^\/[\w.-]+\/videos\/\d+$/.test(p))return basicSource("https://www.facebook.com"+p+"/");
      return basicSource("https://www.facebook.com/watch/?v="+id);
    }
    return null;
  }
  if(h==="drive.google.com"){
    const file=p.match(/^\/file\/(?:u\/\d+\/)?d\/([\w-]{10,180})(?:\/(?:view|preview|edit))?$/);
    const id=file?.[1] || (["/open","/uc"].includes(p)?q.get("id"):"");
    return /^[\w-]{10,180}$/.test(id||"")?basicSource("https://drive.google.com/file/d/"+id+"/view",hint):null;
  }
  if(["vimeo.com","www.vimeo.com","player.vimeo.com"].includes(h)){
    if(q.has("h"))return null;
    const v=p.match(/^\/(?:channels\/[\w-]+\/|groups\/[\w-]+\/videos\/|video\/)?(\d{1,15})$/);
    return v?basicSource("https://vimeo.com/"+v[1]):null;
  }
  if(h==="open.spotify.com"){
    const part=p.match(/^\/(?:intl-[\w-]+\/)?(?:embed\/)?((?:track|episode|artist|album|playlist|show)\/[a-zA-Z0-9]{22})$/)?.[1];
    return part?entry("spotify","audio","https://open.spotify.com/"+part,"https://open.spotify.com/embed/"+part):null;
  }
  if(h==="music.apple.com" || h==="embed.music.apple.com"){
    const item=p.match(/^\/([a-z]{2})\/(album|song|playlist)\/(?:[^/]+\/)?([\w.-]{3,100})$/i);
    if(!item || /%2f|%5c/i.test(p))return null;
    const path=p+(item[2]==="album" && /^\d{1,22}$/.test(q.get("i")||"")?"?i="+q.get("i"):"");
    return entry("apple","audio","https://music.apple.com"+path,"https://embed.music.apple.com"+path);
  }
  if(["www.tiktok.com","tiktok.com","m.tiktok.com"].includes(h)){
    const id=p.match(/^\/@[\w.-]+\/video\/(\d{10,25})$/)?.[1];
    return id?entry("tiktok","video","https://www.tiktok.com"+p,"https://www.tiktok.com/player/v1/"+id):null;
  }
  if(isHost(h,"soundcloud.com") && /^\/(?:discover|login|signup|search|you|pages|settings|stream|terms-of-use)\b/.test(p))return null;
  const known=providersOnly.some(d=>isHost(h,d));
  const native=basicSource(u.href,known?"auto":hint);
  if(known && native && !native.embed)return null;
  return native;
}
