import {useAuth} from "@/context/AuthContext";
import {useQueryClient} from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";
import { useModalA11y } from "@/hooks/useModalA11y";
import { createPortal } from "react-dom";

const fieldStyle = {
  width: "100%",
  background: "#050505",
  border: "1px solid #222",
  color: "#fff",
  minWidth: 0,
  minHeight: 44,
  padding: "8px 12px",
  colorScheme: "dark",
  font: "400 16px/1.55 var(--font-body)",
  boxSizing: "border-box" as const,
};

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        id="feedback"
        onClick={() => setOpen(true)}
        className="zay-feedback-action pdx-glass-rebind display"
      >
        REPORT A BUG / SEND FEEDBACK
      </button>
      {open && <FeedbackModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function FeedbackModal({ onClose }: { onClose: () => void }) {
  const {user}=useAuth();
  const client=useQueryClient();
  const [inAppReplies,setInAppReplies]=useState(false);
  const [receipt,setReceipt]=useState<number|null>(null);
  const [form, setForm] = useState({
    category: "BUG",
    severity: "MEDIUM",
    message: "",
    steps: "",
    email: "",
  });
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const dialogRef = useModalA11y({ onClose });

  const update = (key: keyof typeof form, value: string) => setForm(prev => ({ ...prev, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus("sending");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          inAppReplies:Boolean(user && inAppReplies),
          pageUrl: window.location.href,
          userAgent: navigator.userAgent,
        }),
      });
      if (!res.ok) throw new Error("Feedback failed");
      const result=await res.json();
      setReceipt(result.receiptId ?? null);
      void client.invalidateQueries({queryKey:["/api/me/report-receipts"]});
      setForm(prev => ({ ...prev, message: "", steps: "" }));
      setStatus("sent");

    } catch {
      setStatus("error");
    }
  };

  // Portal to body: footer/main stacking (main z-index: 2, footer z-index: 1)
  // trapped fixed overlays on Darkroom and other full-bleed pages.
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Soft launch tech feedback"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 10050,
        background: "rgba(0,0,0,0.88)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div style={{
        background: "#0e0e12",
        border: "2px solid #00FFFF",
        maxWidth: 520,
        width: "100%",
        maxHeight: "min(90dvh, 720px)",
        overflowY: "auto",
        padding: "24px 16px",
        position: "relative",
        boxShadow: "0 24px 60px rgba(0,0,0,0.65), 0 0 0 1px #000",
      }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close feedback"
          style={{
            position: "absolute", top: 8, right: 8, width: 44, height: 44, display: "grid", placeItems: "center",
            background: "none", border: "none", color: "#888",
            fontSize: "1.2rem", cursor: "pointer", lineHeight: 1,
          }}
        ><X size={16} aria-hidden="true" /></button>
        <div className="display" style={{ color: "#00FFFF", font: '900 21px/1.05 "Barlow Semi Condensed", sans-serif', letterSpacing: ".015em", marginBottom: 16, marginRight: 40 }}>
          SOFT LAUNCH TECH FEEDBACK
        </div>
        <p style={{ color: "#aaa", font: "400 16px/1.55 var(--font-body)", marginBottom: 16 }}>
          Hit a broken button, weird mobile layout, wrong event detail, login issue, or confusing flow?
        </p>
        <form onSubmit={submit} style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0,1fr)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(180px, 100%),1fr))", gap: 8 }}>
            <select value={form.category} onChange={e => update("category", e.target.value)} style={fieldStyle} aria-label="Feedback category">
              <option value="BUG">Bug / broken thing</option>
              <option value="MOBILE">Mobile layout</option>
              <option value="DATA">Wrong event data</option>
              <option value="AUTH">Login/account</option>
              <option value="IDEA">Idea / polish</option>
            </select>
            <select value={form.severity} onChange={e => update("severity", e.target.value)} style={fieldStyle} aria-label="Feedback severity">
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="BLOCKER">Blocker</option>
            </select>
          </div>
          {user && <label><input type="checkbox" checked={inAppReplies} onChange={e=>setInAppReplies(e.target.checked)}/> Keep a receipt and receive private replies in my Zaylist inbox</label>}
          <input
            value={form.email}
            onChange={e => update("email", e.target.value)}
            aria-label="Email (optional)"
            placeholder="Email (optional)"
            type="email"
            style={fieldStyle}
          />
          <textarea
            value={form.message}
            onChange={e => update("message", e.target.value)}
            required
            aria-label="What happened?"
            rows={3}
            placeholder="What broke, looked weird, or felt confusing?"
            style={{ ...fieldStyle, resize: "vertical" }}
          />
          <textarea
            value={form.steps}
            onChange={e => update("steps", e.target.value)}
            aria-label="Steps to reproduce"
            rows={3}
            placeholder="Steps to reproduce, device/browser, or what you expected."
            style={{ ...fieldStyle, resize: "vertical" }}
          />
          <button
            type="submit"
            disabled={status === "sending"}
            className="btn-neon pdx-glass-rebind"
            style={{ minHeight: 44, font: '700 16px/1.15 "Barlow Semi Condensed", sans-serif', textTransform: "uppercase", letterSpacing: ".06em", justifyContent: "center", color: "#00FFFF", borderColor: "#00FFFF", opacity: status === "sending" ? 0.65 : 1 }}
          >
            {status === "sending" ? "SENDING..." : "SUBMIT FEEDBACK"}
          </button>
          {status === "sent" && <div className="display" style={{ color: "#D4FF00", fontSize: "0.78rem" }}>{receipt ? `Report #${receipt} received. Open your inbox for private replies.` : "Feedback received."}</div>}
          {status === "error" && <div className="display" style={{ color: "#FF0000", fontSize: "0.78rem" }}>That did not send. Please try once more.</div>}
        </form>
      </div>
    </div>,
    document.body,
  );
}

export default FeedbackModal;
