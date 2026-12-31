import { useEffect, useRef, useState } from "react";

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
  showUploadCta = false,
  onUploadClick,
}) {
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const containerRef = useRef(null);

  const courses = mergeOptions([], filterOptions?.courses);
  const subjects = mergeOptions([], filterOptions?.subjects);
  const years = mergeOptions(DEFAULT_YEARS, filterOptions?.years);

  const activeFilterCount =
    (filters.type ? 1 : 0) +
    (filters.course ? 1 : 0) +
    (filters.year ? 1 : 0) +
    (filters.subject ? 1 : 0) +
    (sort === "likes" ? 1 : 0);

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

  // Collapse filters cleanly if user taps outside the search & filter card
  useEffect(() => {
    if (!filtersExpanded) return undefined;
    function handleOutsidePointer(event) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setFiltersExpanded(false);
      }
    }
    document.addEventListener("pointerdown", handleOutsidePointer);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
    };
  }, [filtersExpanded]);

  return (
    <section
      ref={containerRef}
      className="card discovery-card"
      aria-label="Search and filter notes"
    >
      <div className="discovery-top-row">
        <div className="search-input-wrap">
          <svg
            className="search-icon"
            viewBox="0 0 24 24"
            width="17"
            height="17"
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
            placeholder="Search notes..."
            value={searchInput}
            onFocus={() => setFiltersExpanded(true)}
            onClick={() => setFiltersExpanded(true)}
            onChange={(e) => onSearchChange(e.target.value)}
            className={`search-input ${searchInput ? "has-clear" : ""}`}
          />
          <div className="search-right-controls">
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
            <button
              type="button"
              className={`filter-toggle-pill ${
                filtersExpanded ? "expanded" : ""
              } ${activeFilterCount > 0 ? "has-active" : ""}`}
              aria-label={
                filtersExpanded ? "Collapse filters" : "Expand filters"
              }
              aria-expanded={filtersExpanded}
              onClick={() => setFiltersExpanded((prev) => !prev)}
            >
              <svg
                viewBox="0 0 24 24"
                width="15"
                height="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="7" y1="12" x2="17" y2="12" />
                <line x1="10" y1="18" x2="14" y2="18" />
              </svg>
              {!filtersExpanded && activeFilterCount > 0 ? (
                <span
                  className="filter-count-badge"
                  aria-label={`${activeFilterCount} active filters`}
                >
                  {activeFilterCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {showUploadCta && onUploadClick ? (
          <button
            type="button"
            className="btn btn-primary btn-sm home-upload-btn"
            onClick={onUploadClick}
          >
            + Upload Note
          </button>
        ) : null}
      </div>

      {!filtersExpanded && chips.length > 0 ? (
        <div className="active-chips-row collapsed-chips-row">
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
        </div>
      ) : null}

      <div
        className={`filters-drawer ${filtersExpanded ? "expanded" : ""}`}
        aria-hidden={!filtersExpanded}
      >
        <div className="filters-drawer-inner">
          <div className="filters-grid">
            <select
              aria-label="Filter by type"
              value={filters.type}
              tabIndex={filtersExpanded ? 0 : -1}
              onChange={(e) => onFilterChange("type", e.target.value)}
            >
              <option value="">All Types</option>
              <option value="Notes">Notes</option>
              <option value="Question Paper">Question Paper</option>
            </select>

            <select
              aria-label="Filter by course"
              value={filters.course}
              tabIndex={filtersExpanded ? 0 : -1}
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
              tabIndex={filtersExpanded ? 0 : -1}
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
              tabIndex={filtersExpanded ? 0 : -1}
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
              tabIndex={filtersExpanded ? 0 : -1}
              onChange={(e) => onSortChange(e.target.value)}
            >
              <option value="newest">Sort: Newest</option>
              <option value="likes">Sort: Most liked</option>
            </select>
          </div>

          <div className="filters-drawer-actions">
            <span className="muted results-meta">
              {typeof total === "number"
                ? `${total} ${total === 1 ? "post" : "posts"} available`
                : ""}
            </span>
            <div className="filters-drawer-buttons">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                tabIndex={filtersExpanded ? 0 : -1}
                disabled={chips.length === 0}
                onClick={onClearAll}
              >
                Clear all
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                tabIndex={filtersExpanded ? 0 : -1}
                onClick={() => setFiltersExpanded(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
