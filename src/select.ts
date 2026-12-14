// Styled option menus for every select. The native element stays in place as
// the field, the form value and the accessible combobox; only its popup is
// replaced. Touch devices keep the system picker, which suits them better.
const menuPointer = window.matchMedia("(hover: hover) and (pointer: fine)");
const selectMenu = document.createElement("div");
selectMenu.className = "select-menu";
selectMenu.id = "selectMenu";
selectMenu.setAttribute("role", "listbox");
selectMenu.tabIndex = -1;
selectMenu.hidden = true;
let menuOwner: HTMLSelectElement | null = null;
let menuActive = -1;
let menuTyped = "";
let menuTypedAt = 0;

function menuOptions() {
  return Array.from(
    selectMenu.querySelectorAll<HTMLElement>('[role="option"]'),
  );
}
function setMenuActive(index: number, scroll = true) {
  const options = menuOptions();
  if (!options.length) return;
  const count = options.length;
  let next = ((index % count) + count) % count;
  const step = index >= menuActive ? 1 : -1;
  for (let tries = 0; tries < count; tries++) {
    if (options[next].getAttribute("aria-disabled") !== "true") break;
    next = (((next + step) % count) + count) % count;
  }
  menuActive = next;
  for (const [i, option] of options.entries())
    option.classList.toggle("is-active", i === next);
  menuOwner?.setAttribute("aria-activedescendant", options[next].id);
  if (scroll) options[next].scrollIntoView({ block: "nearest" });
}
function placeSelectMenu() {
  if (!menuOwner) return;
  const field = menuOwner.getBoundingClientRect();
  const gap = 6;
  const below = window.innerHeight - field.bottom - gap - 12;
  const above = field.top - gap - 12;
  const wanted = Math.min(selectMenu.scrollHeight + 2, 380);
  const up = below < Math.min(wanted, 200) && above > below;
  const height = Math.max(120, Math.min(wanted, up ? above : below));
  const width = Math.max(field.width, Math.min(220, window.innerWidth - 24));
  selectMenu.style.minInlineSize = width + "px";
  selectMenu.style.maxBlockSize = height + "px";
  const menuWidth = Math.max(width, selectMenu.offsetWidth);
  const left = Math.max(
    12,
    Math.min(field.left, window.innerWidth - menuWidth - 12),
  );
  selectMenu.style.left = left + "px";
  selectMenu.style.top =
    (up
      ? field.top - gap - Math.min(height, selectMenu.offsetHeight)
      : field.bottom + gap) + "px";
  selectMenu.dataset.side = up ? "top" : "bottom";
}
function closeSelectMenu() {
  if (!menuOwner) return;
  menuOwner.removeAttribute("aria-activedescendant");
  menuOwner.removeAttribute("data-menu-open");
  menuOwner.setAttribute("aria-expanded", "false");
  menuOwner = null;
  selectMenu.hidden = true;
  selectMenu.replaceChildren();
}
function optionParts(text: string) {
  // Keep the choice itself prominent; counts and qualifiers follow quietly.
  const [main, ...rest] = text.split(" · ");
  return [main, rest.join(" · ")];
}
function openSelectMenu(select: HTMLSelectElement) {
  if (menuOwner === select) return;
  closeSelectMenu();
  menuOwner = select;
  // A modal dialog renders above the page, so the menu must live inside it.
  (select.closest("dialog") || document.body).append(selectMenu);
  let group: HTMLElement | null = null;
  let index = 0;
  const add = (option: HTMLOptionElement, parent: HTMLElement) => {
    const item = document.createElement("div");
    item.id = "selectMenuOption" + index;
    item.dataset.index = String(option.index);
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(option.selected));
    if (option.disabled) item.setAttribute("aria-disabled", "true");
    const [main, meta] = optionParts(option.label || option.text);
    const label = document.createElement("span");
    label.className = "select-menu-label";
    label.textContent = main;
    item.append(label);
    if (meta) {
      const detail = document.createElement("small");
      detail.textContent = meta;
      item.append(detail);
    }
    parent.append(item);
    index++;
  };
  for (const child of Array.from(select.children)) {
    if (child instanceof HTMLOptGroupElement) {
      group = document.createElement("div");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", child.label);
      const heading = document.createElement("p");
      heading.textContent = child.label;
      group.append(heading);
      for (const option of Array.from(child.children))
        if (option instanceof HTMLOptionElement && !option.hidden)
          add(option, group);
      selectMenu.append(group);
    } else if (child instanceof HTMLOptionElement && !child.hidden)
      add(child, selectMenu);
  }
  selectMenu.setAttribute(
    "aria-label",
    select.getAttribute("aria-label") ||
      select.labels?.[0]?.childNodes[0]?.textContent?.trim() ||
      "Options",
  );
  selectMenu.hidden = false;
  select.setAttribute("aria-expanded", "true");
  select.setAttribute("aria-controls", selectMenu.id);
  select.dataset.menuOpen = "true";
  placeSelectMenu();
  const selected = menuOptions().findIndex(
    (o) => o.getAttribute("aria-selected") === "true",
  );
  menuActive = -1;
  setMenuActive(Math.max(0, selected));
}
function chooseMenuOption(item: HTMLElement | undefined) {
  const select = menuOwner;
  if (!select || !item || item.getAttribute("aria-disabled") === "true") return;
  const index = Number(item.dataset.index);
  closeSelectMenu();
  select.focus();
  if (select.selectedIndex === index) return;
  select.selectedIndex = index;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}
