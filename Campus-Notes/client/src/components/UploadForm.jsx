import { useEffect, useMemo, useState } from "react";
import { getFriendlyError, logDevError } from "../utils/errors.js";
import { normalizePickedFile } from "../utils/files.js";
import {
  COURSE_SUGGESTIONS,
  mergeOptionValues,
  YEAR_OPTIONS,
} from "../utils/formOptions.js";
import Combobox from "./Combobox.jsx";
import Select from "./Select.jsx";

const MAX_FILE_SIZE = 10 * 1024 * 1024;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadForm({
  user,
  isOnline = true,
  filterOptions,
  onUploaded,
  onQueueOffline,
  onCancel,
  onApiUnreachable,
  createPostFn,
}) {
  const courseSuggestions = useMemo(
    () => mergeOptionValues(COURSE_SUGGESTIONS, filterOptions?.courses),
    [filterOptions?.courses]
  );
  const subjectSuggestions = useMemo(
    () => mergeOptionValues([], filterOptions?.subjects),
    [filterOptions?.subjects]
  );
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [course, setCourse] = useState(user?.course || "");
  const [year, setYear] = useState(user?.year || "1st Year");
  const [type, setType] = useState("Notes");
  const [tags, setTags] = useState("");
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreviewUrl("");
      return undefined;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  function handleFileChange(event) {
    setError("");
    const picked = event.target.files?.[0];
    if (!picked) {
      setFile(null);
      return;
    }

    const normalized = normalizePickedFile(picked, { allowPdf: true });
    if (!normalized) {
      setFile(null);
      setError("Only PDF, JPG, PNG, and WEBP files are allowed.");
      event.target.value = "";
      return;
    }

    if (normalized.size > MAX_FILE_SIZE) {
      setFile(null);
      setError("File exceeds the 10MB limit. Please choose a smaller file.");
      event.target.value = "";
      return;
    }

    setFile(normalized);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!title.trim() || !subject.trim() || !course.trim() || !year.trim()) {
      setError("Please fill in title, subject, course, and year.");
      return;
    }

    if (!file) {
      setError("Please choose a PDF or image file (max 10MB).");
      return;
    }

    const payload = {
      title: title.trim(),
      subject: subject.trim(),
      course: course.trim(),
      year: year.trim(),
      type,
      tags: tags.trim(),
      file,
    };

    if (!isOnline) {
      setSubmitting(true);
      try {
        await onQueueOffline(payload);
      } catch (err) {
        logDevError("Queue offline upload", err);
        setError(getFriendlyError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const formData = new FormData();
    formData.append("title", payload.title);
    formData.append("subject", payload.subject);
    formData.append("course", payload.course);
    formData.append("year", payload.year);
    formData.append("type", payload.type);
    if (payload.tags) {
      formData.append("tags", payload.tags);
    }
    formData.append("file", payload.file);

    setSubmitting(true);
    try {
      const data = await createPostFn(formData);
      onUploaded(data.post);
    } catch (err) {
      logDevError("Upload post", err);
      const isTransientUploadFailure =
        err?.name === "ApiUnreachableError" ||
        err?.status === 502 ||
        err?.status === 503 ||
        err?.status === 504;

      if (isTransientUploadFailure) {
        try {
          await onQueueOffline(payload, { serverWaking: navigator.onLine });
          return;
        } catch (queueErr) {
          logDevError("Fallback offline outbox", queueErr);
          if (err?.name === "ApiUnreachableError") {
            onApiUnreachable(getFriendlyError(err));
          } else {
            setError(getFriendlyError(queueErr));
          }
          return;
        }
      }

      setError(getFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-label="Upload material">
      <div className="section-head">
        <div>
          <h1 className="auth-title">Share Study Material</h1>
          <p className="muted">
            Post notes or question papers (PDF or image, max 10MB).
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onCancel}
          disabled={submitting}
        >
          Back
        </button>
      </div>

      {!isOnline ? (
        <div className="info-banner" role="status">
          You are offline. Submitting will save this post to your{" "}
          <strong>Upload Outbox</strong> and publish it automatically when
          you&apos;re back online.
        </div>
      ) : null}

      {error ? (
        <div className="status-banner error compact" role="alert">
          <p className="status-text">{error}</p>
        </div>
      ) : null}

      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label>Material Type</label>
          <div className="segmented" role="radiogroup" aria-label="Post type">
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
          <label htmlFor="post-title">Title</label>
          <input
            id="post-title"
            name="title"
            type="text"
            placeholder="e.g. Unit 3 Normalization & B-Trees"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="post-subject">Subject</label>
          <Combobox
            id="post-subject"
            name="subject"
            placeholder="e.g. DBMS"
            value={subject}
            onChange={setSubject}
            options={subjectSuggestions}
            maxLength={80}
            ariaLabel="Subject"
            required
          />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="post-course">Course</label>
            <Combobox
              id="post-course"
              name="course"
              placeholder="e.g. B.Tech CSE"
              value={course}
              onChange={setCourse}
              options={courseSuggestions}
              maxLength={80}
              ariaLabel="Course"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="post-year">Year</label>
            <Select
              id="post-year"
              name="year"
              value={year}
              onChange={setYear}
              options={YEAR_OPTIONS}
              ariaLabel="Year"
              required
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="post-tags">Tags (optional, comma-separated)</label>
          <input
            id="post-tags"
            name="tags"
            type="text"
            placeholder="Defaults to type, subject, course, year"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="post-file">Attachment (PDF, JPG, PNG, or WEBP, max 10MB)</label>
          <label className="upload-dropzone" htmlFor="post-file">
            <input
              id="post-file"
              name="file"
              type="file"
              accept="application/pdf,.pdf,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="sr-only"
            />
            {file ? (
              <div className="upload-selected">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Selected preview"
                    className="upload-thumb"
                  />
                ) : (
                  <div className="pdf-pill-icon">PDF</div>
                )}
                <div className="upload-file-meta">
                  <strong>{file.name}</strong>
                  <span className="muted">{formatBytes(file.size)}</span>
                </div>
                <span className="change-link">Change file</span>
              </div>
            ) : (
              <div className="upload-placeholder">
                <span className="upload-icon-circle" aria-hidden="true">
                  +
                </span>
                <strong>Tap to choose a PDF or image</strong>
                <span className="muted">PDF, JPG, PNG, WEBP up to 10MB</span>
              </div>
            )}
          </label>
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-full"
          disabled={submitting}
        >
          {submitting
            ? isOnline
              ? "Uploading..."
              : "Saving to outbox..."
            : isOnline
              ? `Publish ${type}`
              : `Save ${type} to Outbox`}
        </button>
      </form>
    </section>
  );
}
