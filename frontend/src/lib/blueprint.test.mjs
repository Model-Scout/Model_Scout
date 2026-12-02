// Run: node src/lib/blueprint.test.mjs (Node 22.6+ strips the TypeScript types)
import assert from "node:assert/strict";
import { blueprintOf } from "./blueprint.ts";

const model = (id, task, group = "need", role = task) => ({ id, type: "model", source_id: id.slice(6), name: id.split("/").pop(), group, role, tags: [task], related: [] });
const data = (id, role) => ({ id, type: "dataset", source_id: id.slice(8), name: id.split("/").pop(), role, source: "Hugging Face", tags: ["cc0"], related: [] });

const embed = model("model:ys/EVE-Embed", "embedding");
const gen = model("model:kt/ktdsbaseLM-GGUF", "generation");
const laws = data("dataset:w/laws", "서비스 데이터");
const cases = data("dataset:j/cases", "프로젝트 학습·평가");

const steps = (bp) => bp.cards.filter((c) => c.look === "query" || c.look === "pill" || c.look === "missing").map((c) => bp.infos[c.key].title);

// --- geometry: no line runs through a card, no two lines cross, no two cards overlap ---
function segments(d) {
  const out = [];
  let x = 0, y = 0;
  for (const [, cmd, v] of d.matchAll(/([MHV])\s*([\d.,-]+)/g)) {
    if (cmd === "M") [x, y] = v.split(",").map(Number);
    else {
      const [nx, ny] = cmd === "H" ? [Number(v), y] : [x, Number(v)];
      out.push([x, y, nx, ny]);
      [x, y] = [nx, ny];
    }
  }
  return out;
}
const inside = ([x, y, w, h], px, py, pad = 1) => px > x + pad && px < x + w - pad && py > y + pad && py < y + h - pad;
function checkGeometry(bp, name) {
  const segs = bp.paths.flatMap((p, i) => segments(p.d).map((s) => ({ s, i })));
  for (const { s: [x1, y1, x2, y2] } of segs) {
    for (const c of bp.cards) {
      // Sample the segment; a point strictly inside a card means the line runs through it.
      for (let t = 0.02; t < 0.98; t += 0.02) {
        const px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t;
        assert.ok(!inside(c.box, px, py, 2), `${name}: line ${x1},${y1}→${x2},${y2} runs through card ${c.key}`);
      }
    }
  }
  for (let a = 0; a < segs.length; a++) for (let b = a + 1; b < segs.length; b++) {
    if (segs[a].i === segs[b].i) continue;
    const [h, v] = [segs[a].s, segs[b].s].sort((p) => (p[1] === p[3] ? -1 : 1));
    if (h[1] !== h[3] || v[0] !== v[2]) continue; // only horizontal x vertical can cross
    const [hx1, hx2] = [Math.min(h[0], h[2]), Math.max(h[0], h[2])];
    const [vy1, vy2] = [Math.min(v[1], v[3]), Math.max(v[1], v[3])];
    const cross = v[0] > hx1 + 1 && v[0] < hx2 - 1 && h[1] > vy1 + 1 && h[1] < vy2 - 1;
    assert.ok(!cross, `${name}: lines cross at ${v[0]},${h[1]}`);
  }
  for (let a = 0; a < bp.cards.length; a++) for (let b = a + 1; b < bp.cards.length; b++) {
    const [p, q] = [bp.cards[a].box, bp.cards[b].box];
    const overlap = p[0] < q[0] + q[2] && q[0] < p[0] + p[2] && p[1] < q[1] + q[3] && q[1] < p[1] + p[3];
    assert.ok(!overlap, `${name}: cards ${bp.cards[a].key} and ${bp.cards[b].key} overlap`);
  }
}

// RAG: embedding + generation + documents.
const law = blueprintOf([gen, embed, laws, cases, model("model:k/cortex", "generation", "sft")]);
assert.deepEqual(steps(law), ["질문", "normalize", "retrieve", "generate", "verify", "답변 + 출처"]);
assert.ok(law.cards.some((c) => c.key === "EM" && c.candidateId === embed.id));
assert.ok(law.cards.some((c) => c.look === "vdb") && law.cards.some((c) => c.look === "rdb"));
assert.ok(law.cards.some((c) => c.key === "TM"), "the SFT candidate shows in the fine-tuning group");
checkGeometry(law, "law");

