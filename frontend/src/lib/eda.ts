/* A quick look at a Hugging Face dataset from the public Dataset Viewer API: no download, no backend, no OpenAI.
 * The API allows browser calls (CORS), and computes the column statistics itself on its Parquet copy. */

const API = "https://datasets-server.huggingface.co";

type Stats = {
  nan_proportion?: number;
  n_unique?: number;
  frequencies?: Record<string, number>;
  min?: number | string;
  max?: number | string;
  mean?: number | string;
  median?: number | string;
  histogram?: { hist: number[]; bin_edges: (number | string)[] };
  /** Share of zeros in a column that is otherwise far from zero (coordinates written as 0 when missing). */
  zero_proportion?: number;
};
/** label: the Korean field name when the source has one (서울 열린데이터광장 README). */
export type Column = { name: string; type: string; stats: Stats | null; label?: string; note?: string };
export type Eda = { split: string; rows: number | null; bytes: number | null; columns: Column[]; sample: Record<string, unknown>[]; partial: boolean };

/** The kind of storage a column suggests for the blueprint (RDB column, VDB chunk, file store). why: a short tag for the
 * column list; reason: one sentence naming the field, what it holds and how the service uses it there. */
export type Hint = { store: "VDB" | "RDB" | "파일"; why: string; reason: string };

// 은/는, 을/를 after the last syllable; Latin names (ACDNT_INFO) take the vowel form.
const josa = (w: string, after: string, plain: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return w + (c >= 0 && c < 11172 && c % 28 ? after : plain);
};
const topic = (w: string) => josa(w, "은", "는");

const KIND: Record<string, string> = {
  string_text: "텍스트", string_label: "범주", class_label: "라벨", bool: "참/거짓", int: "정수", float: "실수",
  datetime: "날짜", list: "목록", image: "이미지", audio: "음성", id: "식별자", string: "문자",
};
export const kindOf = (type: string) => KIND[type] ?? type;
export const sizeOf = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${(bytes / 1e6).toFixed(1)} MB`);

/** Storage by the field's values (Hugging Face stats, or rows we profiled). */
// ponytail: a length cut-off, not a semantic check; 200 characters is roughly where a field stops being a title.
export function hintOf(c: Column): Hint {
  const f = c.label ?? c.name;
  if (c.stats?.min !== undefined && c.stats.min === c.stats.max && c.type !== "datetime")
    return { store: "RDB", why: "값이 하나뿐이라 빼도 돼요", reason: `${topic(f)} 모든 행의 값이 같아서 검색에도 필터에도 쓸모가 없어요. 저장하지 않아도 돼요.` };
  if (c.type === "string" || (c.type === "string_text" && !c.stats)) return fieldHint(f);
  const median = Math.round(Number(c.stats?.median ?? c.stats?.mean ?? 0));
  if (c.type === "string_text") return median >= 200
    ? { store: "VDB", why: `긴 글 (중앙값 ${median}자) / 청크로 나눠 임베딩`, reason: `${topic(f)} 한 행이 평균 ${median}자쯤 되는 긴 글이에요. 청크로 나눠 임베딩해 두면 질문과 뜻이 비슷한 부분을 찾아 답변 근거로 꺼낼 수 있어요.` }
    : { store: "RDB", why: "짧은 글 / 제목이나 검색 필드", reason: `${topic(f)} 평균 ${median}자 정도의 짧은 글이라 임베딩해도 뜻을 담을 내용이 적어요. 제목처럼 화면에 보여 주거나 정확한 단어로 찾을 때 써요.` };
  if (c.type === "id") return { store: "RDB", why: "값이 거의 다 달라요 / 키", reason: `${topic(f)} 행마다 값이 달라 각 행을 구분하는 키예요. 다른 표와 이어 붙일 때 값이 정확히 같아야 해서 RDB 컬럼으로 둬요.` };
  if (c.type === "image" || c.type === "audio") return { store: "파일", why: "파일은 저장소에, 경로만 RDB에", reason: `${topic(f)} ${c.type === "audio" ? "음성" : "이미지"} 파일이라 DB에 넣으면 무거워요. 파일 저장소에 두고 경로만 RDB에 남긴 뒤, 필요할 때 모델이 읽어 텍스트나 벡터로 바꿔요.` };
  if (c.type === "datetime") return { store: "RDB", why: "시간축 / 시계열 예측 입력 후보", reason: `${topic(f)} 날짜라서 "최근 7일"처럼 범위로 정확히 걸러야 해요. 시계열 예측을 한다면 시간축으로도 써요.` };
  if (c.type === "int" || c.type === "float") return { store: "RDB", why: "숫자 / 집계나 예측 입력", reason: `${topic(f)} 숫자라서 합계, 평균, 크기 비교 같은 계산에 써요. 임베딩하면 크고 작음을 비교할 수 없어요.` };
  if (c.type === "list") return { store: "RDB", why: "목록 / JSON 컬럼", reason: `${topic(f)} 여러 값이 묶인 목록이라 JSON 컬럼으로 저장해 두고 필요한 값만 꺼내 써요.` };
  return { store: "RDB", why: "범주 / 필터나 학습 라벨", reason: `${topic(f)} 정해진 몇 가지 값 중 하나라서 "같은 값"으로 걸러 보거나 분류 모델의 정답 라벨로 써요.` };
}

/** One line that sums up a column: label shares, number range, text length, date range. */
export function summaryOf(c: Column): string {
  const s = c.stats;
  if (!s) return "";
  const n = (v: unknown) => (typeof v === "number" ? (Number.isInteger(v) ? v.toLocaleString("ko-KR") : v.toFixed(2)) : String(v ?? ""));
  if (s.frequencies) {
    const all = Object.values(s.frequencies).reduce((a, b) => a + b, 0) || 1;
    const top = Object.entries(s.frequencies).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${Math.round((v / all) * 100)}%`);
    return `${s.n_unique ?? Object.keys(s.frequencies).length}종 / ${top.join(" / ")}`;
  }
  if (c.type === "string_text" || c.type === "list") return `길이 평균 ${n(Math.round(Number(s.mean)))} / 최소 ${n(s.min)} / 최대 ${n(s.max)}${c.type === "string_text" ? "자" : "개"}`;
  if (c.type === "id") return `고유값 ${n(s.n_unique)}개`;
  if (s.min !== undefined && s.min === s.max) return `모든 값이 ${n(s.min)}`;
  if (c.type === "audio") return `${n(s.min)} ~ ${n(s.max)}초 / 평균 ${n(s.mean)}초`;
  if (c.type === "datetime") return `${String(s.min).slice(0, 10)} ~ ${String(s.max).slice(0, 10)}`;
  if (s.min !== undefined) return `${n(s.min)} ~ ${n(s.max)} / 평균 ${n(s.mean)}`;
  return "";
}

