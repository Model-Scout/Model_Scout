import type { Candidate, Pipeline } from "./api";

/* The container blueprint for any recommendation: datasets on top, then the app, model and storage tiers inside
 * Docker Compose. The indexer loads the service datasets; the api runs one LangGraph node per recommended model,
 * each model in its own container right under its node, so no line crosses another. Built from the result only. */

export type Box = [number, number, number, number];
export type Info = { kind: string; title: string; color: string; lines: string[] };
export type Card = { key: string; box: Box; look: Look; top?: string; title: string; sub?: string; candidateId?: string };
export type Look = "data" | "train" | "index" | "query" | "pill" | "model" | "rdb" | "vdb" | "cache" | "sftstep" | "missing";
export type Name = { key: string; x: number; y: number; text: string; color: string; chip?: boolean };
/** keys: the cards and names this line connects, so hovering one of them highlights it. */
export type Path = { d: string; color: string; dashed?: boolean; head?: boolean; keys: string[] };
export type Label = { text: string; x: number; y: number; color: string; w?: number; align?: "center" | "right" };
export type FrameLook = "band" | "compose" | "indexer" | "api" | "modelbox" | "db" | "cachebox";
export type Blueprint = {
  W: number;
  H: number;
  frames: { box: Box; look: FrameLook }[];
  tiers: { text: string; y: number }[];
  cards: Card[];
  names: Name[];
  paths: Path[];
  labels: Label[];
  infos: Record<string, Info & { box: Box }>;
  mermaid: string;
  /** "질문" for a chat, "요청" for a form/photo/voice request, "작업" for a scheduled batch. */
  flow: string;
  /** What kind of app this is, and whether the backend said so or it was guessed from Korean role text. */
  basis: { kind: string; kindExplicit: boolean; dataExplicit: boolean };
  /** Plain notes on what the board left out or treated as optional, and why, so it never silently disagrees with the
   * recommendation text next to it. */
  notes: string[];
  /** The same design written out as an implementation walkthrough: data preparation, each request step, storage,
   * optional fine-tuning. Built from the board itself, so the prose can never disagree with the drawing. */
  guide: { title: string; items: string[] }[];
  /** The architecture as data, for the implementation spec handed to a coding agent: compose services, the storage
   * decision per dataset, the LangGraph nodes in order, and the cache keys. */
  plan: {
    services: { name: string; image: string; role: string; env: string[]; optional?: boolean }[];
    data: { name: string; id: string; store: "VDB" | "RDB 표" | "실시간 API"; reason: string }[];
    nodes: { name: string; does: string }[];
    cache: string[];
    /** Benchmarks / eval sets the service never serves: the harness measures retrieval with them. */
    evals: { name: string; id: string }[];
    /** Per-model size facts for a GPU budget check (parameters, the backend's GPU-fit estimate). */
    models: { id: string; service: string; size: string }[];
    /** What every answer must show, so a smoke test can assert it: citations, output kind. */
    checks: string[];
  };
  /** How the board stores each served dataset, so the data preview can say when the fields suggest otherwise. */
  placement: Record<string, "vdb" | "table" | "live">;
};

/** Fields proposed for result.py. Older results lack them; then the app kind and each dataset's use are guessed
 * from the Korean role sentences, which is what most layout mistakes trace back to. */
export type AppKind = "chat" | "request" | "batch";
export type Usage = "service" | "train" | "eval";
const usageOf = (c: Candidate) => (c as Candidate & { usage?: Usage }).usage;

export const GREEN = "#3f8f62";
export const PURPLE = "#6f3a68";
export const AMBER = "#c08a1e";
const SFT_COLOR = "#9b6a96";
const H = 540;

type Input = "image" | "audio";
type Task = { step: string; sub: string; server: string; verb: string; input?: Input; out?: string; known: boolean };
const T = (step: string, sub: string, server: string, verb: string, extra: Partial<Task> = {}): Task => ({ step, sub, server, verb, known: true, ...extra });
// Keys are the canonical tasks result.py writes (ai/taxonomy.yaml); aliases cover raw Hugging Face tags in older snapshots.
const TASK_TABLE: [string[], Task][] = [
  [["embedding", "retrieval", "feature-extraction", "sentence-similarity"], T("retrieve", "근거 Top-5", "embed", "질문 벡터")],
  [["reranking", "rerank", "reranker", "text-ranking"], T("rerank", "순서 정리", "rerank", "재정렬")],
  [["generation", "text-generation", "llm", "text2text-generation", "language_modeling", "chat"], T("generate", "답변 작성", "llm", "생성")],
  [["summarization"], T("summarize", "요약", "summarize", "요약", { out: "요약" })],
  [["translation"], T("translate", "번역", "translate", "번역", { out: "번역 결과" })],
  [["question_answering", "question-answering"], T("answer", "답 찾기", "qa", "답 찾기")],
  [["classification", "text-classification", "zero-shot-classification"], T("classify", "분류", "classify", "분류", { out: "분류 결과" })],
  [["information_extraction", "token-classification", "ner"], T("extract", "정보 추출", "extract", "추출", { out: "추출 결과" })],
  [["speech_recognition", "automatic-speech-recognition", "asr"], T("transcribe", "받아쓰기", "asr", "받아쓰기", { input: "audio" })],
  [["audio_classification", "audio-classification"], T("hear", "소리 분류", "audio", "분류", { input: "audio", out: "분류 결과" })],
  [["text_to_speech", "text-to-speech", "tts"], T("speak", "음성 합성", "tts", "합성", { out: "음성" })],
  [["ocr", "document-question-answering"], T("read", "글자 읽기", "ocr", "인식", { input: "image" })],
  [["visual_qa", "visual-question-answering", "image-text-to-text", "image-to-text", "video-text-to-text", "vqa", "image_captioning"], T("look", "이미지 질의", "vqa", "인식", { input: "image" })],
  [["chart_understanding"], T("chart", "차트 이해", "chart", "인식", { input: "image", out: "표" })],
  [["vision", "image-classification", "zero-shot-image-classification", "object-detection", "image-segmentation"], T("see", "이미지 인식", "vision", "인식", { input: "image", out: "인식 결과" })],
  [["image_generation", "text-to-image", "image-to-image"], T("draw", "이미지 생성", "image", "생성", { out: "이미지" })],
  [["table_qa", "table-question-answering"], T("table", "표 질의", "tableqa", "질의")],
  [["tabular_prediction", "tabular-classification", "tabular-regression"], T("predict", "표 예측", "tabular", "예측", { out: "예측 결과" })],
  [["forecasting", "time-series-forecasting", "tsm"], T("forecast", "예측", "forecast", "예측", { out: "예측 결과" })],
  [["tool_use", "tool-use", "agent", "function_calling", "tool_calling", "함수 호출"], T("tools", "도구 호출", "tools", "호출")],
];
const TASK_BY_NAME = new Map(TASK_TABLE.flatMap(([names, t]) => names.map((n) => [n, t] as const)));
// A snapshot without a task carries the license first; never name a node or container after it.
const LICENSE = /^(cc|apache|mit|gpl|lgpl|agpl|bsd|openrail|llama|gemma|other|unknown|공공|조건부|비상업|상업)/i;
const taskOf = (c: Candidate): Task => {
  const raw = (c.tags[0] ?? "").toLowerCase().trim();
  const t = LICENSE.test(raw) ? "" : raw;
  // Hugging Face tags TrOCR/Donut transcription "image-to-text" too.
  if (["image-to-text", "image-text-to-text"].includes(t) && /글자|문서|영수증|손글씨|ocr|trocr|donut|nougat|florence/i.test(c.role + c.id)) return TASK_BY_NAME.get("ocr")!;
  const exact = TASK_BY_NAME.get(t) ?? TASK_BY_NAME.get(t.replace(/[\s-]+/g, "_")) ?? TASK_BY_NAME.get(t.replace(/[\s_]+/g, "-"));
  if (exact) return exact;
  const step = (t || c.name.toLowerCase()).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "model";
  const server = step.length <= 14 ? step : step.slice(0, 15).replace(/-[^-]*$/, "") || step.slice(0, 14);
  return { ...T(step, c.role.split(/[·,/]/)[0].trim().slice(0, 10) || "추론", server, "추론"), known: false };
};
const isEmbedding = (c: Candidate) => taskOf(c).step === "retrieve";
const isGeneration = (c: Candidate) => taskOf(c).step === "generate";
const isRerank = (c: Candidate) => taskOf(c).step === "rerank";
// "both" models are main picks too; "sft" ones are only fine-tuning starting points and "lookup" ones are chat-only.
const isMain = (c: Candidate) => c.type === "model" && (c.group === undefined || c.group === "need" || c.group === "both");
const TRAIN = /파인튜닝|SFT|LoRA|fine-?tun/i;
const BENCH = /bench|eval|heldout|held-out|leaderboard|performance|test/i;
const OUTPUT = new Set(["speak", "draw"]);
// ponytail: name heuristics for public data until the backend says what a dataset is (usage / kind fields).
const isStat = (d: Candidate) => /통계|현황|승하차|동향|집계|건수|시간대별|일별|월별|실적|대여소|주차장|정류장|정류소|시설|위치|좌표|목록|명단/.test(d.name);
const isLive = (d: Candidate) => /실시간/.test(d.name);
const WORD: Record<Input, string> = { image: "사진", audio: "음성" };
const envName = (server: string) => `${server.toUpperCase().replace(/-/g, "_")}_URL`;
// What a node puts in the LangGraph State, by step.
const WHAT: Record<string, string> = { summarize: "요약 텍스트", translate: "번역 텍스트", speak: "합성한 음성 파일 경로", draw: "생성한 이미지 경로",
  forecast: "시점별 예측 수치", predict: "예측 수치", rerank: "문단별 점수 / 새 순서", read: "읽은 텍스트", transcribe: "받아쓴 텍스트",
  chart: "추출한 표 데이터" };
// 을/를, 으로/로 after a Korean final consonant; anything else (Latin names) takes the vowel form.
const josa = (w: string, after: string, plain: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return w + (c >= 0 && c < 11172 && c % 28 ? after : plain);
};

function fmtModel(c: Candidate): string[] {
  const out: string[] = [];
  if (c.parameters_b) out.push(`파라미터 ${c.parameters_b} B`);
  if (c.context_length) out.push(`최대 입력 ${c.context_length.toLocaleString("ko-KR")} tokens`);
  const fit = c.gpu_fit as { label?: string } | null;
  if (fit?.label) out.push(`GPU: ${fit.label}`);
  return out;
}