// Mixed, like the 따릉이 demo: embedding, reranker, forecasting, LLM, SFT with its own training data.
const bikePipeline = {
  nodes: [{ id: "s", label: "대여소", candidate_id: "dataset:s/stations" }, { id: "u", label: "이력", candidate_id: "dataset:s/usage" },
    { id: "f", label: "시계열 예측", note: "대여·반납량 예측", candidate_id: "model:g/timesfm" }, { id: "p", label: "질의-설명 쌍", candidate_id: "dataset:d/pairs" },
    { id: "t", label: "LoRA SFT" }, { id: "o", label: "경로 후보 선정", note: "넉넉한 경로부터 추천" }],
  edges: [{ source: "u", target: "f" }, { source: "p", target: "t" }, { source: "f", target: "o" }],
};
const bike = blueprintOf([
  model("model:b/bge-m3", "Embedding"), model("model:q/qwen3-8b", "LLM"), model("model:g/timesfm", "TSM", "need", "대여·반납량 예측"),
  model("model:b/reranker", "Reranker"), model("model:l/lfm", "generation", "sft"),
  data("dataset:s/stations", "서비스 데이터"), data("dataset:s/usage", "서비스 데이터"), data("dataset:d/pairs", "프로젝트 학습·평가"),
], bikePipeline);
assert.deepEqual(steps(bike), ["질문", "normalize", "retrieve", "rerank", "forecast", "generate", "verify", "경로 후보 선정"]);
assert.ok(bike.cards.some((c) => c.key === "T0" && c.title === "pairs"), "training data goes to the fine-tuning group");
assert.ok(!bike.cards.some((c) => c.look === "data" && c.title === "pairs"), "training data is not indexed");
assert.ok(bike.infos[bike.cards.find((c) => c.title === "forecast").key].lines.some((l) => l.includes("대여·반납량 예측")), "node notes reach the tooltip");
checkGeometry(bike, "bike");

// No embedding model: the data node becomes a lookup, the indexer only loads the RDB, there is no VDB.
const meeting = blueprintOf([model("model:w/whisper", "speech_recognition"), model("model:t/sum", "summarization"), data("dataset:m/meetings", "서비스 데이터")]);
assert.deepEqual(steps(meeting), ["음성", "transcribe", "normalize", "lookup", "summarize", "combine", "요약"]);
assert.ok(!meeting.cards.some((c) => c.look === "vdb"));
checkGeometry(meeting, "meeting");

// No datasets: no indexer; an embedding model without documents is an ordinary node.
const bare = blueprintOf([gen, embed]);
assert.ok(!bare.cards.some((c) => c.look === "index" || c.look === "data"));
assert.deepEqual(steps(bare), ["질문", "normalize", "embed", "generate", "verify", "답변"], "no documents → nothing to cite");
checkGeometry(bare, "bare");

// Project training data is never served; with an SFT pick it goes to the fine-tuning group.
assert.ok(!law.cards.some((c) => c.look === "data" && c.title === "cases") && law.cards.some((c) => c.key === "T0" && c.title === "cases"));
const noSft = blueprintOf([gen, embed, laws, cases]);
assert.ok(!noSft.cards.some((c) => c.title === "cases"), "training data without an SFT pick is not drawn");
// A "both" pick whose role says fine-tuning is the SFT pick too.
const both = blueprintOf([gen, embed, laws, model("model:k/both", "generation", "both", "답변 생성 · LoRA 파인튜닝 출발점")]);
assert.ok(both.cards.some((c) => c.key === "TM" && c.title === "both"));
// Without documents the reranker still follows the embedding step.
assert.deepEqual(steps(blueprintOf([model("model:r/rr", "reranking"), embed, gen])).slice(1, 4), ["normalize", "embed", "rerank"]);
// Two models with the same task but different jobs both stay; same job → first one only.
const twoCls = blueprintOf([model("model:c/a", "classification", "need", "감정 분류"), model("model:c/b", "classification", "need", "주제 분류"), model("model:c/c", "classification", "need", "감정 분류")]);
assert.equal(twoCls.cards.filter((c) => c.look === "model").length, 2);
// Photo and voice in one request: the start pill says "입력".
const mixed = blueprintOf([model("model:p/ocr", "ocr"), model("model:w/whisper", "speech_recognition"), gen]);
assert.equal(steps(mixed)[0], "사진 / 음성");
assert.ok(mixed.cards.some((c) => c.look === "pill" && c.title === "입력"));
checkGeometry(mixed, "mixed");
// A license tag in tags[0] never names a node.
const lic = blueprintOf([{ ...model("model:x/y", "cc-by-4.0"), tags: ["cc-by-4.0", "custom-task"] }]);
assert.ok(!lic.cards.some((c) => /cc-by/.test(c.title)));
assert.ok(!lic.mermaid.includes("cc-by"));

