import {server, authenticate, requireStaff, uid, check} from "@/lib/ibn-status";
import {isID,parseTrack} from "@/lib/bhakti";
import {trackList,lookupFrame} from "@/lib/bhakti-server";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(req){
  try{
    const params=new URL(req.url).searchParams;
    if(req.method==="GET" && !req.headers.has("authorization")){
      const {items}=await trackList("",6);
      return Response.json({items},{headers:{"Cache-Control":"public, max-age=0, s-maxage=60","Vary":"Authorization"}});
    }
    check(req.headers.get("x-ibn-panel")==="staff",403,"एडमिन पैनल से लॉग इन करें।");
    const ctx=server(), me=await authenticate(req,ctx);
    requireStaff(me);
    if(req.method==="GET" && params.has("frame")){
      return json({ratio:await lookupFrame(params.get("frame"))});
    }
    if(req.method==="GET")return json(await trackList(params.get("after")||"",24,me));
    check(req.headers.get("content-type")?.startsWith("application/json"),415);
    check(Number(req.headers.get("content-length")||0)<16000,413);
    const raw=await req.text();
    check(raw.length<16000,413);
    let data;
    try{data=JSON.parse(raw)}catch{return json({error:"Invalid JSON"},400)}
    const create=req.method==="POST";
    const id=create?uid():data?.id;
    check(isID(id),400);
    const ref=ctx.db.collection("ibnBhajans").doc(id);
    let fields;
    if(req.method!=="DELETE"){
      try{fields=parseTrack(data)}catch(e){return json({error:e.message},400)}
      const hosts=(process.env.BHAKTI_MEDIA_HOSTS||"").toLowerCase().split(",").map(s=>s.trim()).filter(Boolean);
      if(hosts.length)for(const u of [fields.url,fields.cover,fields.listenUrl]){
        if(u.startsWith("https://"))check(hosts.includes(new URL(u).hostname),400,"इस होस्ट को BHAKTI_MEDIA_HOSTS में जोड़ें।");
      }
    }
    const updated=Date.now();
    if(create){
      await ref.create({...fields,created:updated,updated,owner:me.id});
    } else {
      await ctx.db.runTransaction(async tx=>{
        const prev=(await tx.get(ref)).data();
        check(prev,404,"यह रिकॉर्ड उपलब्ध नहीं है।");
        check(me.role==="admin" || prev.owner===me.id,403,"सिर्फ लेखक या एडमिन इसे बदल सकते हैं।");
        if(req.method==="DELETE")tx.delete(ref);
        else tx.update(ref,{...fields,updated});
      });
    }
    return json({ok:true,id},create?201:200);
  }catch(e){
    if(e.httpCode)return json({error:e.message},e.httpCode);
    console.error("Bhajan catalog",e?.code || "unavailable");
    return json({error:"संग्रह से कनेक्ट नहीं हुआ। फिर कोशिश करें।"},503);
  }
}
export {handle as GET,handle as POST,handle as PUT,handle as DELETE};
