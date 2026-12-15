"use client";
import { useEffect, useState } from "react";
import { Spinner } from "./ui";

// Saves a PDF. On a phone it opens the share sheet (Save to Files, WhatsApp, Print...).
// On a computer it downloads the file. (Phone browsers just open PDFs and hide the save option.)
export default function PdfButton({ url, filename, label, className, prefetch = true, version = "" }: {
  url: string; filename: string; label: string; className: string; prefetch?: boolean; version?: string;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [again, setAgain] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.canShare === "function";

  async function load(): Promise<Blob> {
    const r = await fetch(url);
    if (!r.ok) throw new Error("PDF failed");
    return r.blob();
  }

  // Get the PDF ready before the tap, because phones only allow sharing right after a tap.
  useEffect(() => {
    setBlob(null); setAgain(false); setMsg("");
    if (!prefetch || !canShare) return;
    let live = true;
    load().then((b) => { if (live) setBlob(b); }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, version]);

  async function save() {
    setMsg("");
    let b = blob;
    let fresh = false;
    try {
      if (!b) { setBusy(true); b = await load(); setBlob(b); fresh = true; }
    } catch {
      setMsg("Could not make the PDF. Tap to retry");
      return;
    } finally {
      setBusy(false);
    }
    const file = new File([b], filename, { type: "application/pdf" });
    if (canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        setAgain(false);
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // you closed the share sheet
        if (fresh) { setAgain(true); return; } // the phone wants a fresh tap, and the PDF is ready now
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  return (
    <button onClick={save} disabled={busy} className={className}>
      {busy && <Spinner />}{msg || (again ? "Tap again to save" : label)}
    </button>
  );
}
