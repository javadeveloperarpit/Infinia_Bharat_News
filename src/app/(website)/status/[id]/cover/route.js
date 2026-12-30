import {absolute,previewSource,readStatus} from "@/lib/bhakti-server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const gone=()=>new Response(null,{status:404,headers});
export async function GET(req,{params}) {
  const {id}=await params;
  const record=await readStatus(id);
  if(!record)return gone();
  const {raw:s}=record;
  const fallback=()=>new Response(null,{status:307,headers:{...headers,Location:absolute("/bhakti-cover.jpg")}});
  if(!s.mime)return fallback();
  try{
    const url=previewSource(s);
    if(!url)return gone();
    const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(7500),
      redirect:"error",headers:{Accept:"image/jpeg"}});
    const type=res.headers.get("content-type")?.split(";")[0];
    if(!res.ok || !["image/jpeg","image/png","image/webp"].includes(type))return fallback();
    if(s.expires<=Date.now())return gone();
    return new Response(res.body,{headers:{...headers,"Content-Type":type}});
  }catch{return s.expires>Date.now()?fallback():gone()}
}
