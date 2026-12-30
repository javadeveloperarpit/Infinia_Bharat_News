import {Music2} from "lucide-react";
import {notFound} from "next/navigation";
import {metadataFor,trackList} from "@/lib/bhakti-server";
import {isID} from "@/lib/bhakti";
import {LibraryGrid} from "@/components/bhakti/Collection";
import "@/components/bhakti/bhakti.css";

export const dynamic="force-dynamic";
export async function generateMetadata({searchParams}){
  const {after}=await searchParams;
  return metadataFor({title:"भजन और सत्संग",path:"/bhajans"+(isID(after)?"?after="+after:""),
    description:"भजन, आरती, मंत्र और प्रवचन का संग्रह। अपनी पसंद की रिकॉर्डिंग सुनें और साझा करें।"});
}
export default async function Bhajans({searchParams}){
  const {after}=await searchParams;
  if(after&&!isID(after))notFound();
  const list=await trackList(after);
  return <main className="container-news">
    <section className="ib-bhakti ib-archive">
      <header className="ib-hero"><div className="ib-kicker"><Music2 size={16}/> भक्ति संगीत</div>
        <h1>भजन और सत्संग</h1>
        <p>आरती की धुन से प्रवचन तक, अपनी पसंद से सुनें।</p>
        <div className="ib-tools"><a href="/status">आज के विचार देखें →</a></div></header>
      <LibraryGrid key={after||"start"} {...list} after={after}/>
    </section>
  </main>;
}
