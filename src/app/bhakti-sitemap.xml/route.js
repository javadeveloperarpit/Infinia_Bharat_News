import {server} from "@/lib/ibn-status";
import {base} from "@/lib/bhakti-server";
import {isID} from "@/lib/bhakti";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(){
  const {db,stories}=server();
  const [current,tracks]=await Promise.all([
    stories.where("expires",">",Date.now()).select("state","created","expires").get(),
    db.collection("ibnBhajans").orderBy("created","desc").select("updated").limit(49000).get()
  ]);
  const tag=(path,ms)=>"<url><loc>"+base+path+"</loc>"+
    (Number.isFinite(ms)?"<lastmod>"+new Date(ms).toISOString()+"</lastmod>":"")+"</url>";
  const urls=[tag("/status"),tag("/bhajans")];
  for(const d of current.docs){
    const s=d.data();
    if(isID(d.id) && s.state==="live" && s.expires>Date.now())urls.push(tag("/status/"+d.id,s.created));
  }
  for(const d of tracks.docs)if(isID(d.id))urls.push(tag("/bhajans/"+d.id,d.data().updated));
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
    urls.join("\n")+"\n</urlset>",{headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=0, s-maxage=60"}});
}
