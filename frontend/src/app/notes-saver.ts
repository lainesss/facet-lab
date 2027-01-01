/** Write the shapes of the open dataset and say how it went. */
import type { SaveResult } from "../folder";

export function notesSaver(
  button: HTMLButtonElement,
  file: () => { saveNotes(): Promise<SaveResult> } | null,
  status: (message: string, kind: "success" | "error") => void,
): () => void {
  return () => {
    file()
      ?.saveNotes()
      .then((result) => {
        button.hidden = true;
        status(
          result === "saved"
            ? "Notes saved in the data folder."
            : "Notes downloaded. Put the file into the data folder.",
          "success",
        );
      })
      .catch((error: unknown) => {
        // The shapes are still on screen: offer to write them again.
        button.hidden = false;
        status(
          error instanceof Error ? error.message : "Could not save the notes.",
          "error",
        );
      });
  };
}