// A photo app: the OCR node reads the photo first, then the text is normalized and translated.
const photo = blueprintOf([model("model:p/paddleocr-ko", "ocr"), model("model:h/opus-ko-en", "translation")]);
assert.deepEqual(steps(photo), ["사진", "read", "normalize", "translate", "combine", "번역 결과"]);
assert.ok(photo.cards.some((c) => c.look === "pill" && c.title === "사진"));
assert.equal(photo.flow, "요청");
checkGeometry(photo, "photo");

// The same app with a glossary to search: perception first, then retrieval, and still no crossing lines.
const glossary = blueprintOf([model("model:p/paddleocr-ko", "ocr"), model("model:h/opus-ko-en", "translation"), embed, model("model:q/qwen", "generation"), data("dataset:g/glossary", "서비스 데이터")]);
assert.deepEqual(steps(glossary), ["사진", "read", "normalize", "retrieve", "translate", "generate", "verify", "결과"], "a photo request ends in its result, not a chat answer");
checkGeometry(glossary, "glossary");

// Image generation is not "reading an image"; voice in and voice out; a task the table does not know.
assert.deepEqual(steps(blueprintOf([model("model:s/sdxl", "image_generation"), gen])), ["입력", "normalize", "generate", "verify", "draw", "이미지"], "an illustration request is not a chat");
const voice = blueprintOf([model("model:w/whisper", "speech_recognition"), gen, model("model:m/melo", "text_to_speech")]);
assert.deepEqual(steps(voice), ["음성", "transcribe", "normalize", "generate", "verify", "speak", "음성"]);
checkGeometry(voice, "voice");
const odd = blueprintOf([model("model:x/protein", "protein-folding", "need", "단백질 구조 예측 · 실험용")]);
assert.deepEqual(steps(odd), ["입력", "normalize", "protein-folding", "format", "결과"]);
assert.ok(!odd.mermaid.includes("protein-foldin\""), "server name is cut at a word boundary");
checkGeometry(odd, "odd");
const many = blueprintOf(["ocr", "summarization", "translation", "classification", "information_extraction", "generation", "text_to_speech"]
  .map((t, i) => model(`model:m/${t}-${i}`, t)).concat([embed, model("model:r/rr", "reranking"), laws, cases]));
checkGeometry(many, "many");
assert.equal((many.mermaid.match(/subgraph M\d+C/g) ?? []).length, 8, "one container per non-embedding model");
assert.ok(!many.mermaid.includes("undefined"));

