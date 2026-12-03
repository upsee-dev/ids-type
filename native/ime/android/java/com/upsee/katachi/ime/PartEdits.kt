package com.upsee.katachi.ime

/**
 * 部品パレットを人ごとに編集した分（アプリの設定で編集し、キーボードは読むだけ）。
 * core/data/part-edits.ts の groupParts と同じ規則: 既定から「-」の部品を除き、
 * 既定に無い「+」の部品を書かれた順に末尾へ足す。値は "+3\t龍" / "-1\t◟" の文字列配列。
 */
object PartEdits {
    const val KEY = "katachi.partEdits.v1"

    fun apply(group: String, defaults: List<String>, edits: List<String>): List<String> {
        val removed = HashSet<String>()
        val added = ArrayList<String>()
        for (e in edits) {
            val tab = e.indexOf('\t')
            if (tab < 2 || e.substring(1, tab) != group) continue
            val part = e.substring(tab + 1)
            if (part.isEmpty() || part.codePointCount(0, part.length) != 1) continue
            when (e[0]) {
                '-' -> if (part in defaults) removed.add(part)
                '+' -> if (part !in defaults && part !in added) added.add(part)
            }
        }
        return defaults.filter { it !in removed } + added
    }
}
