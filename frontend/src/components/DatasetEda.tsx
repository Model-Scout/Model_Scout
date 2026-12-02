"use client";

import { useEffect, useState } from "react";
import { type Candidate, getFile } from "@/lib/api";
import { type Column, type Eda, type Hint, hintOf, kindOf, loadEda, once, parseHfCard, parsePublic, type PublicInfo, sizeOf, summaryOf } from "@/lib/eda";

const STORE = { VDB: "border-[#a593d6] bg-[#efe9fb] text-[#6b4fc4]", RDB: "border-[#9db3db] bg-[#eef3fb] text-[#2f5ea8]", 파일: "border-line bg-soft text-muted" };
const isHf = (c: Candidate) => /hugging\s?face/i.test(c.source);
const isSeoul = (c: Candidate) => /seoul|서울/i.test(c.source);
// One series per chart, so one hue (validated against the panel surface); values stay in ink, never in the bar color.
const BAR = "#3f8f62";
type Via = "hf" | "hf-card" | "seoul" | "datagokr" | "datagokr-page" | "readme";
const cell = (v: unknown) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
};

type Deep = { via: Via; eda?: Eda; note?: string };

const readme = (c: Candidate) => once(`readme:${c.id}`, () => getFile(c.source_id, "dataset").then((f) => parsePublic(f.content)));

/** Our server routes hold the portal keys; a failure comes back as a short reason to show. */
async function route(url: string): Promise<{ eda?: Eda; via?: string; detail?: string }> {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  return res.ok ? body : { detail: body.detail ?? "불러오지 못했어요" };
}

/** The slow part: real values. HF Dataset Viewer, the Seoul Open API, or the data.go.kr file-data API/page. */
function deep(c: Candidate): Promise<Deep> {
  return once(`deep:${c.id}`, async (): Promise<Deep> => {
    if (isHf(c)) {
      const live = await loadEda(c.source_id).catch(() => null);
      if (live) return { via: "hf", eda: live };
      // The viewer has no copy (gated, or not converted yet): the dataset card may still define the fields.
      const columns = await getFile(c.source_id, "dataset").then((f) => parseHfCard(f.content), () => []);
      return columns.length
        ? { via: "hf-card", eda: { split: "데이터 카드", rows: null, bytes: null, columns, sample: [], partial: false },
            note: "Hugging Face가 이 데이터셋의 값을 미리 볼 수 없게 해 둬서(접근 승인 필요 또는 변환 전), 데이터 카드의 필드 정의를 보여 드려요." }
        : { via: "hf", note: "Hugging Face가 이 데이터셋의 값을 미리 볼 수 없게 해 뒀고, 데이터 카드에도 필드 정의가 없어요. 원본 페이지의 파일 목록에서 확인해 주세요." };
    }
    if (isSeoul(c)) {
      const info = await readme(c).catch(() => null);
      const service = info?.meta.find(([k]) => k === "서비스명")?.[1];
      if (!service) return { via: "readme", note: "" };
      const r = await route(`/api/eda/seoul?service=${encodeURIComponent(service)}`);
      if (!r.eda && !("columns" in (r as object))) return { via: "readme", note: r.detail ?? "" };
      const eda = (r.eda ?? r) as Eda;
      const ko = new Map(info!.fields.map((f) => [f.en, f.ko]));
      return { via: "seoul", eda: { ...eda, columns: eda.columns.map((col) => ({ ...col, label: col.label ?? ko.get(col.name) })) } };
    }
    const id = c.source_id.match(/data_go_kr\/(\d+)/)?.[1];
    if (!id) return { via: "readme", note: "" };
    const r = await route(`/api/eda/datagokr?id=${id}`);
    return r.eda ? { via: r.via === "api" ? "datagokr" : "datagokr-page", eda: r.eda } : { via: "readme", note: r.detail ?? "" };
  });
}

/** Warm the panel for the datasets on the page, so a click shows charts at once. */
export function prefetchEda(datasets: Candidate[]) {
  datasets.slice(0, 8).forEach((c) => void deep(c).catch(() => {}));
}

const SUB: Record<Via, string> = {
  hf: "Hugging Face Dataset Viewer가 계산한 값 / 파일을 내려받지 않아요",
  "hf-card": "Hugging Face 데이터 카드의 필드 정의 / 값이 없어 분포는 볼 수 없어요",
  seoul: "서울 열린데이터광장 Open API로 받은 실제 행 기준 / 키는 서버에만 있어요",
  datagokr: "공공데이터포털 파일데이터 API로 받은 실제 행 기준 / 키는 서버에만 있어요",
  "datagokr-page": "공공데이터포털 데이터 페이지의 컬럼 정의 / 값 분포는 이 데이터셋을 활용신청한 키가 있어야 보여요",
  readme: "README 기준 필드 정보",
};