// A real production result (법률상담 챗봇): 3 generation + 3 embedding alternatives per need, 3 SFT alternatives,
// 6 project datasets (one wired into the embedder by the flow) and 6 service datasets.
const g3 = "법률 상담 질문에 대해 자연스럽고 정확한 답변을 생성해요.", e3 = "법률 문서와 상담 기록에서 관련 정보를 찾아요.", s3 = "법률 상담 답변을 일관된 스타일과 전문 용어로 생성하려면 정답 예시로 SFT를 검토할 수 있어요.";
const real = blueprintOf([
  model("model:FINAL-Bench/Ourbox-35B-JGOS", "generation", "need", g3), model("model:kimrahui/parking-gemma-270m-v2-ko-onnx", "generation", "need", g3),
  model("model:joongi007/ktdsbaseLM-GGUF", "generation", "need", g3), model("model:woong0322/ko-legal-sbert-finetuned", "embedding", "need", e3),
  model("model:ysmeta/EVE-Embed-1.1-Legal", "embedding", "need", e3), model("model:sttempler/KORPatent-BGE", "embedding", "need", e3),
  model("model:datumo/E-star-12B-base", "generation", "sft", s3), model("model:o/dadeum-gec-base", "generation", "sft", s3),
  ...["woalsdnd/law.go.kr", "wellsa-ai/interpretation-kr", "Chaeeun-Kim/LEGAR_BENCH"].map((id) => data(`dataset:${id}`, "프로젝트 학습·평가")),
  ...["15130744", "15130734", "15142986", "15048878"].map((id) => data(`dataset:data_go_kr/${id}`, "서비스 데이터")),
], {
  nodes: [{ id: "d1", label: "법률 문서 검색 데이터셋", note: "", candidate_id: "dataset:woalsdnd/law.go.kr" }, { id: "d2", label: "법률 상담 사례 데이터", note: "", candidate_id: "dataset:data_go_kr/15130744" },
    { id: "m1", label: "법률 문서 임베딩", note: "", candidate_id: "model:woong0322/ko-legal-sbert-finetuned" }, { id: "m2", label: "법률 상담 답변 생성", note: "", candidate_id: "model:FINAL-Bench/Ourbox-35B-JGOS" },
    { id: "o1", label: "법률 상담 챗봇 응답", note: "", candidate_id: null }, { id: "sft1", label: "SFT 검토 후보", note: "", candidate_id: "model:datumo/E-star-12B-base" }],
  edges: [{ source: "d1", target: "m1" }, { source: "d2", target: "m1" }, { source: "m1", target: "m2" }, { source: "m2", target: "o1" }, { source: "sft1", target: "m2" }],
});
assert.deepEqual(steps(real), ["질문", "normalize", "retrieve", "generate", "verify", "법률 상담 챗봇 응답"], "alternatives of the flow's picks are not extra nodes");
assert.deepEqual(real.cards.filter((c) => c.look === "model").map((c) => c.title), ["ko-legal-sbert-finetuned", "Ourbox-35B-JGOS"]);
assert.ok(real.cards.some((c) => c.key === "T0" && c.title === "interpretation-kr") && real.cards.some((c) => c.key === "TM" && c.title === "E-star-12B-base"));
checkGeometry(real, "real");

// --- second stress round ---
// A "both" pick's role is "need / sft purpose"; its plain alternative for the same need is still dropped.
const bothAlt = blueprintOf([model("model:n/nllb", "translation", "both", "번역 / LoRA 파인튜닝 출발점"), model("model:h/opus", "translation", "need", "번역"), model("model:p/ocr", "ocr")]);
assert.equal(bothAlt.cards.filter((c) => c.look === "model").length, 2);
// Index-time parser: drawn under the indexer, in Mermaid, and the indexer names the upload, not the public data.
const pdf = blueprintOf([model("model:f/nougat", "ocr", "need", "논문 PDF를 텍스트로"), embed, gen, data("dataset:a/arxiv", "서비스 데이터")], {
  nodes: [{ id: "u", label: "논문 PDF 업로드" }, { id: "n", label: "PDF 파싱", candidate_id: "model:f/nougat" }, { id: "e", label: "임베딩", candidate_id: embed.id },
    { id: "g", label: "답변", candidate_id: gen.id }, { id: "o", label: "답변 + 근거" }],
  edges: [{ source: "u", target: "n" }, { source: "n", target: "e" }, { source: "e", target: "g" }, { source: "g", target: "o" }],
});
assert.ok(pdf.cards.some((c) => c.key === "P0" && c.candidateId === "model:f/nougat") && pdf.mermaid.includes('P0["nougat"]'));
assert.equal(steps(pdf)[0], "질문", "a document reader at index time does not turn the typed question into a photo");
assert.ok(pdf.infos.X1.lines[0].includes("논문 PDF 업로드"));
checkGeometry(pdf, "pdf");
// The same without a flow: a reader whose role is about documents is still a parser.
assert.equal(steps(blueprintOf([model("model:f/nougat", "ocr", "need", "논문 PDF를 텍스트로"), embed, gen, data("dataset:a/arxiv", "서비스 데이터")]))[0], "질문");
// Two models of one task get their own compose service and env var.
const twoOcr = blueprintOf([model("model:t/trocr", "ocr", "need", "손글씨 인식"), model("model:p/pp", "ocr", "need", "인쇄체 인식")]);
assert.ok(twoOcr.infos.COMPOSE.lines[0].includes("ocr / ocr-2") && twoOcr.infos.API.lines.some((l) => l.includes("OCR_2_URL")));
// A dataset the flow feeds to a forecaster is a table, not chunked evidence.
const usage = bike.cards.find((c) => c.title === "usage");
assert.ok(bike.infos[usage.key].lines.some((l) => l.includes("시계열 예측 노드가 SQL로 읽어요")));
// Embedding without a generator: no citation claims; a lone classifier formats instead of combining.
assert.ok(!blueprintOf([embed, model("model:r/rr", "reranking"), laws]).infos.R.lines.some((l) => l.includes("출처")));
// An LLM next to a classifier keeps the label in the output title.
assert.equal(steps(blueprintOf([model("model:c/cls", "classification", "need", "상품 분류"), gen])).at(-1), "분류 + 답변");
// Photo + voice: only one branch runs, and the tooltip says so.
assert.ok(mixed.infos.Q0.lines.some((l) => l.includes("한쪽만 실행")));

