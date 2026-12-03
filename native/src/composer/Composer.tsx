// 「字を作る」: 検索欄で組んだ記述列（⿰亻哥 など）から、Unicode に無い字でも字形を描く。
//
// 描くのは han-compose（MIT）。ブラウザの API を使うので Hermes では動かず、見えない WebView の
// 中で動かす（composerHtml.ts は scripts/build-composer.mjs が書き出す）。部品の輪郭は作者の公開
// export から**字を作るときだけ**必要な分を読み込む（同梱すると約146MBになるため）。
// 送るのは記述列から決まるファイル名だけで、入力した文章や端末の情報は送らない。
//
// 作った字は文字コードを持たないので文字としては打てない。画像（PNG）としてコピー・共有し、
// 記述列（IDS）は文字としてコピーできる。
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { SvgXml } from "react-native-svg";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { COMPOSER_HTML } from "./composerHtml";
import { readableIds } from "../core/ids/operators";
import { fontFor, type Theme } from "../theme";
import { haptic } from "../feedback";

export type ComposerStyle = "sans" | "serif";
export type Composed =
  | { ok: true; svg: string; png?: string; kanjivg: boolean; approximate: string[] }
  | { ok: false; error: string };
export type ComposerHandle = { compose: (ids: string, style: ComposerStyle, png?: number) => Promise<Composed> };

const TIMEOUT_MS = 45_000;
const PNG_SIZE = 512;

