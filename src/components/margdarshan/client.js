import { commentsAuth } from "@/lib/firebase/firebase-comments";
import { signInToComments } from "@/services/comments/comments-auth.service";

export const api = "/api/margdarshan";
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
  if(!commentsAuth.currentUser && prompt) await signInToComments();
  const account=commentsAuth.currentUser;
  if(!account) return null;
  if(!force && cached?.account===account && cached.until>Date.now()) return cached;
  const token=await account.getIdToken();
  const data=await result(await fetch(api+"/session",{
    method:"POST",cache:"no-store",
    headers:{Authorization:"Bearer "+token}
  }));
  if(account!==commentsAuth.currentUser) throw new Error("खाता बदल गया।");
  cached={...data,token,account,until:Date.now()+120000};
  return cached;
}
export async function call(path,method="GET",body,session=null){
  if(method!=="GET" && !session) throw new Error("पहले लॉग इन करें।");
  const headers={};
  if(session) headers.Authorization="Bearer "+session.token;
  if(session?.staff) headers["x-ibn-panel"]="staff";
  if(body) headers["Content-Type"]="application/json";
  return result(await fetch(api+path,{method,headers,cache:"no-store",
    body:body?JSON.stringify(body):undefined}));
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
