import { expect, it } from "vitest";
import { addResult, oldestFirst, type UploadGroup } from "./uploadGroup";

const empty: UploadGroup<string> = { items: [], lastFileAt: null };
const first = addResult(empty, "a", 0, 1000, true, false);

it("uses a rolling three-minute window and preserves upload order", () => {
  const second = addResult(first, "b", 181000, 182000, true, false);
  expect(addResult(second, "c", 360000, 361000, true, false).items).toEqual(["a", "b", "c"]);
  expect(addResult(second, "d", 362001, 363000, true, false).items).toEqual(["d"]);
});

it("keeps a slow selection together even if the transfer takes over three minutes", () => {
  const slow = addResult(first, "b", 1200, 301000, true, false);
  expect(addResult(slow, "c", 1200, 601000, true, true).items).toEqual(["a", "b", "c"]);
});

it("starts fresh on reload and keeps text and URL submissions separate", () => {
  const note = addResult(first, "note", 2000, 3000, false, false);
  expect(note.items).toEqual(["note"]);
  for (const state of [empty, note]) {
    expect(addResult(state, "b", 4000, 5000, true, false).items).toEqual(["b"]);
  }
});

it("sorts each batch oldest first with stable ties and leaves earlier uploads first", () => {
  const batch = [
    { name: "new", lastModified: 300 },
    { name: "older-b", lastModified: 100 },
    { name: "older-a", lastModified: 100 },
  ];
  const sorted = oldestFirst(batch);
  expect(sorted.map(file => file.name)).toEqual(["older-b", "older-a", "new"]);
  expect(batch[0].name).toBe("new");
});
