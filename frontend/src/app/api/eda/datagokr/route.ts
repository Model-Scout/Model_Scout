// A 공공데이터포털 file dataset, profiled. With an API key that has 활용신청 for the dataset, real rows come from the
// portal's file-data API (odcloud) and get the same charts as Hugging Face; without one, the public dataset page still
// gives the row count and the column definitions. The site's own file download is rate-limited behind a CAPTCHA, so
// it is never used here. The key stays on the server (DATA_GO_KR_API_KEY).
import { type Column, type Eda, profile } from "@/lib/eda";

export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; body: unknown }>();
const TYPE: [RegExp, string][] = [[/정수|INT/i, "int"], [/실수|NUM|DEC|FLOAT/i, "float"], [/날짜|DATE|TIME/i, "datetime"]];
const text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const get = (url: string, ms: number) => fetch(url, { signal: AbortSignal.timeout(ms) });

/** Row count and column definitions from the public dataset page. */
async function fromPage(id: string): Promise<{ eda: Eda; uddi: string | null } | null> {
  const html = await (await get(`https://www.data.go.kr/data/${id}/fileData.do`, 6000)).text();
  const rows = Number(html.match(/전체 행[\s\S]{0,200}?([\d,]+)/)?.[1]?.replace(/,/g, "")) || null;
  const at = html.indexOf("데이터 항목(컬럼) 정보");
  const table = at < 0 ? "" : html.slice(at, html.indexOf("</table>", at));
  const columns: Column[] = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, tr]) => [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, c]) => text(c)))
    .filter((c) => c.length >= 6 && c[0] && c[0] !== "항목명")
    .map(([ko, en, , , type, max]) => ({
      name: en || ko, label: en ? ko : undefined, stats: null,
      // Only the declared type is known here, not the values: long text may be prose, anything else is plain text.
      type: TYPE.find(([re]) => re.test(type))?.[1] ?? (Number(max) > 200 ? "string_text" : "string"),
      note: [type.replace(/\(.*\)/, ""), max && `최대 ${max}자`].filter(Boolean).join(" / "),
    }));
  if (!rows && !columns.length) return null;
  const uddi = html.match(/fn_fileDataDown\('\d+',\s*'(uddi:[^']+)'/)?.[1] ?? null;
  return { eda: { split: "컬럼 정의", rows, bytes: null, columns, sample: [], partial: false }, uddi };
}

/** Real rows through the file-data API, when the key has access to this dataset. */
async function fromApi(id: string, key: string): Promise<Eda | null> {
  const spec = await (await get(`https://infuser.odcloud.kr/oas/docs?namespace=${id}/v1`, 5000)).json();
  // One path per uploaded file; the newest has the latest date in its summary.
  const paths = Object.entries(spec.paths ?? {}) as [string, { get?: { summary?: string } }][];
  const date = (s = "") => Number(s.match(/(20\d{6})/)?.[1] ?? 0);
  const [path] = paths.sort((a, b) => date(b[1].get?.summary) - date(a[1].get?.summary))[0] ?? [];
  if (!path) return null;
  const res = await get(`https://api.odcloud.kr/api${path}?page=1&perPage=1000&serviceKey=${encodeURIComponent(key)}`, 8000);
  if (!res.ok) return null; // 401 = no 활용신청 for this dataset yet
  const page = (await res.json()) as { totalCount?: number; data?: Record<string, unknown>[] };
  return page.data?.length ? profile(page.data, page.totalCount ?? page.data.length, `앞 ${page.data.length.toLocaleString("ko-KR")}행`) : null;
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^\d{5,10}$/.test(id)) return Response.json({ detail: "id 형식 오류" }, { status: 422 });
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return Response.json(hit.body);
  try {
    const key = process.env.DATA_GO_KR_API_KEY;
    const api = key ? await fromApi(id, key).catch(() => null) : null;
    const body = api ? { via: "api", eda: api } : await fromPage(id).then((p) => (p ? { via: "page", eda: p.eda } : null));
    if (!body) return Response.json({ detail: "파일 데이터 정보가 없어요" }, { status: 404 });
    cache.set(id, { at: Date.now(), body });
    return Response.json(body);
  } catch {
    return Response.json({ detail: "공공데이터포털이 지금 응답하지 않아요" }, { status: 504 });
  }
}
