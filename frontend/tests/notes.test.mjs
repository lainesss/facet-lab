import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { loadSource } from "./load-source.mjs";

const { parseNotes, serializeNotes, setShapes, showsNotes, toStamp, isZoned } =
  await loadSource("notes/model");
const { NotesLayer } = await loadSource("notes/layer");
const { addFolder, openDataset } = await loadSource("datasets");

const panel = (id, column) => ({
  id,
  title: id,
  height: 1,
  series: [
    {
      id: `${id}-s`,
      column,
      label: column,
      mode: "line",
      axis: "left",
      color: "#2563eb",
    },
  ],
});
const layout = (...panels) => ({ panels, categoryMarkers: [] });
const shape = (id, panelId) => ({
  id,
  panel: panelId,
  axis: "left",
  kind: "rect",
  points: [
    ["2025-01-01T10:00:00.000", 1],
    ["2025-01-01T11:00:00.000", 2],
  ],
  comment: "drop",
});

test("notes survive the file, and keep every chart that still has a shape", () => {
  const notes = new Map();
  setShapes(notes, "pumps/01", layout(panel("a", "x")), [shape("one", "a")]);
  setShapes(notes, "pumps/01", layout(panel("b", "y")), [
    shape("one", "a"),
    shape("two", "b"),
  ]);
  const read = parseNotes(serializeNotes(notes)).get("pumps/01");
  assert.deepEqual(
    read.layout.panels.map(({ id }) => id),
    ["b", "a"],
  );
  assert.deepEqual(
    read.shapes.map(({ id, comment }) => [id, comment]),
    [
      ["one", "drop"],
      ["two", "drop"],
    ],
  );
  assert.equal(showsNotes(read.layout, read), true);
  assert.equal(showsNotes(layout(panel("a", "x")), read), false);
  assert.equal(
    showsNotes(layout(panel("b", "y"), panel("a", "z")), read),
    false,
  );
  assert.equal(showsNotes(null, read), false);
  setShapes(notes, "pumps/01", read.layout, []);
  assert.equal(notes.size, 0);
});

test("a foreign notes file is rejected or cleaned of unusable shapes", () => {
  assert.throws(() => parseNotes('{"presets":[]}'), /unknown format/);
  const bad = [
    { ...shape("x", "a"), id: '"><script>' },
    { ...shape("y", "a"), kind: "star" },
    { ...shape("z", "a"), points: [["soon", 1]] },
  ];
  const text = JSON.stringify({
    files: { f: { layout: layout(panel("a", "x")), shapes: bad } },
  });
  assert.equal(parseNotes(text).size, 0);
});

test("a time is written the way the data writes it", () => {
  for (const time of ["2025-03-05T10:20:30", "2025-03-05 10:20:30.500"]) {
    assert.equal(isZoned(time), false);
    const stamp = toStamp(Date.parse(time), false);
    assert.equal(
      stamp,
      new Date(Date.parse(time)).toLocaleString("sv-SE").replace(" ", "T") +
        stamp.slice(19),
    );
    assert.equal(Date.parse(stamp), Date.parse(time));
  }
  for (const time of ["2025-03-05T10:20:30Z", "2025-03-05T10:20:30+05:00"]) {
    assert.equal(isZoned(time), true);
    assert.equal(Date.parse(toStamp(Date.parse(time), true)), Date.parse(time));
  }
});

test("a dataset reads its notes, saves them, and leaves a broken file alone", async () => {
  const folder = (name, stored) => {
    const written = [];
    return {
      name,
      written,
      list: async () => [
        { path: "a.csv", file: new File(["time,x\n2025-01-01,1"], "a.csv") },
      ],
      read: async (file) => (file === "facet-lab.notes.json" ? stored : null),
      write: async (file, text) => {
        written.push([file, text]);
        return "saved";
      },
    };
  };
  const notes = new Map();
  setShapes(notes, "a", layout(panel("a", "x")), [shape("one", "a")]);
  const source = folder("noted", serializeNotes(notes));
  const opened = await openDataset(await addFolder(source));
  assert.equal(opened.notes.get("a").shapes[0].comment, "drop");
  await opened.saveNotes();
  assert.equal(source.written[0][0], "facet-lab.notes.json");

  const broken = folder("broken-notes", "{oops");
  const failed = await openDataset(await addFolder(broken));
  assert.match(failed.notesError, /facet-lab\.notes\.json was ignored/);
  await assert.rejects(failed.saveNotes(), /was ignored/);
  assert.deepEqual(broken.written, []);
});

test("a drag draws a shape that can be commented on and deleted", async () => {
  const window = new Window();
  const previous = globalThis.document;
  globalThis.document = window.document;
  try {
    const element = document.createElement("div");
    document.body.append(element);
    element.setPointerCapture = () => {};
    const area = {
      panel: "a",
      axis: "left",
      x: 0,
      y: 0,
      width: 500,
      height: 300,
    };
    const base = Date.parse("2025-01-01T00:00:00");
    let scale = 1;
    const saved = [];
    const layer = new NotesLayer(
      element,
      {
        areas: () => [area],
        toPixel: (_, [time, value]) => [((time - base) / 1000) * scale, value],
        toData: (_, [x, y]) => [base + x * 1000, y],
      },
      (shapes) => saved.push(shapes),
    );
    const pointer = (type, x, y) =>
      element.dispatchEvent(
        new window.PointerEvent(type, {
          button: 0,
          pointerId: 1,
          clientX: x,
          clientY: y,
          bubbles: true,
        }),
      );
    const drag = (from, to) => {
      pointer("pointerdown", ...from);
      pointer("pointermove", ...to);
      pointer("pointerup", ...to);
    };
    drag([10, 20], [110, 70]);
    assert.equal(saved.length, 0, "nothing is drawn without a tool");
    layer.setTool("rect");
    drag([10, 20], [12, 21]);
    assert.equal(saved.length, 0, "a click is not a shape");
    drag([10, 20], [900, 70]);
    const [drawn] = saved.at(-1);
    assert.deepEqual(drawn.points, [
      ["2025-01-01T00:00:10.000", 20],
      ["2025-01-01T00:08:20.000", 70],
    ]);
    const box = () => element.querySelector(".note-shape rect");
    assert.equal(box().getAttribute("width"), "490");
    scale = 2;
    layer.draw();
    assert.equal(box().getAttribute("width"), "980", "follows the zoom");

    let reached = 0;
    element.addEventListener("pointerdown", () => reached++);
    box().dispatchEvent(
      new window.PointerEvent("pointerdown", { button: 0, bubbles: true }),
    );
    assert.equal(reached, 0, "a press on a shape never starts a box zoom");

    box().dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const editor = element.querySelector(".note-editor");
    assert.equal(editor.hidden, false);
    const field = editor.querySelector("textarea");
    field.value = " pressure <drop> ";
    editor.querySelector('[data-note="done"]').click();
    assert.equal(saved.at(-1)[0].comment, "pressure <drop>");
    assert.equal(editor.hidden, true);
    assert.equal(
      element.querySelector(".note-shape title").textContent,
      "pressure <drop>",
    );

    box().dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    editor.querySelector('[data-note="delete"]').click();
    assert.deepEqual(saved.at(-1), []);
    assert.equal(box(), null);
  } finally {
    globalThis.document = previous;
    await window.happyDOM.close();
  }
});
