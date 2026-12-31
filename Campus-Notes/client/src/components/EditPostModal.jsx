import { useEffect, useState } from "react";
import { getFriendlyError, logDevError } from "../utils/errors.js";

export default function EditPostModal({
  post,
  onSave,
  onCancel,
}) {
  const [title, setTitle] = useState(post?.title || "");
  const [subject, setSubject] = useState(post?.subject || "");
  const [type, setType] = useState(post?.type || "Notes");
  const [tagsInput, setTagsInput] = useState((post?.tags || []).join(", "));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!post) return;
    setTitle(post.title || "");
    setSubject(post.subject || "");
    setType(post.type || "Notes");
    setTagsInput((post.tags || []).join(", "));
    setError("");
  }, [post]);

  useEffect(() => {
    if (!post) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !saving) {
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [post, saving, onCancel]);

  if (!post) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const trimmedTitle = title.trim();
    const trimmedSubject = subject.trim();
    if (!trimmedTitle || !trimmedSubject) {
      setError("Title and subject are required.");
      return;
    }

    const parsedTags = tagsInput
      .split(",")
      .map((item) => item.trim().replace(/^#+/, ""))
      .filter(Boolean);

    setSaving(true);
    try {
      await onSave(post, {
        title: trimmedTitle,
        subject: trimmedSubject,
        type,
        tags: parsedTags,
      });
    } catch (err) {
      logDevError("Edit post", err);
      setError(getFriendlyError(err));
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!saving) onCancel();
      }}
    >
      <div
        className="modal-card modal-card-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-post-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="section-head" style={{ marginBottom: "12px" }}>
          <h2 id="edit-post-title" className="modal-title">
            Edit Post
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            disabled={saving}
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
            <label>Material Type</label>
            <div className="segmented" role="radiogroup" aria-label="Edit post type">
              {["Notes", "Question Paper"].map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`segmented-btn ${type === option ? "active" : ""}`}
                  onClick={() => setType(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="edit-post-title-input">Title</label>
            <input
              id="edit-post-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="edit-post-subject">Subject</label>
            <input
              id="edit-post-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={80}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="edit-post-tags">Tags (comma-separated)</label>
            <input
              id="edit-post-tags"
              type="text"
              placeholder="e.g. Notes, DBMS, Unit 3, B.Tech CSE"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
            />
          </div>

          <div className="readonly-file-note">
            Attachment: <strong>{post.fileName}</strong> (file cannot be changed)
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onCancel}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
