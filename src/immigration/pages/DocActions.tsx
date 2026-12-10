/** On the case's Documents tab: uploading a file to a checklist line, and accepting or rejecting a file. */
import { Check, Upload, X } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import { type Case, type CaseDoc, docUrl, isStaff, type Slot } from "../data";
import { canReview, canUploadTo, REJECT_REASONS } from "../docs";
import { loadFile, UPLOAD_ACCEPT, UPLOAD_MAX_MB } from "../files";
import { useStore } from "../store";

/** "Upload file" on a checklist line: the applicant or employer on their own page, or the paralegal for them (what
 * they sent another way). */
export function UploadButton({ c, slot, onUploaded }: { c: Case; slot: Slot; onUploaded: (docId: string) => void }) {
  const { me, uploadDoc } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const errorId = useId();
  if (!canUploadTo(c, slot, me)) return null;

  const label = slot.status === "rejected" ? "Upload a new one" : slot.status === "needs_review" ? "Add a file" : "Upload file";
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setProblem("");
    const result = await uploadDoc(c.case_id, slot.slot, file);
    setBusy(false);
    if (input.current) input.current.value = "";
    if (result.ok) onUploaded(result.docId);
    else setProblem(result.problem);
  };

  return (
    <div className="upload">
      <input
        ref={input}
        type="file"
        accept={UPLOAD_ACCEPT}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => pick(event.target.files?.[0])}
      />
      <button
        type="button"
        className="button secondary small"
        disabled={busy}
        aria-describedby={problem ? errorId : undefined}
        aria-label={isStaff(me) ? `${label}: ${slot.label}, for the ${slot.uploaded_by}` : `${label}: ${slot.label}`}
        onClick={() => input.current?.click()}
      >
        <Upload size={13} /> {busy ? "Uploading…" : label}
      </button>
      <small className="muted">
        {isStaff(me) ? `For the ${slot.uploaded_by}. ` : ""}PDF, JPG or PNG, up to {UPLOAD_MAX_MB} MB.{isStaff(me) ? "" : " The firm checks it next."}
      </small>
      {problem && (
        <small className="field-error" id={errorId} role="alert">
          {problem}
        </small>
      )}
    </div>
  );
}

/** Accept the file, or reject it with a reason so the applicant or employer uploads a new one. */
export function ReviewBox({ c, doc }: { c: Case; doc: CaseDoc }) {
  const { me, reviewDoc } = useStore();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const reasonInput = useRef<HTMLInputElement>(null);
  if (!canReview(c, doc, me)) return null;

  const reject = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!reason.trim()) {
      reasonInput.current?.focus();
      return;
    }
    reviewDoc(c.case_id, doc.doc_id, false, reason);
  };

  if (!rejecting) {
    return (
      <div className="review-box">
        <b>Review this file</b>
        <span className="muted small">Check it's the right document, readable, complete and in the applicant's name.</span>
        <div className="row">
          <button type="button" className="button small" onClick={() => reviewDoc(c.case_id, doc.doc_id, true, "")}>
            <Check size={14} /> Accept
          </button>
          <button
            type="button"
            className="button secondary small"
            onClick={() => {
              setRejecting(true);
              setTimeout(() => reasonInput.current?.focus());
            }}
          >
            <X size={14} /> Reject
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="review-box" onSubmit={reject} noValidate aria-label="Reject this file">
      <label htmlFor="reject-reason">
        <b>Why is it rejected?</b>
        <span className="muted small block">The {doc.uploaded_by.replace("_", " ")} sees this and uploads a new one.</span>
      </label>
      <div className="reason-chips" role="group" aria-label="Common reasons">
        {REJECT_REASONS.map((r) => (
          <button type="button" key={r} className={reason === r ? "chip on" : "chip"} aria-pressed={reason === r} onClick={() => setReason(r)}>
            {r}
          </button>
        ))}
      </div>
      <input
        id="reject-reason"
        ref={reasonInput}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="Or type the reason"
        aria-invalid={tried && !reason.trim() ? true : undefined}
        aria-describedby={tried && !reason.trim() ? "reject-reason-error" : undefined}
      />
      {tried && !reason.trim() && (
        <small className="field-error" id="reject-reason-error">
          Say why, so they know what to send.
        </small>
      )}
      <div className="row">
        <button type="button" className="button secondary small" onClick={() => setRejecting(false)}>
          Cancel
        </button>
        <button type="submit" className="button small danger">
          <X size={14} /> Reject file
        </button>
      </div>
    </form>
  );
}

/** Where to show a file from: dummy-data for sample files, this browser's storage for uploads. */
export function useFileUrl(doc: CaseDoc): { url: string; missing: boolean } {
  const [local, setLocal] = useState<{ url: string; missing: boolean }>({ url: "", missing: false });
  useEffect(() => {
    if (!doc.local) return;
    let url = "";
    let live = true;
    loadFile(doc.doc_id)
      .then((blob) => {
        if (!live) return;
        if (!blob) return setLocal({ url: "", missing: true });
        url = URL.createObjectURL(blob);
        setLocal({ url, missing: false });
      })
      .catch(() => live && setLocal({ url: "", missing: true }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc.doc_id, doc.local]);
  return doc.local ? local : { url: docUrl(doc), missing: false };
}
