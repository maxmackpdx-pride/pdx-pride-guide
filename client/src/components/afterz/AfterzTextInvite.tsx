import { useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { ShareIcon } from "@/components/icons/ShareIcon";

// This is an opaque invitation link, never an address, guest list or map pin.
// AuthModal preserves the same /map query across both registration and OAuth.
export function gatheringLink(id: string, sharePath = "/map") {
  const url = new URL(window.location.origin);
  url.pathname = new URL(sharePath, url).pathname;
  url.search = new URLSearchParams({ mode: "afterz", gathering: id }).toString();
  return url.href;
}

export default function AfterzTextInvite({id, title, sharePath}: {id:string; title:string; sharePath?:string}) {
  const url = gatheringLink(id, sharePath);
  const [text, setText] = useState(() => "Come to " + title + "! Request your spot on Zaylist.");
  const [status,setStatus] = useState("");
  const [manual,setManual] = useState(false);
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const sms = (ios ? "sms:&body=" : "sms:?body=") + encodeURIComponent([text.trim(),url].filter(Boolean).join("\n"));
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Invite link copied.");
      setManual(false);
    } catch {
      setStatus("Select and copy the link below.");
      setManual(true);
    }
  }
  async function share() {
    try {
      await navigator.share({ title, text: text.trim(), url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStatus("Sharing unavailable. Copy your link below.");
        setManual(true);
      }
    }
  }
  return <section className="az-text-invite" aria-label="Invite by text">
    <label>Your text
      <textarea maxLength={320} rows={2} value={text} onChange={e=>setText(e.target.value)} />
    </label>
    <p>Link included. Friends can join from your text. Keep the address private.</p>
    <a className="az-action az-primary" href={sms}><MessageCircle aria-hidden="true" size={18} />Text an invite</a>
    <div className="az-actions">
      <button type="button" className="az-action" onClick={()=>void copy()}><Copy aria-hidden="true" size={17}/>Copy link</button>
      {typeof navigator.share === "function" && <button type="button" className="az-action" onClick={()=>void share()}>
        <ShareIcon aria-hidden="true" size={17}/>Share
      </button>}
    </div>
    {status && <p role="status">{status}</p>}
    {manual && <label>Invite link<input readOnly value={url} onFocus={e=>e.currentTarget.select()}/></label>}
  </section>;
}