const get = async (path: string) => {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

const cache = new Map<string, Promise<Eda>>();

/** Statistics and three sample rows of the train split (or the first one). Rejects when the viewer has no copy
 * (gated, private, or not converted yet); statistics alone may be missing for very large datasets. */
export function loadEda(dataset: string): Promise<Eda> {
  const hit = cache.get(dataset);
  if (hit) return hit;
  const q = `dataset=${encodeURIComponent(dataset)}`;
  const run = (async () => {
    const { splits } = (await get(`/splits?${q}`)) as { splits: { config: string; split: string }[] };
    const pick = splits.find((s) => s.split === "train") ?? splits[0];
    if (!pick) throw new Error("no split");
    const at = `${q}&config=${encodeURIComponent(pick.config)}&split=${encodeURIComponent(pick.split)}`;
    const [stats, first, size] = await Promise.all([
      get(`/statistics?${at}`).catch(() => null),
      get(`/first-rows?${at}`),
      get(`/size?${q}`).catch(() => null),
    ]);
    const split = size?.size?.splits?.find((s: { config: string; split: string }) => s.config === pick.config && s.split === pick.split);
    const byName = new Map<string, { column_type: string; column_statistics: Stats }>((stats?.statistics ?? []).map((c: { column_name: string }) => [c.column_name, c]));
    const columns: Column[] = (first.features as { name: string; type: { dtype?: string; _type?: string } }[]).map((f) => {
      const st = byName.get(f.name);
      return { name: f.name, type: st?.column_type ?? f.type.dtype ?? f.type._type ?? "?", stats: st?.column_statistics ?? null };
    });
    return {
      split: pick.split,
      rows: stats?.num_examples ?? split?.num_rows ?? null,
      bytes: split?.num_bytes_parquet_files ?? null,
      columns,
      sample: (first.rows as { row: Record<string, unknown> }[]).slice(0, 3).map((r) => r.row),
      partial: !stats || !!stats.partial,
    };
  })();
  cache.set(dataset, run);
  run.catch(() => cache.delete(dataset));
  return run;
}

/** What a public-data README tells about the data: the field list (서울 열린데이터광장) or the catalog facts
 * (공공데이터포털 lists no fields). Rows and distributions need the portal's API key, so they are not shown. */
export type PublicInfo = { fields: { ko: string; en: string; hint: Hint }[]; meta: [string, string][] };

// ponytail: guessed from the field name only; the portals publish no types.
export function fieldHint(name: string): Hint {
  const f = topic(name);
  // Short-value names first: a URL, type, code or yes/no stays a column even when the name also says 상세 or 내용.
  if (/URL|링크/i.test(name)) return { store: "RDB", why: "링크 / 그대로 보여 줘요", reason: `${f} 링크라서 검색에 쓰지 않고, 답변이나 화면에 그대로 붙여 보여 줘요.` };
  if (/위도|경도|좌표/.test(name)) return { store: "RDB", why: "좌표 / 거리 계산이나 지도", reason: `${f} 좌표라서 "반경 500m 안"처럼 거리를 숫자로 계산해야 해요. 임베딩하면 위치 정보가 사라져요.` };
  if (/주소/.test(name)) return { store: "RDB", why: "주소 / 정확히 찾거나 지도에 표시", reason: `${f} 주소라서 정확히 일치하는 곳을 찾거나 지도 좌표로 바꿀 때 써요.` };
  if (/ID|코드|번호/i.test(name)) return { store: "RDB", why: "키 / 다른 표와 JOIN", reason: `${f} 다른 표와 이어 붙이는 키라서 값이 정확히 같아야 찾을 수 있어요. 뜻이 비슷한 값은 의미가 없어요.` };
  if (/일자|일시|날짜|시간|연도|년월|기간/.test(name)) return { store: "RDB", why: "시간축 / 시계열 예측 입력 후보", reason: `${f} 날짜나 시간이라서 "최근 7일"처럼 범위로 정확히 걸러야 해요. 시계열 예측을 한다면 시간축으로도 써요.` };
  if (/유형|구분|여부|분류|상태/.test(name)) return { store: "RDB", why: "범주 / 필터나 집계", reason: `${f} 정해진 몇 가지 값 중 하나라서 "같은 값"으로 걸러 보거나 유형별로 세는 데 써요.` };
  if (/수$|건수|개수|율$|금액|량$|인원|면적/.test(name)) return { store: "RDB", why: "숫자 / 집계나 예측 입력", reason: `${f} 숫자라서 합계, 평균, 크기 비교 같은 계산에 써요. 임베딩하면 크고 작음을 비교할 수 없어요.` };
  if (/설명|내용|본문|비고|상세정보|요약/.test(name)) return { store: "VDB", why: "글 필드 / 임베딩해 뜻으로 찾기", reason: `${f} 상황을 글로 설명하는 필드예요. 임베딩해 두면 질문과 뜻이 비슷한 ${josa(name, "을", "를")} 찾아 답변 근거로 쓸 수 있어요.` };
  return { store: "RDB", why: "짧은 값 / 필터나 표시", reason: `${f} 짧은 값이라 화면에 보여 주거나 걸러 보는 데 써요. 뜻으로 찾을 만큼 내용이 길지 않아요.` };
}

const META = ["제공기관", "분류", "형식", "서비스명", "수정일", "키워드"];

export function parsePublic(readme: string): PublicInfo {
  const section = readme.split(/^## 제공 필드\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  const fields = [...section.matchAll(/^- (.+?)(?: \(([^)]+)\))?\s*$/gm)].map(([, ko, en]) => ({ ko, en: en ?? "", hint: fieldHint(ko) }));
  const meta = META.flatMap((k) => {
    const m = readme.match(new RegExp(`^${k}: (.+)$`, "m"));
    return m ? [[k, m[1].trim()] as [string, string]] : [];
  });
  return { fields, meta };
}

/** Column profile of raw rows (서울 열린데이터광장 returns every value as a string), in the Dataset Viewer's shape so
 * one view renders both. Types are inferred from the values. */
export function profile(rows: Record<string, unknown>[], total: number | null, split: string): Eda {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns = names.map((name): Column => {
    const all = rows.map((r) => r[name]);
    const vals = all.filter((v) => v !== null && v !== undefined && String(v).trim() !== "").map((v) => String(v).trim());
    const nan_proportion = rows.length ? 1 - vals.length / rows.length : 0;
    if (!vals.length) return { name, type: "string_label", stats: { nan_proportion } };
    const nums = vals.map(Number);
    if (nums.every((n) => Number.isFinite(n))) {
      const stats = numeric(nums);
      const zeros = nums.filter((x) => x === 0).length / nums.length;
      const zero_proportion = zeros > 0 && zeros < 0.5 && Number(stats.median) !== 0 && Number(stats.min) === 0 && Number(stats.median) > 10 ? zeros : undefined;
      return { name, type: nums.every(Number.isInteger) ? "int" : "float", stats: { nan_proportion, ...stats, ...(zero_proportion ? { zero_proportion } : {}) } };
    }
    if (vals.every((v) => /^\d{4}[-./]?\d{2}[-./]?\d{2}/.test(v))) {
      const sorted = [...vals].sort();
      return { name, type: "datetime", stats: { nan_proportion, min: sorted[0], max: sorted.at(-1) } };
    }
    const counts = new Map<string, number>();
    vals.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
    // ponytail: few distinct values = a category; the cut-off is a heuristic, not a schema.
    if (counts.size <= Math.max(20, vals.length * 0.05)) return { name, type: "string_label", stats: { nan_proportion, n_unique: counts.size, frequencies: Object.fromEntries(counts) } };
    // Short values that are almost all different (station IDs, station names) are identifiers, not prose.
    const lengths = vals.map((v) => v.length).sort((a, b) => a - b);
    if (counts.size >= vals.length * 0.95 && lengths[Math.floor(lengths.length / 2)] < 40) return { name, type: "id", stats: { nan_proportion, n_unique: counts.size } };
    return { name, type: "string_text", stats: { nan_proportion, ...numeric(vals.map((v) => v.length)) } };
  });
  return { split, rows: total, bytes: null, columns, sample: rows.slice(0, 3), partial: total !== null && total > rows.length };
}

function numeric(xs: number[]): Stats {
  const sorted = [...xs].sort((a, b) => a - b);
  const min = sorted[0], max = sorted.at(-1)!;
  const step = (max - min) / 10 || 1;
  const hist = Array<number>(10).fill(0);
  xs.forEach((x) => hist[Math.min(9, Math.floor((x - min) / step))]++);
  return {
    min, max, mean: xs.reduce((a, b) => a + b, 0) / xs.length, median: sorted[Math.floor(sorted.length / 2)],
    histogram: { hist, bin_edges: Array.from({ length: 11 }, (_, i) => min + i * step) },
  };
}

const memo = new Map<string, Promise<unknown>>();
/** One request per key for the page's lifetime, so reopening a dataset (or a prefetched one) is instant. */
export function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit) return hit as Promise<T>;
  const p = run();
  memo.set(key, p);
  p.catch(() => memo.delete(key));
  return p;
}

