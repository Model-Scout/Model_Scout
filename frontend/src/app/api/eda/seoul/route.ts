// Profile of a 서울 열린데이터광장 dataset from its own Open API. The key stays on the server (SEOUL_OPEN_API_KEY);
// the browser gets column statistics and three sample rows, never the key or the raw page.
import { profile } from "@/lib/eda";

export const dynamic = "force-dynamic";

const ROWS = 1000; // the API's page limit
const WAIT = 6000; // give up early: a slow portal must not hold the panel
const cache = new Map<string, { at: number; body: unknown }>();

export async function GET(req: Request) {
  const key = process.env.SEOUL_OPEN_API_KEY;
  if (!key) return Response.json({ detail: "SEOUL_OPEN_API_KEY가 없어요" }, { status: 501 });
  const service = new URL(req.url).searchParams.get("service") ?? "";
  if (!/^[A-Za-z0-9_]{2,64}$/.test(service)) return Response.json({ detail: "service 형식 오류" }, { status: 422 });

  const hit = cache.get(service);
  if (hit && Date.now() - hit.at < 3600_000) return Response.json(hit.body);
  try {
    let res: Response;
    try {
      res = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/${service}/1/${ROWS}/`, { signal: AbortSignal.timeout(WAIT) });
    } catch {
      return Response.json({ detail: "서울 열린데이터광장이 지금 응답하지 않아요. 잠시 뒤 다시 열어 주세요." }, { status: 504 });
    }
    // Services that need extra path values (a date, an area name) answer with an XML error, not JSON.
    const data = (await res.json()) as Record<string, { list_total_count?: number; row?: Record<string, unknown>[] }>;
    const page = Object.values(data).find((v) => Array.isArray(v?.row));
    if (!page?.row?.length) return Response.json({ detail: "행을 받지 못했어요" }, { status: 404 });
    // list_total_count arrives as a number on some services and as a string on others.
    const body = profile(page.row, Number(page.list_total_count) || page.row.length, `앞 ${page.row.length.toLocaleString("ko-KR")}행`);
    cache.set(service, { at: Date.now(), body });
    return Response.json(body);
  } catch {
    return Response.json({ detail: "이 서비스는 추가 조건이 필요해 자동으로 받을 수 없어요" }, { status: 502 });
  }
}
