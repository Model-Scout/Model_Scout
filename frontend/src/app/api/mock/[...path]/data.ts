// Demo data in the V2 contract shape (backend/app/result.py). Fictional demo content, not verified model facts.
import type { AppKind, Usage } from "@/lib/blueprint";
import type { Candidate, ChatResult, Source } from "@/lib/api";

const model = (c: Partial<Candidate> & Pick<Candidate, "source_id" | "name" | "role" | "checks">): Candidate => ({
  id: `model:${c.source_id}`,
  type: "model",
  tags: [],
  source: "Hugging Face",
  url: `https://huggingface.co/${c.source_id}`,
  evidence: [],
  related: [],
  rank_score: null,
  context_length: null,
  parameters_b: null,
  benchmarks: [],
  gpu_fit: null,
  ...c,
});

const dataset = (c: Partial<Candidate> & Pick<Candidate, "source_id" | "name" | "role" | "checks" | "source">): Candidate => ({
  id: `dataset:${c.source_id}`,
  type: "dataset",
  tags: [],
  url: null,
  evidence: [],
  related: [],
  rank_score: null,
  context_length: null,
  parameters_b: null,
  benchmarks: [],
  gpu_fit: null,
  ...c,
});

const local = { key: "execution", label: "로컬 실행", status: "unknown", reason: "원문에서 관련 근거를 찾지 못했어요.", source_id: null, quote: null, origin: "unknown" } as const;

