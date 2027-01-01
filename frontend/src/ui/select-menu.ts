import { matchesSearch, searchRank, searchInput } from "./search";
const arrow =
  '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m5 7 5 5 5-5" /></svg>';
const gear =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>';
let sequence = 0;

/**
 * Keep native select values and change events; enhance the visible control.
 *
 * A select with `data-add-label` ends with that button, which fires `menu-add`.
 * One with `data-settings-label` gets a button per option, firing `menu-settings`
 * with the option value in `detail`. Its empty placeholder is not listed.
 */
export function installSelectMenus(root: HTMLElement): () => void {
  if (typeof MutationObserver === "undefined")
    return () => {
      /* No observer was installed. */
    };
  const menus = new Map<HTMLSelectElement, SelectMenu>();
  let active: SelectMenu | null = null;
  const close = () => {
    active?.close();
    active = null;
  };
  const refresh = () => {
    for (const [select, menu] of menus) {
      if (!root.contains(select)) {
        if (active === menu) close();
        menu.destroy();
        menus.delete(select);
      }
    }
    for (const select of root.querySelectorAll<HTMLSelectElement>("select")) {
      if (select.multiple || select.size > 1) continue;
      if (!menus.has(select))
        menus.set(
          select,
          new SelectMenu(
            select,
            (menu) => {
              if (active === menu) {
                close();
                return;
              }
              close();
              active = menu;
              menu.open();
            },
            () => {
              close();
            },
          ),
        );
      menus.get(select)?.sync();
    }
  };
  let scheduled = false;
  let disposed = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (!disposed) refresh();
    });
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["disabled", "selected"],
  });
  const events = new AbortController();
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (
        active &&
        event.target instanceof Node &&
        !active.contains(event.target)
      )
        close();
    },
    { capture: true, signal: events.signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && active) {
        event.preventDefault();
        active.focus();
        close();
      }
    },
    { signal: events.signal },
  );
  window.addEventListener("resize", close, { signal: events.signal });
  window.addEventListener(
    "scroll",
    (event) => {
      if (
        active &&
        event.target instanceof Node &&
        !active.popup.contains(event.target)
      )
        active.position();
    },
    { capture: true, signal: events.signal },
  );
  refresh();
  return () => {
    disposed = true;
    observer.disconnect();
    events.abort();
    close();
    for (const menu of menus.values()) menu.destroy();
    menus.clear();
  };
}

class SelectMenu {
  readonly popup = document.createElement("div");
  private readonly wrapper = document.createElement("div");
  private readonly button = document.createElement("button");
  private readonly label = document.createElement("span");
  private readonly search = searchInput("Search options…", "Search options");
  private readonly list = document.createElement("div");
  private readonly empty = document.createElement("p");
  private signature = "";
  private opened = false;
  private readonly accessibleName: string;

