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

export default function Select({
  id,
  name,
  value = "",
  onChange,
  options = [],
  placeholder = "Select an option",
  disabled = false,
  required = false,
  active = true,
  size = "default",
  tabIndex = 0,
  ariaLabel,
  className = "",
}) {
  const generatedId = useId();
  const controlId = id || `cn-select-${generatedId}`;
  const listboxId = `${controlId}-listbox`;

  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const optionRefs = useRef([]);

  const normalizedOptions = useMemo(
    () => normalizeDropdownOptions(options),
    [options]
  );

  const selectedIndex = normalizedOptions.findIndex(
    (opt) => opt.value === String(value ?? "")
  );
  const selectedOption = selectedIndex >= 0 ? normalizedOptions[selectedIndex] : null;

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, []);

  const { layout } = useDropdownMenu({
    open,
    onClose: closeMenu,
    anchorRef: wrapRef,
    menuRef,
    optionCount: normalizedOptions.length,
    controlId,
    active: active && !disabled,
  });

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const optionEl = optionRefs.current[activeIndex];
    if (optionEl && typeof optionEl.scrollIntoView === "function") {
      optionEl.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex]);

  function findNextEnabledIndex(startIndex, delta) {
    if (!normalizedOptions.length) return -1;
    let idx = startIndex;
    for (let i = 0; i < normalizedOptions.length; i += 1) {
      idx = (idx + delta + normalizedOptions.length) % normalizedOptions.length;
      if (!normalizedOptions[idx].disabled) return idx;
    }
    return -1;
  }

  function openWithIndex(preferredIndex) {
    if (disabled || !normalizedOptions.length) return;
    let target = preferredIndex;
    if (
      target < 0 ||
      target >= normalizedOptions.length ||
      normalizedOptions[target]?.disabled
    ) {
      target = selectedIndex >= 0 ? selectedIndex : findNextEnabledIndex(-1, 1);
    }
    setActiveIndex(target);
    setOpen(true);
  }

  function commitSelection(option) {
    if (!option || option.disabled) return;
    onChange?.(option.value);
    closeMenu();
    triggerRef.current?.focus({ preventScroll: true });
  }

  function handleTriggerClick() {
    if (disabled) return;
    if (open) {
      closeMenu();
    } else {
      openWithIndex(selectedIndex);
    }
  }

  function handleKeyDown(event) {
    if (disabled) return;

    if (!open) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        openWithIndex(selectedIndex >= 0 ? selectedIndex : findNextEnabledIndex(-1, 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        openWithIndex(
          selectedIndex >= 0
            ? selectedIndex
            : findNextEnabledIndex(normalizedOptions.length, -1)
        );
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openWithIndex(selectedIndex);
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? -1 : prev, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        findNextEnabledIndex(prev < 0 ? normalizedOptions.length : prev, -1)
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(findNextEnabledIndex(-1, 1));
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(findNextEnabledIndex(normalizedOptions.length, -1));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (activeIndex >= 0 && normalizedOptions[activeIndex]) {
        commitSelection(normalizedOptions[activeIndex]);
      } else {
        closeMenu();
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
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

  const activeOptionId =
    open && activeIndex >= 0 ? `${controlId}-opt-${activeIndex}` : undefined;

  const menuNode =
    open && typeof document !== "undefined"
      ? createPortal(
          <ul
            ref={menuRef}
            id={listboxId}
            role="listbox"
            data-custom-dropdown-menu="true"
            data-placement={layout?.placement || "bottom"}
            aria-label={ariaLabel || placeholder}
            className={`cn-dropdown-menu ${size === "compact" ? "compact" : ""}`}
            style={
              layout?.style || {
                position: "fixed",
                top: "-9999px",
                left: "-9999px",
                visibility: "hidden",
              }
            }
          >
            {normalizedOptions.map((option, index) => {
              const isSelected = option.value === String(value ?? "");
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
                  aria-disabled={option.disabled || undefined}
                  className={`cn-dropdown-option ${isSelected ? "selected" : ""} ${
                    isActive ? "active" : ""
                  } ${option.disabled ? "disabled" : ""}`}
                  onMouseEnter={() => {
                    if (!option.disabled) setActiveIndex(index);
                  }}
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
      className={`cn-dropdown-wrap cn-select-wrap ${
        size === "compact" ? "compact" : ""
      } ${className}`.trim()}
    >
      <button
        ref={triggerRef}
        id={controlId}
        name={name}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        disabled={disabled}
        tabIndex={tabIndex}
        className={`cn-select-trigger ${open ? "open" : ""} ${
          !selectedOption ? "placeholder" : ""
        }`}
        onClick={handleTriggerClick}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      >
        <span className="cn-select-value">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronIcon open={open} />
      </button>
      {menuNode}
    </div>
  );
}
