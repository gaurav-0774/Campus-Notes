export const COURSE_SUGGESTIONS = [
  "B.Tech CSE",
  "B.Tech ECE",
  "BCA",
  "B.Sc IT",
  "B.Com",
  "BBA",
];

export const YEAR_OPTIONS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Postgrad",
];

export function normalizeDropdownOptions(options = []) {
  const result = [];
  for (const item of options) {
    if (typeof item === "string") {
      result.push({ value: item, label: item });
    } else if (item && typeof item === "object") {
      const value = item.value ?? "";
      const label = item.label ?? String(value);
      result.push({
        value: String(value),
        label: String(label),
        disabled: Boolean(item.disabled),
      });
    }
  }
  return result;
}

export function mergeOptionValues(base = [], dynamic = []) {
  const seen = new Set();
  const merged = [];
  for (const item of [...base, ...dynamic]) {
    const clean = String(item || "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
  }
  return merged;
}