/** 見えない WebView。一度開いたら残し、読み込んだ部品を次の字でも使い回す */
export const ComposerHost = forwardRef<ComposerHandle>(function ComposerHost(_, ref) {
  const view = useRef<WebView>(null);
  const ready = useRef(false);
  const queue = useRef<string[]>([]);
  const pending = useRef(new Map<number, (r: Composed) => void>());
  const next = useRef(1);

  useImperativeHandle(ref, () => ({
    compose: (ids, style, png) =>
      new Promise<Composed>(resolve => {
        const id = next.current++;
        const timer = setTimeout(() => {
          pending.current.delete(id);
          resolve({ ok: false, error: "timeout" });
        }, TIMEOUT_MS);
        pending.current.set(id, r => { clearTimeout(timer); resolve(r); });
        const message = JSON.stringify({ id, ids, style, png });
        if (ready.current) view.current?.postMessage(message);
        else queue.current.push(message);
      }),
  }), []);

  const onMessage = (event: WebViewMessageEvent) => {
    let data: { ready?: boolean; id?: number } & Record<string, unknown>;
    try { data = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (data.ready) {
      ready.current = true;
      for (const m of queue.current.splice(0)) view.current?.postMessage(m);
      return;
    }
    const done = typeof data.id === "number" ? pending.current.get(data.id) : undefined;
    if (!done) return;
    pending.current.delete(data.id!);
    done(data.ok ? (data as unknown as Composed) : { ok: false, error: String(data.error ?? "error") });
  };

  return (
    <View style={styles.hidden} pointerEvents="none">
      <WebView
        ref={view}
        source={{ html: COMPOSER_HTML, baseUrl: "https://ids-input-composer.mkpoli.workers.dev/" }}
        originWhitelist={["*"]}
        onMessage={onMessage}
        javaScriptEnabled
        // 落ちたら作り直す（待っている要求は時間切れで返る）
        onContentProcessDidTerminate={() => { ready.current = false; view.current?.reload(); }}
        onRenderProcessGone={() => { ready.current = false; view.current?.reload(); }}
      />
    </View>
  );
});

const errorText = (error: string) =>
  error === "LookupError" || error === "UnsupportedError"
    ? "この組み合わせは描けませんでした。部品やかたちを変えて試してください。"
    : error === "timeout" || error === "UnavailableError" || /fetch|network|load/i.test(error)
      ? "部品のデータを読み込めませんでした。通信できる状態で、もう一度試してください。"
      : `描けませんでした（${error}）。`;

/** 作った字を見せる面。記述列ごとに描き直す */
export function GlyphSheet({
  visible,
  ids,
  theme: t,
  composer,
  onClose,
}: {
  visible: boolean;
  ids: string;
  theme: Theme;
  composer: React.RefObject<ComposerHandle | null>;
  onClose: () => void;
}) {
  const [style, setStyle] = useState<ComposerStyle>("sans");
  const [result, setResult] = useState<Composed | null>(null);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!visible || !ids) return;
    let active = true;
    setResult(null);
    setNotice("");
    // WebView が付くのを1フレーム待つ（初めて開いたとき）
    const timer = setTimeout(() => {
      composer.current?.compose(ids, style, PNG_SIZE).then(r => { if (active) setResult(r); });
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [visible, ids, style, attempt]);

  const png = result?.ok ? result.png : undefined;
  const flash = (text: string) => { setNotice(text); haptic("commit"); };
  const copyImage = async () => {
    if (!png) return;
    try { await Clipboard.setImageAsync(png); flash("画像をコピーしました"); }
    catch { flash("画像をコピーできませんでした"); }
  };
  const share = async () => {
    if (!png) return;
    try {
      const file = new File(Paths.cache, "katachi-glyph.png");
      file.create({ overwrite: true });
      file.write(png, { encoding: "base64" });
      await Sharing.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: ids });
    } catch {
      flash("共有できませんでした");
    }
  };
  const copyIds = async () => { await Clipboard.setStringAsync(ids); flash("記述列（IDS）をコピーしました"); };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: t.card, borderColor: t.border }]}>
          <View style={styles.header}>
            <Text style={{ fontSize: 16, fontWeight: "600", color: t.text, flex: 1 }}>字を作る</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="閉じる">
              <Text style={{ color: t.sub, fontSize: 14 }}>閉じる</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 10 }}>
            <Text style={{ color: t.sub, fontSize: 12 }}>
              {[...readableIds(ids)].map((ch, i) => <Text key={i} style={{ fontFamily: fontFor(ch) }}>{ch}</Text>)}
            </Text>
            <View style={styles.segment}>
              {(["sans", "serif"] as const).map(s => (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityState={{ selected: style === s }}
                  onPress={() => setStyle(s)}
                  style={[styles.segmentItem, { borderColor: style === s ? t.accent : t.border, backgroundColor: style === s ? t.accentBg : "transparent" }]}
                >
                  <Text style={{ fontSize: 12, color: style === s ? t.accent : t.sub }}>{s === "sans" ? "ゴシック体" : "明朝体"}</Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.canvas, { borderColor: t.border }]}>
              {!result ? (
                <View style={{ alignItems: "center", gap: 8 }}>
                  <ActivityIndicator color={t.accent} />
                  <Text style={{ color: t.sub, fontSize: 11 }}>部品を読み込んで描いています…</Text>
                </View>
              ) : result.ok ? (
                <SvgXml xml={result.svg} width="100%" height="100%" color="#000000" />
              ) : (
                <View style={{ alignItems: "center", gap: 10, padding: 12 }}>
                  <Text style={{ color: t.sub, fontSize: 12, textAlign: "center" }}>{errorText(result.error)}</Text>
                  <Pressable onPress={() => setAttempt(a => a + 1)} style={[styles.action, { borderColor: t.border }]}>
                    <Text style={{ color: t.text, fontSize: 12 }}>もう一度</Text>
                  </Pressable>
                </View>
              )}
            </View>
            <View style={styles.actions}>
              <Action theme={t} label="画像をコピー" disabled={!png} onPress={copyImage} />
              <Action theme={t} label="共有・保存" disabled={!png} onPress={share} />
              <Action theme={t} label="IDSをコピー" onPress={copyIds} />
            </View>
            {!!notice && <Text style={{ color: t.accent, fontSize: 12, textAlign: "center" }}>{notice}</Text>}
            <Text style={{ color: t.faint, fontSize: 10, lineHeight: 15 }}>
              作った字は文字コードが無いため、文字としては入力できません。画像として使えます。
              {result?.ok && result.approximate.length > 0 && `\n${result.approximate.join(" ")} の配置はおおよそです。`}
              {"\n"}字形は han-compose（mkpoli, MIT）が、{style === "sans" ? "Noto Sans CJK JP など" : "Noto Serif CJK JP など"}（SIL OFL 1.1）の部品から描きます。部品のデータは描くときにだけ作者の公開サーバーから読み込みます。
              {result?.ok && result.kanjivg && "\nこの字形は部品の切り出しに KanjiVG（Ulrich Apel）を使っているため、CC BY-SA 3.0 です。"}
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Action({ theme: t, label, onPress, disabled }: { theme: Theme; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, { borderColor: t.accent, backgroundColor: t.accentBg, opacity: disabled ? 0.4 : 1 }]}
    >
      <Text style={{ color: t.accent, fontSize: 12, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0, left: -10, top: -10 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { maxHeight: "88%", borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16, paddingBottom: 28 },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  segment: { flexDirection: "row", gap: 6 },
  segmentItem: { flex: 1, borderWidth: 1, borderRadius: 8, paddingVertical: 6, alignItems: "center" },
  canvas: { alignSelf: "center", width: 240, height: 240, borderWidth: 1, borderRadius: 12, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  actions: { flexDirection: "row", gap: 6 },
  action: { flex: 1, borderWidth: 1, borderRadius: 8, paddingVertical: 9, alignItems: "center" },
});