// --- third stress round ---
const labelHits = (bp) => bp.labels.some((l) => bp.cards.some((c) => l.x >= c.box[0] - 4 && l.x < c.box[0] + c.box[2] && l.y >= c.box[1] && l.y < c.box[1] + c.box[3]));
// No service data + SFT pick: the band caption does not sit under the fine-tuning cards.
assert.ok(!labelHits(blueprintOf([model("model:c/cls", "classification"), model("model:g/gemma", "generation", "sft", "LoRA SFT")])));
// A "both" pick serves requests: the service data the flow feeds it stays service data.
const bothFlow = blueprintOf([model("model:q/qwen", "generation", "both", "답변 / LoRA 파인튜닝"), data("dataset:s/facilities", "서비스 데이터")], {
  nodes: [{ id: "d", label: "편의시설", candidate_id: "dataset:s/facilities" }, { id: "q", label: "답변", candidate_id: "model:q/qwen" }], edges: [{ source: "d", target: "q" }],
});
assert.ok(bothFlow.cards.some((c) => c.look === "data" && c.title === "facilities"));
// A per-model training set the flow draws into its model is not loaded into the production RDB.
const iam = blueprintOf([model("model:t/trocr", "ocr", "need", "손글씨 인식"), data("dataset:i/IAM-line", "모델 학습·평가")], {
  nodes: [{ id: "d", label: "손글씨 학습 데이터", candidate_id: "dataset:i/IAM-line" }, { id: "t", label: "손글씨 인식", candidate_id: "model:t/trocr" }], edges: [{ source: "d", target: "t" }],
});
assert.ok(!iam.cards.some((c) => c.look === "data" || c.key === "R") && !steps(iam).includes("lookup"));
// A form flow with an LLM is a request, not a chat.
const loan = blueprintOf([model("model:t/tabpfn", "tabular_prediction"), gen], {
  nodes: [{ id: "s", label: "대출 신청서 입력" }, { id: "p", label: "승인 예측", candidate_id: "model:t/tabpfn" }, { id: "g", label: "이유 설명", candidate_id: gen.id }, { id: "o", label: "심사 결과" }],
  edges: [{ source: "s", target: "p" }, { source: "p", target: "g" }, { source: "g", target: "o" }],
});
assert.equal(loan.flow, "요청");
assert.ok(!loan.infos.CK.lines.some((l) => l.includes("대화")));
// Users' uploads are the corpus: indexer + VDB + retrieve, even with no recommended service data.
const docsRag = blueprintOf([embed, model("model:r/rr", "reranking"), gen], {
  nodes: [{ id: "u", label: "사내 규정 문서 업로드" }, { id: "e", label: "임베딩", candidate_id: embed.id }, { id: "g", label: "답변", candidate_id: gen.id }],
  edges: [{ source: "u", target: "e" }, { source: "e", target: "g" }],
});
assert.deepEqual(steps(docsRag).slice(1, 4), ["normalize", "retrieve", "rerank"]);
assert.ok(docsRag.cards.some((c) => c.look === "vdb") && docsRag.infos.IDX.lines.some((l) => l.includes("업로드할 때마다")));
checkGeometry(docsRag, "docsRag");
// The flow can put the LLM before another text step.
const genFirst = blueprintOf([gen, model("model:h/opus", "translation")], {
  nodes: [{ id: "g", label: "동화 작성", candidate_id: gen.id }, { id: "t", label: "번역", candidate_id: "model:h/opus" }], edges: [{ source: "g", target: "t" }],
});
assert.deepEqual(steps(genFirst).slice(1, 4), ["normalize", "generate", "translate"]);
// Data the flow wires only into a model needs no separate lookup node.
const tapas = blueprintOf([model("model:g/tapas", "table_qa"), data("dataset:s/sales", "서비스 데이터")]);
assert.ok(!steps(tapas).includes("lookup") && tapas.infos.R.lines.some((l) => l.includes("표 질의 노드가 읽어요")));
// Josa follows the last syllable.
const josaBp = JSON.stringify(blueprintOf([embed, data("dataset:k/표준국어대사전", "서비스 데이터")]).infos);
assert.ok(josaBp.includes("표준국어대사전을") && !josaBp.includes("표준국어대사전를"));

