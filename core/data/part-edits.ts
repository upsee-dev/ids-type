// 部品パレット（画数別の「難輸入部件」）を人ごとに編集した分。
//
// 既定の一覧（palettes.ts の DIFFICULT_COMPONENTS）は書き換えず、**差分だけ**を持つ。
// 既定の一覧が版で増えても、消した部品は消えたまま・足した部品は足したまま、新しい部品は出る。
//
// 置き場はアプリとシステムキーボードの共有領域（キー PART_EDITS_KEY）。形は JSON の文字列配列で、
// 1つが「操作・画数・TAB・部品」。キーボードの既存の文字列配列の読み出しでそのまま読める。
//   "+3\t龍"  … 3画に 龍 を足す（既定に無い部品だけ。足した順に末尾へ並ぶ）
//   "-1\t◟"  … 1画の既定の ◟ を出さない（既定にある部品だけ）
// Android は PartEdits.kt、iOS は PartEdits.swift が同じ規則で並べる（groupParts と同じ結果）。
import { DIFFICULT_COMPONENTS } from "./palettes.ts";

export const PART_EDITS_KEY = "katachi.partEdits.v1";
export const PART_GROUPS: readonly string[] = DIFFICULT_COMPONENTS.map(g => g.strokes);

const defaults = new Map(DIFFICULT_COMPONENTS.map(g => [g.strokes, [...g.parts]]));
export const defaultParts = (group: string): string[] => defaults.get(group) ?? [];

type Edit = { op: "+" | "-"; group: string; part: string };
const decode = (raw: unknown): Edit | null => {
  if (typeof raw !== "string") return null;
  const tab = raw.indexOf("\t");
  const op = raw[0], group = raw.slice(1, tab), part = raw.slice(tab + 1);
  if ((op !== "+" && op !== "-") || tab < 2 || !defaults.has(group) || [...part].length !== 1) return null;
  return { op, group, part };
};
const encode = (e: Edit) => `${e.op}${e.group}\t${e.part}`;

/**
 * 保存された値を正規の形にする。壊れた行・知らない画数・意味のない行（既定にある部品の「+」、
 * 既定に無い部品の「-」）・重複は捨てる。古い・壊れた値でもパレットが空にならない
 */
export function normalizePartEdits(value: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of (Array.isArray(value) ? value : []).map(decode)) {
    if (!e) continue;
    const isDefault = defaultParts(e.group).includes(e.part);
    if ((e.op === "+") === isDefault) continue;
    const key = `${e.group}\t${e.part}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(encode(e));
  }
  return out;
}

/** その画数で出す部品。既定から消した分を除き、足した分を足した順に末尾へ */
export function groupParts(group: string, edits: readonly string[]): string[] {
  const removed = new Set<string>(), added: string[] = [];
  for (const e of normalizePartEdits(edits)) {
    const { op, group: g, part } = decode(e)!;
    if (g !== group) continue;
    if (op === "-") removed.add(part); else added.push(part);
  }
  return [...defaultParts(group).filter(p => !removed.has(p)), ...added];
}

/** 部品を足す。既定にあって消していた部品なら戻す。すでに出ている部品なら何もしない */
export function addPart(edits: readonly string[], group: string, part: string): string[] {
  const list = normalizePartEdits(edits);
  if (!defaults.has(group) || [...part].length !== 1) return list;
  if (defaultParts(group).includes(part)) return list.filter(e => e !== `-${group}\t${part}`);
  return list.includes(`+${group}\t${part}`) ? list : [...list, `+${group}\t${part}`];
}

/** 部品を消す。既定の部品は「出さない」印を付け、足した部品は足したことを取り消す */
export function removePart(edits: readonly string[], group: string, part: string): string[] {
  const list = normalizePartEdits(edits);
  if (!defaultParts(group).includes(part)) return list.filter(e => e !== `+${group}\t${part}`);
  return list.includes(`-${group}\t${part}`) ? list : [...list, `-${group}\t${part}`];
}

/** その画数を既定の一覧に戻す */
export function resetGroup(edits: readonly string[], group: string): string[] {
  return normalizePartEdits(edits).filter(e => decode(e)!.group !== group);
}

/** 総画数から入れる画数の欄。13画以上は「13+」、画数が分からなければ null */
export function groupForStrokes(strokes: number | undefined): string | null {
  if (!strokes || strokes < 1) return null;
  const exact = String(strokes);
  return defaults.has(exact) ? exact : PART_GROUPS[PART_GROUPS.length - 1];
}

/** 入力欄に打った・貼った文字列から部品を取り出す（空白・ASCII を除き、1字ずつ・重複なし） */
export function partsFromText(text: string): string[] {
  return [...new Set([...text].filter(c => !/[\s\x00-\x7f]/.test(c)))];
}
