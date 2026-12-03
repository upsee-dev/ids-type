import Foundation

/// 部品パレットを人ごとに編集した分（アプリの設定で編集し、キーボードは読むだけ）。
/// core/data/part-edits.ts の groupParts と同じ規則: 既定から「-」の部品を除き、
/// 既定に無い「+」の部品を書かれた順に末尾へ足す。値は "+3\t龍" / "-1\t◟" の文字列配列。
enum PartEdits {
    static let key = "katachi.partEdits.v1"

    static func apply(group: String, defaults: [String], edits: [String]) -> [String] {
        var removed = Set<String>()
        var added: [String] = []
        for e in edits {
            guard let tab = e.firstIndex(of: "\t"), e.distance(from: e.startIndex, to: tab) >= 2 else { continue }
            let op = e[e.startIndex]
            guard String(e[e.index(after: e.startIndex)..<tab]) == group else { continue }
            let part = String(e[e.index(after: tab)...])
            guard part.unicodeScalars.count == 1 else { continue }
            if op == "-" && defaults.contains(part) { removed.insert(part) }
            if op == "+" && !defaults.contains(part) && !added.contains(part) { added.append(part) }
        }
        return defaults.filter { !removed.contains($0) } + added
    }
}