export const BIKE: ChatResult = {
  title: "따릉이 주차 경로 추천",
  summary: ["따릉이 주차 경로 추천", "언어: 한국어", "실행: 로컬 GPU 8GB", "데이터: 대여소 위치·이용량", "기능: 경로 추천"],
  needs_check: ["BGE-M3: GPU 메모리", "Qwen3-8B: GPU 메모리"],
  combination: [
    "서울시 공공자전거 대여소 정보를 BGE-M3로 임베딩해 장소·코스 검색 색인을 만들고, 검색 결과는 bge-reranker-v2-m3로 다시 정렬해요.",
    "서울시 공공자전거 이용정보는 TimesFM-2.5-200M에 넣어 대여소별 대여·반납량을 예측하고, 자전거가 넉넉한 곳을 먼저 추천해요.",
    "Qwen3-8B가 요청을 해석하고 추천 이유를 설명해요. 전국 자전거도로 표준데이터는 경로 설명 근거로 쓰되 확인이 필요해요.",
  ],
  pipeline: {
    nodes: [
      { id: "stations", label: "대여소 위치", candidate_id: "dataset:seoul/bike-stations" },
      { id: "embedding", label: "임베딩 · 검색 색인", note: "장소·코스 의미 검색", candidate_id: "model:BAAI/bge-m3" },
      { id: "rerank", label: "재정렬", note: "장소 후보 순서 정리", candidate_id: "model:BAAI/bge-reranker-v2-m3" },
      { id: "usage", label: "시간대별 대여 이력", candidate_id: "dataset:seoul/bike-usage" },
      { id: "forecast", label: "시계열 예측", note: "대여·반납량 예측", candidate_id: "model:google/timesfm-2.5-200m-pytorch" },
      { id: "output", label: "경로 후보 선정", note: "장소 후보와 예상 이용량을 합쳐 넉넉한 경로부터 추천" },
      { id: "pairs", label: "경로 질의-설명 쌍", note: "자전거도로 데이터로 생성", candidate_id: "dataset:data-go-kr/bike-roads" },
      { id: "tune", label: "LoRA SFT", note: "QLoRA · 8GB GPU" },
      { id: "sftbase", label: "추천 이유 설명", candidate_id: "model:LiquidAI/LFM3-1.7B-Base" },
    ],
    edges: [
      { source: "stations", target: "embedding" },
      { source: "embedding", target: "rerank" },
      { source: "rerank", target: "output" },
      { source: "usage", target: "forecast" },
      { source: "forecast", target: "output", label: "예상 이용량" },
      { source: "pairs", target: "tune" },
      { source: "tune", target: "sftbase" },
      { source: "sftbase", target: "output", label: "추천 이유" },
    ],
  },
  candidates: [
    model({
      source_id: "BAAI/bge-m3",
      name: "BGE-M3",
      role: "대여소 주변 장소·코스 설명을 의미로 검색",
      tags: ["Embedding", "sentence-transformers", "multilingual"],
      rank_score: 0.91,
      context_length: 8192,
      parameters_b: 0.568,
      benchmarks: [{ benchmark: "MIRACL", dataset: "ko", metric: "nDCG@10", score: 72.1 }],
      gpu_fit: { verdict: "runs", label: "8GB에서 실행 가능(추정)", precision: "FP32", needed_gib: 2.3 },
      related: ["dataset:seoul/bike-stations"],
      checks: [
        { key: "language", label: "한국어 지원", status: "ok", reason: "다국어 지원을 README에 명시", source_id: "BAAI/bge-m3", quote: "It can support more than 100 working languages.", origin: "readme" },
        { key: "license", label: "상업적 이용", status: "ok", reason: "License: apache-2.0", source_id: "BAAI/bge-m3", quote: "License: apache-2.0", origin: "metadata" },
        { key: "context", label: "입력 길이", status: "ok", reason: "최대 8,192 tokens", source_id: "BAAI/bge-m3", quote: "long documents of up to 8192 tokens.", origin: "readme" },
        { key: "gpu", label: "GPU 메모리", status: "check", reason: "파라미터 568M 기준 약 2.3GB 추정(FP32) · 원문에 명시 없음", source_id: "BAAI/bge-m3", quote: null, origin: "estimate" },
        local,
      ],
    }),
    model({
      source_id: "Qwen/Qwen3-8B",
      name: "Qwen3-8B",
      role: "요청 해석 · 추천 이유 설명",
      tags: ["LLM", "text-generation"],
      rank_score: 0.84,
      context_length: 32768,
      parameters_b: 8.2,
      gpu_fit: { verdict: "runs_quantized", label: "4bit 양자화 시 실행 가능(추정)", precision: "INT4", needed_gib: 5.1 },
      related: ["dataset:data-go-kr/bike-roads"],
      checks: [
        { key: "language", label: "한국어 지원", status: "ok", reason: "100개 이상 언어 지원을 README에 명시", source_id: "Qwen/Qwen3-8B", quote: "support of 100+ languages and dialects", origin: "readme" },
        { key: "license", label: "상업적 이용", status: "ok", reason: "License: apache-2.0", source_id: "Qwen/Qwen3-8B", quote: "License: apache-2.0", origin: "metadata" },
        { key: "context", label: "입력 길이", status: "ok", reason: "최대 32,768 tokens", source_id: "Qwen/Qwen3-8B", quote: null, origin: "metadata" },
        { key: "gpu", label: "GPU 메모리", status: "check", reason: "BF16 약 16.4GB 추정으로 8GB 초과 · 4bit 양자화 필요", source_id: "Qwen/Qwen3-8B", quote: null, origin: "estimate" },
        local,
      ],
    }),
    model({
      source_id: "google/timesfm-2.5-200m-pytorch",
      name: "TimesFM-2.5-200M",
      role: "대여소별 대여·반납량 예측",
      tags: ["TSM", "time-series-forecasting"],
      rank_score: 0.77,
      context_length: 16384,
      parameters_b: 0.2,
      gpu_fit: { verdict: "runs", label: "8GB에서 실행 가능(추정)", precision: "FP32", needed_gib: 0.8 },
      related: ["dataset:seoul/bike-usage"],
      checks: [
        { key: "language", label: "한국어 지원", status: "unknown", reason: "시계열 모델이라 언어 지원 근거가 없어요.", source_id: null, quote: null, origin: "unknown" },
        { key: "license", label: "상업적 이용", status: "ok", reason: "License: apache-2.0", source_id: "google/timesfm-2.5-200m-pytorch", quote: "License: apache-2.0", origin: "metadata" },
        { key: "gpu", label: "GPU 메모리", status: "ok", reason: "파라미터 200M 기준 약 0.8GB 추정", source_id: "google/timesfm-2.5-200m-pytorch", quote: null, origin: "estimate" },
        local,
      ],
    }),
    model({
      source_id: "BAAI/bge-reranker-v2-m3",
      name: "bge-reranker-v2-m3",
      role: "검색 결과 재정렬",
      tags: ["Reranker"],
      rank_score: 0.72,
      parameters_b: 0.568,
      gpu_fit: { verdict: "runs", label: "8GB에서 실행 가능(추정)", precision: "FP32", needed_gib: 2.3 },
      checks: [
        { key: "language", label: "한국어 지원", status: "ok", reason: "다국어 리랭커로 README에 명시", source_id: "BAAI/bge-reranker-v2-m3", quote: "multilingual capabilities", origin: "readme" },
        { key: "license", label: "상업적 이용", status: "ok", reason: "License: apache-2.0", source_id: "BAAI/bge-reranker-v2-m3", quote: "License: apache-2.0", origin: "metadata" },
        { key: "gpu", label: "GPU 메모리", status: "ok", reason: "약 2.3GB 추정(FP32)", source_id: "BAAI/bge-reranker-v2-m3", quote: null, origin: "estimate" },
        local,
      ],
    }),
    model({
      source_id: "LiquidAI/LFM3-1.7B-Base",
      name: "LFM3-1.7B-Base",
      role: "따릉이 경로 안내 말투와 답변 형식을 일정하게 맞추려면 SFT를 검토할 수 있어요.",
      tags: ["generation"],
      group: "sft",
      rank_score: 0.61,
      parameters_b: 1.7,
      checks: [
        { key: "license", label: "상업적 이용", status: "check", reason: "라이선스 원문 확인 필요(시연용)", source_id: "LiquidAI/LFM3-1.7B-Base", quote: null, origin: "metadata" },
        local,
      ],
    }),
    dataset({
      source_id: "seoul/bike-stations",
      name: "서울시 공공자전거 대여소 정보",
      role: "대여소 위치 · 거치대 수",
      source: "서울 열린데이터광장",
      tags: ["공공"],
      url: "https://data.seoul.go.kr/",
      related: ["model:BAAI/bge-m3"],
      evidence: [{ label: "대여소 위치", text: "대여소 번호, 대여소명, 위도, 경도, 거치대 수를 제공합니다.", origin: "readme" }],
      checks: [{ key: "license", label: "라이선스", status: "check", reason: "공공누리 제1유형 · 라이선스 이름만으로 상업 이용을 확정할 수 없어요.", source_id: "seoul/bike-stations", quote: "공공누리 제1유형", origin: "metadata" }],
    }),
    dataset({
      source_id: "seoul/bike-usage",
      name: "서울시 공공자전거 이용정보",
      role: "시간대별 대여·반납 기록",
      source: "서울 열린데이터광장",
      tags: ["공공"],
      url: "https://data.seoul.go.kr/",
      related: ["model:google/timesfm-2.5-200m-pytorch"],
      evidence: [{ label: "이용량", text: "대여소별 대여 건수와 반납 건수를 시간 단위로 제공합니다.", origin: "readme" }],
      checks: [{ key: "license", label: "라이선스", status: "check", reason: "공공누리 제1유형 · 라이선스 이름만으로 상업 이용을 확정할 수 없어요.", source_id: "seoul/bike-usage", quote: null, origin: "metadata" }],
    }),
    dataset({
      source_id: "data-go-kr/bike-roads",
      name: "전국 자전거도로 표준데이터",
      role: "경로 후보가 될 자전거도로",
      source: "공공데이터포털",
      tags: ["공공"],
      url: "https://www.data.go.kr/",
      related: ["model:Qwen/Qwen3-8B"],
      evidence: [{ label: "자전거도로", text: null, origin: "metadata" }],
      checks: [{ key: "license", label: "라이선스", status: "unknown", reason: "라이선스 정보를 찾지 못했어요.", source_id: "data-go-kr/bike-roads", quote: null, origin: "unknown" }],
    }),
  ],
  assessment: {
    implementation_guide: {
      structured_output: "지도 API에 넘길 출발지와 목적지를 JSON 스키마로 정하고, 모델을 실행할 환경에서 그 형식으로 출력할 수 있는지 확인하세요.",
      fine_tuning: "따릉이 경로 안내 말투와 답변 형식을 일정하게 맞추려면 SFT를 검토할 수 있어요. 기본 모델을 실제 예시로 먼저 평가해 보고 결정하세요.",
    },
  },
};

