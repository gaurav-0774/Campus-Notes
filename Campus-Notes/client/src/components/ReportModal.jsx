import { useEffect, useState } from "react";
import { getFriendlyError, logDevError } from "../utils/errors.js";

const REPORT_REASONS = [
  "Spam",
  "Copyrighted content",
  "Inappropriate",
  "Wrong or misleading",
  "Other",
];

export default function ReportModal({ target, onSubmit, onCancel }) {
  const [reason, setReason] = useState("Spam");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) return;
    setReason("Spam");
    setNote("");
    setError("");
    setSubmitting(false);
  }, [target]);

  useEffect(() => {
    if (!target) return undefined;
    function handleEscape(event) {
      if (event.key === "Escape" && !submitting) {
        onCancel();
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [target, submitting, onCancel]);

  if (!target) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const trimmedNote = note.trim();
    if (trimmedNote.length > 200) {
      setError("Details cannot exceed 200 characters.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(target, { reason, note: trimmedNote });
    } catch (err) {
      logDevError("Submit report", err);
      setError(getFriendlyError(err));
      setSubmitting(false);
    }
  }

  const targetLabel =
    target.type === "comment"
      ? "Comment"
      : target.type === "story_reply"
        ? "Reply"
        : target.type === "story"
          ? "Story"
          : "Post";

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!submitting) onCancel();
      }}
    >
      <div
        className="modal-card modal-card-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-head" style={{ marginBottom: "10px" }}>
          <div>
            <h2 id="report-modal-title" className="modal-title">
              Report {targetLabel}
            </h2>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {target.label}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            disabled={submitting}
          >
            Close
          </button>
        </div>

        {error ? (
          <div className="status-banner error compact" role="alert">
            <p className="status-text">{error}</p>
          </div>
        ) : null}

        <form className="form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label>Reason</label>
            <div className="report-reasons-list" role="radiogroup" aria-label="Report reason">
              {REPORT_REASONS.map((item) => (
                <label
                  key={item}
                  className={`reason-option ${reason === item ? "selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={item}
                    checked={reason === item}
                    onChange={() => setReason(item)}
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="field">
            <div className="label-between">
              <label htmlFor="report-note">Additional details (optional)</label>
              <span className="muted">{note.length}/200</span>
            </div>
            <textarea
              id="report-note"
              rows={3}
              maxLength={200}
              placeholder="Explain why this should be reviewed..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onCancel}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={submitting}
            >
              {submitting ? "Submitting..." : "Submit Report"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
