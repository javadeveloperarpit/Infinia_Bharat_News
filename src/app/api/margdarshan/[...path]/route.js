import {
  uid, validId, check, fail, clean, server, isCron, authenticate, permitted, requireStaff,
  live, mediaStore, draft, published, uploadParams, checkFile, delivery, show, purge
} from "@/lib/ibn-status";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const json=(data,status=200)=>Response.json(data,{status,headers});
async function read(req){
  check(req.headers.get("content-type")?.startsWith("application/json"),415);
  check(Number(req.headers.get("content-length") || 0)<=8192,413);
  const raw=await req.text();
  check(raw.length<=8192,413);
  let data;
  try{data=JSON.parse(raw)}catch{fail(400,"JSON जाँचें।")}
  check(data && typeof data==="object" && !Array.isArray(data));
  return data;
}
async function create(req,me,{db,stories}){
  requireStaff(me);
  const meta=await read(req), id=validId(meta.id);
  const ref=stories.doc(id);
  const s=draft(meta,me,id,Date.now());
  const form=s.mime?uploadParams(s):null;
  const result=await db.runTransaction(async tx=>{
    const old=(await tx.get(ref)).data();
    if(old){
      check(old.owner===me.id,409);
      if(old.state==="live" && old.expires>Date.now()) return {id};
      fail(409,"पिछला अपलोड अधूरा है। फिर से शुरू करें।");
    }
    const now=Date.now();
    const rows=await tx.get(stories.where("cleanupAt",">",now).limit(61));
    check(rows.size<60 && rows.docs.filter(d=>d.data().owner===me.id).length<12,
      429,"अपलोड सीमा पूरी हुई। कुछ देर बाद प्रयास करें।");
    tx.create(ref,form?s:{...s,...published(now)});
    return form?{id,form}:{id};
  });
  return json(result,201);
}
async function confirm(req,me,db,ref){
  requireStaff(me);
  const {fileId}=await read(req);
  check(typeof fileId==="string" && /^[\w-]{8,100}$/.test(fileId));
  const doc=(await ref.get()).data();
  check(doc?.owner===me.id && doc.mime,403);
  if(doc.state==="live" && doc.fileId===fileId && doc.expires>Date.now()) return json({id:ref.id});
  check(doc.state==="pending" && doc.cleanupAt>Date.now(),410);
  const f=await mediaStore().ik.files.get(fileId);
  check(f.fileId===fileId,422);
  checkFile(doc,f);
  await db.runTransaction(async tx=>{
    const s=(await tx.get(ref)).data();
    check(s?.state==="pending" && s.owner===me.id && s.cleanupAt>Date.now(),410);
    checkFile(s,f);
    tx.update(ref,published(Date.now(),fileId));
  });
  return json({id:ref.id},201);
}
async function feed(me,{db,stories}){
  const result=await stories.where("expires",">",Date.now()).orderBy("expires","desc").limit(60).get();
  const docs=result.docs.filter(d=>d.data().state==="live");
  let actors=[];
  if(me && docs.length){
    actors=await db.getAll(...docs.map(d=>d.ref.collection("events").doc(me.id)));
  }
  const serverTime=Date.now();
  return json({serverTime,stories:docs.map((d,i)=>show(d, !!actors[i]?.data()?.liked, me?.role === "admin" || me?.role === "author"))
    .filter(s=>s.expires>serverTime)});
}
async function listReports(me,stories){
  check(me?.role==="admin",403);
  const active=await stories.where("expires",">",Date.now()).limit(60).get();
  const reports=await Promise.all(active.docs.map(async d=>{
    const q=await d.ref.collection("events").where("kind","==","report").limit(50).get();
    if(d.data().expires<=Date.now()) return [];
    return q.docs.map(v=>({...v.data(),story:d.id,id:d.id+"_"+v.id}));
  }));
  return json({reports:reports.flat().sort((a,b)=>b.at-a.at)});
}
async function interact(req,me,db,ref,action,key){
  const events=ref.collection("events"), method=req.method;
  if(method==="GET" && action==="comments" && !key){
    const s=live((await ref.get()).data());
    const q=await events.where("kind","==","comment").limit(200).get();
    live(s);
    return json({comments:q.docs.map(v=>({...v.data(),id:v.id})).sort((a,b)=>a.at-b.at)});
  }
  check(me,401,"लॉग इन करें।");
  const person=events.doc(me.id);
  const body=method==="POST"?await read(req):{};
  const result=await db.runTransaction(async tx=>{
    const s=live((await tx.get(ref)).data());
    const actor=(await tx.get(person)).data() || {};
    const now=Date.now();
    const setActor=values=>tx.set(person,{kind:"actor",...values},{merge:true});
    if(!action && method==="DELETE"){
      check(permitted(me,s),403);
      tx.update(ref,{state:"deleting",expires:0,cleanupAt:now});
      return {hidden:true};
    }
    if(action==="likes" && !key && ["PUT","DELETE"].includes(method)){
      const liked=method==="PUT";
      if(!!actor.liked===liked) return {liked,likes:s.likes};
      check(now-(actor.lastLike||0)>=700,429,"थोड़ा रुकें।");
      const likes=Math.max(0,s.likes+(liked?1:-1));
      setActor({liked,lastLike:now});tx.update(ref,{likes});
      return {liked,likes};
    }
    if(action==="views" && !key && method==="PUT"){
      if(actor.seen || me.id===s.owner) return {views:s.views};
      setActor({seen:true});tx.update(ref,{views:s.views+1});
      return {views:s.views+1};
    }
    if(action==="comments" && method==="POST" && !key){
      const text=clean(body.body,400,true);
      const parent=body.parent?validId(body.parent):"";
      check(s.comments<200 && now-(actor.lastPost||0)>=4000 && (actor.posts||0)<20,
        429,"टिप्पणी सीमा पूरी हुई या आप बहुत जल्दी भेज रहे हैं।");
      if(parent){
        const p=(await tx.get(events.doc(parent))).data();
        check(p?.kind==="comment" && !p.parent,409,"मूल टिप्पणी उपलब्ध नहीं है।");
      }
      const id=uid();
      tx.create(events.doc(id),{kind:"comment",body:text,parent,name:me.name,actor:me.id,at:now});
      setActor({lastPost:now,posts:(actor.posts||0)+1});
      tx.update(ref,{comments:s.comments+1});
      return {id};
    }
    if(action==="comments" && method==="DELETE" && key){
      const c=events.doc(validId(key));
      const row=(await tx.get(c)).data();
      check(row?.kind==="comment",404,"टिप्पणी हट चुकी है।");
      check(row.actor===me.id || permitted(me,s),403);
      const replies=await tx.get(events.where("parent","==",key));
      const reports=await tx.get(events.where("kind","==","report"));
      const removed=new Set([key,...replies.docs.map(d=>d.id)]);
      tx.delete(c);
      for(const r of replies.docs) tx.delete(r.ref);
      for(const r of reports.docs) if(removed.has(r.data().target)) tx.delete(r.ref);
      tx.update(ref,{comments:Math.max(0,s.comments-removed.size)});
      return {removed:true};
    }
    if(action==="reports" && method==="POST" && !key){
      const reason=clean(body.reason,180,true);
      const target=body.target?validId(body.target):"";
      check((actor.flags||0)<5 && now-(actor.lastFlag||0)>5000,429,"रिपोर्ट सीमा पूरी हुई।");
      const item=target?(await tx.get(events.doc(target))).data():s;
      check(!target || item?.kind==="comment",404);
      const open=await tx.get(events.where("kind","==","report").limit(100));
      check(open.size<100,429);
      tx.create(events.doc(uid()),{kind:"report",target,reason,name:item.name,at:now,
        excerpt:(item.body || item.caption || item.mime || "").slice(0,200)});
      setActor({flags:(actor.flags||0)+1,lastFlag:now});
      return {reported:true};
    }
    fail(404,"यह सुविधा उपलब्ध नहीं है।");
  });
  return json(result);
}
async function handle(req,context){
  try{
    const {path}=await context.params;
    const [group,id,action,key]=path;
    const method=req.method;
    check(path.length<=4,404);
    if(group==="cleanup"){
      if (path.length !== 1)
  return json({ error: "Wrong path" }, 404);

if (method !== "POST")
  return json({ error: "Use POST" }, 405);

if (!isCron(req)) {
  const key = process.env.STATUS_CRON_SECRET || "";
  const auth = req.headers.get("authorization") || "";

  const reason =
    !key ? "ENV_MISSING" :
    key.trim().length < 32 ? "ENV_SHORT" :
    key !== key.trim() || /^Bearer\s/i.test(key) ? "ENV_FORMAT" :
    !auth ? "HEADER_MISSING" :
    !/^Bearer \S+$/.test(auth) ? "HEADER_FORMAT" :
    "SECRET_MISMATCH";

  console.warn("[status-cleanup]", reason);

  return json({ error: "Forbidden" }, 403);
}

if (new URL(req.url).searchParams.get("dryRun") === "1") {
  return json({ auth: "ok", dryRun: true });
}
      const {stories,db}=server();
      const due=await stories.where("cleanupAt","<=",Date.now()).orderBy("cleanupAt").limit(6).get();
      const runs=await Promise.allSettled(due.docs.map(d=>purge(db,d.ref)));
      const failed=runs.filter(r=>r.status==="rejected").length;
      const removed=runs.filter(r=>r.status==="fulfilled" && r.value).length;
      for(let i=0;i<runs.length;i++){
        if(runs[i].status!=="rejected") continue;
        console.error("Status cleanup failed",due.docs[i].id,runs[i].reason?.status || "retry");
        // Move failed work to the next cycle so one bad file cannot block the queue.
        await due.docs[i].ref.update({cleanupAt:Date.now()+240000}).catch(()=>{});
      }
      return json({checked:due.size,removed,failed},failed?503:200);
    }
    const ctx=server(),{db,stories}=ctx;
    if(group==="media" && method==="GET" && path.length===2){
      const s=live((await stories.doc(validId(id)).get()).data());
      return new Response(null,{status:307,headers:{...headers,Location:delivery(s)}});
    }
    const me=await authenticate(req,ctx);
    if(group==="session" && !id && method==="POST"){
      check(me,401);return json({profile:me});
    }
    if(group==="reports" && !id && method==="GET") return await listReports(me,stories);
    if(group==="reports" && id && !action && method==="DELETE"){
      check(me?.role==="admin" && /^[a-f0-9]{32}_[a-f0-9]{32}$/.test(id),403);
      const [story,event]=id.split("_");
      const ref=stories.doc(story), r=ref.collection("events").doc(event);
      await db.runTransaction(async tx=>{
        live((await tx.get(ref)).data());
        check((await tx.get(r)).data()?.kind==="report",404);
        tx.delete(r);
      });
      return json({ok:true});
    }
    check(group==="stories",404);
    if(!id && method==="GET") return await feed(me,ctx);
    if(!id && method==="POST") return await create(req,me,ctx);
    const ref=stories.doc(validId(id));
    if(action==="confirm" && !key && method==="POST") return await confirm(req,me,db,ref);
    return await interact(req,me,db,ref,action,key);
  }catch(e){
    if(e?.httpCode) return json({error:e.message},e.httpCode);
    console.error("Status API",e?.name,e?.status || e?.code || "unknown");
    return json({error:"सेवा से कनेक्ट नहीं हुआ। फिर कोशिश करें।"},503);
  }
}
export {handle as GET,handle as POST,handle as PUT,handle as DELETE};
