import {notFound} from "next/navigation";
import Margdarshan from "@/components/margdarshan/Margdarshan";
import {statusTitle} from "@/lib/bhakti";
import {readStatus,metadataFor,noIndex,structuredMedia} from "@/lib/bhakti-server";
export const dynamic="force-dynamic";

export async function generateMetadata({params}){
  const {id}=await params;
  const found=await readStatus(id);
  if(!found || found.row.expires<=Date.now())return noIndex;
  const s=found.row,path="/status/"+id;
  return metadataFor({path,title:statusTitle(s),description:[s.topic,s.caption,s.source]
    .filter(Boolean).join(" · "),cover:path+"/cover",video:s.mime.startsWith("video/"),expires:s.expires});
}
export default async function StatusDetail({params}){
  const {id}=await params;
  const found=await readStatus(id);
  if(!found || found.row.expires<=Date.now())notFound();
  const s=found.row,path="/status/"+id;
  return <main className="container-news">
    {s.mime && <script type="application/ld+json" dangerouslySetInnerHTML={{__html:
      structuredMedia({kind:s.mime.split("/")[0],title:statusTitle(s),description:s.caption || s.topic,
        created:s.created,expires:s.expires,path,cover:path+"/cover",url:path+"/media"})
    }}/>}
    <Margdarshan key={s.id} detailId={s.id} full initialStories={[s]} serverNow={Date.now()}/>
  </main>;
}
