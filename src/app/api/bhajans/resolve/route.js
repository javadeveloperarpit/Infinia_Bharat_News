import {server,authenticate,requireStaff} from "@/lib/ibn-status";
import {shortMedia,sourceOf} from "@/lib/bhakti";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>Response.json(data,{
  status,headers:{"Cache-Control":"private, no-store"}
});

function decision(raw,base,provider){
  if(!raw || raw.length>8192)return null;
  let url;
  try{url=new URL(raw,base)}catch{return null}
  if(url.protocol!=="https:" || url.username || url.password || url.port)return null;
  const next=shortMedia(url.href);
  const candidate=next || sourceOf(url.href);
  if(!candidate || (provider!=="any" && provider!==candidate.provider))return null;
  if(next)return {next};
  // Do not let a shortener choose an unrecognised iframe or a file to fetch.
  return candidate.embed?{url:candidate.url}:null;
}

// Accept only canonical or Open Graph links in the first 96 KiB of a provider's HTML head.
async function readHead(response,base,provider){
  if(!response.headers.get("content-type")?.toLowerCase().includes("text/html"))return null;
  const reader=response.body?.getReader();
  if(!reader)return null;
  const decoder=new TextDecoder();
  let html="",remaining=98304;
  try{
    while(remaining>0){
      const {value,done}=await reader.read();
      if(done)break;
      html+=decoder.decode(value.subarray(0,remaining),{stream:true});
      remaining-=value.byteLength;
      if(/<\/head\s*>|<body\b/i.test(html))break;
    }
  }finally{await reader.cancel().catch(()=>{})}
  const head=html.split(/<\/head\s*>|<body\b/i,1)[0]
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<!--[\s\S]*?-->/gi,"");
  for(const [tag] of head.matchAll(/<(?:link|meta)\b[^>]{1,4096}>/gi)){
    const attrs=Object.create(null);
    for(const [,k,,v] of tag.matchAll(/\s(rel|property|href|content)\s*=\s*(["'])(.*?)\2/gi))attrs[k.toLowerCase()]=v;
    const value=attrs.rel?.toLowerCase()==="canonical"?attrs.href:attrs.property?.toLowerCase()==="og:url"?attrs.content:"";
    const found=decision(value?.replace(/&amp;/gi,"&"),base,provider);
    if(found?.url)return found;
  }
  return null;
}
async function resolve(initial){
  let current=initial;
  const seen=new Set(),signal=AbortSignal.timeout(5500);
  while(current && seen.size<4 && !seen.has(current.url)){
    const target=current.url;
    seen.add(target);
    const res=await fetch(target,{redirect:"manual",cache:"no-store",signal,
      credentials:"omit",headers:{Accept:"text/html"}});
    try{
      const result=res.status===200?await readHead(res,target,current.provider):
        [301,302,303,307,308].includes(res.status)?decision(res.headers.get("location"),target,current.provider):null;
      if(result?.url)return result.url;
      current=result?.next;
    }finally{
      if(res.body && !res.body.locked)await res.body.cancel().catch(()=>{});
    }
  }
  return "";
}

export async function POST(req){
  if(req.headers.get("x-ibn-panel")!=="staff" || !req.headers.get("authorization"))
    return reply({error:"एडमिन पैनल में लॉग इन करें।"},401);
  if(!req.headers.get("content-type")?.startsWith("text/plain") || Number(req.headers.get("content-length")||0)>512)
    return reply({error:"लिंक जाँचें।"},400);
  try{requireStaff(await authenticate(req,server()))}
  catch(e){
    if([401,403].includes(e?.httpCode))return reply({error:"एडमिन या लेखक के खाते से लॉग इन करें।"},e.httpCode);
    return reply({error:"लॉग इन की जाँच नहीं हो सकी।"},503);
  }
  try{
    const reader=req.body?.getReader();
    if(!reader)return reply({error:"लिंक दें।"},400);
    let text="";
    try{
      while(true){
        const {value,done}=await reader.read();
        if(done)break;
        if(text.length+value.byteLength>512)return reply({error:"लिंक छोटा करें।"},413);
        text+=Buffer.from(value).toString("latin1");
      }
    }finally{await reader.cancel().catch(()=>{})}
    const first=shortMedia(text);
    if(!first || first.url!==text)return reply({error:"यह शॉर्ट लिंक पहचाना नहीं गया।"},400);
    const url=await resolve(first);
    if(url)return reply({url});
  }catch{/* The editor can enter a public address manually. */}
  return reply({error:"इस शेयर लिंक से प्लेयर का पता नहीं मिला।"},422);
}
