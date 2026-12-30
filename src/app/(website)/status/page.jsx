import Margdarshan from "@/components/margdarshan/Margdarshan";

export const metadata = {
  title: "मार्गदर्शन",
  description: "लेखकों के विचार, श्लोक, प्रेरक तस्वीरें और वीडियो।",
  robots: { index: false, follow: false },
  alternates: { canonical: "/status" },
};

export default function StatusPage() {
  return <main className="container-news"><Margdarshan full /></main>;
}
