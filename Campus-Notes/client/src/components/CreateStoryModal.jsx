import { useEffect, useState } from "react";
import { createStory } from "../api/api.js";
import { getFriendlyError, logDevError } from "../utils/errors.js";
import {
  compressStoryImage,
  formatStoryTag,
  getStoryGradientCss,
  STORY_CAPTION_MAX,
  STORY_GRADIENTS,
  STORY_SUBJECT_MAX,
  STORY_TAG_LABELS,
  STORY_TEXT_MAX,
} from "../utils/storyUtils.js";

function formatKb(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function CreateStoryModal({
  open,
  isOnline = true,
  myActiveCount = 0,
  dailyLimit = 5,
  onCreated,
  onClose,
}) {
  const [storyType, setStoryType] = useState("image"); // "image" | "text"
  const [imageFile, setImageFile] = useState(null);
  const [imageStats, setImageStats] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [compressing, setCompressing] = useState(false);

  const [text, setText] = useState("");
  const [bg, setBg] = useState("indigo");
  const [caption, setCaption] = useState("");
  const [tagLabel, setTagLabel] = useState("");
  const [tagSubject, setTagSubject] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setStoryType("image");
    setImageFile(null);
    setImageStats(null);
    setText("");
    setBg("indigo");
    setCaption("");
    setTagLabel("");
    setTagSubject("");
    setSubmitting(false);
    setProgress(0);
    setError("");
  }, [open]);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const limitReached = myActiveCount >= dailyLimit;
  const tagPreview = formatStoryTag({
    label: tagLabel,
    subject: tagSubject.trim(),
  });

  async function handleFileChange(event) {
    setError("");
    const picked = event.target.files?.[0];
    if (!picked) return;

    setCompressing(true);
    try {
      const compressed = await compressStoryImage(picked);
      setImageFile(compressed);
      setImageStats({
        originalBytes: picked.size,
        compressedBytes: compressed.size,
      });
    } catch (err) {
      logDevError("Story image compress", err);
      setImageFile(null);
      setImageStats(null);
      setError(getFriendlyError(err));
      event.target.value = "";
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting || compressing) return;
    setError("");

    if (!isOnline) {
      setError("Stories need an internet connection to post.");
      return;
    }
    if (limitReached) {
      setError(
        `You can post up to ${dailyLimit} active stories per day. Delete one or try again later.`
      );
      return;
    }

    const cleanCaption = caption.trim();
    const cleanSubject = tagSubject.trim();

    if (cleanCaption.length > STORY_CAPTION_MAX) {
      setError(`Caption cannot exceed ${STORY_CAPTION_MAX} characters.`);
      return;
    }
    if (cleanSubject.length > STORY_SUBJECT_MAX) {
      setError(`Subject tag cannot exceed ${STORY_SUBJECT_MAX} characters.`);
      return;
    }

    setSubmitting(true);
    setProgress(storyType === "image" ? 5 : 40);

    try {
      let data;
      if (storyType === "image") {
        if (!imageFile) {
          setError("Please choose a JPG, PNG, or WEBP image (max 5MB).");
          setSubmitting(false);
          setProgress(0);
          return;
        }

        const formData = new FormData();
        formData.append("type", "image");
        formData.append("image", imageFile);
        if (cleanCaption) formData.append("caption", cleanCaption);
        if (tagLabel) formData.append("tagLabel", tagLabel);
        if (cleanSubject) formData.append("tagSubject", cleanSubject);

        data = await createStory(formData, {
          isFormData: true,
          onProgress: (pct) => setProgress(pct),
        });
      } else {
        const cleanText = text.trim();
        if (!cleanText) {
          setError("Please write some text for your story.");
          setSubmitting(false);
          setProgress(0);
          return;
        }
        if (cleanText.length > STORY_TEXT_MAX) {
          setError(`Story text cannot exceed ${STORY_TEXT_MAX} characters.`);
          setSubmitting(false);
          setProgress(0);
          return;
        }

        data = await createStory(
          {
            type: "text",
            text: cleanText,
            bg,
            caption: cleanCaption,
            tag: {
              subject: cleanSubject,
              label: tagLabel,
            },
          },
          { isFormData: false }
        );
        setProgress(100);
      }

      onCreated?.(data.story);
    } catch (err) {
      logDevError("Create story", err);
      setError(getFriendlyError(err));
      setProgress(0);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop story-create-backdrop"
      role="presentation"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="modal-card modal-card-wide story-create-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-story-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-head" style={{ marginBottom: "10px" }}>
          <div>
            <h2 id="create-story-title" className="modal-title">
              Create Story
            </h2>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: "0.8rem" }}>
              Visible for 24 hours · Active today: {myActiveCount}/{dailyLimit}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={submitting}
          >
            Close
          </button>
        </div>

        <div className="segmented" role="tablist" aria-label="Story type">
          <button
            type="button"
            role="tab"
            aria-selected={storyType === "image"}
            className={`segmented-btn ${storyType === "image" ? "active" : ""}`}
            disabled={submitting}
            onClick={() => {
              setStoryType("image");
              setError("");
            }}
          >
            Image Story
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={storyType === "text"}
            className={`segmented-btn ${storyType === "text" ? "active" : ""}`}
            disabled={submitting}
            onClick={() => {
              setStoryType("text");
              setError("");
            }}
          >
            Text Story
          </button>
        </div>

        {!isOnline ? (
          <div className="info-banner" role="status">
            Stories need an internet connection. Reconnect to post.
          </div>
        ) : limitReached ? (
          <div className="info-banner" role="status">
            You reached the limit of {dailyLimit} active stories today. Delete
            one to share another.
          </div>
        ) : null}

        {error ? (
          <div className="status-banner error compact" role="alert">
            <p className="status-text">{error}</p>
          </div>
        ) : null}

        <form className="form" onSubmit={handleSubmit} noValidate>
          {storyType === "image" ? (
            <>
              <div className="story-preview-frame">
                {previewUrl ? (
                  <>
                    <img
                      src={previewUrl}
                      alt="Story preview"
                      className="story-preview-img"
                    />
                    {tagPreview || caption.trim() ? (
                      <div className="story-preview-overlay">
                        {tagPreview ? (
                          <span className="story-tag-chip">{tagPreview}</span>
                        ) : null}
                        {caption.trim() ? (
                          <p className="story-preview-caption">{caption.trim()}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <label className="story-preview-picker" htmlFor="story-image-input">
                    <span className="upload-icon-circle" aria-hidden="true">
                      +
                    </span>
                    <strong>
                      {compressing ? "Optimizing image..." : "Tap to choose an image"}
                    </strong>
                    <span className="muted">JPG, PNG, or WEBP (max 5MB)</span>
                  </label>
                )}
              </div>

              <div className="story-file-row">
                <label className="btn btn-secondary btn-sm" htmlFor="story-image-input">
                  {imageFile ? "Change Image" : "Select Image"}
                  <input
                    id="story-image-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    disabled={submitting || compressing}
                    className="sr-only"
                  />
                </label>
                {imageStats ? (
                  <span className="muted" style={{ fontSize: "0.78rem" }}>
                    {imageStats.compressedBytes < imageStats.originalBytes
                      ? `Optimized: ${formatKb(imageStats.originalBytes)} -> ${formatKb(imageStats.compressedBytes)}`
                      : `Size: ${formatKb(imageStats.compressedBytes)}`}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div
                className="story-preview-frame story-text-preview"
                style={{ background: getStoryGradientCss(bg) }}
              >
                {tagPreview ? (
                  <span className="story-tag-chip">{tagPreview}</span>
                ) : null}
                <p className="story-text-preview-body">
                  {text.trim() || "Write something quick for your classmates..."}
                </p>
                {caption.trim() ? (
                  <p className="story-preview-caption story-text-subcaption">
                    {caption.trim()}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <div className="label-between">
                  <label htmlFor="story-text-input">Story Text</label>
                  <span className="muted">
                    {text.length}/{STORY_TEXT_MAX}
                  </span>
                </div>
                <textarea
                  id="story-text-input"
                  rows={3}
                  maxLength={STORY_TEXT_MAX}
                  placeholder="e.g. DBMS viva moved to Lab 2 at 11 AM!"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (error) setError("");
                  }}
                  disabled={submitting}
                />
              </div>

              <div className="field">
                <label>Background Gradient</label>
                <div className="story-swatch-row" role="radiogroup" aria-label="Story gradient">
                  {STORY_GRADIENTS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`story-swatch ${bg === item.id ? "selected" : ""}`}
                      style={{ background: item.css }}
                      aria-label={item.label}
                      aria-checked={bg === item.id}
                      role="radio"
                      disabled={submitting}
                      onClick={() => setBg(item.id)}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="field">
            <div className="label-between">
              <label htmlFor="story-caption-input">Caption (optional)</label>
              <span className="muted">
                {caption.length}/{STORY_CAPTION_MAX}
              </span>
            </div>
            <input
              id="story-caption-input"
              type="text"
              maxLength={STORY_CAPTION_MAX}
              placeholder="Add a short note..."
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="field">
            <label>Tag (optional)</label>
            <div className="story-tag-options">
              {STORY_TAG_LABELS.map((option) => (
                <button
                  key={option || "none"}
                  type="button"
                  className={`story-tag-option ${tagLabel === option ? "active" : ""}`}
                  disabled={submitting}
                  onClick={() => setTagLabel(option)}
                >
                  {option || "None"}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="story-subject-input">Subject Tag (optional)</label>
            <input
              id="story-subject-input"
              type="text"
              maxLength={STORY_SUBJECT_MAX}
              placeholder="e.g. DBMS, Operating Systems"
              value={tagSubject}
              onChange={(e) => setTagSubject(e.target.value)}
              disabled={submitting}
            />
          </div>

          {submitting && progress > 0 ? (
            <div className="offline-progress-box" aria-live="polite">
              <div className="offline-progress-label">
                <span>Posting story...</span>
                <span>{progress}%</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || compressing || !isOnline || limitReached}
              title={
                !isOnline
                  ? "Stories need internet"
                  : limitReached
                    ? `Limit of ${dailyLimit} active stories reached`
                    : undefined
              }
            >
              {submitting ? "Posting..." : "Post Story"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
