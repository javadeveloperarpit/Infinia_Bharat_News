import {redirect} from "next/navigation";
import Margdarshan from "@/components/margdarshan/Margdarshan";
import {sectionName,isID} from "@/lib/bhakti";
import {activeStories,metadataFor,trackList} from "@/lib/bhakti-server";
export const dynamic="force-dynamic";
export const metadata=metadataFor({path:"/status",title:sectionName,
  description:"आज के सुविचार और गीता की सीख पढ़ें। भजन, आरती और प्रवचन सुनें।"});
export default async function StatusPage({searchParams}){
  const {s}=await searchParams;
  if(isID(s))redirect("/status/"+s);
  const [stories,list]=await Promise.all([activeStories(),trackList("",6)]);
  return <main className="container-news">
    <Margdarshan full initialStories={stories} initialTracks={list.items} serverNow={Date.now()}/>
  </main>;
}
