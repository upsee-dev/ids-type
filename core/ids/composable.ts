import { IDC_ARITY } from "./operators.ts";
import { PLACEHOLDER } from "./normalize.ts";
import { WILD } from "./parse.ts";

/**
 * 「字を作る」に渡せる記述列か。検索欄の中身がかたち（⿰⿱…）で始まる**組み終わった1つの木**で、
 * 空き（＊）や仮の部品（①・？・私用領域）を含まないときだけ、その記述列を返す。
 * 組みかけ（⿰日 など）・部品だけ・2つ以上の木は null。
 */
export function composableIds(query: string): string | null {
  const tokens = [...query.trim()];
  if (!tokens.length || !IDC_ARITY.has(tokens[0])) return null;
  let need = 1;
  for (const [i, t] of tokens.entries()) {
    // 異体字セレクタは直前の部品に付くので、部品として数えない
    if (/^[︀-️\u{E0100}-\u{E01EF}]$/u.test(t)) { if (i > 0 && !IDC_ARITY.has(tokens[i - 1])) continue; return null; }
    if (need === 0) return null;
    if (/\s/.test(t) || t === WILD || PLACEHOLDER.test(t)) return null;
    need += (IDC_ARITY.get(t) ?? 0) - 1;
  }
  return need === 0 ? tokens.join("") : null;
}