// Older snapshots (the 따릉이 demo) carry free-text dataset roles; a flow-wired one is still served.
const oldRoles = blueprintOf([embed, model("model:g/timesfm", "TSM"), data("dataset:s/stations", "대여소 위치 · 거치대 수"), data("dataset:s/usage", "시간대별 대여·반납 기록")], {
  nodes: [{ id: "s", label: "대여소", candidate_id: "dataset:s/stations" }, { id: "e", label: "임베딩", candidate_id: embed.id }, { id: "u", label: "이력", candidate_id: "dataset:s/usage" },
    { id: "f", label: "시계열 예측", candidate_id: "model:g/timesfm" }],
  edges: [{ source: "s", target: "e" }, { source: "u", target: "f" }],
});
assert.equal(oldRoles.cards.filter((c) => c.look === "data").length, 2);
assert.ok(oldRoles.cards.some((c) => c.look === "vdb"));
checkGeometry(oldRoles, "oldRoles");

// --- fourth stress round ---
// A question entry node and request-time speech recognition are not an uploaded corpus.
const askFlow = blueprintOf([model("model:w/whisper", "speech_recognition"), embed, gen, data("dataset:w/welfare", "서비스 데이터")], {
  nodes: [{ id: "a", label: "음성 질문" }, { id: "w", label: "받아쓰기", candidate_id: "model:w/whisper" }, { id: "e", label: "임베딩", candidate_id: embed.id },
    { id: "g", label: "답변", candidate_id: gen.id }],
  edges: [{ source: "a", target: "w" }, { source: "w", target: "e" }, { source: "e", target: "g" }],
});
assert.deepEqual(steps(askFlow).slice(0, 4), ["음성 질문", "transcribe", "normalize", "retrieve"]);
assert.ok(!askFlow.infos.IDX.lines[0].includes("음성 질문") && !askFlow.cards.some((c) => c.key === "P0"));
// Prediction feeding an LLM with no entry node is a request.
assert.equal(blueprintOf([model("model:t/tabpfn", "tabular_prediction"), gen]).flow, "요청");
// Alternatives with no task tag and the same role collapse to one node.
assert.equal(blueprintOf([{ ...model("model:x/a", ""), tags: [], role: "단백질 구조 예측" }, { ...model("model:x/b", ""), tags: [], role: "단백질 구조 예측" }]).cards.filter((c) => c.look === "model").length, 1);
// Hovering a model card lights the line from its node.
const mKey = loan.cards.find((c) => c.look === "model").key;
assert.ok(loan.paths.some((p) => p.keys.includes(mKey)));

// A real flow's "사용자 요청" entry node is the request, not a document to index.
const req = blueprintOf([embed, data("dataset:s/stations", "서비스 데이터")], {
  nodes: [{ id: "u", label: "사용자 요청" }, { id: "e", label: "임베딩", candidate_id: embed.id }], edges: [{ source: "u", target: "e" }],
});
assert.ok(!req.infos.X1.lines.join(" ").includes("사용자 요청") && req.names.find((n) => n.key === "IDX").text.includes("배포 시"));