function menuSelect(target: EventTarget | null) {
  return menuPointer.matches &&
    target instanceof HTMLSelectElement &&
    !target.multiple &&
    target.size <= 1 &&
    !target.disabled
    ? target
    : null;
}

document.addEventListener(
  "mousedown",
  (event) => {
    const select = menuSelect(event.target);
    if (select && event.button === 0) {
      // Stop the system popup; focus and our own menu replace it.
      event.preventDefault();
      select.focus();
      if (menuOwner === select) closeSelectMenu();
      else openSelectMenu(select);
      return;
    }
    if (menuOwner && !selectMenu.contains(eventElement(event)))
      closeSelectMenu();
  },
  true,
);
selectMenu.addEventListener("mousedown", (event) => event.preventDefault());
selectMenu.addEventListener("click", (event) =>
  chooseMenuOption(
    eventElement(event)?.closest<HTMLElement>('[role="option"]') ?? undefined,
  ),
);
selectMenu.addEventListener("mousemove", (event) => {
  const item = eventElement(event)?.closest<HTMLElement>('[role="option"]');
  if (item) setMenuActive(menuOptions().indexOf(item), false);
});
document.addEventListener(
  "keydown",
  (event) => {
    const select = menuSelect(event.target);
    if (!select || event.altKey || event.ctrlKey || event.metaKey) return;
    const open = menuOwner === select;
    const key = event.key;
    if (!open) {
      if ([" ", "Enter", "ArrowDown", "ArrowUp"].includes(key)) {
        event.preventDefault();
        openSelectMenu(select);
      }
      return;
    }
    const options = menuOptions();
    if (key === "Escape" || key === "Tab") {
      if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
      closeSelectMenu();
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      setMenuActive(menuActive + (key === "ArrowDown" ? 1 : -1));
    } else if (key === "Home" || key === "End") {
      event.preventDefault();
      menuActive = key === "Home" ? -1 : options.length;
      setMenuActive(key === "Home" ? 0 : options.length - 1);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      chooseMenuOption(options[menuActive]);
    } else if (key.length === 1) {
      event.preventDefault();
      const now = Date.now();
      menuTyped =
        (now - menuTypedAt > 700 ? "" : menuTyped) + key.toLowerCase();
      menuTypedAt = now;
      const match = options.findIndex((o) =>
        (o.textContent || "").toLowerCase().startsWith(menuTyped),
      );
      if (match >= 0) {
        menuActive = match - 1;
        setMenuActive(match);
      }
    }
  },
  true,
);
document.addEventListener("focusout", (event) => {
  if (event.target === menuOwner) closeSelectMenu();
});
window.addEventListener("resize", closeSelectMenu);
document.addEventListener(
  "scroll",
  (event) => {
    if (menuOwner && event.target !== selectMenu) placeSelectMenu();
  },
  true,
);
