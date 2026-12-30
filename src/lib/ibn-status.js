import "server-only";
import ImageKit from "@imagekit/nodejs";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

export const DAY = 86_400_000;
const FOLDER = "/ibn-status";
export const types = new Map([
  ["image/jpeg", "jpg"], ["image/webp", "webp"], ["image/png", "png"],
  ["video/mp4", "mp4"], ["video/webm", "webm"]
]);
const topics = ["विचार","गीता","प्रेरणा","भक्ति","जीवन","अन्य"];
const themes = ["sun","night","leaf","rose"];
export const uid = () => randomUUID().replaceAll("-", "");
export function fail(status, message){
  throw Object.assign(new Error(message), { httpCode: status });
}
export function check(ok, status = 400, message = "जानकारी जाँचें।"){
  if(!ok) fail(status, message);
}
export function validId(id){
  check(typeof id === "string" && /^[a-f0-9]{32}$/.test(id));
  return id;
}
export function clean(value, max, required = false){
  check(typeof value === "string");
  const s = value.trim();
  check(s.length <= max && (!required || !!s));
  return s;
}
export function server(){
  const e = process.env;
  const app = getApps().find(a => a.name === "[DEFAULT]") || initializeApp({
    credential: cert({
      projectId: e.FIREBASE_PROJECT_ID, clientEmail: e.FIREBASE_CLIENT_EMAIL,
      privateKey: e.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")
    })
  });
  const db = getFirestore(app);
  return {app, db, stories:db.collection("ibnStatuses")};
}
export function isCron(req){
  const secret = process.env.STATUS_CRON_SECRET;
  if(!secret || secret.length < 32) return false;
  const a = Buffer.from(req.headers.get("authorization") || "");
  const b = Buffer.from("Bearer " + secret);
  return a.length === b.length && timingSafeEqual(a,b);
}
export async function authenticate(req, {app,db}){
  const auth = req.headers.get("authorization");
  if(!auth) return null;
  const token = auth.match(/^Bearer (\S+)$/)?.[1];
  check(token,401,"फिर से लॉग इन करें।");
  const staff = req.headers.get("x-ibn-panel") === "staff";
  const verifier = staff ? getAuth(app) :
    (await import("@/lib/firebase/firebase-comments-admin")).commentsAdminAuth;
  const user = await verifier.verifyIdToken(token,true).catch(() => null);
  check(user,401,"लॉग इन दोबारा करें।");
  const id = createHash("sha256").update((staff?"staff:":"reader:")+user.uid).digest("hex");
  if(!staff){
    check(user.firebase?.sign_in_provider === "google.com" && user.email_verified,
      403,"Google से लॉग इन करें।");
    return {id,name:String(user.name || "पाठक").slice(0,70),role:"reader",photo:""};
  }
  const p = (await db.collection("users").doc(user.uid).get()).data();
  check(p?.status === "active" && ["admin","editor"].includes(p.role),
    403,"सक्रिय एडमिन या लेखक की अनुमति चाहिए।");
  const photo = String(p.photo || p.photoURL || "");
  return {id, name:String(p.name || user.name || "लेखक").slice(0,70),
    role:p.role === "admin" ? "admin":"author",
    photo:/^https:\/\//i.test(photo) && photo.length <= 640 ? photo : ""};
}
export function permitted(me,s){
  return me?.role === "admin" || (me?.role === "author" && me.id === s.owner);
}
export function requireStaff(me){
  check(["admin","author"].includes(me?.role),403,"सिर्फ एडमिन पैनल से प्रकाशित करें।");
}
export function live(s,now=Date.now()){
  check(s?.state==="live" && s.expires>now,410,"स्टेटस समाप्त हो गया है।");
  return s;
}
export function maxBytes(mime){
  return (mime.startsWith("video/") ? 15 : 4)*1024*1024;
}
export function mediaStore(){
  const {IMAGEKIT_PRIVATE_KEY:privateKey,IMAGEKIT_PUBLIC_KEY:publicKey,
    IMAGEKIT_URL_ENDPOINT:urlEndpoint} = process.env;
  check(privateKey && publicKey && urlEndpoint?.startsWith("https://"),503,"ImageKit सेटअप जाँचें।");
  return {ik:new ImageKit({privateKey,timeout:8000,maxRetries:1}), publicKey, urlEndpoint};
}
export function draft(meta, me, id, now){
  requireStaff(me);
  const {mime="",topic,theme} = meta;
  check(topics.includes(topic) && themes.includes(theme));
  check(mime==="" || types.has(mime));
  if(mime) check(Number.isSafeInteger(meta.bytes) && meta.bytes>0 && meta.bytes<=maxBytes(mime));
  return {owner:me.id, name:me.name, photo:me.photo, topic, theme, mime,
    caption:clean(meta.caption,mime?200:450,!mime), source:clean(meta.source,100),
    path:mime ? FOLDER+"/"+id+"."+types.get(mime):"", bytes:mime?meta.bytes:0, fileId:"",
    state:"pending",created:0,expires:0,cleanupAt:now+2*3600000,
    likes:0,comments:0,views:0};
}
export function published(now,fileId=""){
  return {state:"live",created:now,expires:now+DAY,cleanupAt:now+DAY,fileId};
}
export function uploadParams(s){
  const {ik,publicKey}=mediaStore();
  return {...ik.helper.getAuthenticationParameters(),publicKey,
    fileName:s.path.split("/").pop(),folder:FOLDER,overwrite:"false",
    useUniqueFileName:"false",isPrivateFile:"true"};
}
export function checkFile(s,f){
  check(f?.fileId && f.filePath===s.path && f.isPrivateFile===true && f.mime===s.mime
    && f.size===s.bytes && f.size<=maxBytes(s.mime),422,"मीडिया की जाँच पूरी नहीं हुई। फ़ाइल और सेटिंग जाँचें।");
}
export function delivery(s){
  const {ik,urlEndpoint}=mediaStore();
  const expiresIn=Math.min(900,Math.floor((s.expires-Date.now())/1000)-1);
  check(s.path && expiresIn>0,410,"मीडिया उपलब्ध नहीं है।");
  return ik.helper.buildSrc({urlEndpoint,src:s.path,signed:true,expiresIn});
}
function statusThumb(s) {
  if (!s.path || !s.mime) return "";
  const expiresIn = Math.floor((s.expires - Date.now()) / 1000) - 1;
  if (expiresIn < 1) return "";
  try {
    const { ik, urlEndpoint } = mediaStore();
    const src = s.mime.startsWith("video/")
      ? s.path + "/ik-thumbnail.jpg"
      : s.path;
    return ik.helper.buildSrc({
      urlEndpoint, src, signed: true, expiresIn: Math.min(900, expiresIn),
      transformation: [{ width: 360, height: 450 }]
    });
  } catch {
    console.warn("Status thumbnail unavailable");
    return "";
  }
}

export function show(doc, liked = false, staff = false) {
  const s = doc.data();
  const {owner,topic,theme,mime,caption,source,created,expires,likes,comments,views}=s;
  return {
    id: doc.id, owner, topic, theme, mime, caption, source,
    created, expires, likes, comments, views, liked,
    name: staff ? s.name : topic,
    thumb: statusThumb(s)
  };
}

// Claim first. A late upload confirmation cannot publish a file after cleanup has claimed it.
export async function purge(db,ref){
  const s = await db.runTransaction(async tx=>{
    const item = (await tx.get(ref)).data();
    if(!item || item.cleanupAt>Date.now() || item.expires>Date.now()) return null;
    tx.update(ref,{state:"deleting",expires:0});
    return item;
  });
  if(!s) return false;
  if(s.path){
    check(s.path===FOLDER+"/"+ref.id+"."+types.get(s.mime),500);
    const {ik}=mediaStore();
    let fileId=s.fileId;
    if(!fileId){
      // Upload succeeded but the browser never reached the confirmation request.
      const rows=await ik.assets.list({type:"file",path:FOLDER+"/",limit:1000});
      fileId=rows.find(row=>row.filePath===s.path)?.fileId;
      check(fileId || rows.length<1000,503,"Check ImageKit folder");
    }
    if(fileId) {
      try {await ik.files.delete(fileId)}
      catch(e){if(e?.status!==404) throw e}
    }
  }
  // Keep the parent until all children are gone. A failed run gets retried.
  for(let n=0;n<4;n++){
    const docs=await ref.collection("events").limit(350).get();
    if(docs.empty){await ref.delete();return true}
    const batch=db.batch();
    for(const d of docs.docs) batch.delete(d.ref);
    await batch.commit();
  }
  return false;
}
