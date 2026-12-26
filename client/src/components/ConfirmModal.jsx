import { useEffect, useState } from "react";

export default function ConfirmModal({
  open,
  title,
  message,
  details = null,
  requiredText = "",
  requiredLabel = "",
  requiredPlaceholder = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  const [typedValue, setTypedValue] = useState("");

  useEffect(() => {
    if (!open) {
      setTypedValue("");
    }
  }, [open, requiredText]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !loading) {
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const expectedText = String(requiredText || "").trim();
  const needsTypedMatch = Boolean(expectedText);
  const typedMatches =
    !needsTypedMatch ||
    typedValue.trim().toLowerCase() === expectedText.toLowerCase();

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-modal-title" className="modal-title">
          {title}
        </h2>
        <p className="muted modal-message">{message}</p>

        {details ? <div className="confirm-details-box">{details}</div> : null}

        {needsTypedMatch ? (
          <div className="field" style={{ marginTop: "12px" }}>
            <label htmlFor="confirm-typed-input">
              {requiredLabel || `Type ${expectedText} to confirm`}
            </label>
            <input
              id="confirm-typed-input"
              type="text"
              autoComplete="off"
              placeholder={requiredPlaceholder || expectedText}
              value={typedValue}
              onChange={(event) => setTypedValue(event.target.value)}
              disabled={loading}
            />
          </div>
        ) : null}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
            onClick={onConfirm}
            disabled={loading || !typedMatches}
          >
            {loading ? "Please wait..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
