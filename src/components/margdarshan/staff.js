import { auth } from "@/lib/firebase/firebase";
import { call } from "./client";

export async function staffSession(){
  const user=auth.currentUser;
  if(!user)throw new Error("एडमिन पैनल में दोबारा लॉग इन करें।");
  const token=await user.getIdToken();
  const staff={staff:true,token};
  const data=await call("/session","POST",null,staff);
  if(!["admin","author"].includes(data?.profile?.role) || user!==auth.currentUser)
    throw new Error("स्टेटस प्रकाशित करने की अनुमति नहीं है।");
  return {...staff,profile:data.profile};
}
export function alertReaders(){
  try{localStorage.setItem("ibn.status.changed",String(Date.now()))}catch{}
}
function sendFile(file,form,progress,signal){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const payload=new FormData();
    for(const [key,value] of Object.entries(form))payload.append(key,String(value));
    payload.append("file",file);
    xhr.open("POST","https://upload.imagekit.io/api/v1/files/upload");
    xhr.timeout=300000;
    xhr.upload.onprogress=e=>{
      if(e.lengthComputable)progress(Math.round(100*e.loaded/e.total));
    };
    xhr.onload=()=>{
      let value;
      try{value=JSON.parse(xhr.responseText)}catch{value={}}
      if(xhr.status>=200 && xhr.status<300 && value.fileId)resolve(value.fileId);
      else reject(new Error("ImageKit पर अपलोड नहीं हुआ। फ़ाइल या अपलोड सेटिंग जाँचें।"));
    };
    xhr.onerror=xhr.ontimeout=()=>reject(new Error("नेटवर्क जाँचें।"));
    xhr.onabort=()=>reject(new Error("अपलोड रोका गया।"));
    signal.addEventListener("abort",()=>xhr.abort(),{once:true});
    if(signal.aborted)return reject(new Error("अपलोड रोका गया।"));
    xhr.send(payload);
  });
}
export async function publish(file,meta,session,progress,signal){
  signal.throwIfAborted();
  let prepared;
  try{
    prepared=await call("/stories","POST",
      {...meta,mime:file?.type||"",bytes:file?.size||0},session);
  }catch(e){
    if(e.status===409)e.restart=true;
    throw e;
  }
  if(!prepared.form)return prepared;
  let fileId;
  try{
    fileId=await sendFile(file,prepared.form,progress,signal);
  }catch(e){throw Object.assign(e,{restart:true})}
  signal.throwIfAborted();
  const current=await staffSession();
  signal.throwIfAborted();
  try{
    return await call("/stories/"+prepared.id+"/confirm","POST",{fileId},current);
  }catch(e){
    if(e.status && e.status<500)e.restart=true;
    throw e;
  }
}
