import { readStatus } from "@/lib/bhakti-server";
import { delivery } from "@/lib/ibn-status";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req,{params}){
  const {id}=await params;
  const record=await readStatus(id);
  const headers={"Cache-Control":"private, no-store, max-age=0"};
  if(!record?.raw?.mime || record.raw.expires<=Date.now()+2000)
    return new Response(null,{status:404,headers});
  return new Response(null,{status:307,headers:{...headers,Location:delivery(record.raw)}});
}