/** A pure RAG recommendation (embedding + generation + documents), so the container blueprint can be shown in dev. */
export const LAW: ChatResult = {
  title: "법률상담 챗봇 모델 및 데이터 추천",
  summary: ["법률상담 챗봇 모델 및 데이터 추천", "후보에서 뺀 모델: 4bit로도 GPU 16GB에 안 들어가는 모델, 상업 이용이 허용되지 않은 모델"],
  needs_check: ["ktdsbaseLM-v0.13-onbased-llama3.1-GGUF: GPU 메모리"],
  combination: [
    "선정한 생성 모델은 법률 상담 질문에 자연스럽고 정확한 답변을 생성해요.",
    "임베딩 모델은 법률 문서와 상담 기록에서 관련 정보를 효과적으로 찾아요.",
    "프로젝트 학습 데이터로 법률 문서 검색과 상담 기록을 보강해 모델 성능을 높일 수 있어요.",
    "공공데이터는 법률 통계와 법률명 약칭 등 실무에 필요한 정보를 제공합니다.",
  ],
  pipeline: null,
  candidates: [
    model({
      source_id: "ysmeta/EVE-Embed-1.1-Legal",
      name: "EVE-Embed-1.1-Legal",
      role: "법률 문서와 상담 기록에서 관련 정보를 찾아요",
      tags: ["embedding", "apache-2.0"],
      group: "need",
      checks: [{ key: "language", label: "한국어 지원", status: "ok", reason: "모델 카드의 언어: ko", source_id: "ysmeta/EVE-Embed-1.1-Legal", quote: null, origin: "metadata" }],
    }),
    model({
      source_id: "ktdsbaseLM/ktdsbaseLM-v0.13-onbased-llama3.1-GGUF",
      name: "ktdsbaseLM-v0.13-onbased-llama3.1-GGUF",
      role: "법률 상담 질문에 대해 자연스럽고 정확한 답변을 생성해요",
      tags: ["generation", "apache-2.0"],
      group: "need",
      context_length: 131072,
      parameters_b: 8.03,
      gpu_fit: { verdict: "runs_quantized", label: "8bit 양자화 시 실행 가능(추정)", precision: "INT8", needed_gib: 9.6 },
      checks: [
        { key: "license", label: "상업 이용", status: "ok", reason: "라이선스 apache-2.0 · 상업 이용 허용 계열", source_id: "ktdsbaseLM/ktdsbaseLM-v0.13-onbased-llama3.1-GGUF", quote: null, origin: "metadata" },
        { key: "gpu", label: "GPU 메모리", status: "check", reason: "양자화하면 돌아감 (8bit 양자화) — 가중치 기반 추정치", source_id: "ktdsbaseLM/ktdsbaseLM-v0.13-onbased-llama3.1-GGUF", quote: null, origin: "estimate" },
      ],
    }),
    model({
      source_id: "keural/Keural-Cortex-8B-v1.0",
      name: "Keural-Cortex-8B-v1.0",
      role: "법률 상담 답변을 일관된 스타일과 전문 용어로 생성하려면 정답 예시로 SFT를 검토할 수 있어요.",
      tags: ["generation"],
      group: "sft",
      checks: [local],
    }),
    dataset({
      source_id: "Wookhyeon/korean-law-articles",
      name: "korean-law-articles",
      role: "서비스 데이터",
      tags: ["cc0-1.0"],
      source: "Hugging Face",
      checks: [],
    }),
    dataset({
      source_id: "joonhok-exo-ai/korean_law_open_data_precedents",
      name: "korean_law_open_data_precedents",
      role: "프로젝트 학습·평가",
      tags: ["조건부 이용"],
      source: "Hugging Face",
      checks: [],
    }),
  ],
  assessment: null,
};

