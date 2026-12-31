import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { normalizeDropdownOptions } from "../utils/formOptions.js";
import { useDropdownMenu } from "../utils/useDropdownMenu.js";

function ChevronIcon({ open }) {
  return (
    <svg
      className={`cn-dropdown-chevron ${open ? "open" : ""}`}
      viewBox="0 0 20 20"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 7.5L10 12.5L15 7.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className="cn-option-check"
      viewBox="0 0 20 20"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 10.5L8.2 14L15.5 6" />
    </svg>
  );
}

export default function Combobox({
  id,
  name,
  value = "",
  onChange,
  options = [],
  placeholder = "",
  maxLength,
  disabled = false,
  required = false,
  active = true,
  tabIndex = 0,
  ariaLabel,
  className = "",
}) {
  const generatedId = useId();
  const controlId = id || `cn-combobox-${generatedId}`;
  const listboxId = `${controlId}-listbox`;

  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const menuRef = useRef(null);
  const optionRefs = useRef([]);

  const normalizedOptions = useMemo(
    () => normalizeDropdownOptions(options),
    [options]
  );

  const [open, setOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const currentText = String(value ?? "");
  const query = currentText.trim().toLowerCase();

  const visibleOptions = useMemo(() => {
    if (!isFiltering || !query) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(query) ||
        opt.value.toLowerCase().includes(query)
    );
  }, [normalizedOptions, isFiltering, query]);

  const showMenu = open && visibleOptions.length > 0 && !disabled;

  const closeMenu = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
    setIsFiltering(false);
  }, []);

  const { layout } = useDropdownMenu({
    open: showMenu,
    onClose: closeMenu,
    anchorRef: wrapRef,
    menuRef,
    optionCount: visibleOptions.length,
    controlId,
    active: active && !disabled,
  });

  useEffect(() => {
    if (!showMenu) return;
    if (activeIndex >= visibleOptions.length) {
      setActiveIndex(-1);
    }
  }, [showMenu, activeIndex, visibleOptions.length]);

  useEffect(() => {
    if (!showMenu || activeIndex < 0) return;
    const optionEl = optionRefs.current[activeIndex];
    if (optionEl && typeof optionEl.scrollIntoView === "function") {
      optionEl.scrollIntoView({ block: "nearest" });
    }
  }, [showMenu, activeIndex]);

  function openAllOptions() {
    if (disabled || !normalizedOptions.length) return;
    setIsFiltering(false);
    const matchIdx = normalizedOptions.findIndex(
      (opt) => opt.value.toLowerCase() === query
    );
    setActiveIndex(matchIdx >= 0 ? matchIdx : -1);
    setOpen(true);
  }

  function handleInputChange(event) {
    const nextValue = event.target.value;
    onChange?.(nextValue);
    if (disabled || !normalizedOptions.length) return;
    setIsFiltering(true);
    setOpen(true);
    setActiveIndex(-1);
  }

  function handleInputFocus() {
    if (disabled || !normalizedOptions.length) return;
    openAllOptions();
  }

  function handleInputClick() {
    if (disabled || !normalizedOptions.length) return;
    if (!open) {
      openAllOptions();
    }
  }

  function handleToggleButtonClick() {
    if (disabled || !normalizedOptions.length) return;
    if (showMenu) {
      closeMenu();
    } else {
      openAllOptions();
      inputRef.current?.focus({ preventScroll: true });
    }
  }

  function commitSelection(option) {
    if (!option || option.disabled) return;
    onChange?.(option.value);
    closeMenu();
    inputRef.current?.focus({ preventScroll: true });
  }

  function handleKeyDown(event) {
    if (disabled) return;

    if (event.key === "ArrowDown") {
      if (!normalizedOptions.length) return;
      event.preventDefault();
      if (!showMenu) {
        const list = isFiltering && query ? visibleOptions : normalizedOptions;
        if (!open) setIsFiltering(false);
        setOpen(true);
        setActiveIndex(list.length ? 0 : -1);
      } else {
        setActiveIndex((prev) =>
          prev < 0 ? 0 : (prev + 1) % visibleOptions.length
        );
      }
    } else if (event.key === "ArrowUp") {
      if (!normalizedOptions.length) return;
      event.preventDefault();
      if (!showMenu) {
        const list = isFiltering && query ? visibleOptions : normalizedOptions;
        if (!open) setIsFiltering(false);
        setOpen(true);
        setActiveIndex(list.length ? list.length - 1 : -1);
      } else {
        setActiveIndex((prev) =>
          prev < 0
            ? visibleOptions.length - 1
            : (prev - 1 + visibleOptions.length) % visibleOptions.length
        );
      }
    } else if (event.key === "Enter") {
      if (showMenu && activeIndex >= 0 && visibleOptions[activeIndex]) {
        event.preventDefault();
        commitSelection(visibleOptions[activeIndex]);
      } else if (open) {
        closeMenu();
      }
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
      }
    } else if (event.key === "Tab") {
      closeMenu();
    }
  }

  function handleBlur(event) {
    if (!open) return;
    const related = event.relatedTarget;
    if (
      related &&
      !wrapRef.current?.contains(related) &&
      !menuRef.current?.contains(related)
    ) {
      closeMenu();
    }
  }

  const hasSuggestions = normalizedOptions.length > 0;
  const activeOptionId =
    showMenu && activeIndex >= 0 ? `${controlId}-opt-${activeIndex}` : undefined;

  const menuNode =
    showMenu && typeof document !== "undefined"
      ? createPortal(
          <ul
            ref={menuRef}
            id={listboxId}
            role="listbox"
            data-custom-dropdown-menu="true"
            data-placement={layout?.placement || "bottom"}
            aria-label={ariaLabel || placeholder || "Suggestions"}
            className="cn-dropdown-menu"
            style={
              layout?.style || {
                position: "fixed",
                top: "-9999px",
                left: "-9999px",
                visibility: "hidden",
              }
            }
          >
            {visibleOptions.map((option, index) => {
              const isSelected = option.value.toLowerCase() === query && query !== "";
              const isActive = index === activeIndex;
              return (
                <li
                  key={`${option.value}-${index}`}
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  id={`${controlId}-opt-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  className={`cn-dropdown-option ${isSelected ? "selected" : ""} ${
                    isActive ? "active" : ""
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  onClick={() => commitSelection(option)}
                >
                  <span className="cn-option-label">{option.label}</span>
                  {isSelected ? <CheckIcon /> : null}
                </li>
              );
            })}
          </ul>,
          document.body
        )
      : null;

  return (
    <div
      ref={wrapRef}
      className={`cn-dropdown-wrap cn-combobox-wrap ${className}`.trim()}
    >
      <input
        ref={inputRef}
        id={controlId}
        name={name}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={showMenu}
        aria-controls={showMenu ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        autoComplete="off"
        placeholder={placeholder}
        maxLength={maxLength}
        value={currentText}
        disabled={disabled}
        required={required}
        tabIndex={tabIndex}
        className={hasSuggestions ? "cn-combobox-input has-toggle" : "cn-combobox-input"}
        onChange={handleInputChange}
        onFocus={handleInputFocus}
        onClick={handleInputClick}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      />
      {hasSuggestions ? (
        <button
          type="button"
          className="cn-combobox-toggle"
          tabIndex={-1}
          disabled={disabled}
          aria-label={showMenu ? "Hide suggestions" : "Show suggestions"}
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleToggleButtonClick}
        >
          <ChevronIcon open={showMenu} />
        </button>
      ) : null}
      {menuNode}
    </div>
  );
}
