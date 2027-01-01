/** The shared kit's confirmation dialog, built without React. */
export function confirmAction({
  title,
  message,
  confirmLabel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
}): Promise<boolean> {
  const dialog = document.createElement("dialog");
  dialog.className = "kit-confirm-dialog";
  dialog.setAttribute("role", "alertdialog");
  dialog.setAttribute("aria-labelledby", "confirm-title");
  dialog.setAttribute("aria-describedby", "confirm-message");
  dialog.innerHTML = `
    <div class="kit-confirm-content"><h2 id="confirm-title"></h2><p id="confirm-message"></p></div>
    <div class="kit-confirm-actions">
      <button type="button" class="kit-button kit-button--secondary kit-button--medium" data-answer="no">Cancel</button>
      <button type="button" class="kit-button kit-button--danger kit-button--medium" data-answer="yes"></button>
    </div>`;
  const find = (selector: string): HTMLElement => {
    const element = dialog.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Missing ${selector}`);
    return element;
  };
  find("h2").textContent = title;
  find("p").textContent = message;
  find('[data-answer="yes"]').textContent = confirmLabel;
  document.body.append(dialog);
  return new Promise((resolve) => {
    const answer = (yes: boolean): void => {
      dialog.close();
      dialog.remove();
      resolve(yes);
    };
    dialog.addEventListener("click", (event) => {
      // A click on the dialog itself is a click on the backdrop around it.
      if (event.target === dialog) answer(false);
      const chosen = (event.target as Element).closest("[data-answer]");
      if (chosen) answer(chosen.getAttribute("data-answer") === "yes");
    });
    dialog.addEventListener("cancel", () => {
      answer(false);
    });
    dialog.showModal();
    // The harmless answer gets the focus of a destructive question.
    find('[data-answer="no"]').focus();
  });
}