/** A photo app: no retrieval, an image-reading model first, then translation. */
export const PHOTO: ChatResult = {
  title: "사진 속 글자 번역 모델 추천",
  summary: ["사진 속 글자 번역 모델 추천", "시연 데이터라 조건 판정은 일부만 채웠어요"],
  needs_check: [],
  combination: [
    "글자 인식 모델이 사진에서 한국어 글자를 읽어 텍스트로 바꿔요.",
    "번역 모델이 읽은 한국어 텍스트를 영어로 옮겨요.",
    "두 모델 모두 작아서 CPU 서버에서도 시작할 수 있어요.",
  ],
  pipeline: {
    nodes: [
      { id: "u", label: "사진 업로드", note: "", candidate_id: null },
      { id: "r", label: "글자 인식", note: "사진 속 한국어를 텍스트로", candidate_id: "model:team-lucid/trocr-small-korean" },
      { id: "t", label: "번역", note: "한국어 → 영어", candidate_id: "model:Helsinki-NLP/opus-mt-ko-en" },
      { id: "o", label: "번역 결과", note: "원문과 번역을 함께 보여줘요", candidate_id: null },
    ],
    edges: [{ source: "u", target: "r", label: "" }, { source: "r", target: "t", label: "" }, { source: "t", target: "o", label: "" }],
  },
  candidates: [
    model({ source_id: "team-lucid/trocr-small-korean", name: "trocr-small-korean", role: "사진 속 한국어 글자를 읽어 텍스트로 바꿔요", tags: ["ocr"], group: "need", checks: [] }),
    model({
      source_id: "Helsinki-NLP/opus-mt-ko-en",
      name: "opus-mt-ko-en",
      role: "읽은 한국어 텍스트를 영어로 번역해요",
      tags: ["translation", "apache-2.0"],
      group: "need",
      checks: [{ key: "license", label: "상업 이용", status: "ok", reason: "라이선스 apache-2.0 · 상업 이용 허용 계열", source_id: "Helsinki-NLP/opus-mt-ko-en", quote: null, origin: "metadata" }],
    }),
  ],
  assessment: null,
};

