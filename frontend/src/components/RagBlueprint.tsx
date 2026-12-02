"use client";

import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AMBER, type Blueprint, type Box, type FrameLook, GREEN, type Look, PURPLE } from "@/lib/blueprint";

// The board is laid out in fixed px (lib/blueprint.ts) and scaled to the column; below MIN it scrolls sideways instead.
const MIN = 0.8;

const FRAME: Record<FrameLook, string> = {
  band: "border border-dashed border-[#b9b9c4] rounded-xl",
  compose: "border-[1.5px] border-[#2f5ea8] rounded-2xl bg-white",
  indexer: "border-[1.5px] border-[#3f8f62] rounded-[10px] bg-[#f4faf6]",
  api: "border-[1.5px] border-[#6f3a68] rounded-[10px] bg-[#faf6fa]",
  modelbox: "border border-[#c9a3c1] rounded-[10px] bg-[#fcf7fb]",
  db: "border border-[#9db3db] rounded-[10px] bg-[#f8faff]",
  cachebox: "border border-[#e0b45c] rounded-[10px] bg-[#fffbf2]",
};
const CARD: Record<Look, { className: string; top?: string }> = {
  data: { className: "bg-[#f1f8f3] border border-[#9ccaad] rounded-[10px]" },
  train: { className: "bg-[#f7eff6] border border-dashed border-[#c9a3c1] rounded-[10px]" },
  sftstep: { className: "bg-white border border-dashed border-[#9b6a96] rounded-lg" },
  index: { className: "bg-white border-[1.5px] border-[#3f8f62] rounded-lg", top: "#2e6b49" },
  query: { className: "bg-white border-[1.5px] border-[#6f3a68] rounded-lg", top: PURPLE },
  pill: { className: "bg-white rounded-full border-[1.5px] border-dashed border-[#6f3a68] text-brand" },
  model: { className: "bg-brand-soft border border-[#c9a3c1] rounded-lg" },
  rdb: { className: "bg-[#eef3fb] border border-[#9db3db] rounded-[14px]", top: "#2f5ea8" },
  vdb: { className: "bg-[#efe9fb] border border-[#a593d6] rounded-[14px]", top: "#6b4fc4" },
  cache: { className: "bg-[#fff6e5] border border-[#e0b45c] rounded-[14px]" },
  // A step the idea needs but no recommended model covers: dashed and amber, so it reads as "fill me in".
  missing: { className: "bg-[#fffaf0] border-[1.5px] border-dashed border-[#c08a1e] rounded-lg", top: "#a8640f" },
};

// Backend text (roles, names) can carry "·" or "—"; the board shows plain "/" and "-" like the rest of its text.
const plain = (t: string) => t.replace(/ · /g, " / ").replace(/·/g, "/").replace(/ — /g, " - ").replace(/—/g, "-");
const at = ([x, y, w, h]: Box) => ({ left: x, top: y, width: w, height: h });
// Model names differ at the end (-8B, -GGUF, -v2): the head truncates, the last 6 chars always show. Full name when it fits.
// A generic "-Instruct"/"-chat" suffix is dropped so the size token (7B, 3B) is the tail; the info panel under the board
// shows the full name, so there is no native title popping up over the board.
const Title = ({ text: raw }: { text: string }) => {
  const text = plain(raw);
  const shown = text.replace(/-(pytorch|jax|onnx|gguf|hf)$/i, "").replace(/-(instruct|chat|it)(-[\w.]+)*$/i, "");
  // Step names up to 12 letters fit a 72px card at 11px; longer ones are model names on wider cards.
  return shown.length <= 12 ? <b className={`block truncate leading-[15px] ${shown.length > 8 ? "text-[11px]" : "text-xs"}`}>{shown}</b> : (
    <b className="flex justify-center text-xs leading-[15px]">
      <span className="truncate">{shown.slice(0, -6)}</span><span className="shrink-0">{shown.slice(-6)}</span>
    </b>
  );
};

