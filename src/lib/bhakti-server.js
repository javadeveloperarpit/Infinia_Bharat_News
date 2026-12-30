import "server-only";
import {cache} from "react";
import {siteConfig} from "@/config/site";
import {server, show, types, mediaStore} from "@/lib/ibn-status";
import {isID, textOf, sectionName, sourceOf} from "@/lib/bhakti";

export const base=siteConfig.url.replace(/\/+$/,"");
export const absolute=path=>new URL(path,base+"/").href;
export const pathToStory=id=>"/status/"+id;
export const pathToTrack=id=>"/bhajans/"+id;
export const noIndex={title:"सामग्री उपलब्ध नहीं है",robots:{index:false,follow:false},openGraph:null,twitter:null};
export function metadataFor({path,title,description,cover="/bhakti-cover.jpg",expires,video=false}) {
  const url=absolute(path), image=absolute(cover);
  const summary=textOf(description || title,160);
  const robots={index:true,follow:true,"max-image-preview":"large","max-video-preview":-1};
  if(expires)robots.unavailable_after=new Date(expires).toUTCString().slice(5);
  return {
    title,description:summary,alternates:{canonical:url},robots,category:sectionName,
    openGraph:{type:video?"video.other":"website",siteName:siteConfig.name,
      url,locale:"hi_IN",title,description:summary,
      images:[{url:image,alt:title,...(expires?{width:1200,height:630}:{})}]},
    twitter:{card:"summary_large_image",title,description:summary,images:[image]}
  };
}
export const readStatus=cache(async id=>{
  if(!isID(id))return null;
  const doc=await server().stories.doc(id).get();
  const s=doc.data();
  if(!s || s.state!=="live" || !(s.expires>Date.now()))return null;
  if(s.mime && (!types.has(s.mime)||s.path!=="/ibn-status/"+id+"."+types.get(s.mime)))return null;
  return {raw:s, row:show(doc)};
});
export async function activeStories(){
  const q=await server().stories.where("expires",">",Date.now()).orderBy("expires","desc").limit(60).get();
  return q.docs.filter(d=>d.data().state==="live" && d.data().expires>Date.now()).map(d=>show(d));
}
export function previewSource(s){
  const expiresIn=Math.min(120, Math.floor((s.expires-Date.now())/1000)-1);
  if(!s.path || expiresIn<=0)return "";
  const {ik,urlEndpoint}=mediaStore();
  const src=s.path+(s.mime.startsWith("video/")?"/ik-thumbnail.jpg":"");
  return ik.helper.buildSrc({src,urlEndpoint,signed:true,expiresIn,
    transformation:[{width:1200,height:630,format:"jpg",quality:78}]});
}
export function trackRow(doc,me=null) {
  const {title,kind,url,cover,category,artist,description,created,updated,owner}=doc.data();
  return {id:doc.id,title,kind,url,cover,category,artist,description,created,updated,
    listenUrl:doc.data().listenUrl || "",
    ...(me ? {canEdit:me.role==="admin" || me.id===owner} : {})};
}
export const readTrack=cache(async id=>{
  if(!isID(id))return null;
  const doc=await server().db.collection("ibnBhajans").doc(id).get();
  return doc.exists?trackRow(doc):null;
});
export async function trackList(after="",size=24,me=null){
  const col=server().db.collection("ibnBhajans");
  let query=col.orderBy("created","desc");
  if(after){
    if(!isID(after))return {items:[],next:null};
    const cursor=await col.doc(after).get();
    if(!cursor.exists)return {items:[],next:null};
    query=query.startAfter(cursor);
  }
  const result=await query.limit(size+1).get();
  const items=result.docs.slice(0,size).map(d=>trackRow(d,me));
  return {items,next:result.size>size?items.at(-1).id:null};
}
export function structuredMedia({kind,title,description,created,url,cover,path,expires}) {
  const src=sourceOf(url,kind);
  const obj={"@context":"https://schema.org","@type":kind==="audio"?"AudioObject":kind==="video"?"VideoObject":"ImageObject",
    name:title,description:description||title,url:absolute(path),thumbnailUrl:[absolute(cover)],
    ...(src?.embed?{embedUrl:src.embed}:{contentUrl:absolute(url)}),uploadDate:new Date(created).toISOString(),inLanguage:"hi",
    ...(expires?{expires:new Date(expires).toISOString()}:{})};
  return JSON.stringify(obj).replace(/</g,"\\u003c");
}