  constructor(
    private readonly select: HTMLSelectElement,
    toggle: (menu: SelectMenu) => void,
    private readonly dismiss: () => void,
  ) {
    const labelled =
      select.getAttribute("aria-label") ??
      Array.from(select.labels)
        .map((label) => {
          const copy = label.cloneNode(true) as HTMLElement;
          copy.querySelectorAll("select").forEach((control) => {
            control.remove();
          });
          return copy.textContent.trim();
        })
        .join(" ");
    this.accessibleName = labelled.trim() ? labelled : "Choose an option";
    const id = `select-menu-${++sequence}`;
    this.wrapper.className = "ui-select kit-select";
    select.before(this.wrapper);
    this.wrapper.append(select);
    select.classList.add("ui-select-native");
    select.setAttribute("aria-hidden", "true");
    select.tabIndex = -1;
    this.button.type = "button";
    this.button.className = "ui-select-trigger kit-select__trigger";
    this.button.setAttribute("role", "combobox");
    this.button.setAttribute("aria-label", this.accessibleName);
    this.button.setAttribute("aria-haspopup", "listbox");
    this.button.setAttribute("aria-expanded", "false");
    this.button.setAttribute("aria-controls", id);
    this.label.className = "ui-select-value";
    this.button.append(this.label);
    this.button.insertAdjacentHTML("beforeend", arrow);
    this.wrapper.append(this.button);
    this.popup.className = "ui-select-popover kit-select__menu";
    this.popup.setAttribute("popover", "manual");
    this.search.type = "search";
    this.search.className = "ui-select-search";
    this.search.placeholder = "Search options…";
    this.search.setAttribute(
      "aria-label",
      `Search ${this.accessibleName.toLowerCase()}`,
    );
    this.list.className = "ui-select-options";
    this.list.id = id;
    this.list.setAttribute("role", "listbox");
    this.list.setAttribute("aria-label", this.accessibleName);
    this.empty.className = "ui-select-empty";
    this.empty.textContent = "No matching options";
    this.empty.hidden = true;
    // A modal makes the rest of the document inert, including popovers mounted outside it.
    this.popup.append(this.search, this.list, this.empty);
    const addLabel = select.dataset.addLabel;
    if (addLabel) this.popup.append(this.addButton(addLabel));
    (select.closest("dialog") ?? document.body).append(this.popup);
    this.button.addEventListener("click", () => {
      toggle(this);
    });
    this.button.addEventListener("keydown", (event) => {
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        if (!this.opened) toggle(this);
        const options = this.visibleOptions();
        (event.key === "ArrowUp" || event.key === "End"
          ? options.at(-1)
          : options[0]
        )?.focus();
      }
    });
    this.search.addEventListener("input", () => {
      this.filter();
    });
    this.popup.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        this.moveAcross(event);
        return;
      }
      const options = this.visibleOptions();
      if (event.key === "Tab") {
        this.focus();
        this.dismiss();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const index = options.indexOf(
        document.activeElement as HTMLButtonElement,
      );
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? options.length - 1
            : event.key === "ArrowDown"
              ? Math.min(index + 1, options.length - 1)
              : Math.max(index - 1, 0);
      options[next]?.focus();
    });
    select.addEventListener("change", () => {
      this.sync();
    });
  }

  private addButton(label: string): HTMLButtonElement {
    const add = document.createElement("button");
    add.type = "button";
    add.className =
      "ui-select-add kit-button kit-button--secondary kit-button--medium";
    add.textContent = label;
    add.addEventListener("click", () => {
      this.act("menu-add");
    });
    return add;
  }

  /** Close first, so that a dialog or folder picker opens over a quiet page. */
  private act(name: string, detail?: string): void {
    this.focus();
    this.dismiss();
    this.select.dispatchEvent(new CustomEvent(name, { detail }));
  }

  /** The arrows left and right switch between an option and its settings. */
  private moveAcross(event: KeyboardEvent): void {
    const row = (event.target as HTMLElement).closest(".ui-select-row");
    const target = row?.querySelector<HTMLButtonElement>(
      event.key === "ArrowRight" ? ".ui-select-settings" : ".ui-select-option",
    );
    if (!target) return;
    event.preventDefault();
    target.focus();
  }

  sync(): void {
    const selected = this.select.selectedOptions.item(0);
    const value = selected?.textContent ?? "Choose an option";
    if (this.label.textContent !== value) this.label.textContent = value;
    this.button.title = value;
    if (this.button.disabled !== this.select.disabled)
      this.button.disabled = this.select.disabled;
    const signature = JSON.stringify(
      Array.from(this.select.options, (option) => [
        option.value,
        option.textContent,
        option.disabled,
        option.selected,
      ]),
    );
    if (signature === this.signature) return;
    this.signature = signature;
    this.search.hidden =
      this.select.options.length <= 6 &&
      !this.select.hasAttribute("data-searchable");
    this.list.replaceChildren();
    const settings = this.select.dataset.settingsLabel;
    for (const option of this.select.options) {
      // A hidden option is a placeholder: the field shows it, the list does not.
      if (option.hidden || (settings && !option.value)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = option.selected
        ? "ui-select-option kit-select__option kit-select__option--selected"
        : "ui-select-option kit-select__option";
      button.tabIndex = -1;
      button.disabled = option.disabled;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(option.selected));
      const text = document.createElement("span");
      text.textContent = option.textContent;
      button.append(text);
      button.title = option.textContent;
      if (option.selected)
        button.insertAdjacentHTML(
          "beforeend",
          '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m4 10 4 4 8-8" /></svg>',
        );
      button.addEventListener("click", () => {
        this.select.value = option.value;
        this.focus();
        this.dismiss();
        this.select.dispatchEvent(new Event("change", { bubbles: true }));
        this.sync();
      });
      if (!settings) {
        this.list.append(button);
        continue;
      }
      const row = document.createElement("div");
      row.className = "ui-select-row";
      row.setAttribute("role", "presentation");
      const open = document.createElement("button");
      open.type = "button";
      open.className = "ui-select-settings";
      open.tabIndex = -1;
      open.title = settings;
      open.setAttribute("aria-label", `${settings}: ${option.textContent}`);
      open.innerHTML = gear;
      open.addEventListener("click", () => {
        this.act("menu-settings", option.value);
      });
      row.append(button, open);
      this.list.append(row);
    }
    this.filter();
    if (this.opened) this.position();
  }

  private filter(): void {
    const query = this.search.value.trim().toLocaleLowerCase();
    let matches = 0;
    const ranked: { item: HTMLElement; rank: number; order: number }[] = [];
    for (const button of this.list.querySelectorAll<HTMLButtonElement>(
      ".ui-select-option",
    )) {
      const shown = matchesSearch(button.textContent, query);
      button.hidden = !shown;
      const row = button.closest<HTMLElement>(".ui-select-row");
      if (row) row.hidden = !shown;
      if (shown) matches++;
      const item = row ?? button;
      // The place in the select, so that clearing the search restores it.
      item.dataset.order ??= String(ranked.length);
      ranked.push({
        item,
        rank: searchRank(button.textContent, query),
        order: Number(item.dataset.order),
      });
    }
    ranked.sort(
      (left, right) => left.rank - right.rank || left.order - right.order,
    );
    this.list.append(...ranked.map(({ item }) => item));
    // An empty list with its own add button needs no explanation.
    this.empty.hidden =
      matches > 0 || (!query && Boolean(this.select.dataset.addLabel));
  }
  private visibleOptions(): HTMLButtonElement[] {
    return Array.from(
      this.popup.querySelectorAll<HTMLButtonElement>(
        ".ui-select-option:not([hidden]):not(:disabled), .ui-select-add",
      ),
    );
  }
  contains(node: Node): boolean {
    return this.wrapper.contains(node) || this.popup.contains(node);
  }
  focus(): void {
    this.button.focus();
  }
  open(): void {
    if (this.select.disabled) return;
    this.opened = true;
    this.search.value = "";
    this.filter();
    this.button.setAttribute("aria-expanded", "true");
    this.popup.showPopover();
    this.position();
    if (!this.search.hidden) this.search.focus();
    else
      (
        this.list.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
        this.visibleOptions().at(0)
      )?.focus();
  }
  close(): void {
    this.opened = false;
    this.button.setAttribute("aria-expanded", "false");
    this.popup.hidePopover();
  }
  position(): void {
    const bounds = this.button.getBoundingClientRect();
    // As wide as its field, so the list reads as a part of it.
    const width = bounds.width;
    const below = window.innerHeight - bounds.bottom - 12;
    const above = bounds.top - 12;
    const flip = below < 180 && above > below;
    const maxHeight = Math.min(340, Math.max(100, (flip ? above : below) - 6));
    this.popup.style.width = `${width}px`;
    this.popup.style.maxHeight = `${maxHeight}px`;
    this.list.style.maxHeight = `${Math.max(60, maxHeight - (this.search.hidden ? 16 : 62))}px`;
    this.popup.style.left = `${Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12))}px`;
    this.popup.style.top = `${flip ? Math.max(12, bounds.top - this.popup.offsetHeight - 6) : bounds.bottom + 6}px`;
  }
  destroy(): void {
    this.popup.remove();
  }
}
