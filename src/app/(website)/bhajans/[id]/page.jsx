import {notFound} from "next/navigation";
import {readTrack,trackList,noIndex,metadataFor,structuredMedia} from "@/lib/bhakti-server";
import {TrackPlayer,Shelf} from "@/components/bhakti/Collection";
import "@/components/bhakti/bhakti.css";
export const dynamic="force-dynamic";
export async function generateMetadata({params}){
  const {id}=await params;
  const m=await readTrack(id);
  if(!m)return noIndex;
  return metadataFor({path:"/bhajans/"+id, title:m.title, cover:m.cover, video:m.kind==="video",
    description:[m.category,m.artist,m.description||m.title].filter(Boolean).join(" · ")});
}
export default async function Page({params}){
  const {id}=await params;
  const item=await readTrack(id);
  if(!item)notFound();
  const items=(await trackList("",7)).items.filter(t=>t.id!==id).slice(0,6);
  return <main className="container-news">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:structuredMedia({...item,path:"/bhajans/"+id})}}/>
    <section className="ib-bhakti ib-archive">
      <nav className="ib-crumb"><a href="/status">भक्ति और मार्गदर्शन</a> / <a href="/bhajans">भजन और सत्संग</a></nav>
      <TrackPlayer key={id} item={item} next={items[0]}/>
      <Shelf initial={items} skipFetch/>
    </section>
  </main>;
}