/** Real values as charts when the source allows it; until they arrive (or if they can't), the README's fields. */
type Placement = "vdb" | "table" | "live";

/** Where the board and the fields disagree, say so plainly: the board guessed from names, the fields are evidence. */
function Disagree({ placement, hints }: { placement?: Placement; hints: { name: string; store: Hint["store"] }[] }) {
  if (!placement || !hints.length) return null;
  const prose = hints.filter((h) => h.store === "VDB").map((h) => h.name);
  const text = placement === "live" ? "흐름도에서는 이 데이터를 색인하지 않고 요청 때 API로 받아요."
    : placement === "vdb" && !prose.length ? "흐름도는 이 데이터를 청크로 나눠 VDB에 넣는데, 필드를 보면 긴 글이 없어요. 표(RDB)로 두고 필요한 행을 SQL로 찾는 편이 더 맞아요."
    : placement === "table" && prose.length ? `흐름도는 이 데이터를 표(RDB)로 두는데, ${prose.slice(0, 3).join(", ")} 같은 글 필드는 따로 임베딩하면 뜻으로 찾을 수 있어요.`
    : null;
  return text ? <p className="rounded-lg border border-[#e0b45c] bg-[#fffaf0] px-3 py-2 text-xs leading-relaxed text-ink/85 [word-break:keep-all]">{text}</p> : null;
}

export function DatasetEda({ c, placement }: { c: Candidate; placement?: Placement }) {
  const [state, setState] = useState<{ id: string; info?: PublicInfo | null; deep?: Deep } | null>(null);

  useEffect(() => {
    let alive = true;
    const put = (v: { info?: PublicInfo | null; deep?: Deep }) => alive && setState((prev) => ({ ...(prev?.id === c.id ? prev : {}), id: c.id, ...v }));
    if (!isHf(c)) readme(c).then((info) => put({ info }), () => put({ info: null }));
    deep(c).then((d) => put({ deep: d }));
    return () => {
      alive = false;
    };
  }, [c]);

  const cur = state?.id === c.id ? state : null;
  const d = cur?.deep;
  const eda = d?.eda ?? null;
  const loading = !d;
  // Only real values earn the name "미리보기"; a list of field names and types says what it is.
  const values = !!eda?.columns.some((col) => col.stats);
  return (
    <section>
      <h3 className="mb-1 text-base font-bold">{values || loading ? "데이터 미리보기" : "필드 목록"}{!values && !loading && <span className="ml-1.5 text-xs font-normal text-muted">값 분포 없음</span>}</h3>
      <p className="mb-2 text-xs text-muted">{eda ? SUB[d!.via] : `${c.source} README 기준 필드 정보`}</p>
      {loading && <p className="mb-2 text-xs text-muted">실제 값을 불러오는 중… 필드 목록을 먼저 보여 드려요</p>}
      {d?.note && <p className="mb-2 text-xs text-muted">{d.note}</p>}
      {eda ? (
        <Body eda={eda} via={d!.via} placement={placement} />
      ) : cur?.info && (cur.info.fields.length || cur.info.meta.length) ? (
        <PublicBody info={cur.info} placement={placement} />
      ) : loading ? (
        <p className="py-3 text-sm text-muted">불러오는 중…</p>
      ) : d?.note ? null : (
        <p className="py-3 text-sm text-muted">README에 필드 정보가 없어요. 원본 페이지에서 확인해 주세요.</p>
      )}
    </section>
  );
}

function Fields({ fields }: { fields: PublicInfo["fields"] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {fields.map((f) => (
        <li key={f.ko + f.en} className="flex items-center gap-2 py-2">
          <b className="min-w-0 truncate">{f.ko}</b>
          {f.en && <span className="min-w-0 truncate font-mono text-xs text-muted">{f.en}</span>}
          <StoreBadge hint={f.hint} />
        </li>
      ))}
    </ul>
  );
}

function PublicBody({ info, placement }: { info: PublicInfo; placement?: Placement }) {
  return (
    <div className="space-y-3 text-sm">
      <Disagree placement={placement} hints={info.fields.map((f) => ({ name: f.ko, store: f.hint.store }))} />
      {info.meta.length > 0 && (
        <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-soft px-3 py-2 text-xs">
          {info.meta.map(([k, v]) => [<dt key={`${k}-k`} className="text-muted">{k}</dt>, <dd key={`${k}-v`} className="[overflow-wrap:anywhere]">{v}</dd>])}
        </dl>
      )}
      {info.fields.length > 0 && (
        <>
          <p className="text-xs text-muted">제공 필드 {info.fields.length}개 / 저장 위치는 필드 이름으로 추정했어요</p>
          <Fields fields={info.fields.slice(0, 12)} />
          {info.fields.length > 12 && (
            <details>
              <summary className="cursor-pointer text-xs font-semibold text-brand">나머지 {info.fields.length - 12}개 보기</summary>
              <Fields fields={info.fields.slice(12)} />
            </details>
          )}
        </>
      )}
    </div>
  );
}