export function RagBlueprint({ blueprint: bp, selectedId, onSelect }: { blueprint: Blueprint; selectedId?: string; onSelect?: (id: string) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  // The info panel under the board keeps the last card you pointed at, so it stays readable after the pointer leaves.
  const [last, setLast] = useState<string | null>(null);
  // A clicked card stays pinned (panel + highlight) until it is clicked again or Esc, so its text can be copied.
  const [pin, setPin] = useState<string | null>(null);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  useEffect(() => {
    if (!pin) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPin(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [pin]);
  const [scale, setScale] = useState(1);
  const frame = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setScale(Math.max(MIN, Math.min(1, el.clientWidth / bp.W)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [bp.W]);

  const copy = () =>
    navigator.clipboard.writeText(bp.mermaid).then(() => setCopied("ok"), () => setCopied("fail"))
      .finally(() => setTimeout(() => setCopied(null), 1600));
  const hoverProps = (key: string) => ({
    onMouseEnter: () => (setHover(key), setLast(key)), onMouseLeave: () => setHover(null),
    onFocus: () => (setHover(key), setLast(key)), onBlur: () => setHover(null),
  });
  // A card click pins it (or moves the pin); it must not reach the board, whose own click releases the pin.
  const toggle = (e: MouseEvent, key: string) => (e.stopPropagation(), setPin((p) => (p === key ? null : key)));

  // Details sit in a panel under the board instead of a floating tooltip, so nothing on the board is ever covered.
  const shown = pin ?? last;
  const tip = shown ? bp.infos[shown] : null;
  // Hovering (or pinning) a card or a name lights the lines it connects and the cards at their other ends; the rest fades.
  const focus = (pin ?? hover)?.replace(/_C$/, "") ?? null;
  const lit = focus ? bp.paths.filter((p) => p.keys.includes(focus)) : [];
  const near = lit.length ? new Set([focus!, ...lit.flatMap((p) => p.keys)]) : null;
  const fade = (key: string) => (near && !near.has(key.replace(/_C$/, "")) ? "opacity-35" : "");

  return (
    <section aria-label="서비스 구현 흐름" className="rounded-xl border border-line bg-[#fafaf7] px-3 pt-3.5 pb-3">
      <div className="mx-1 mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink/80">
        {bp.cards.some((c) => c.look === "index") && (
          <span className="inline-flex items-center gap-2"><span className="w-6 border-t-[2.5px] border-[#3f8f62]" /><b className="text-[#2e6b49]">색인 흐름 ①→</b> 배포할 때 한 번</span>
        )}
        <span className="inline-flex items-center gap-2"><span className="w-6 border-t-[2.5px] border-brand" /><b className="text-brand">{bp.flow} 흐름 1→</b> {bp.flow}마다</span>
        <span className="inline-flex items-center gap-2"><span className="w-6 border-t-2 border-dashed border-[#c08a1e]" />캐시</span>
        {bp.cards.some((c) => c.look === "sftstep") && (
          <span className="inline-flex items-center gap-2"><span className="w-6 border-t-2 border-dashed border-[#9b6a96]" />파인튜닝 (선택)</span>
        )}
        <span className="inline-flex items-center gap-2"><span className="h-3 w-4 rounded-sm border border-dashed border-[#b9b9c4]" />같은 계층</span>
        <span className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 font-semibold"
          title={`앱 유형: ${bp.basis.kindExplicit ? "백엔드가 알려준 값" : "역할 문장으로 추정"}\n데이터 용도: ${bp.basis.dataExplicit ? "백엔드가 알려준 값" : "역할 문장으로 추정"}`}>
          <span aria-hidden className={`size-2 rounded-full ${bp.basis.kindExplicit && bp.basis.dataExplicit ? "bg-[#3f8f62]" : bp.basis.kindExplicit || bp.basis.dataExplicit ? "bg-[#c08a1e]" : "bg-[#b9b9c4]"}`} />
          {bp.basis.kind}
          <span className="font-normal text-muted">{bp.basis.kindExplicit && bp.basis.dataExplicit ? "백엔드 판정" : bp.basis.kindExplicit || bp.basis.dataExplicit ? "일부 추정" : "추정"}</span>
        </span>
        <button className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-3 font-semibold hover:border-brand/50" onClick={copy}>
          {copied === "ok" ? "복사됨" : copied === "fail" ? "복사 실패" : "Mermaid 복사"}
        </button>
      </div>

      {/* What the board left out or made optional, and why: it must not silently disagree with the recommendation text. */}
      {bp.notes.length > 0 && (
        <ul className="mx-1 mb-3 space-y-1 rounded-lg border border-[#e0b45c] bg-[#fffaf0] px-3 py-2 text-xs leading-relaxed text-ink/85 [word-break:keep-all]">
          {bp.notes.map((n) => <li key={n} className="flex gap-1.5"><span aria-hidden className="font-bold text-[#a8640f]">!</span>{plain(n)}</li>)}
        </ul>
      )}
      {/* Screen-reader version of the board; placed before it so selecting the info panel below never copies it. */}
      <ul className="sr-only" aria-label="단계별 설계">
        {bp.cards.map((c) => <li key={c.key}>{plain([bp.infos[c.key]?.kind, c.title, ...(bp.infos[c.key]?.lines ?? [])].filter(Boolean).join(" / "))}</li>)}
      </ul>
      {/* Clicking anywhere on the board that is not a card or a name (frames, bands, empty space) releases the pin. */}
      <div ref={frame} className={`w-full overflow-x-auto ${pin ? "cursor-pointer" : ""}`} onClick={() => setPin(null)}>
        <div className="mx-auto" style={{ width: bp.W * scale, height: bp.H * scale }}>
          <div className="relative origin-top-left" style={{ width: bp.W, height: bp.H, transform: `scale(${scale})` }}>
            {bp.frames.map((f, i) => <div key={i} aria-hidden className={`absolute box-border ${FRAME[f.look]}`} style={at(f.box)} />)}

            <svg className="pointer-events-none absolute inset-0 overflow-visible" width={bp.W} height={bp.H} aria-hidden>
              <defs>
                {[GREEN, PURPLE, AMBER, "#9b6a96"].map((c) => (
                  <marker key={c} id={`bp-head-${c.slice(1)}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0,0 L10,5 L0,10 z" fill={c} />
                  </marker>
                ))}
              </defs>
              {bp.paths.map((p, i) => (
                <path key={i} d={p.d} fill="none" stroke={p.color} strokeWidth={near && lit.includes(p) ? 3 : 2} strokeLinejoin="round"
                  className="transition-opacity duration-150" opacity={near && !lit.includes(p) ? 0.15 : 1}
                  strokeDasharray={p.dashed ? "5 5" : undefined} markerEnd={p.head ? `url(#bp-head-${p.color.slice(1)})` : undefined} />
              ))}
            </svg>

            {bp.tiers.map((t) => <span key={t.text} className="absolute text-[11.5px] font-bold text-muted" style={{ left: 26, top: t.y }}>{t.text}</span>)}
            {bp.labels.map((l, i) => (
              <span key={i} className={`absolute text-[11px] leading-[14px] font-bold whitespace-nowrap transition-opacity duration-150 ${near ? "opacity-40" : ""}`}
                style={{ left: l.x, top: l.y, width: l.w, textAlign: l.align, color: l.color }}>{plain(l.text)}</span>
            ))}

            {bp.names.map((n) => (
              <button key={n.key} className={`absolute cursor-help text-[11.5px] leading-4 font-bold whitespace-nowrap transition-opacity duration-150 hover:underline focus-visible:underline focus-visible:outline-none ${n.chip ? "bg-white px-2" : ""} ${fade(n.key)}`}
                style={{ left: n.x, top: n.y, color: n.color }} aria-pressed={pin === n.key} onClick={(e) => toggle(e, n.key)} {...hoverProps(n.key)}>
                {plain(n.text)}
              </button>
            ))}

            {bp.cards.map((c) => {
              const look = CARD[c.look];
              const body = (
                <span className="min-w-0 max-w-full">
                  {c.top && <span className="block text-[11px] leading-[13px] font-bold" style={{ color: look.top }}>{plain(c.top)}</span>}
                  <Title text={c.title} />
                  {c.sub && <span className="block truncate text-[11px] leading-[14px] text-muted">{plain(c.sub)}</span>}
                </span>
              );
              const className = `absolute box-border flex items-center justify-center p-1 text-center text-ink outline-offset-2 transition-opacity duration-150 hover:outline-2 hover:outline-brand/50 focus-visible:outline-2 focus-visible:outline-brand ${look.className} ${fade(c.key)} ${pin === c.key ? "ring-2 ring-brand ring-offset-2" : ""}`;
              const id = c.candidateId;
              return id && onSelect ? (
                <button key={c.key} className={`${className} aria-[current=true]:ring-2 aria-[current=true]:ring-brand`} style={at(c.box)}
                  aria-current={id === selectedId} aria-pressed={pin === c.key} onClick={(e) => (onSelect(id), toggle(e, c.key))} {...hoverProps(c.key)}>{body}</button>
              ) : (
                <button key={c.key} type="button" className={`${className} cursor-pointer`} style={at(c.box)} aria-pressed={pin === c.key} onClick={(e) => toggle(e, c.key)} {...hoverProps(c.key)}>{body}</button>
              );
            })}

          </div>
        </div>
      </div>
      {/* Sticks to the bottom of the screen while the board is in view, so a hover anywhere on the board shows its details
          without scrolling; long details scroll inside instead of covering the board. */}
      <div aria-live="polite" className={`sticky bottom-3 z-10 mt-3 max-h-[40vh] min-h-[104px] select-text overflow-y-auto rounded-lg border bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(33,33,38,0.08)] transition-colors [word-break:keep-all] ${pin ? "border-brand" : hover ? "border-brand/40" : "border-line"}`}>
        {tip ? (
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(9rem,13rem)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="text-[11.5px] font-bold" style={{ color: tip.color }}>{plain(tip.kind)}</p>
              <b className="block text-[15px] leading-5 [overflow-wrap:anywhere]">{plain(tip.title)}</b>
              <p className={`mt-1.5 text-[11px] ${pin ? "font-semibold text-brand" : "text-muted"}`}>{pin ? "고정됨, 그림의 빈 곳을 누르면 풀려요" : "카드를 누르면 고정돼요"}</p>
            </div>
            <ul className="grid content-start gap-x-6 gap-y-1 text-[12.5px] leading-[18px] text-ink/80 md:grid-cols-2">
              {tip.lines.map((line) => (
                <li key={line} className="flex min-w-0 gap-1.5 [overflow-wrap:anywhere]"><span aria-hidden className="text-faint">-</span>{plain(line)}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-muted">카드나 컨테이너 이름에 마우스를 올리면 여기에서 설계 정보를 볼 수 있어요. 누르면 고정돼서 글을 복사할 수 있어요.</p>
        )}
      </div>
    </section>
  );
}