/** The fields proposed for result.py (app_kind, and usage per dataset), added onto a result for the demo. */
type Explicit = ChatResult & { app_kind: AppKind };
const explicit = (r: ChatResult, app_kind: AppKind, usage: Record<string, Usage>): Explicit => ({
  ...r,
  app_kind,
  candidates: r.candidates.map((c) => (c.type === "dataset" ? { ...c, usage: usage[c.source_id] } : c)),
});

/** LAW and PHOTO with the backend's own answer instead of guesses from the role text. */
export const LAW_EXPLICIT = explicit(LAW, "chat", { "Wookhyeon/korean-law-articles": "service", "joonhok-exo-ai/korean_law_open_data_precedents": "train" });
export const PHOTO_EXPLICIT = explicit(PHOTO, "request", {});

/** A scheduled batch: no user question at all, which the role text alone cannot tell. */
export const BATCH: Explicit = explicit({
  title: "아침 뉴스 요약 알림 모델 추천",
  summary: ["아침 뉴스 요약 알림 모델 추천", "시연 데이터라 조건 판정은 일부만 채웠어요"],
  needs_check: [],
  combination: [
    "요약 모델이 밤사이 모은 기사를 세 문장으로 줄여요.",
    "분류 모델이 요약을 경제 · 사회 · IT 같은 분야로 나눠요.",
    "요약 데이터셋은 요약 품질을 평가할 때만 쓰고 서비스에는 올리지 않아요.",
  ],
  pipeline: {
    nodes: [
      { id: "cron", label: "매일 07시 스케줄러", note: "", candidate_id: null },
      { id: "sum", label: "기사 요약", note: "기사마다 세 문장", candidate_id: "model:gogamza/kobart-summarization" },
      { id: "cls", label: "분야 분류", note: "", candidate_id: "model:snunlp/KR-FinBert-SC" },
      { id: "out", label: "슬랙 알림", note: "분야별로 묶어 아침 7시에 보내요", candidate_id: null },
    ],
    edges: [{ source: "cron", target: "sum", label: "" }, { source: "sum", target: "cls", label: "" }, { source: "cls", target: "out", label: "" }],
  },
  candidates: [
    model({ source_id: "gogamza/kobart-summarization", name: "kobart-summarization", role: "기사를 세 문장으로 요약해요", tags: ["summarization"], group: "need", checks: [] }),
    model({ source_id: "snunlp/KR-FinBert-SC", name: "KR-FinBert-SC", role: "요약을 분야별로 분류해요", tags: ["classification"], group: "need", checks: [] }),
    dataset({ source_id: "daekeun-ml/naver-news-summarization-ko", name: "naver-news-summarization-ko", role: "프로젝트 학습·평가", tags: ["apache-2.0"], source: "Hugging Face", checks: [] }),
  ],
  assessment: null,
}, "batch", { "daekeun-ml/naver-news-summarization-ko": "eval" });

