const DEFAULT_YEARS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Postgrad",
];

function mergeOptions(base, dynamic = []) {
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

export default function FeedControls({
  searchInput,
  onSearchChange,
  filters,
  onFilterChange,
  sort,
  onSortChange,
  filterOptions,
  onClearAll,
  total,
}) {
  const courses = mergeOptions([], filterOptions?.courses);
  const subjects = mergeOptions([], filterOptions?.subjects);
  const years = mergeOptions(DEFAULT_YEARS, filterOptions?.years);

  const chips = [];
  if (searchInput.trim()) {
    chips.push({
      key: "search",
      label: `Search: "${searchInput.trim()}"`,
      onRemove: () => onSearchChange(""),
    });
  }
  if (filters.type) {
    chips.push({
      key: "type",
      label: `Type: ${filters.type}`,
      onRemove: () => onFilterChange("type", ""),
    });
  }
  if (filters.course) {
    chips.push({
      key: "course",
      label: `Course: ${filters.course}`,
      onRemove: () => onFilterChange("course", ""),
    });
  }
  if (filters.year) {
    chips.push({
      key: "year",
      label: `Year: ${filters.year}`,
      onRemove: () => onFilterChange("year", ""),
    });
  }
  if (filters.subject) {
    chips.push({
      key: "subject",
      label: `Subject: ${filters.subject}`,
      onRemove: () => onFilterChange("subject", ""),
    });
  }
  if (sort === "likes") {
    chips.push({
      key: "sort",
      label: "Sort: Most liked",
      onRemove: () => onSortChange("newest"),
    });
  }

  return (
    <section className="card discovery-card" aria-label="Search and filter notes">
      <div className="search-input-wrap">
        <svg
          className="search-icon"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          aria-label="Search notes by title, subject, or tags"
          placeholder="Search title, subject, or tags..."
          value={searchInput}
          onChange={(e) => onSearchChange(e.target.value)}
          className="search-input"
        />
        {searchInput ? (
          <button
            type="button"
            className="search-clear-btn"
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
          >
            ×
          </button>
        ) : null}
      </div>

      <div className="filters-grid">
        <select
          aria-label="Filter by type"
          value={filters.type}
          onChange={(e) => onFilterChange("type", e.target.value)}
        >
          <option value="">All Types</option>
          <option value="Notes">Notes</option>
          <option value="Question Paper">Question Paper</option>
        </select>

        <select
          aria-label="Filter by course"
          value={filters.course}
          onChange={(e) => onFilterChange("course", e.target.value)}
        >
          <option value="">All Courses</option>
          {courses.map((course) => (
            <option key={course} value={course}>
              {course}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by year"
          value={filters.year}
          onChange={(e) => onFilterChange("year", e.target.value)}
        >
          <option value="">All Years</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by subject"
          value={filters.subject}
          onChange={(e) => onFilterChange("subject", e.target.value)}
        >
          <option value="">All Subjects</option>
          {subjects.map((subject) => (
            <option key={subject} value={subject}>
              {subject}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort posts"
          value={sort}
          onChange={(e) => onSortChange(e.target.value)}
        >
          <option value="newest">Sort: Newest</option>
          <option value="likes">Sort: Most liked</option>
        </select>
      </div>

      {chips.length > 0 ? (
        <div className="active-chips-row">
          <div className="chips-list" aria-label="Active filters">
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className="filter-chip"
                onClick={chip.onRemove}
                title="Remove filter"
              >
                <span>{chip.label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm clear-all-btn"
            onClick={onClearAll}
          >
            Clear all
          </button>
        </div>
      ) : null}

      {typeof total === "number" ? (
        <div className="results-meta muted">
          {total} {total === 1 ? "post" : "posts"} available
        </div>
      ) : null}
    </section>
  );
}