function Body({ eda, via, placement }: { eda: Eda; via: Via; placement?: Placement }) {
  const vdb = eda.columns.filter((col) => hintOf(col).store === "VDB").map((col) => col.label ?? col.name);
  const values = eda.columns.some((col) => col.stats);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {[
          ["행", eda.rows?.toLocaleString("ko-KR") ?? ""],
          ["컬럼", eda.columns.length ? String(eda.columns.length) : ""],
          ["크기", eda.bytes ? sizeOf(eda.bytes) : via === "hf" ? "미확인" : ""],
          ["기준", via === "hf" ? `${eda.split} split` : eda.split],
        ].filter(([, v]) => v).map(([k, v]) => (
          <span key={k} className="rounded-lg border border-line bg-white px-2.5 py-1">
            <span className="text-muted">{k}</span> <b>{v}</b>
          </span>
        ))}
      </div>
      <Disagree placement={placement} hints={eda.columns.map((col) => ({ name: col.label ?? col.name, store: hintOf(col).store }))} />
      {/* No columns, no advice: a storage plan from nothing would be a guess dressed as a finding. */}
      {eda.columns.length === 0 ? (
        <p className="rounded-lg bg-soft px-3 py-2 text-xs leading-relaxed text-ink/80">컬럼 정의를 가져오지 못했어요. 저장 방식은 원본 페이지에서 컬럼을 확인한 뒤 정해 주세요.</p>
      ) : (
        <p className="rounded-lg bg-soft px-3 py-2 text-xs leading-relaxed text-ink/80">
          {values ? "" : "값이 없어 필드 이름과 타입으로 추정하면, "}
          {vdb.length ? `${vdb.join(", ")} 컬럼은 긴 글이라 VDB 청크 후보, 나머지는 RDB 컬럼으로 두면 돼요.` : "긴 글 컬럼이 없어 RDB 테이블로 충분해요. 뜻으로 찾는 검색이 필요 없다면 VDB는 빼도 돼요."}
          {eda.partial && (via === "hf" ? " / 통계가 일부만 있어요 (큰 데이터셋은 앞부분만 계산돼요)." : " / 분포는 앞 1,000행 기준이에요.")}
        </p>
      )}
      <ColumnList columns={eda.columns.slice(0, 12)} />
      {eda.columns.length > 12 && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-brand">나머지 {eda.columns.length - 12}개 컬럼 보기</summary>
          <ColumnList columns={eda.columns.slice(12)} />
        </details>
      )}
      {eda.sample.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-brand">샘플 {eda.sample.length}행 보기</summary>
          <div className="mt-2 overflow-x-auto rounded-lg border border-line">
            <table className="text-left text-xs">
              <thead className="bg-soft">
                <tr>{eda.columns.map((col) => <th key={col.name} className="whitespace-nowrap px-2 py-1.5 font-semibold">{col.label ?? col.name}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {eda.sample.map((row, i) => (
                  <tr key={i}>{eda.columns.map((col) => <td key={col.name} className="min-w-32 max-w-60 px-2 py-1.5 align-top">{cell(row[col.name])}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

const num = (v: number | string) => (typeof v === "number" ? v.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) : String(v).slice(0, 10));
const CAPTION: Record<string, string> = { string_text: "글자 수 분포", list: "개수 분포", audio: "길이(초) 분포", datetime: "날짜 분포" };

/** Top values of a category as bars, or the histogram of a number, text length or date. Hover shows the exact count. */
function Chart({ col }: { col: Column }) {
  const s = col.stats;
  if (s?.frequencies && Object.keys(s.frequencies).length > 1) return <Bars freq={s.frequencies} />;
  const h = s?.histogram;
  if (!h || h.hist.length < 2 || (s?.min !== undefined && s.min === s.max)) return null;
  const max = Math.max(...h.hist, 1);
  const total = h.hist.reduce((a, b) => a + b, 0) || 1;
  return (
    <figure className="pt-1" aria-label={`${col.label ?? col.name} ${CAPTION[col.type] ?? "값 분포"}`}>
      <figcaption className="mb-1 text-[11px] text-muted">{CAPTION[col.type] ?? "값 분포"}</figcaption>
      <div className="flex h-11 items-end gap-[2px] border-b border-line">
        {h.hist.map((v, i) => (
          <span key={i} className="group relative h-full flex-1">
            <span className="absolute inset-x-0 bottom-0 rounded-t-[4px] group-hover:opacity-75" style={{ height: v ? `${Math.max(6, (v / max) * 100)}%` : 0, background: BAR }} />
            {/* Edge bars anchor their tooltip inward so it never runs off the panel. */}
            <span role="tooltip" className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md border border-line bg-white px-2 py-1 text-[11px] text-ink shadow-sm group-hover:block ${i < 2 ? "left-0" : i > h.hist.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
              {num(h.bin_edges[i])} ~ {num(h.bin_edges[i + 1])} / {v.toLocaleString("ko-KR")}건 ({Math.round((v / total) * 100)}%)
            </span>
          </span>
        ))}
      </div>
      <div className="mt-0.5 flex justify-between text-[11px] tabular-nums text-muted">
        <span>{num(h.bin_edges[0])}</span>
        <span>{num(h.bin_edges.at(-1)!)}</span>
      </div>
    </figure>
  );
}

function Bars({ freq }: { freq: Record<string, number> }) {
  const entries = Object.entries(freq).sort((a, b) => b[1] - a[1]);
  const all = entries.reduce((a, [, v]) => a + v, 0) || 1;
  const top = entries.slice(0, 5);
  const max = top[0][1] || 1;
  return (
    <ul className="space-y-[2px] pt-1" aria-label="상위 값">
      {top.map(([k, v]) => (
        <li key={k} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2.75rem] items-center gap-2 text-[11px]" title={`${k}: ${v.toLocaleString("ko-KR")}건`}>
          <span className="truncate text-ink/80">{k}</span>
          <span className="h-3">
            <span className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(2, (v / max) * 100)}%`, background: BAR }} />
          </span>
          <span className="text-right tabular-nums text-muted">{Math.round((v / all) * 100)}%</span>
        </li>
      ))}
      {entries.length > 5 && <li className="text-[11px] text-muted">외 {entries.length - 5}종</li>}
    </ul>
  );
}

function ColumnList({ columns }: { columns: Column[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {columns.map((col) => {
        const hint = hintOf(col);
        const nan = col.stats?.nan_proportion;
        return (
          <li key={col.name} className="space-y-1 py-2.5">
            <div className="flex items-center gap-2">
              {col.label ? (
                <><b className="min-w-0 truncate">{col.label}</b><span className="min-w-0 truncate font-mono text-xs text-muted">{col.name}</span></>
              ) : (
                <b className="min-w-0 truncate font-mono text-[13px]">{col.name}</b>
              )}
              <span className="shrink-0 text-xs text-muted">{kindOf(col.type)}</span>
              {nan !== undefined && nan > 0 && <span className="shrink-0 text-xs text-[#b4532a]">결측 {(nan * 100).toFixed(1)}%</span>}
              {col.stats?.zero_proportion && (
                <span className="shrink-0 text-xs text-[#b4532a]" title="나머지 값과 동떨어진 0이에요. 결측을 0으로 적었을 수 있어요">0 값 {(col.stats.zero_proportion * 100).toFixed(1)}% ⚠</span>
              )}
              <StoreBadge hint={hint} />
            </div>
            {summaryOf(col) && <p className="text-xs text-ink/80 [overflow-wrap:anywhere]">{summaryOf(col)}</p>}
            <Chart col={col} />
            {col.note && <p className="text-xs text-muted">{col.note}</p>}
            <p className="text-xs text-muted">{hint.why}</p>
          </li>
        );
      })}
    </ul>
  );
}

// What each store is for, in one line; the badge adds why this column belongs there.
const STORE_WHAT: Record<Hint["store"], string> = {
  RDB: "RDB: 행과 열로 저장해 정확한 값으로 찾고 걸러요 (번호, 날짜, 이름, 숫자)",
  VDB: "VDB: 글을 벡터로 바꿔 뜻이 비슷한 내용을 찾아요 (긴 설명, 본문)",
  파일: "파일 저장소: 이미지나 음성 같은 파일은 따로 두고 경로만 RDB에 남겨요",
};

/** The RDB / VDB / 파일 badge, with a small hover (or focus) note on what the store is and why this column goes there. */
function StoreBadge({ hint }: { hint: Hint }) {
  return (
    <span className="group relative ml-auto shrink-0">
      <span tabIndex={0} className={`block cursor-help rounded-md border px-1.5 py-0.5 text-[11px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand ${STORE[hint.store]}`}>
        {hint.store}
      </span>
      {/* Opens toward the left: the badge sits at the panel's right edge. */}
      <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-20 mt-1 hidden w-72 [word-break:keep-all] rounded-lg border border-line bg-white px-3 py-2 text-left text-xs leading-relaxed text-ink shadow-[0_6px_18px_rgba(33,33,38,0.12)] group-hover:block group-focus-within:block">
        <span className="block font-semibold">{STORE_WHAT[hint.store]}</span>
        <span className="mt-1 block text-ink/80">{hint.reason}</span>
      </span>
    </span>
  );
}