/** The same result as today's backend sends it: no app_kind, no usage, so the blueprint has to guess. */
export const BATCH_GUESS: ChatResult = (() => {
  const r: Partial<Explicit> & ChatResult = { ...BATCH };
  delete r.app_kind;
  r.candidates = BATCH.candidates.map((c) => {
    const copy: Candidate & { usage?: Usage } = { ...c };
    delete copy.usage;
    return copy;
  });
  return r;
})();

/** Sources of the recommendation, built from the quoted checks and dataset evidence. */
export const BIKE_SOURCES: Source[] = BIKE.candidates.flatMap((c) => [
  ...c.checks
    .filter((k) => k.quote && k.origin !== "metadata")
    .map((k) => ({ source_id: c.source_id, kind: c.type, title: c.name, url: c.url, quote: k.quote, origin: k.origin, location: null })),
  ...c.evidence
    .filter((e) => e.text)
    .map((e) => ({ source_id: c.source_id, kind: c.type, title: c.name, url: c.url, quote: e.text, origin: e.origin, location: null })),
]);

/** README bodies for the file viewer. Quotes above appear verbatim. bike-roads is missing on purpose (404 path). */
export const READMES: Record<string, string> = {
  "model:BAAI/bge-m3": `# BGE-M3\n\n시연용 README입니다.\n\n## Introduction\n\nBGE-M3 is a versatile embedding model.\n\n- **Multi-Linguality**: It can support more than 100 working languages.\n- **Multi-Granularity**: It is able to process inputs of different granularities, spanning from short sentences to long documents of up to 8192 tokens.\n\n| 항목 | 값 |\n| --- | --- |\n| Parameters | 568M |\n| License | apache-2.0 |\n`,
  "model:Qwen/Qwen3-8B": `# Qwen3-8B\n\n시연용 README입니다.\n\n## Highlights\n\n- Expertise in agent capabilities.\n- Strong support of 100+ languages and dialects.\n\nContext length: 32,768 natively.\n`,
  "model:google/timesfm-2.5-200m-pytorch": `# TimesFM 2.5\n\n시연용 README입니다. Time series foundation model for forecasting.\n`,
  "model:BAAI/bge-reranker-v2-m3": `# bge-reranker-v2-m3\n\n시연용 README입니다. Lightweight reranker with strong multilingual capabilities.\n`,
  "dataset:seoul/bike-stations": `# 서울시 공공자전거 대여소 정보\n\n시연용 설명입니다.\n\n대여소 번호, 대여소명, 위도, 경도, 거치대 수를 제공합니다.\n\n이용허락: 공공누리 제1유형\n`,
  "dataset:seoul/bike-usage": `# 서울시 공공자전거 이용정보\n\n시연용 설명입니다.\n\n대여소별 대여 건수와 반납 건수를 시간 단위로 제공합니다.\n`,
};