function serverHint(c: Candidate, t: Task): string {
  const gguf = /gguf/i.test(c.source_id + c.name);
  // GGUF weights load only in llama.cpp (sentence-transformers and vLLM cannot), whatever the task.
  if (gguf && t.step === "retrieve") return "GGUF → llama.cpp server --embedding / POST /v1/embeddings";
  if (gguf) return "GGUF → llama.cpp server (GPU가 있으면 server-cuda 이미지) / OpenAI 호환 API / 컨텍스트는 8k 정도로 제한";
  if (t.step === "generate") return `vLLM 같은 OpenAI 호환 서버 / /v1/chat/completions / GPU 메모리에 맞게 양자화(AWQ 등)와 max_model_len, gpu_memory_utilization을 정해요${c.parameters_b && c.parameters_b > 14 ? ` (${c.parameters_b}B라 큰 GPU가 필요해요)` : ""}`;
  if (t.step === "retrieve") return "FastAPI + sentence-transformers / POST /embed";
  if (t.step === "rerank") return "FastAPI + CrossEncoder / POST /rerank";
  if (t.step === "tools") return "vLLM 같은 OpenAI 호환 서버 / /v1/chat/completions (tools 파라미터)";
  return `FastAPI로 모델을 감싼 추론 서버 / POST /${t.step}`;
}

type Graph = { node: (id: string) => Pipeline["nodes"][number] | undefined; out: (id: string) => Pipeline["nodes"][number][] };
function graphOf(pipeline: Pipeline | null | undefined): Graph {
  const nodes = new Map((pipeline?.nodes ?? []).map((n) => [n.id, n]));
  return {
    node: (cid) => pipeline?.nodes.find((n) => n.candidate_id === cid),
    out: (nid) => (pipeline?.edges ?? []).filter((e) => e.source === nid).map((e) => nodes.get(e.target)).filter((n): n is Pipeline["nodes"][number] => !!n),
  };
}

/** Datasets split by what the service does with them: loaded for every request, or used to fine-tune. Training and
 * evaluation data ("프로젝트 학습·평가") is never served unless the writer's flow wires it into a runtime step. */
const taskOfTag = (c: Candidate) => (c.tags[0] ?? "").toLowerCase();

function splitData(candidates: Candidate[], g: Graph, sft: Candidate | undefined) {
  const datasets = candidates.filter((c) => c.type === "dataset");
  if (datasets.some(usageOf)) {
    const train = sft ? datasets.filter((d) => usageOf(d) === "train") : [];
    return { ingest: datasets.filter((d) => usageOf(d) === "service"), training: train,
      unused: datasets.filter((d) => usageOf(d) !== "service" && !train.includes(d)), explicit: true };
  }
  // Only a pure SFT pick marks a training step; a "both" pick also serves requests.
  const sftIds = new Set(candidates.filter((c) => c.type === "model" && c.group === "sft").map((c) => c.id));
  const service = (d: Candidate) => d.role.includes("서비스 데이터");
  const isTrainNode = (n: Pipeline["nodes"][number]) => TRAIN.test(n.label) || sftIds.has(n.candidate_id ?? "");
  const train = new Set<string>();
  const runtime = new Set<string>();
  for (const d of datasets) {
    const n = g.node(d.id);
    if (!n) continue;
    const outs = g.out(n.id);
    if (outs.some(isTrainNode) && !service(d)) train.add(d.id);
    // A per-model training set ("모델 학습·평가") is never served, even when the flow draws it into its model.
    else if (outs.length && !(d.role.includes("모델 학습·평가") && !service(d) && !d.role.includes("프로젝트 학습·평가"))) runtime.add(d.id);
  }
  const projectOnly = (d: Candidate) => d.role.includes("프로젝트 학습·평가") && !service(d);
  // The flow's fine-tuning data comes first; then data linked to the SFT pick; unwired project data only as a last resort.
  const wired = new Set(train);
  if (sft && !wired.size) {
    const linked = datasets.filter((d) => !service(d) && !runtime.has(d.id) && (d.related.includes(sft.id) || sft.related.includes(d.id)));
    // Data linked to another model (a speech corpus for the ASR model) is not this model's training data.
    const otherModels = (d: Candidate) => d.related.some((r) => r !== sft.id && candidates.some((c) => c.id === r && c.type === "model"));
    (linked.length ? linked : datasets.filter((d) => projectOnly(d) && !runtime.has(d.id) && !otherModels(d))).filter((d) => !BENCH.test(d.name)).forEach((d) => train.add(d.id));
  }
  const ingest = datasets.filter((d) => (runtime.has(d.id) || service(d)) && !train.has(d.id));
  // ponytail: word overlap between dataset ids and same-task model ids; a real relevance score would come from the backend.
  const STOP = new Set(["base", "large", "small", "tiny", "korean", "multilingual", "model", "models", "data", "dataset", "instruct", "embedding", "finetuned", "tuned"]);
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
  const jobWords = new Set(candidates.filter((c) => c.type === "model" && sft && taskOfTag(c) === taskOfTag(sft)).flatMap((c) => words(c.source_id)));
  const fit = (d: Candidate) => words(d.source_id).filter((w) => jobWords.has(w)).length;
  const training = datasets.filter((d) => train.has(d.id)).sort((a, b) => Number(wired.has(b.id)) - Number(wired.has(a.id)) || fit(b) - fit(a));
  // Benchmarks and eval sets measure the model; they are neither served nor trained on.
  return { ingest, training, unused: datasets.filter((d) => projectOnly(d) && BENCH.test(d.name) && !train.has(d.id)), explicit: false };
}

const noteOf = (g: Graph, id: string) => {
  const n = g.node(id);
  return n ? [n.label, n.note].filter(Boolean).join(" / ") : "";
};

