import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DIFFICULT_COMPONENTS } from "../../core/data/palettes.ts";
import { addPart, defaultParts, groupForStrokes, groupParts, normalizePartEdits, partsFromText, removePart, resetGroup, PART_EDITS_KEY } from "../../core/data/part-edits.ts";
import { composableIds } from "../../core/ids/composable.ts";

test("palette edits keep a diff: removed defaults stay hidden, added parts follow in order", () => {
  for (const g of DIFFICULT_COMPONENTS) assert.deepEqual(groupParts(g.strokes, []), [...g.parts]);
  let edits = addPart([], "3", "龍");
  edits = addPart(edits, "3", "鬱");
  edits = removePart(edits, "3", "艹");
  assert.deepEqual(edits, ["+3\t龍", "+3\t鬱", "-3\t艹"]);
  const three = groupParts("3", edits);
  assert.ok(!three.includes("艹"));
  assert.deepEqual(three.slice(-2), ["龍", "鬱"]);
  assert.deepEqual(groupParts("1", edits), defaultParts("1"), "other groups are untouched");
  assert.deepEqual(addPart(edits, "3", "艹"), ["+3\t龍", "+3\t鬱"], "adding a default back clears its removal");
  assert.deepEqual(removePart(edits, "3", "龍"), ["+3\t鬱", "-3\t艹"], "removing an added part forgets it");
  assert.deepEqual(addPart(edits, "3", "龍"), edits, "no duplicates");
  assert.deepEqual(addPart(edits, "3", "扌"), edits, "a default already shown is a no-op");
  assert.deepEqual(resetGroup(edits, "3"), []);
});
test("stored values are normalized; corrupt or unknown rows never empty the palette", () => {
  assert.deepEqual(normalizePartEdits(null), []);
  assert.deepEqual(normalizePartEdits(["+3\t龍", "+3\t龍", "+99\t龍", "*3\t龍", "+3\t", "+3\t龍鳳", "+3\t扌", "-3\t龍", 5, "-13+\t龜"]), ["+3\t龍"]);
  assert.equal(PART_EDITS_KEY, "katachi.partEdits.v1");
  assert.deepEqual(partsFromText(" 龍a鳳\n龍 𠀋"), ["龍", "鳳", "𠀋"]);
  assert.deepEqual([groupForStrokes(1), groupForStrokes(12), groupForStrokes(13), groupForStrokes(30), groupForStrokes(0), groupForStrokes(undefined)], ["1", "12", "13+", "13+", null, null]);
});
test("Kotlin and Swift apply the same edits (fixed cases in ime/test/japanese.{kt,swift})", () => {
  const edits = ["+3\t龍", "-3\t艹", "+3\t扌", "-3\t龍", "+1\t𠀋", "+3\t鬱", "+3\t龍"];
  assert.deepEqual(groupParts("3", edits).slice(-2), ["龍", "鬱"]);
  for (const file of ["../ime/test/japanese.kt", "../ime/test/japanese.swift"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(src, /PartEdits\.apply/, file);
  }
});
test("only a finished description with a shape at its root can be composed", () => {
  assert.equal(composableIds("⿰亻哥"), "⿰亻哥");
  assert.equal(composableIds(" ⿱宀⿰日月 "), "⿱宀⿰日月");
  assert.equal(composableIds("⿲亻丨久"), "⿲亻丨久");
  assert.equal(composableIds("⿾可"), "⿾可");
  assert.equal(composableIds("⿺辶\u{E0101}禺"), "⿺辶\u{E0101}禺", "a variation selector rides on its part");
  for (const q of ["", "明", "⿰日", "⿰日月月", "⿰日＊", "⿰日①", "⿰日 月", "日⿰月", "⿰\u{E0101}日月"]) assert.equal(composableIds(q), null, q);
});