// --- intent audit quick wins ---
// The flow's embedding model points at the dataset ("검색 쿼리"): it is the search corpus, not a table for the LLM.
const kdic = blueprintOf([embed, gen, data("dataset:d/protected-products", "서비스 데이터"), data("dataset:d/deposit-통계", "서비스 데이터")], {
  nodes: [{ id: "d1", label: "금융상품 API", candidate_id: "dataset:d/protected-products" }, { id: "m1", label: "검색", candidate_id: embed.id }, { id: "m2", label: "답변", candidate_id: gen.id }],
  edges: [{ source: "m1", target: "d1", label: "검색 쿼리" }, { source: "d1", target: "m2" }, { source: "m1", target: "m2" }],
});
assert.ok(kdic.infos.GD.lines.some((l) => l.includes("protected-products")), "searched dataset is in the corpus");
assert.ok(!kdic.infos.GD.lines.find((l) => l.startsWith("찾는 곳"))?.includes("통계"), "a statistics table is not embedded");
// Benchmarks are not fine-tuning data.
const benchSft = blueprintOf([gen, model("model:s/base", "generation", "sft"), data("dataset:a/LEGAR_BENCH", "프로젝트 학습·평가"), data("dataset:a/qa-pairs", "프로젝트 학습·평가")]);
assert.ok(benchSft.cards.some((c) => c.key === "T0" && c.title === "qa-pairs") && !benchSft.cards.some((c) => c.title === "LEGAR_BENCH"));
// The idea says 녹음 but nothing transcribes: a dashed placeholder step, voice in.
const rec = blueprintOf([model("model:p/sum", "summarization", "need", "상담 녹음을 요약해요")], null, undefined, "한국어 상담 녹음을 요약하는 서비스");
assert.deepEqual(steps(rec).slice(0, 3), ["음성", "transcribe", "normalize"]);
assert.ok(rec.cards.some((c) => c.look === "missing" && c.title === "transcribe"));
checkGeometry(rec, "rec");
// A RAG chatbot with no generator gets a placeholder generate step.
const noGen = blueprintOf([embed, laws], null, undefined, "한국어 문서를 검색하는 사내 RAG 챗봇");
assert.ok(noGen.cards.some((c) => c.look === "missing" && c.title === "generate"));
checkGeometry(noGen, "noGen");

// The flow orders classify before embed; the drawing keeps that order.
const ordered = blueprintOf([model("model:c/cls", "classification", "need", "일정 분류"), embed, gen], {
  nodes: [{ id: "c", label: "분류", candidate_id: "model:c/cls" }, { id: "e", label: "임베딩", candidate_id: embed.id }, { id: "g", label: "생성", candidate_id: gen.id }],
  edges: [{ source: "c", target: "e" }, { source: "e", target: "g" }],
});
assert.ok(steps(ordered).indexOf("classify") < steps(ordered).indexOf("embed"));
// Fine-tuning data that matches the job (hate-speech) beats the first one in the list.
const hate = blueprintOf([model("model:x/koelectra-hate-speech", "classification", "need", "혐오표현 분류"), model("model:k/kiwi-base", "classification", "sft", "LoRA SFT"),
  data("dataset:klue/klue", "프로젝트 학습·평가"), data("dataset:korean-embedding-performance", "프로젝트 학습·평가"), data("dataset:moon1ite/kor_hate", "프로젝트 학습·평가")]);
assert.equal(hate.cards.find((c) => c.key === "T0").title, "kor_hate");

// An ASR model the idea never asks for is an optional side door: the request starts as text, and a note says why.
const sched = blueprintOf([model("model:w/whisper", "speech_recognition"), gen], null, undefined, "사람들과 맞는 시간을 찾아주는 서비스");
assert.equal(steps(sched)[0], "질문");
assert.ok(sched.cards.some((c) => c.look === "query" && c.sub === "음성일 때만"));
assert.ok(sched.notes.some((n) => n.includes("선택 단계")));
// Embedding models with nothing to index are named in a note instead of vanishing.
const idle = blueprintOf([embed, gen, data("dataset:s/버스 승하차 통계", "서비스 데이터")]);
assert.ok(idle.notes.some((n) => n.includes("EVE-Embed")) && idle.placement["dataset:s/버스 승하차 통계"] === "table");

// The walkthrough is written from the board: data prep names the corpus and embedder, each node is a step, in order.
assert.deepEqual(law.guide.map((g) => g.title), ["데이터 (배포할 때 한 번 준비)", "처리 흐름", "선택: 파인튜닝"]);
assert.ok(law.guide[0].items[0].includes("laws") && law.guide[0].items[0].includes("EVE-Embed"));
assert.equal(law.guide[1].items[0], "질문 → normalize → retrieve → generate → verify → 답변 + 출처");
assert.ok(law.guide.flatMap((g) => g.items).every((t) => t.length < 160), "each line stays short");
assert.ok(!JSON.stringify(blueprintOf([model("model:p/ocr", "ocr"), model("model:h/mt", "translation")]).guide).includes("undefined"));

// Nothing to place.
assert.equal(blueprintOf([laws]), null);

// The copy text names the models and the datasets.
assert.ok(/M\d+\["reranker"\]/.test(bike.mermaid) && bike.mermaid.includes('D0[("stations")]') && bike.mermaid.includes('Q0(["질문"])'));
console.log("blueprint ok");