/** The blueprint for this recommendation, or null when it has no model to place. */
export function blueprintOf(candidates: Candidate[], pipeline?: Pipeline | null, appKind?: AppKind, query = ""): Blueprint | null {
  const g = graphOf(pipeline);
  const order = (id: string) => {
    const i = pipeline?.nodes.findIndex((n) => n.candidate_id === id) ?? -1;
    return i < 0 ? 1000 + candidates.findIndex((c) => c.id === id) : i;
  };
  // Alternatives for the same need share task and role; keep the first (backend rank order). Different jobs that
  // happen to share a task, models without a known task and models the writer's flow names all stay.
  // result.py joins a "both" pick's purposes with " / ", so each purpose is its own key.
  // An unknown task is keyed by role alone; a blank role by task alone (alternatives still share it).
  const keysOf = (c: Candidate) => {
    const t = taskOf(c);
    const roles = c.role.split(" / ").map((r) => r.trim()).filter(Boolean);
    return t.known ? (roles.length ? roles.map((r) => `${t.step}|${r}`) : [`${t.step}|`]) : roles.length ? roles.map((r) => `?|${r}`) : [c.id];
  };
  // The flow's pick stands for its need even when an alternative is listed before it.
  const seen = new Set(candidates.filter((c) => isMain(c) && g.node(c.id)).flatMap(keysOf));
  const models = candidates.filter(isMain).filter((c) => {
    if (g.node(c.id)) return true;
    const keys = keysOf(c);
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
  if (models.length === 0) return null;
  // The model a "LoRA SFT" flow node points to is the SFT pick; otherwise the first sft pick, then a "both" one.
  // A node that carries a model ("SFT 검토 후보" = E-star) is that model; a bare step ("LoRA SFT") points to it.
  const modelAt = (n: Pipeline["nodes"][number]) => candidates.find((c) => c.id === n.candidate_id && c.type === "model");
  const flowSft = pipeline?.nodes.filter((n) => TRAIN.test(n.label)).flatMap((n) => (n.candidate_id ? [n] : g.out(n.id)))
    .map(modelAt).find(Boolean);
  const sft = flowSft ?? candidates.find((c) => c.type === "model" && c.group === "sft") ?? candidates.find((c) => c.type === "model" && c.group === "both" && TRAIN.test(c.role));
  const { ingest, training, unused, explicit: dataExplicit } = splitData(candidates, g, sft);
  // A dataset the flow feeds to a model other than an embedding model (e.g. usage history → forecaster) is a table,
  // loaded into the RDB for that node; only the rest are documents to chunk and embed. Without a flow, a table-QA
  // model with no embedding model to search takes the service data as its table.
  const tableModel = models.some(isEmbedding) ? undefined : models.find((m) => taskOf(m).step === "table");
  const embedIds = new Set(candidates.filter(isEmbedding).map((c) => c.id));
  const byId = new Map((pipeline?.nodes ?? []).map((n) => [n.id, n]));
  // The flow's embedding model pointing at a dataset ("검색 쿼리") makes it the search corpus, whatever it feeds next.
  const searched = (nid: string) => (pipeline?.edges ?? []).some((e) => e.target === nid && embedIds.has(byId.get(e.source)?.candidate_id ?? ""));
  const genModel = models.find(isGeneration);
  const tableFor = (d: Candidate) => {
    const n = g.node(d.id);
    // Realtime feeds are fetched per request, even when the flow points the embedding model at them.
    if (isLive(d) && genModel) return n ? g.out(n.id).find((o) => o.candidate_id && !embedIds.has(o.candidate_id)) ?? { id: genModel.id, label: "generate", candidate_id: genModel.id } : { id: genModel.id, label: "generate", candidate_id: genModel.id };
    if (n && searched(n.id)) return undefined;
    const wired = n ? g.out(n.id).find((o) => o.candidate_id && !embedIds.has(o.candidate_id)) : undefined;
    if (wired) return wired;
    if (!n && tableModel && !pipeline) return { id: tableModel.id, label: taskOf(tableModel).sub, candidate_id: tableModel.id };
    // Statistics and realtime feeds are numbers, not prose: embedding them only pollutes the Top-5. The LLM reads them as tables.
    if ((isStat(d) || isLive(d)) && genModel) return { id: genModel.id, label: "generate", candidate_id: genModel.id };
    return undefined;
  };
  const docs = ingest.filter((d) => !tableFor(d));
  // A photo/PDF reader of documents (by the flow: it feeds the embedding model; without one: its role says documents).
  const docReader = (m: Candidate) => taskOf(m).input === "image" && /문서|PDF|페이지|논문|스캔|노트|손글씨/i.test(m.role);
  const embedModel = models.find(isEmbedding);
  const feedsEmbed = (m: Candidate) => !!embedModel && g.out(g.node(m.id)?.id ?? "").some((n) => n.candidate_id === embedModel.id);
  // Only image readers parse documents (speech recognition serves the request), and one the flow leaves out still counts.
  const readers = embedModel ? models.filter((m) => m !== embedModel && taskOf(m).input === "image" && (pipeline ? feedsEmbed(m) || (!g.node(m.id) && docReader(m)) : docReader(m))) : [];
  // Users' own uploads are a corpus too: flow nodes that feed the embedding model or a reader ("사내 규정 문서 업로드").
  // An entry node a user types into ("사용자 요청", "질문"), unless it names a file to upload.
  const asks = /질문|문의|검색어|대화|채팅|메시지|상담|요청|쿼리|query|request/i;
  const isAsk = (label: string) => asks.test(label) && !/업로드|문서|파일|PDF/i.test(label);
  // A corpus node is an upload only when it says so (업로드, 사내, 사용자 …) or when nothing recommended stands in for it;
  // "법률 문서" next to recommended law datasets is just their group name, and "사용자 위치" is request input.
  const corpusWord = /문서|자료|파일|업로드|PDF|규정|매뉴얼|기록|노트|사진|논문|코퍼스|corpus|docs?\b/i;
  const isUpload = (label: string) => corpusWord.test(label) && !isAsk(label) && (/업로드|사내|사용자|직원|우리|내 /.test(label) || !docs.length);
  const uploadNodes = pipeline && embedModel ? pipeline.nodes.filter((n) => !n.candidate_id && isUpload(n.label)
    && g.out(n.id).some((o) => o.candidate_id === embedModel.id || readers.some((r) => r.id === o.candidate_id))) : [];
  const uploads = [...new Set(uploadNodes.map((n) => n.label))];
  if (!uploads.length && !pipeline && readers.length) uploads.push("사용자가 올린 문서");
  // The embedding model serves retrieval only when there are documents to index; otherwise it is a node like any other.
  const embedder = docs.length || uploads.length ? embedModel : undefined;
  const generator = models.find(isGeneration);
  const parsers = embedder ? readers : [];
  const rank = (c: Candidate) => (isEmbedding(c) && order(c.id) >= 1000 ? -2 : isRerank(c) && order(c.id) >= 1000 ? -1 : isGeneration(c) && order(c.id) >= 1000 ? 1e6 : order(c.id));
  // A second embedding model next to the retrieval embedder would make vectors nothing reads; it stays an alternative.
  const spareEmbeds = embedder ? models.filter((c) => c !== embedder && isEmbedding(c)) : ingest.length ? models.filter(isEmbedding) : [];
  const rest = models.filter((c) => c !== embedder && !parsers.includes(c) && !spareEmbeds.includes(c));
  // Models that read the user's photo or voice run first; voice or image output works on the checked text, after verify.
  const perceive = rest.filter((c) => taskOf(c).input).sort((a, b) => order(a.id) - order(b.id));
  // A speech or image model the user's words never ask for ("일정 조율" with no 음성) is an optional side door: the
  // request still starts as typed text, and the model runs only when such a file arrives.
  const asksVoice = /음성|녹음|말로|통화|오디오|받아쓰|소리|voice|speech|audio|record|call|transcri/i.test(query);
  const asksImage = /사진|이미지|스캔|영수증|캡처|차트|그림|PDF|photo|image|picture|scan|receipt|chart|screenshot/i.test(query);
  const optionalIn = (m: Candidate) => !!query && ((taskOf(m).input === "audio" && !asksVoice) || (taskOf(m).input === "image" && !asksImage));
  const optionalAll = perceive.length > 0 && perceive.every(optionalIn);
  const emit = rest.filter((c) => OUTPUT.has(taskOf(c).step)).sort((a, b) => order(a.id) - order(b.id));
  const mid = rest.filter((c) => !taskOf(c).input && !OUTPUT.has(taskOf(c).step)).sort((a, b) => rank(a) - rank(b));
  // A model the writer's flow puts before retrieval runs before it here too; without a flow, a classifier (query intent) does.
  const pre = embedder ? mid.filter((c) => !isEmbedding(c) && !isRerank(c) && !isGeneration(c) &&
    (order(embedder.id) < 1000 ? order(c.id) < order(embedder.id) : taskOf(c).step === "classify")) : [];
  const post = mid.filter((c) => !pre.includes(c));
  const others = [...perceive, ...pre, ...post, ...emit];
  // One compose service per model: a second model of the same task gets "-2".
  const used = new Map<string, number>();
  const serverOf = new Map([...(embedder ? [embedder] : []), ...parsers, ...others].map((m) => {
    const base = m === embedder ? "embed" : taskOf(m).server;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return [m.id, n === 1 ? base : `${base}-${n}`] as const;
  }));
  const srv = (m: Candidate) => serverOf.get(m.id) ?? taskOf(m).server;
  const hasTools = others.some((m) => taskOf(m).step === "tools");
  const lastGen = post.filter(isGeneration).at(-1);

  // A part the user's words call for that no recommended model covers: drawn as a dashed "모델 없음" step, not silently dropped.
  const has = (step: string) => models.some((m) => taskOf(m).step === step);
  const needAsr = /녹음|통화|오디오|음성 (주문|입력|메모)|받아쓰|말로|voice|speech|audio|recording|transcri/i.test(query) && !models.some((m) => taskOf(m).input === "audio");
  const needOcr = !needAsr && /사진|스캔|영수증|캡처|이미지 속|글자를 읽|photo|scan|receipt|screenshot|ocr/i.test(query) && !models.some((m) => taskOf(m).input === "image");
  // "비슷한 답변을 찾는" is search over existing answers; only a chatbot / RAG / 답변 생성 needs a generator.
  const needLlm = /챗봇|RAG|답변 ?(생성|작성)|답해 ?주|답하는|대화형|chatbot|answer questions/i.test(query) && !genModel && !["answer", "table", "look", "chart"].some(has);
  const ghost: Input | undefined = needAsr ? "audio" : needOcr ? "image" : undefined;
  const fileInputs = [...new Set(perceive.map((m) => taskOf(m).input!))];
  const inputs = ghost && !fileInputs.length ? [ghost] : optionalAll ? [] : fileInputs;
  // Where requests come from in the flow: nodes nothing points to, other than uploads to index and training data.
  const sources = (pipeline?.nodes ?? []).filter((n) => !n.candidate_id && !pipeline!.edges.some((e) => e.target === n.id) && !uploadNodes.includes(n)
    && g.out(n.id).some((o) => !TRAIN.test(o.label)));
  const sourceLabel = sources.map((n) => n.label).join(" / ");
  // A typed question to a language model (or a QA model) is a chat; a form, a schedule, a text to illustrate is a request.
  const qa = models.some((m) => ["table", "answer"].includes(taskOf(m).step));
  // Without an entry node, a predictor/extractor feeding the LLM (and nothing to search) is a request, not a chat.
  const structured = models.some((m) => ["predict", "forecast", "extract"].includes(taskOf(m).step)) && !models.some(isEmbedding) && !qa;
  const notChat = sources.length ? !sources.some((n) => isAsk(n.label)) : structured;
  const chat = appKind ? appKind === "chat" : !inputs.length && !emit.length && (!!generator || qa) && !notChat;
  const batch = appKind === "batch";
  const fileIn = !batch && !inputs.length && /업로드|파일|CSV|XLSX|엑셀/i.test(sourceLabel);
  const inWord = batch ? "스케줄" : inputs.length === 0 ? (chat ? "질문" : fileIn ? "파일" : "입력") : inputs.length === 1 ? WORD[inputs[0]] : "입력";
  const inLong = inputs.map((i) => WORD[i]).join(" / ");
  const flow = chat ? "질문" : batch ? "작업" : "요청";
  const stateWord = chat ? "대화" : flow;
  const lastEmit = emit.at(-1);
  // Citations need an LLM answer shown as text; a voice answer does not carry them.
  const cites = !!embedder && !!generator && !lastEmit;
  const outs = [...new Set([...perceive, ...pre, ...post].map((m) => taskOf(m).out).filter((o): o is string => !!o))];
  const outWord = lastEmit ? { speak: "음성", draw: "이미지" }[taskOf(lastEmit).step]! : (generator || qa) && chat ? "답변" : "결과";
  const answer = chat ? (cites ? "답변 + 출처" : "답변") : "생성 결과";
  // In a chat, a label or prediction stays visible next to the answer (translated text is only its input); in a request
  // every model output shows.
  const labelOuts = [...new Set([...perceive, ...pre, ...post].filter((m) => ["classify", "extract", "see", "hear", "predict", "forecast", "chart"].includes(taskOf(m).step))
    .map((m) => taskOf(m).out!.replace(/ 결과$/, "")))];
  const shortOuts = outs.map((o) => o.replace(/ 결과$/, ""));
  const outTitle = lastEmit ? taskOf(lastEmit).out!
    : generator ? (chat ? (labelOuts.length ? `${labelOuts.join(" / ")} + ${answer}` : answer) : labelOuts.length ? `${labelOuts.join(" / ")} + 결과` : "결과")
    : outs.length > 1 ? `${shortOuts.join(" / ")} 결과` : outs[0] ?? "결과";
  const output = pipeline?.nodes.find((n) => !n.candidate_id && !TRAIN.test(n.label) && g.out(n.id).length === 0 && !sources.includes(n) && !uploadNodes.includes(n));
  const outLabel = output?.label ?? outTitle;
  const shownData = ingest.slice(0, 3);
  const corpus = [...uploads, ...docs.map((d) => d.name)].join(", ");
  const tables = ingest.filter((d) => tableFor(d) && !isLive(d));
  const live = ingest.filter((d) => isLive(d) && tableFor(d));
  // Realtime feeds are fetched per request, so they alone never need an indexer.
  const hasIndex = ingest.some((d) => !live.includes(d)) || !!embedder;
  // The lookup node reads service data that no model node owns; tables go straight to their model.
  const lookup = !embedder && ingest.some((d) => !tableFor(d));
  const lookupNames = ingest.filter((d) => !tableFor(d)).map((d) => d.name).join(", ");

  const infos: Blueprint["infos"] = {};
  const cards: Card[] = [];
  const names: Name[] = [];
  const paths: Path[] = [];
  const labels: Label[] = [];
  const frames: Blueprint["frames"] = [];
  const info = (key: string, box: Box, i: Info) => (infos[key] = { ...i, lines: i.lines.filter(Boolean), box });

  // ---- app tier: indexer ----
  const CW = 72, GAP = 14, SLOT = 120;
  const indexSteps = !hasIndex ? [] : embedder
    ? [[parsers.length ? "파싱 / 분리" : "분리", "청크 단위"], ["메타 저장", "원문 / 출처"], ["임베딩", "바뀐 행만"], ["벡터 저장", "HNSW"]]
    : [["정제", "형식 통일"], ["저장", "RDB 적재"]];
  const idxX = 24;
  const idxRight = indexSteps.length ? idxX + 12 + indexSteps.length * (CW + GAP) - GAP + 12 : idxX - 48;
  const dataNames = ingest.filter((d) => !live.includes(d)).map((d) => d.name).join(", ");
  const stepCenter = (i: number) => idxX + 12 + i * (CW + GAP) + CW / 2;
  indexSteps.forEach(([title, sub], i) => {
    const key = `X${i + 1}`;
    const box: Box = [idxX + 12 + i * (CW + GAP), 148, CW, 56];
    cards.push({ key, box, look: "index", top: `색인 ${"①②③④"[i]}`, title, sub });
    const lines = embedder
      ? [
          [...parsers.map((p) => `${josa(p.name, "으로", "로")} ${josa(uploads.join(", ") || "문서", "을", "를")} 텍스트로 파싱 (${srv(p)} 컨테이너)`), `${josa(corpus, "을", "를")} 검색 단위(청크)로 나눠요`, "제목 / 번호 같은 구조가 있으면 그 단위로"],
          ["원문 / 출처 / 날짜를 RDB에 저장", "행마다 content_hash를 남겨 바뀐 것만 다시 임베딩",
            tables.length ? `표 데이터 ${tables.map((d) => d.name).join(", ")}는 청크 없이 RDB 테이블에 적재` : ""],
          [`${josa(embedder.name, "으로", "로")} 청크를 벡터로`, "content_hash가 바뀐 청크만 / 100개씩 묶어서 embed에 요청"],
          ["VDB 테이블에 UPSERT", "HNSW / 코사인 거리 인덱스"],
        ][i]
      : [
          [`${dataNames}의 형식 / 단위를 맞춰요`, "빠진 값 / 중복을 정리"],
          ["RDB 테이블에 적재", lookup ? `lookup 노드가 ${flow}마다 여기서 읽어요` : "",
            ...tables.map((d) => `${d.name}는 ${tableFor(d)!.label} 노드가 읽어요`)],
        ][i];
    info(key, box, { kind: `색인 ${"①②③④"[i]}${i === 1 ? " → RDB" : i === 2 && embedder ? " → embed" : i === 3 ? " → VDB" : ""}`, title, color: "#2e6b49", lines });
  });
  for (let i = 0; i + 1 < indexSteps.length; i++) {
    const x = idxX + 12 + (i + 1) * (CW + GAP) - GAP;
    paths.push({ d: `M${x},176 H${x + GAP - 1}`, color: GREEN, head: true, keys: [`X${i + 1}`, `X${i + 2}`, "IDX"] });
  }
  if (indexSteps.length) {
    frames.push({ box: [idxX, 108, idxRight - idxX, 128], look: "indexer" });
    const text = embedder ? `indexer / 색인 (${uploads.length ? "업로드 시" : "배포 시"})` : "indexer / 적재";
    const nx = Math.max(stepCenter(0) + 8, idxRight - (embedder ? 158 : 100));
    names.push({ key: "IDX", x: nx, y: 112, text, color: "#2e6b49" });
    info("IDX", [nx, 112, embedder ? 150 : 92, 16], { kind: "앱 컨테이너 / 색인 흐름", title: "indexer", color: "#2e6b49", lines: [
      `읽는 데이터: ${[...uploads, ...ingest.filter((d) => !live.includes(d)).map((d) => d.name)].join(", ")}`,
      uploads.length ? `업로드할 때마다 그 문서만 색인 (api가 indexer 작업 실행)${ingest.length ? " / 공개 데이터는 배포 때 한 번" : ""}`
        : "배포할 때 한 번, 데이터가 바뀔 때 다시 실행 (docker compose run --rm indexer)",
      `env DATABASE_URL(쓰기 계정)${embedder ? " / EMBED_URL" : ""}${parsers.map((p) => ` / ${envName(srv(p))}`).join("")}`,
      live.length ? `실시간 데이터 ${live.map((d) => d.name).join(", ")}는 색인하지 않아요 (요청 때 API로 받아요)` : "",
      embedder ? "로그: 문서 수 / 청크 수 / 실패 문서" : "로그: 행 수 / 실패 행"] });
  }

  // ---- app tier: api (LangGraph) ----
  type Slot = { key: string; w: number; model?: Candidate; kind: "pill" | "plain" | "model" | "data" | "missing"; need?: "asr" | "ocr" | "llm" };
  const slots: Slot[] = [{ key: "Q0", w: 44, kind: "pill" }];
  if (needAsr || needOcr) slots.push({ key: "GX0", w: CW, kind: "missing", need: needAsr ? "asr" : "ocr" });
  perceive.forEach((m, i) => slots.push({ key: `GP${i}`, w: SLOT, kind: "model", model: m }));
  slots.push({ key: "G1", w: CW, kind: "plain" });
  pre.forEach((m, i) => slots.push({ key: `GB${i}`, w: SLOT, kind: "model", model: m }));
  if (embedder || lookup) slots.push({ key: "GD", w: CW, kind: "data", model: embedder });
  post.forEach((m, i) => slots.push({ key: `GM${i}`, w: SLOT, kind: "model", model: m }));
  // With an LLM, verify checks its text before voice or image output; without one, the output model's result is final.
  const late = !generator && emit.length > 0;
  if (needLlm) slots.push({ key: "GX1", w: CW, kind: "missing", need: "llm" });
  if (!late) slots.push({ key: "GV", w: CW, kind: "plain" });
  emit.forEach((m, i) => slots.push({ key: `GE${i}`, w: SLOT, kind: "model", model: m }));
  if (late) slots.push({ key: "GV", w: CW, kind: "plain" });
  const single = perceive.length + pre.length + post.length + emit.length + (embedder || lookup ? 1 : 0) <= 1;
  slots.push({ key: "Q9", w: 44, kind: "pill" });
  const lay = (x0: number) => {
    let cursor = x0 + 12;
    return slots.map((s) => {
      const x = cursor;
      cursor += s.w + GAP;
      return x;
    });
  };
  // The embed box sits in the gap below the indexer's right end; every model container must clear it.
  const fx = idxRight - 14;
  let apiX = idxRight + 48;
  if (embedder) {
    const first = lay(apiX).filter((_, i) => slots[i].kind === "model")[0];
    if (first !== undefined && first < fx + 168) apiX += fx + 168 - first;
  }
  const xs = lay(apiX);
  const apiRight = xs.at(-1)! + 44 + 12;
  const center = (i: number) => xs[i] + slots[i].w / 2;
  let num = 0;
  slots.forEach((s, i) => {
    const cx = center(i);
    const box: Box = s.kind === "pill" ? [cx - 22, 158, 44, 36] : [cx - CW / 2, 148, CW, 56];
    if (i + 1 < slots.length) {
      const right = box[0] + box[2];
      const next = slots[i + 1].kind === "pill" ? center(i + 1) - 22 : center(i + 1) - CW / 2;
      paths.push({ d: `M${right},176 H${next - 1}`, color: PURPLE, head: true, keys: [s.key, slots[i + 1].key, "API"] });
    }
    if (s.kind === "pill") {
      const first = i === 0;
      // The flow's own output name when it fits; never a perception word ('인식') standing in for the LLM's output.
      const end = output ? (output.label.length <= 4 ? output.label : outWord) : outTitle.length <= 3 ? outTitle : outWord;
      cards.push({ key: s.key, box, look: "pill", title: first ? inWord : end });
      info(s.key, box, first
        ? { kind: `${flow} 흐름 시작`, title: sourceLabel || (inputs.length ? inLong : inWord), color: PURPLE, lines: batch
            ? ["스케줄러(cron)가 정해진 시각에 작업을 시작해요", "사용자 입력 없이 실행 / 실패하면 다음 회차에 다시 시도"]
            : inputs.length || fileIn
            ? [`사용자가 올린 ${inLong ? `${inLong} ` : ""}파일 (크기 / 형식 제한은 보안 설계)`, "파일은 임시 저장소에, 경로만 LangGraph State에 담겨요",
                inputs.length > 1 ? `파일 형식에 따라 ${perceive.map((m) => taskOf(m).step).join(" 또는 ")} 한쪽만 실행 (LangGraph 조건부 엣지)` : ""]
            : [`화면에서 들어온 ${inWord} (입구 / 요청 제한은 보안 설계)`, `LangGraph State.${chat ? "question" : "input"}에 담겨요`,
                optionalAll ? `${perceive.map((m) => (taskOf(m).input === "audio" ? "음성" : "이미지")).join(" / ")} 파일도 받는다면 ${perceive.map((m) => taskOf(m).step).join(" / ")}를 먼저 거쳐요 (선택)` : ""] }
        : { kind: `${flow} 흐름 끝`, title: outLabel, color: PURPLE, lines: [output?.note || (
            batch ? "결과를 DB에 저장하고 알림으로 보내요"
            : lastEmit ? (taskOf(lastEmit).step === "speak" ? "합성한 음성을 스트림 / 파일로 보내요" : "생성한 이미지를 파일 URL로 보내요")
            : generator && chat ? (cites ? "글자 단위로 스트리밍 / 인용한 근거 목록을 함께 보내요" : "글자 단위로 스트리밍")
            : generator ? "생성 결과를 한 번에 보내요"
            : single ? "앞 노드 결과를 화면에 보내요" : "각 노드 결과를 합쳐 화면에 보내요")] });
      return;
    }
    num += 1;
    const kind = `${flow} ${num} / LangGraph 노드`;
    let title: string, sub: string, lines: string[];
    if (s.key === "G1") {
      const labelsOnly = perceive.length > 0 && perceive.every((m) => taskOf(m).out);
      [title, sub] = batch ? ["collect", "새 데이터 수집"] : labelsOnly ? ["prepare", "결과 정리"] : ["normalize", perceive.length ? "텍스트 정리" : `${inWord} 정리`];
      lines = batch
        ? [`${sources.length ? `${sourceLabel} 시각에 ` : ""}지난 실행 이후 새로 들어온 데이터만 모아요`, "처리 위치는 checkpoints에 남겨 다음 실행이 이어가요"]
        : labelsOnly
        ? ["앞 노드의 라벨 / 점수를 다음 노드가 받을 형식으로 정리해요"]
        : perceive.length && !optionalAll
          ? [`앞 노드가 ${inLong}에서 뽑은 텍스트를 정리해요: 줄바꿈 / 공백 / 깨진 글자`, "다음 노드는 이 텍스트를 입력으로 받아요"]
          : optionalAll
            ? [`글로 받은 ${inWord}, 또는 ${perceive.map((m) => taskOf(m).step).join(" / ")}가 파일에서 뽑은 텍스트를 정리해요`, "다음 노드는 이 텍스트를 입력으로 받아요"]
          : chat
            ? ["질문 표기를 정리해요: 공백 / 약어 / 용어 통일", "약어 사전은 시작할 때 메모리에 올려 두기"]
            : ["입력 형식을 확인하고 정리해요: 빈 값 / 공백 / 단위", "다음 노드가 받을 필드로 나눠 State에 담아요"];
    } else if (s.kind === "data") {
      if (embedder) {
        [title, sub] = ["retrieve", "근거 Top-5"];
        lines = [`${flow} 텍스트를 ${josa(embedder.name, "으로", "로")} 벡터화 (캐시: ${flow} 벡터 1일)`, "VDB에서 가까운 5개 + RDB 원문 / 출처를 한 SQL로 JOIN", `찾는 곳: ${corpus}`, "검색 결과 캐시 1시간 / 재색인 때 무효화",
          tables.length ? `표 데이터 ${tables.map((d) => d.name).join(", ")}는 ${[...new Set(tables.map((d) => tableFor(d)!.label))].join(", ")} 노드가 RDB에서 읽어요` : ""];
      } else {
        [title, sub] = ["lookup", "데이터 조회"];
        lines = [`RDB에서 ${flow}에 맞는 행을 조회: ${lookupNames}`, "조회 결과 캐시 1시간 / 재적재 때 무효화"];
      }
    } else if (s.kind === "missing") {
      const MISS = {
        asr: ["transcribe", "음성을 글로 바꾸는 모델(ASR)", "녹음이나 음성"],
        ocr: ["read", "사진 속 글자를 읽는 모델(OCR)", "사진이나 이미지"],
        llm: ["generate", "답변을 쓰는 생성 모델(LLM)", "챗봇이나 답변"],
      } as const;
      const [t, what, why] = MISS[s.need!];
      [title, sub] = [t, "추천 모델 없음"];
      lines = [`요청 문장에 ${why}이 들어 있는데, 추천 결과에 ${what}이 없어요`, "이 단계가 없으면 서비스가 끝까지 동작하지 않아요. 모델을 하나 더 골라 이 자리에 넣어 주세요"];
      cards.push({ key: s.key, box, look: "missing", top: `${flow} ${num}`, title, sub });
      info(s.key, box, { kind: `${flow} ${num} / 빠진 단계`, title, color: AMBER, lines });
      return;
    } else if (s.kind === "model" && s.model) {
      const m = s.model;
      const t = taskOf(m);
      const bareEmbed = isEmbedding(m);
      // A second model of the same task is named after its own service (classify-2), so the nodes stay apart.
      [title, sub] = bareEmbed ? [srv(m) === "embed" ? "embed" : srv(m), "벡터화"] : [srv(m) !== t.server ? srv(m) : t.step, isGeneration(m) && !chat ? "텍스트 생성" : optionalIn(m) ? `${t.input === "audio" ? "음성" : "사진"}일 때만` : t.sub];
      const note = noteOf(g, m.id);
      const node = g.node(m.id);
      const next = node ? g.out(node.id).filter((n) => !n.candidate_id && n !== output && !TRAIN.test(n.label)) : [];
      const what = WHAT[t.step] ?? (t.out ? "결과 라벨 / 점수" : "결과 텍스트");
      const data = ingest.filter((d) => tableFor(d)?.candidate_id === m.id);
      // The flow often labels a node with the model's own name; repeating it says nothing new.
      lines = [[m.name, m.role.trim()].filter(Boolean).join(" - "), note && note !== m.name && !note.startsWith(`${m.name} /`) ? `흐름도: ${note}` : "",
        optionalIn(m) ? `요청 문장에 ${t.input === "audio" ? "음성" : "사진"} 이야기는 없어서 선택 단계예요. ${t.input === "audio" ? "음성" : "이미지"} 파일이 올 때만 실행하고, 글은 바로 다음 단계로 가요` : "",
        isGeneration(m) ? `system 프롬프트 + few-shot + 앞 노드 결과를 넣어 ${chat ? "스트리밍 생성" : "한 번에 생성"}`
          : t.step === "tools" ? "모델이 함수 호출 JSON을 만들면 api가 외부 API를 실행해 결과를 다음 노드에 넘겨요"
          : bareEmbed && embedder ? `이 단계용 벡터를 ${srv(m)} 컨테이너에서 만들어요 / 색인은 ${josa(embedder.name, "으로", "로")}만 해서 비교할 색인이 따로 없어요`
          : bareEmbed ? "추천된 서비스 데이터가 없어 벡터만 만들어요 / 사용자 문서를 검색하려면 indexer와 VDB를 추가해야 해요"
          : t.input ? `${WORD[t.input]} 파일을 ${srv(m)} 컨테이너에 보내 ${josa(what, "을", "를")} State에 담아요${inputs.length > 1 ? ` (${WORD[t.input]}일 때만)` : ""}`
          : `${srv(m)} 컨테이너에 요청하고 ${josa(what, "을", "를")} State에 담아요`,
        ...data.map((d) => live.includes(d) ? `입력 데이터: ${d.name} (실시간이라 요청 때 Open API로 받아요 / 캐시 1분)` : `입력 데이터: ${d.name} (RDB 테이블, SQL로 필요한 행만)`),
        m === lastGen ? (hasTools ? "답변 캐시 없음 / 도구 결과가 매번 달라요" : chat ? "답변은 캐시하지 않아요 / 대화 맥락이 매번 달라요" : live.length ? "결과 캐시 없음 / 실시간 데이터를 써요" : "결과 캐시 1일 / 프롬프트 버전 포함") : "",
        ...next.map((n) => `다음 단계: ${[n.label, n.note].filter(Boolean).join(" / ")}`)];
    } else {
      [title, sub] = generator ? ["verify", cites ? "근거 확인" : "형식 확인"] : single ? ["format", "응답 정리"] : ["combine", "결과 조합"];
      lines = generator
        ? [cites ? "근거에 없는 인용을 지우고 형식을 확인" : "출력 형식을 확인", "형식이 깨지면 generate를 1회 다시 실행", `${stateWord} 상태를 checkpoints에 저장`]
        : [single ? "앞 노드 결과를 응답 형식으로 정리해요" : "앞 노드들의 결과를 하나로 합쳐요", `${stateWord} 상태를 checkpoints에 저장`];
    }
    cards.push({ key: s.key, box, look: "query", top: `${flow} ${num}`, title, sub });
    info(s.key, box, { kind, title, color: PURPLE, lines });
  });
  const apiName = batch ? "worker / 배치 작업 (LangGraph)" : `api / ${chat ? "질의응답" : "요청 처리"} (LangGraph)`;
  frames.push({ box: [apiX, 108, apiRight - apiX, 128], look: "api" });
  names.push({ key: "API", x: apiX + 12, y: 112, text: apiName, color: PURPLE });
  info("API", [apiX + 12, 112, 180, 16], { kind: `앱 컨테이너 / ${flow} 흐름`, title: "api / FastAPI + LangGraph", color: PURPLE, lines: [
    `노드: ${cards.filter((c) => c.look === "query").map((c) => c.title).join(" → ")}`, batch ? "스케줄마다 실행 / 외부 포트 없음" : `${flow}마다 실행 / 포트 8000 내부`,
    `env ${[hasIndex ? "DATABASE_URL(조회 + checkpoints 쓰기)" : "DATABASE_URL(checkpoints 쓰기)", embedder ? "EMBED_URL" : "",
      ...others.map((m) => envName(srv(m))), "REDIS_URL"].filter(Boolean).join(" / ")}`,
    "로그: trace_id / 노드별 시간"] });

  // ---- model tier ----
  const modelCard = (key: string, m: Candidate, box: Box, frame: Box, cname: string) => {
    frames.push({ box: frame, look: "modelbox" });
    const t = taskOf(m);
    const tag = t.known ? m.tags[0] : m.tags.find((x) => !LICENSE.test(x));
    cards.push({ key, box, look: "model", title: m.name, sub: tag ?? "모델", candidateId: m.id });
    info(key, box, { kind: tag ? `모델 / ${tag}` : "모델", title: m.name, color: PURPLE, lines: [m.role.trim(), ...fmtModel(m), "누르면 오른쪽에서 자세히 볼 수 있어요"] });
    const nk = `${key}_C`;
    names.push({ key: nk, x: frame[0] + 10, y: 284, text: cname, color: PURPLE });
    info(nk, [frame[0] + 10, 284, frame[2] - 20, 16], { kind: "모델 컨테이너", title: cname, color: PURPLE, lines: [serverHint(m, t), "포트 내부 전용 / volume models (읽기 전용)", "로그: 요청 수 / 처리 시간 / 오류"] });
  };
  if (embedder && indexSteps.length) {
    modelCard("EM", embedder, [fx + 10, 302, 136, 44], [fx, 280, 156, 76], "embed / 임베딩 서버");
    infos.EM_C.lines.unshift(`색인 ③(문서)과 retrieve(${flow})가 같은 모델을 써야 벡터끼리 비교돼요`,
      spareEmbeds.length ? `다른 임베딩 후보 ${spareEmbeds.map((m) => m.name).join(", ")}는 대안이에요 / 색인과 검색은 한 모델로만 해요` : "");
    const gapX = idxRight + 24;
    paths.push({ d: `M${stepCenter(2)},148 V136 H${gapX} V279`, color: GREEN, head: true, keys: ["X3", "EM", "IDX"] });
    labels.push({ text: "벡터화", x: gapX + 8, y: 196, color: "#2e6b49" });
    const px = center(slots.findIndex((s) => s.kind === "data")) - 10;
    // Under the model tier, so it never meets a model container between the embed box and retrieve.
    paths.push({ d: `M${px},204 V384 H${fx + 78} V357`, color: PURPLE, head: true, keys: ["GD", "EM"] });
    labels.push({ text: `${flow} 벡터`, x: fx + 86, y: 367, color: PURPLE });
    // The first index-time reader sits under 색인 ①, which calls it; any others are named in ①'s tooltip.
    const p = parsers[0];
    if (p) {
      const cx = stepCenter(0) + 4;
      modelCard("P0", p, [cx - 50, 302, 100, 44], [cx - 56, 280, 112, 76], `${srv(p)} / 색인용`);
      paths.push({ d: `M${cx},204 V279`, color: GREEN, head: true, keys: ["X1", "P0", "IDX"] });
      if (parsers.length > 1) infos.P0_C.lines.unshift(`같은 단계에서 ${parsers.slice(1).map((x) => `${x.name}(${srv(x)})`).join(", ")}도 써요`);
    }
  }
  slots.forEach((s, i) => {
    if (s.kind !== "model" || !s.model) return;
    const t = taskOf(s.model);
    const cx = center(i);
    modelCard(`M${i}`, s.model, [cx - 52, 302, 104, 44], [cx - 60, 280, 120, 76], `${srv(s.model)}${isGeneration(s.model) ? " / 생성 서버" : ""}`);
    paths.push({ d: `M${cx},204 V279`, color: PURPLE, head: true, keys: [s.key, `M${i}`] });
    labels.push({ text: isEmbedding(s.model) ? "벡터화" : t.verb, x: cx + 8, y: 248, color: PURPLE });
  });
  let sftServer = "";
  if (sft) {
    // The tuned model replaces a serving model of the same task; an LLM pick may stand in for the generator only.
    const target = slots.find((s) => s.model?.id === sft.id) ?? slots.find((s) => s.model && taskOf(s.model).step === taskOf(sft).step)
      ?? (isGeneration(sft) ? slots.find((s) => s.model && isGeneration(s.model)) : undefined);
    const ls = target?.model ? infos[`M${slots.indexOf(target)}`]?.lines : undefined;
    if (target?.model && ls) {
      sftServer = srv(target.model);
      ls.splice(Math.max(0, ls.length - 1), 0, target.model.id === sft.id
        ? "이 모델을 LoRA로 파인튜닝할 수 있어요 (데이터셋 줄 오른쪽 참고)"
        : `파인튜닝 후보: ${sft.name} (데이터셋 줄 오른쪽 참고)`);
    }
  }

  // ---- storage tier ----
  const vi = slots.findIndex((s) => s.key === "GV");
  const statePort = center(vi) + 14;
  const dbRight = statePort - 30;
  frames.push({ box: [24, 400, dbRight - 24, 112], look: "db" });
  names.push({ key: "DB", x: 36, y: 404, text: "db / PostgreSQL", color: "#2f5ea8" });
  info("DB", [36, 404, 100, 16], { kind: "저장 컨테이너", title: embedder ? "db / PostgreSQL + pgvector" : "db / PostgreSQL", color: "#2f5ea8", lines: [
    `${embedder ? "pgvector/pgvector:pg16" : "postgres:16"} / 포트 5432 내부 / volume pgdata`,
    embedder ? "RDB 테이블과 VDB 테이블을 한 DB에 두고 id로 JOIN" : hasIndex ? "RDB 테이블만 / 벡터 검색 없음" : "checkpoints 테이블만",
    indexSteps.length ? "계정: api는 조회 + checkpoints 쓰기, indexer는 데이터 쓰기" : "계정: api가 checkpoints를 써요"] });
  if (indexSteps.length) {
    const box: Box = [Math.max(36, stepCenter(1) - 60), 428, 120, 72];
    const rTitle = embedder ? "원문 / 메타" : ingest.every((d) => d.role.includes("서비스 데이터")) ? "서비스 데이터" : "데이터 테이블";
    cards.push({ key: "R", box, look: "rdb", top: "RDB", title: rTitle, sub: "번호 / 날짜" });
    info("R", box, { kind: "RDB / 정확히 찾는 값", title: rTitle, color: "#2f5ea8", lines: [`${[...uploads, ...ingest.filter((d) => !live.includes(d)).map((d) => d.name)].join(", ")}의 원문 / 번호 / 날짜`,
      cites ? "답변에 출처를 보여 줄 때 읽어요" : embedder ? "retrieve가 찾은 청크의 원문을 읽어요" : lookup ? `lookup 노드가 ${flow}마다 읽어요` : "",
      ...tables.map((d) => `${d.name} 테이블은 ${tableFor(d)!.label} 노드가 읽어요`)] });
    paths.push({ d: `M${stepCenter(1)},204 V427`, color: GREEN, head: true, keys: ["X2", "R", "IDX", "DB"] });
    labels.push({ text: "원문", x: stepCenter(1) + 8, y: 300, color: "#2e6b49" });
    if (embedder) {
      const vbox: Box = [stepCenter(3) - 60, 428, 120, 72];
      cards.push({ key: "V", box: vbox, look: "vdb", top: "VDB", title: "청크 벡터", sub: "pgvector HNSW" });
      info("V", vbox, { kind: "VDB / 뜻으로 찾는 값", title: "청크 벡터", color: "#6b4fc4", lines: ["pgvector HNSW / 코사인 거리", `벡터 차원은 ${embedder.name} 카드에서 확인`] });
      paths.push({ d: `M${stepCenter(3)},204 V427`, color: GREEN, head: true, keys: ["X4", "V", "IDX", "DB"] });
      labels.push({ text: "벡터", x: stepCenter(3) + 8, y: 300, color: "#2e6b49" });
    }
    const gi = slots.findIndex((s) => s.kind === "data");
    if (gi >= 0) {
      const px = center(gi) + (embedder ? 16 : 0);
      paths.push({ d: `M${px},204 V399`, color: PURPLE, head: true, keys: ["GD", "R", ...(embedder ? ["V"] : []), "DB"] });
      labels.push(embedder ? { text: "Top-5 / 원문", x: px + 6, y: 386, color: PURPLE } : { text: "조회", x: px + 6, y: 300, color: PURPLE });
    }
  }
  const ck: Box = [dbRight - 132, 428, 120, 72];
  cards.push({ key: "CK", box: ck, look: "rdb", top: "RDB", title: "checkpoints", sub: `${stateWord} 상태` });
  info("CK", ck, { kind: "RDB", title: "checkpoints", color: "#2f5ea8", lines: [`LangGraph PostgresSaver ${stateWord} 상태`, chat ? "다음 질문이 이전 대화를 이어 써요" : batch ? "다음 실행이 마지막 처리 위치부터 이어가요" : "같은 세션의 다음 요청이 이어 써요"] });
  paths.push({ d: `M${statePort},204 V464 H${dbRight - 11}`, color: PURPLE, head: true, keys: ["GV", "CK", "DB"] });
  labels.push({ text: "상태 저장", x: statePort - 66, y: 367, color: PURPLE, w: 58, align: "right" });
  const cacheX = apiRight - 84;
  frames.push({ box: [cacheX, 400, 84, 112], look: "cachebox" });
  const kbox: Box = [cacheX + 10, 428, 64, 72];
  const keys = [models.some(isEmbedding) ? `emb: ${flow} 벡터 / 1일` : "", embedder || lookup ? `ret: ${embedder ? "검색" : "조회"} 결과 / 1시간` : "", hasTools || fileInputs.length || live.length || chat ? "" : "res: 결과 / 1일"].filter(Boolean);
  cards.push({ key: "K1", box: kbox, look: "cache", title: "캐시", sub: keys.length ? `${keys.length}종` : "키 없음" });
  info("K1", kbox, { kind: "Redis 캐시 키", title: "캐시", color: "#a8640f", lines: [...keys, hasTools ? "도구 호출 결과는 캐시하지 않아요" : ""] });
  names.push({ key: "CACHE", x: cacheX + 8, y: 404, text: "cache / Redis", color: "#a8640f" });
  info("CACHE", [cacheX + 8, 404, 76, 16], { kind: "저장 컨테이너", title: "cache / Redis", color: "#a8640f", lines: ["redis:7-alpine / 포트 6379 내부", "maxmemory 256mb / allkeys-lru / 디스크 저장 안 함"] });
  paths.push({ d: `M${apiRight - 42},236 V399`, color: AMBER, dashed: true, head: true, keys: ["K1", "CACHE", "API"] });
  labels.push({ text: "캐시", x: apiRight - 34, y: 300, color: "#a8640f" });

  // ---- data band: service datasets, and the optional fine-tuning group ----
  shownData.forEach((d, i) => {
    const box: Box = [36 + i * 166, 12, 150, 40];
    const more = i === shownData.length - 1 && ingest.length > shownData.length ? ` / 외 ${ingest.length - shownData.length}개` : "";
    const role = d.role.includes("서비스 데이터") ? "서비스 데이터" : d.role.split(" / ")[0];
    cards.push({ key: `D${i}`, box, look: "data", title: d.name, sub: `${role}${more}`, candidateId: d.id });
    const note = noteOf(g, d.id);
    info(`D${i}`, box, { kind: `데이터셋 / ${d.source}`, title: d.name, color: "#1a7048", lines: [
      `역할: ${d.role}`, note ? `흐름도: ${note}` : "", d.tags.length ? `라이선스: ${d.tags.join(" / ")}` : "",
      live.includes(d) ? `실시간 데이터라 색인하지 않고, ${tableFor(d)!.label} 노드가 요청 때 Open API로 받아요`
        : tableFor(d) ? `${isStat(d) ? "숫자 통계라 임베딩하지 않고 " : ""}indexer가 RDB 테이블에 적재 → ${tableFor(d)!.label} 노드가 SQL로 읽어요`
        : embedder ? "indexer가 청크로 나눠 RDB / VDB에 저장 → retrieve가 근거로 꺼내요" : `indexer가 RDB에 저장 → lookup 노드가 ${flow}마다 읽어요`,
      i === shownData.length - 1 && more ? `나머지: ${ingest.slice(shownData.length).map((x) => x.name).join(", ")}` : "",
      "누르면 오른쪽에서 자세히 볼 수 있어요"] });
    paths.push({ d: `M${box[0] + 75},52 V66 H${stepCenter(0)}`, color: GREEN, keys: [`D${i}`, "X1"] });
  });
  if (shownData.length && indexSteps.length) paths.push({ d: `M${stepCenter(0)},66 V147`, color: GREEN, head: true, keys: ["X1", ...shownData.map((_, i) => `D${i}`)] });

  let W = apiRight + 24;
  if (sft) {
    const group: { key: string; w: number; look: Look; title: string; sub: string; c?: Candidate }[] = [
      ...(training[0] ? [{ key: "T0", w: 130, look: "train" as Look, title: training[0].name, sub: training.length > 1 ? `학습 데이터 / 외 ${training.length - 1}개` : "학습 데이터", c: training[0] }] : []),
      { key: "TS", w: 84, look: "sftstep", title: "LoRA SFT", sub: "선택 / 별도 GPU" },
      { key: "TM", w: 130, look: "train", title: sft.name, sub: "파인튜닝 후보", c: sft },
    ];
    const total = group.reduce((a, x) => a + x.w, 0) + (group.length - 1) * 22;
    let gx = Math.max(36 + shownData.length * 166 + 40, W - 36 - total);
    W = Math.max(W, gx + total + 36);
    group.forEach((x, i) => {
      const box: Box = [gx, 12, x.w, 40];
      cards.push({ key: x.key, box, look: x.look, title: x.title, sub: x.sub, candidateId: x.c?.id });
      info(x.key, box, x.key === "TS"
        ? { kind: "파인튜닝 / 선택", title: "LoRA SFT", color: SFT_COLOR, lines: ["서비스 컨테이너가 아니라 별도 GPU에서 한 번 돌리는 학습 작업", sftServer ? `결과 모델은 ${sftServer} 컨테이너의 모델 파일만 바꿔 끼워요` : "결과 모델을 서빙할 컨테이너를 따로 추가해야 해요"] }
        : x.key === "T0"
          ? { kind: "파인튜닝 데이터", title: x.title, color: SFT_COLOR, lines: [training.map((d) => d.name).join(", "), x.c?.role ?? "", "누르면 오른쪽에서 자세히 볼 수 있어요"] }
          : { kind: "파인튜닝 후보 모델", title: x.title, color: SFT_COLOR, lines: [x.c?.role.trim() ?? "", ...(x.c ? fmtModel(x.c) : []), "누르면 오른쪽에서 자세히 볼 수 있어요"] });
      if (i + 1 < group.length) paths.push({ d: `M${gx + x.w},32 H${gx + x.w + 21}`, color: SFT_COLOR, dashed: true, head: true, keys: [x.key, group[i + 1].key] });
      gx += x.w + 22;
    });
  }
  if (!sft && shownData.length) labels.push({ text: "데이터셋 / 색인 원본", x: 36 + shownData.length * 166 + 8, y: 22, color: "#737380" });
  if (!shownData.length && !sft) labels.push({ text: `추천된 서비스 데이터 없음 / ${unused.length ? `학습 / 평가 데이터 ${unused.length}개는 배포하지 않아요`
    : inputs.length ? `사용자가 올린 ${inLong}만 처리해요` : `${flow}마다 모델만 거쳐요`}`, x: 36, y: 22, color: "#737380" });

  // ---- bands, compose and tier labels (drawn first) ----
  frames.unshift(
    { box: [16, 0, W - 32, 60], look: "band" },
    { box: [8, 72, W - 16, 456], look: "compose" },
    { box: [16, 84, W - 32, 160], look: "band" },
    { box: [16, 256, W - 32, 108], look: "band" },
    { box: [16, 376, W - 32, 144], look: "band" },
  );
  names.push({ key: "COMPOSE", x: W - 220, y: 64, text: "Docker Compose", color: "#2f5ea8", chip: true });
  const containers = [indexSteps.length ? "indexer" : "", "api", embedder ? "embed" : "", ...parsers.map(srv), ...others.map(srv), "db", "cache"].filter(Boolean);
  info("COMPOSE", [W - 220, 64, 120, 16], { kind: "Docker Compose", title: `컨테이너 ${containers.length}개 / 서버 한 대`, color: "#2f5ea8", lines: [
    containers.join(" / "), parsers.length ? `${parsers.map(srv).join(" / ")}는 indexer가 색인할 때만 써요` : "",
    "점선 띠는 같은 계층이에요: 앱 / 모델 / 저장", "docker compose up -d"] });

  const notes = [
    !embedder && spareEmbeds.length
      ? `추천된 임베딩 모델 ${spareEmbeds.map((m) => m.name).join(", ")}은(는) 흐름에 넣지 않았어요. 서비스 데이터가 모두 숫자 표나 실시간 데이터라 임베딩해 검색할 문서가 없어요. 문서 검색이 필요하면 문서 데이터를 추가해야 해요.`
      : "",
    optionalAll ? `요청 문장에 ${perceive.map((m) => (taskOf(m).input === "audio" ? "음성" : "사진")).join(" / ")} 이야기는 없어서, 추천된 ${perceive.map((m) => m.name).join(", ")} 모델은 선택 단계로 그렸어요. 기본 입력은 글이에요.` : "",
    needAsr || needOcr || needLlm ? `요청에 필요한데 추천 결과에 없는 모델은 점선 단계로 표시했어요: ${[needAsr && "음성 인식(ASR)", needOcr && "글자 인식(OCR)", needLlm && "답변 생성(LLM)"].filter(Boolean).join(", ")}.` : "",
  ].filter(Boolean);
  // ---- the walkthrough ----
  const list = (ds: { name: string }[]) => ds.map((d) => d.name).join(", ");
  const obj = (w: string) => josa(w, "을", "를");
  const by = (w: string) => josa(w, "으로", "로");
  const flowSteps: string[] = [];
  flowSteps.push(batch ? "스케줄러가 정해진 시각에 작업을 시작해요." : inputs.length ? `사용자가 ${inLong} 파일을 올리면 시작해요.` : `사용자가 ${obj(inWord)} 보내면 시작해요.`);
  for (const sl of slots) {
    const card = cards.find((c) => c.key === sl.key);
    if (!card || sl.kind === "pill") continue;
    if (sl.kind === "missing") {
      flowSteps.push(`${card.title}: 이 단계에 쓸 모델이 추천되지 않았어요. ${{ asr: "음성을 글로 바꾸는 모델(ASR)", ocr: "사진 속 글자를 읽는 모델(OCR)", llm: "답변을 쓰는 생성 모델(LLM)" }[sl.need!]}을 하나 골라 넣어야 서비스가 끝까지 동작해요.`);
    } else if (sl.key === "G1") {
      flowSteps.push(`${card.title}: ${(perceive.length && !optionalAll) || ghost ? "앞 단계가 뽑은 텍스트를" : obj(inWord)} 다음 단계가 읽기 좋게 정리해요 (공백, 줄바꿈, 약어).`);
    } else if (sl.kind === "data") {
      flowSteps.push(embedder
        ? `retrieve: ${obj(flow)} ${by(embedder.name)} 벡터로 바꿔 VDB에서 가장 가까운 문단 5개를 찾고, RDB의 원문과 출처를 붙여 다음 단계로 넘겨요.`
        : `lookup: RDB에서 ${flow}에 맞는 행을 조회해 다음 단계로 넘겨요.`);
    } else if (sl.kind === "model" && sl.model) {
      const m = sl.model;
      const t = taskOf(m);
      const reads = ingest.filter((d) => tableFor(d)?.candidate_id === m.id);
      const role = m.role.trim().replace(/[.。]$/, "");
      flowSteps.push(`${card.title}: ${m.name} 모델(${srv(m)} 컨테이너)${role ? `이 ${role}.` : `로 ${t.sub}해요.`}${optionalIn(m) ? ` ${t.input === "audio" ? "음성" : "사진"} 파일이 올 때만 실행해요.` : ""}${reads.length ? ` 이때 ${list(reads)} 데이터를 ${live.some((d) => reads.includes(d)) ? "API나 RDB에서" : "RDB에서"} 함께 읽어요.` : ""}${isGeneration(m) && embedder ? " 찾은 근거만 보고 쓰도록 프롬프트에 근거를 함께 넣어요." : ""}`);
    } else if (sl.key === "GV") {
      flowSteps.push(generator
        ? `verify: ${cites ? "답변에 쓴 인용이 찾은 근거에 실제로 있는지 확인하고" : "출력 형식이 맞는지 확인하고"}, 깨졌으면 생성을 한 번 다시 해요.${chat ? " 대화 상태는 checkpoints에 남겨요." : ""}`
        : `${card.title}: 앞 단계 결과를 ${single ? "응답 형식으로 정리해요" : "하나로 합쳐요"}.`);
    }
  }
  flowSteps.push(`결과로 ${obj(outLabel)} 돌려줘요.`);

  const cached = keys.map((k) => ({ base: k.replace(/^\w+: /, "").replace(/ \/ .+$/, ""), ttl: k.match(/ \/ (.+)$/)?.[1] ?? "" }));
  // ---- the same design as data, for the spec ----
  const modelEnv = [...new Set([...(embedder ? ["EMBED_URL"] : []), ...others.map((m) => envName(srv(m)))])];
  const dbNeeded = hasIndex || chat;
  // Realtime feeds are called with the portal's key, which the api container must receive.
  const liveKeys = [...new Set(live.map((d) => (/seoul/i.test(d.source) ? "SEOUL_OPEN_API_KEY" : /data_go_kr|공공데이터/i.test(d.source) ? "DATA_GO_KR_API_KEY" : "OPEN_API_KEY")))];
  const plan: Blueprint["plan"] = {
    services: [
      ...(hasIndex ? [{ name: "indexer", image: "앱 이미지 (Python)", role: uploads.length ? "문서를 올릴 때 그 문서만 색인" : "먼저 한 번 실행되고 끝나는 적재·색인 작업 (api는 depends_on: service_completed_successfully로 그 뒤에 시작)",
        env: ["DATABASE_URL", ...(embedder ? ["EMBED_URL"] : []), ...parsers.map((p) => envName(srv(p)))] }] : []),
      { name: "api", image: "앱 이미지 (FastAPI + LangGraph)", role: `${flow}마다 LangGraph 그래프 실행, 포트 8000`,
        env: [...(dbNeeded ? ["DATABASE_URL"] : []), ...modelEnv, ...(cached.length ? ["REDIS_URL"] : []), ...liveKeys] },
      ...(embedder ? [{ name: "embed", image: "모델 서버", role: `${embedder.source_id} 임베딩 (${serverHint(embedder, taskOf(embedder))})`, env: [] }] : []),
      ...[...parsers, ...others].map((m) => ({ name: srv(m), image: "모델 서버", role: `${m.source_id} ${taskOf(m).sub} (${serverHint(m, taskOf(m))})`, env: [] })),
      // A one-shot pipeline with nothing to store needs no database or cache for a first version; say so instead of forcing it.
      { name: "db", image: embedder ? "pgvector/pgvector:pg16" : "postgres:16", optional: !dbNeeded,
        role: dbNeeded ? `${embedder ? "RDB + VDB(pgvector HNSW, 코사인)" : "RDB"}${chat ? " / LangGraph checkpoints(대화 이어 쓰기)" : ""}` : "LangGraph checkpoints만 (한 번에 끝나는 요청이라 MVP에서는 빼도 돼요)", env: [] },
      // A cache only speeds things up; the first version works without it.
      { name: "cache", image: "redis:7-alpine", optional: true, role: cached.length ? "캐시 (속도 개선용이라 MVP에서는 빼도 돼요)" : "캐시할 키가 없어 MVP에서는 빼도 돼요", env: [] },
    ],
    data: ingest.map((d) => ({
      name: d.name, id: d.source_id,
      store: live.includes(d) ? "실시간 API" as const : tableFor(d) || !embedder ? "RDB 표" as const : "VDB" as const,
      reason: live.includes(d) ? "실시간 데이터라 저장하지 않고 요청 때 Open API로 받음"
        : tableFor(d) ? `${isStat(d) ? "숫자 통계" : "표 데이터"}라 임베딩하지 않음, ${tableFor(d)!.label} 단계가 SQL로 필요한 행만 읽음`
        : embedder ? "문서 텍스트라 청크로 나눠 임베딩, retrieve가 뜻이 비슷한 문단을 찾음" : "lookup 단계가 조건에 맞는 행을 조회",
    })),
    nodes: flowSteps.slice(1, -1).map((t) => ({ name: t.split(":")[0], does: t.slice(t.indexOf(":") + 1).trim() })),
    cache: cached.map((k) => `${k.base}${k.ttl ? ` (${k.ttl})` : ""}`),
    evals: unused.filter((d) => BENCH.test(d.name) || usageOf(d) === "eval").map((d) => ({ name: d.name, id: d.source_id })),
    models: [...(embedder ? [embedder] : []), ...parsers, ...others].map((m) => ({
      id: m.source_id, service: m === embedder ? "embed" : srv(m),
      size: [m.parameters_b ? `파라미터 ${m.parameters_b}B` : "", (m.gpu_fit as { label?: string } | null)?.label ?? ""].filter(Boolean).join(", ") || "크기 미확인",
    })),
    checks: [
      cites ? "답변에 [출처: 데이터 ID#행 id] 인용이 1개 이상 있고, 그 행이 DB에 실제로 있다" : "",
      lastEmit ? `응답에 ${taskOf(lastEmit).step === "speak" ? "음성 파일" : "이미지 파일"} 경로가 있고 파일이 열린다` : "",
      generator && !lastEmit ? "응답 텍스트가 비어 있지 않고 요구사항의 언어로 쓰여 있다" : "",
      perceive.length && !optionalAll ? `${inLong} 입력에서 뽑은 텍스트가 결과에 반영된다 (빈 입력은 오류 메시지)` : "",
      tables.length || lookup ? "RDB 조회 결과의 값이 응답에 그대로 쓰인다 (지어낸 숫자 없음)" : "",
    ].filter(Boolean),
  };
  // The page shows a short version: one line per data treatment, the flow as one arrow line plus what each model does.
  // The long sentences (prep, flowSteps, store) feed the implementation spec instead.
  const few = (ds: { name: string }[]) => (ds.length > 2 ? `${ds.slice(0, 2).map((d) => d.name).join(", ")} 외 ${ds.length - 2}개` : list(ds));
  const shortData = [
    parsers.length ? `${obj(uploads.join(", ") || "문서")} ${by(list(parsers))} 텍스트로 바꿔 색인` : "",
    embedder && (docs.length || uploads.length) ? `${few([...uploads.map((u) => ({ name: u })), ...docs])} → ${by(embedder.name)} 임베딩해 VDB에서 뜻으로 검색` : "",
    tables.length ? `${few(tables)} → RDB 표로 두고 SQL로 필요한 행만 조회` : "",
    lookup ? `${few(ingest.filter((d) => !tableFor(d)))} → RDB에서 조건으로 조회` : "",
    live.length ? `${few(live)} → 저장하지 않고 요청 때 Open API로 받기` : "",
  ].filter(Boolean);
  const chain = [inWord, ...slots.filter((sl) => sl.kind !== "pill").map((sl) => cards.find((c) => c.key === sl.key)?.title ?? sl.key), outLabel].join(" → ");
  const shortSteps = slots.flatMap((sl) => {
    const card = cards.find((c) => c.key === sl.key);
    if (!card) return [];
    if (sl.kind === "missing") return [`${card.title}: 추천 모델이 없어요. ${{ asr: "음성 인식(ASR)", ocr: "글자 인식(OCR)", llm: "답변 생성(LLM)" }[sl.need!]} 모델을 골라 넣어야 해요`];
    if (sl.kind === "data" && embedder) return [`retrieve: ${by(embedder.name)} 근거 5개 검색`];
    if (sl.kind === "model" && sl.model) {
      const m = sl.model;
      const reads = ingest.filter((d) => tableFor(d)?.candidate_id === m.id);
      const job = isGeneration(m) && !chat ? "텍스트 생성" : taskOf(m).sub;
      return [`${card.title}: ${m.name} (${job}${optionalIn(m) ? `, ${taskOf(m).input === "audio" ? "음성" : "사진"}일 때만` : ""})${reads.length ? `, ${obj(few(reads))} 함께 읽어요` : ""}`];
    }
    if (sl.key === "GV" && cites) return ["verify: 인용이 근거에 있는지 확인"];
    return [];
  });
  const guide: Blueprint["guide"] = [
    { title: hasIndex ? (uploads.length ? "데이터 (문서를 올릴 때 색인)" : "데이터 (배포할 때 한 번 준비)") : "데이터", items: shortData.length ? shortData : [inputs.length ? `미리 준비할 데이터 없음, 사용자가 올린 ${inLong} 파일만 처리` : "미리 준비할 데이터 없음"] },
    { title: "처리 흐름", items: [chain, ...shortSteps] },
    ...(sft ? [{ title: "선택: 파인튜닝", items: [`${training[0] ? `${few(training)} 데이터로 ` : ""}${obj(sft.name)} LoRA 파인튜닝${sftServer ? `, 끝나면 ${sftServer} 컨테이너의 모델만 교체` : ""}`] }] : []),
  ];
  const placement: Blueprint["placement"] = Object.fromEntries(ingest.map((d) => [d.id, live.includes(d) ? "live" : tableFor(d) || !embedder ? "table" : "vdb"] as const));
  const bp: Blueprint = {
    W, H, frames, cards, names, paths, labels, infos, flow, mermaid: "", notes, placement, guide, plan,
    basis: { kind: chat ? "질의응답" : batch ? "배치 작업" : "요청 처리", kindExplicit: !!appKind, dataExplicit },
    tiers: [{ text: "앱 컨테이너", y: 89 }, { text: "모델 컨테이너", y: 261 }, { text: "저장 컨테이너", y: 381 }],
  };
  const steps = slots.filter((st) => st.kind !== "pill").map((st) => {
    const card = cards.find((c) => c.key === st.key)!;
    const m = st.kind === "model" ? st.model : undefined;
    return { label: `${card.top} ${card.title}`, kind: st.kind, model: m, server: m ? srv(m) : "", verb: m && isEmbedding(m) ? "벡터화" : m ? taskOf(m).verb : "", state: st.key === "GV" };
  });
  bp.mermaid = toMermaid({ shownData, embedder, sft, training, inWord, outLabel, steps, apiName, flow, liveIds: live.map((d) => d.id),
    parser: embedder && parsers[0] ? { name: parsers[0].name, server: srv(parsers[0]) } : undefined, indexer: indexSteps.map(([t], i) => `색인 ${"①②③④"[i]} ${t}`) });
  return bp;
}

// Mermaid labels: no double quotes, and plain "/" and "-" for backend text that carries "·" or "—".
const q = (s: string) => s.replace(/"/g, "'").replace(/ · /g, " / ").replace(/·/g, "/").replace(/—/g, "-");

type MermaidIn = {
  shownData: Candidate[]; embedder?: Candidate; sft?: Candidate; training: Candidate[]; apiName: string; flow: string; liveIds: string[];
  parser?: { name: string; server: string };
  steps: { label: string; kind: string; model?: Candidate; server: string; verb: string; state: boolean }[]; inWord: string; outLabel: string; indexer: string[];
};

function toMermaid(p: MermaidIn): string {
  const node = (i: number) => `G${i}`;
  const chain = p.steps.map((st, i) => `${node(i)}["${q(st.label)}"]`).join(" --> ");
  const models = p.steps.map((st, i) => ({ st, i })).filter(({ st }) => st.kind === "model" && st.model);
  const lines = ["---", "config:", "  layout: elk", "  flowchart:", "    curve: step", "---", "flowchart TB",
    ...p.shownData.map((d, i) => `  D${i}[("${q(d.name)}")]`),
    '  subgraph COMPOSE["Docker Compose"]', '    subgraph APP["앱 컨테이너"]',
    ...(p.indexer.length ? ['      subgraph IDX["indexer"]', `        ${p.indexer.map((t, i) => `X${i}["${q(t)}"]`).join(" --> ")}`, "      end"] : []),
    `      subgraph API["${q(p.apiName)}"]`, `        Q0(["${q(p.inWord)}"]) --> ${chain} --> Q9(["${q(p.outLabel)}"])`, "      end", "    end",
    '    subgraph MODEL["모델 컨테이너"]',
    ...(p.embedder ? ['      subgraph EMBED["embed"]', `        EM["${q(p.embedder.name)}"]`, "      end"] : []),
    ...(p.parser ? [`      subgraph P0C["${q(p.parser.server)} / 색인용"]`, `        P0["${q(p.parser.name)}"]`, "      end"] : []),
    ...models.map(({ st, i }) => `      subgraph M${i}C["${q(st.server)}"]\n        M${i}["${q(st.model!.name)}"]\n      end`),
    "    end", '    subgraph STORE["저장 컨테이너"]', '      subgraph DB["db / PostgreSQL"]',
    ...(p.indexer.length ? ['        R[("RDB 원문 / 메타")]'] : []), ...(p.embedder ? ['        V[("VDB 청크 벡터")]'] : []), '        CK[("RDB checkpoints")]', "      end",
    '      subgraph CACHE["cache / Redis"]', '        K1[("캐시")]', "      end", "    end", "  end",
    ...p.shownData.map((d, i) => (p.indexer.length && !p.liveIds.includes(d.id) ? `  D${i} --> X0` : "")).filter(Boolean),
  ];
  const data = p.steps.findIndex((st) => st.kind === "data");
  if (p.indexer.length) lines.push("  X1 -->|원문| R");
  if (p.embedder) lines.push("  X2 -->|벡터화| EM", "  X3 -->|벡터| V", `  ${node(data)} -->|${p.flow} 벡터| EM`, `  ${node(data)} -->|Top-5 / 원문| DB`);
  else if (data >= 0) lines.push(`  ${node(data)} -->|조회| R`);
  if (p.parser) lines.push("  X0 -->|파싱| P0");
  models.forEach(({ st, i }) => lines.push(`  ${node(i)} -->|${st.verb}| M${i}`));
  lines.push(`  ${node(p.steps.findIndex((st) => st.state))} -->|상태 저장| CK`, "  API -.->|캐시| CACHE");
  if (p.sft) lines.push(...(p.training[0] ? [`  T0[("${q(p.training[0].name)}")] -.-> TS`] : []), `  TS["LoRA SFT"] -.-> TM["${q(p.sft.name)}"]`);
  lines.push("  style APP stroke-dasharray:5 4", "  style MODEL stroke-dasharray:5 4", "  style STORE stroke-dasharray:5 4");
  return lines.join("\n");
}
