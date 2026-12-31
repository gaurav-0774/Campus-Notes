import { useEffect, useState } from "react";
import { resolveFileUrl } from "../api/api.js";

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function Avatar({ name = "", src = "", size = "md", className = "" }) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const resolvedSrc = src ? resolveFileUrl(src) : "";
  const extraClass = className ? ` ${className}` : "";

  if (resolvedSrc && !imgFailed) {
    return (
      <img
        src={resolvedSrc}
        alt={name || "Student avatar"}
        className={`avatar avatar-img avatar-${size}${extraClass}`}
        draggable={false}
        onError={() => setImgFailed(true)}
      />
    );
  }

  return (
    <div
      className={`avatar avatar-initials avatar-${size}${extraClass}`}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}
