export const sectionName = "भक्ति और मार्गदर्शन";
export const genres = ["भजन", "आरती", "मंत्र", "कीर्तन", "प्रवचन", "कथा", "अन्य"];
export const isID = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
export const textOf = (s="", n=120) => {
  const t = String(s || "").replace(/\s+/g," ").trim();
  return t.length <= n ? t : Array.from(t).slice(0,n-1).join("").trimEnd()+"…";
};
export function statusTitle(s) {
  const label = s.mime?.startsWith("video/") ? "वीडियो" : s.mime ? "तस्वीर" : "सुविचार";
  return textOf(s.caption || s.source,76) || (s.topic+" • "+label);
}
export function directLink(raw,kind) {
  try {
    if(typeof raw!=="string" || raw.length>1600) return "";
    const u = new URL(raw.trim());
    if(u.protocol!=="https:" || u.username || u.password || u.port || u.hash ||
      u.search || /^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname) ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) ||
      /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|drive\.google\.com)$/i.test(u.hostname)) return "";
    const formats = {audio:/\.(mp3|m4a|ogg|wav|aac)$/i,video:/\.(mp4|webm)$/i,cover:/\.(jpe?g|webp|png)$/i};
    return formats[kind]?.test(u.pathname) ? u.href : "";
  } catch {return ""}
}
export function automaticCover(raw) {
  const src=directLink(raw,"video");
  if(!src)return "";
  const u=new URL(src);
  if(u.hostname!=="res.cloudinary.com" || !/^\/[^/]+\/video\/upload\//.test(u.pathname))return "";
  u.pathname=u.pathname.replace(/\.(mp4|webm)$/i,".jpg");
  return u.href;
}
export function parseTrack(input) {
  const short=(value,limit)=>typeof value==="string" && value.trim().length<=limit ? value.trim() : "";
  const kind=input?.kind;
  const url=["audio","video"].includes(kind) ? directLink(input?.url,kind) : "";
  const title=short(input?.title,120);
  const category=input?.category;
  const artist=short(input?.artist,90);
  const description=short(input?.description,1200);
  if(!title || !genres.includes(category))throw Error("शीर्षक और सही श्रेणी चुनें।");
  if(!url)throw Error("सीधा और स्थायी HTTPS मीडिया लिंक डालें। लिंक में ? या # नहीं होना चाहिए।");
  if(input?.cover!=null && typeof input.cover!=="string")throw Error("कवर की लिंक जाँचें।");
  if((input?.description && !description && String(input.description).trim()) ||
     (input?.artist && !artist && String(input.artist).trim()))throw Error("नाम या परिचय की लंबाई जाँचें।");
  const cover=input?.cover?.trim() ? directLink(input.cover,"cover") : (automaticCover(url) || "/bhakti-cover.jpg");
  if(!cover)throw Error("कवर के लिए JPG, PNG या WebP का सीधा HTTPS लिंक चाहिए।");
  return {title,artist,category,description,kind,url,cover};
}