/** Field definitions from a Hugging Face dataset card's front matter (dataset_info.features), for datasets the Dataset
 * Viewer cannot serve (gated, or not converted yet). Types only: no values, so no distributions. */
export function parseHfCard(readme: string): Column[] {
  const front = readme.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const at = front.indexOf("\n  features:\n");
  if (at < 0) return [];
  const lines = front.slice(at + 13).split("\n");
  const cols: Column[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\S/.test(lines[i]) || /^ {2}\w/.test(lines[i])) break; // left the features block
    const name = lines[i].match(/^ {2}- name: (.+)$/)?.[1]?.trim().replace(/^["']|["']$/g, "");
    if (!name) continue;
    const kind = lines[i + 1]?.match(/^ {4}(dtype|struct|sequence|list|class_label):\s*(.*)$/);
    const dtype = kind?.[1] === "dtype" ? kind[2].trim() : kind?.[1] ?? "";
    const type = /^int|^uint/.test(dtype) ? "int" : /^float|^double/.test(dtype) ? "float" : dtype === "bool" ? "bool"
      : dtype === "image" || dtype === "audio" ? dtype : /struct|sequence|list/.test(dtype) ? "list" : dtype === "class_label" ? "class_label" : "string";
    cols.push({ name, type, stats: null, note: dtype ? `카드의 타입: ${dtype}` : undefined });
  }
  return cols;
}
