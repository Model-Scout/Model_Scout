import type { Candidate, ChatDone, ChatResult, Display, Pipeline } from "./api";
import type { Blueprint } from "./blueprint";

const STATUS = { ok: "충족", check: "확인 필요", unknown: "미확인" } as const;

type RequirementTurn = {
  role: "user" | "assistant";
  content: string;
  type?: ChatDone["type"] | null;
  display?: Display;
};

/** Older snapshots only have message history. Take inputs paired with completed recommendations. */
function savedRequirements(turns: RequirementTurn[]): string[] {
  const requests: string[] = [];
  let userInput = "";
  let pending: string[] = [];
  let question = "";
  for (const turn of turns) {
    if (turn.role === "user") {
      userInput = turn.content;
      continue;
    }
    if (turn.type === "clarify" || turn.display === "recommendation") {
      if (userInput) pending.push(question ? `(질문) ${question}\n(답변) ${userInput}` : userInput);
      if (turn.display === "recommendation") {
        requests.push(...pending);
        pending = [];
        question = "";
      } else {
        question = turn.content;
      }
    }
    userInput = "";
  }
  const first = turns.find((turn) => turn.role === "user")?.content;
  return requests.length ? requests : first ? [first] : [];
}

const cell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");

/** The blueprint's design as spec sections: the same architecture the page draws, so the agent builds that, not its own. */
function architecture(bp: Blueprint): string {
  const { services, data, nodes, cache } = bp.plan;
  return [
    "## 아키텍처 (서비스 구현 흐름 설계)",
    `### 컨테이너 (docker-compose 서비스)\n| 서비스 | 필수 | 이미지 | 역할 | 환경변수 |\n|---|---|---|---|---|\n${services
      .map((x) => `| ${x.name} | ${x.optional ? "선택" : "필수"} | ${cell(x.image)} | ${cell(x.role)} | ${x.env.join(", ") || "-"} |`).join("\n")}`,
    data.length > 0 && `### 데이터 저장 결정\n| 데이터 | ID | 저장 | 이유 |\n|---|---|---|---|\n${data
      .map((d) => `| ${cell(d.name)} | \`${d.id}\` | ${d.store} | ${cell(d.reason)} |`).join("\n")}`,
    `### LangGraph 노드 (이 순서대로)\n${nodes.map((n, i) => `${i + 1}. **${n.name}**: ${n.does}`).join("\n")}`,
    `### 캐시 (Redis)\n${cache.length ? cache.map((c) => `- ${c}`).join("\n") : "- 캐시하지 않음"}`,
    bp.notes.length > 0 && `### 주의할 점\n${bp.notes.map((n) => `- ${n}`).join("\n")}`,
  ].filter(Boolean).join("\n\n");
}

/** How the agent proves the build works end to end, not just that files exist. Every item is runnable. */
function harness(bp: Blueprint): string {
  const { evals, models, checks, services } = bp.plan;
  const indexer = services.some((x) => x.name === "indexer");
  return [
    "## 검증 하네스",
    "아래를 코드로 만들어 `make test`(GPU 없이)와 `make smoke`(실제 모델)로 실행할 수 있게 해.",
    `### 1. 모델 대역 (MODEL_STUB=1)\n- 모델 서버를 부르는 클라이언트마다 고정 응답을 돌려주는 대역을 둬서, GPU가 없어도 그래프 전체와 테스트가 끝까지 돌게 해.\n- 대역은 실제 응답과 같은 형식(필드, 인용 형식)을 지켜.`,
    `### 2. 노드 단위 테스트\n- LangGraph State를 pydantic으로 정의하고, 노드마다 입력 State 하나와 기대 출력 필드를 검사하는 테스트를 하나씩 둬.`,
    `### 3. 전체 실행 확인 (make smoke)\n- ${indexer ? "docker compose up으로 색인을 끝낸 뒤 " : "docker compose up 뒤 "}샘플 요청 하나를 api에 보내고 아래를 검사해.\n${(checks.length ? checks : ["응답이 비어 있지 않고 형식이 명세와 같다"]).map((c) => `  - ${c}`).join("\n")}\n- 결과(실제 모델로 돌렸는지, 대역이었는지)와 걸린 시간을 README에 적어.`,
    `### 4. 골든 입력\n- 요구사항에서 실제 사용자가 보낼 법한 입력 5개를 tests/golden.jsonl로 만들고, 입력마다 위 검사 조건을 기대값으로 붙여 make test에서 돌려.`,
    evals.length > 0 && `### 5. 검색 평가\n- 평가용 데이터(서비스에는 쓰지 않음)로 retrieve의 recall@5를 재고 숫자를 README에 적어. 기준 미달이어도 구현은 계속해.\n${evals.map((d) => `  - ${d.name} (\`${d.id}\`)`).join("\n")}`,
    models.length > 0 && `### ${evals.length ? 6 : 5}. GPU 메모리 예산\n- 실행 환경의 GPU 메모리와 아래 모델들의 필요 메모리 합을 비교하는 스크립트를 두고, 넘치면 어떤 모델을 양자화하거나 CPU로 돌릴지 README에 적어.\n${models.map((m) => `  - ${m.service}: \`${m.id}\` (${m.size})`).join("\n")}`,
  ].filter(Boolean).join("\n\n");
}

/** SPEC.md text built from the recommendation itself, so a re-recommendation rewrites it with no extra LLM call.
 *  With a blueprint, the spec also carries its architecture (containers, data plan, nodes, cache). */
export function buildSpec(result: ChatResult, turns: RequirementTurn[], pipeline: Pipeline | null, blueprint?: Blueprint | null): string {
  const requirements = result.requirements?.length ? result.requirements : savedRequirements(turns);
  const byId = new Map(result.candidates.map((c) => [c.id, c]));
  const usedIds = new Set(pipeline?.nodes.flatMap((node) => node.candidate_id ? [node.candidate_id] : []));
  const used = [...usedIds].map((id) => byId.get(id)).filter((c): c is Candidate => c !== undefined);
  const parts = used.length > 0 ? used : result.candidates.filter((c) => c.type === "model" && c.group !== "sft").slice(0, 3);
  const dataCandidates = result.candidates.filter((c) => c.type === "dataset" && !usedIds.has(c.id));
  const label = new Map((pipeline?.nodes ?? []).map((n) => [n.id, n.label]));
  const guide = result.assessment?.implementation_guide;

  const part = (c: Candidate) => [
    `### ${c.name} (${c.type === "model" ? "모델" : "데이터"})`,
    `- ID: \`${c.source_id}\`${c.url ? ` · ${c.url}` : ""}`,
    `- 역할: ${c.role}`,
    ...(c.context_length ? [`- 최대 입력 길이: ${c.context_length.toLocaleString("ko-KR")} tokens`] : []),
    ...(c.parameters_b ? [`- 파라미터: ${c.parameters_b}B`] : []),
    ...c.checks.map((k) => `- ${k.label}: ${STATUS[k.status]} — ${k.reason}${k.quote && k.quote !== k.reason ? ` · “${k.quote}”` : ""}`),
  ].join("\n");

  return [
    `# ${result.title || "서비스"} 구현 명세`,
    requirements.length > 0 && `## 요구사항\n${requirements.map((text, index) =>
      `${index + 1}. ${text.replace(/\r?\n/g, "\n   ")}`,
    ).join("\n")}`,
    result.summary.length > 0 && `## 요약\n${result.summary.map((s) => `- ${s}`).join("\n")}`,
    pipeline && `## 처리 흐름\n${pipeline.nodes.map((n, i) => `${i + 1}. ${n.label}${n.note ? ` — ${n.note}` : ""}`).join("\n")}\n\n연결:\n${pipeline.edges
      .map((e) => `- ${label.get(e.source) ?? e.source} → ${label.get(e.target) ?? e.target}${e.label ? ` (${e.label})` : ""}`)
      .join("\n")}`,
    (result.combination ?? []).length > 0 && `## 조합 방법\n${result.combination!.map((s) => `- ${s}`).join("\n")}`,
    blueprint && architecture(blueprint),
    blueprint && harness(blueprint),
    parts.length > 0 && `## 사용 모델·데이터\n${parts.map(part).join("\n\n")}`,
    dataCandidates.length > 0 && `## ${used.length ? "추가 데이터 후보" : "추천 데이터 후보"}\n${dataCandidates.map(part).join("\n\n")}`,
    (guide?.structured_output || guide?.fine_tuning) &&
      `## 구현 가이드\n${[guide.structured_output && `- 구조화 출력: ${guide.structured_output}`, guide.fine_tuning && `- 추가 학습: ${guide.fine_tuning}`].filter(Boolean).join("\n")}`,
    result.needs_check.length > 0 && `## 직접 확인할 것\n${result.needs_check.map((s) => `- ${s}`).join("\n")}`,
  ].filter(Boolean).join("\n\n");
}

/** Self-contained: the spec rides inside the prompt, so the agent needs no file the user may not have saved.
 *  Rules are picked from the result (no LLM call), so the agent only reads instructions that apply. */
export function buildPrompt(spec: string, result: ChatResult, blueprint?: Blueprint | null): string {
  const guide = result.assessment?.implementation_guide;
  const rules = [
    "요구사항은 입력 순서대로 읽고, 조건이 충돌하면 최근에 명시한 조건을 우선해.",
    "처리 흐름의 단계를 코드 구조(함수·모듈)로 옮기고, 채택한 모델·데이터는 명세의 ID와 출처를 그대로 써. 다른 모델로 바꾸지 마. 데이터 후보는 역할과 제공 범위를 보고 필요한 것만 골라.",
    "언어·프레임워크와 실행 방식은 요구사항의 실행 환경에 맞게 정해. 로컬 CPU 실행, 오프라인 실행 또는 외부 전송 금지가 명시되면 외부 추론 API로 대체하지 마.",
    guide?.structured_output && "구조화 출력은 '구현 가이드'의 형식대로 스키마를 코드로 정의해 검증하고, 파싱에 실패하면 한 번 다시 요청한 뒤에도 실패하면 오류로 처리해.",
    guide?.fine_tuning && "추가 학습은 첫 버전에 넣지 마. 베이스 모델로 먼저 전체 흐름을 동작시키고, 학습은 별도 스크립트와 README 안내로만 남겨.",
    result.candidates.some((c) => c.type === "dataset") && "데이터는 작은 샘플로 먼저 흐름을 검증하고, 전체 다운로드·수집은 별도 명령으로 분리해.",
    `'확인 필요'·'미확인' 조건(라이선스, GPU 메모리 등)${result.needs_check.length ? "과 '직접 확인할 것' 항목" : ""}은 README의 "출시 전 확인할 것"에 정리하고 구현은 계속해.`,
    // With the blueprint, the agent builds that architecture instead of inventing one, with stated escape hatches where a
    // guess could be wrong (serving method, storage of a table, a model the recommendation lacks).
    blueprint && "'처리 흐름'은 개요이고, 실제 구조는 '아키텍처'를 따라.",
    blueprint && "'아키텍처'의 필수 컨테이너를 docker-compose.yml 서비스로 만들고 서비스 이름·환경변수 이름은 그대로 써. '선택' 서비스는 MVP에서 빼도 돼. 모델은 컨테이너를 따로 띄워 환경변수의 URL로 부르는 게 기본이지만, CPU로 충분한 작은 모델은 api 안에서 바로 불러도 돼. 적힌 서버 방식으로 그 모델이 안 뜨면(가중치 형식, GPU 메모리) 같은 모델 ID로 서버 방식만 바꾸고 README에 이유를 적어.",
    blueprint && "모델이 실행 환경의 GPU에 맞지 않으면 같은 모델 ID의 양자화 버전을 먼저 시도하고, 그래도 안 되면 필요한 GPU를 README에 적은 뒤 그 모델 호출만 응답 예시로 대신해 나머지 흐름은 끝까지 검증해.",
    blueprint && blueprint.plan.services.some((x) => x.name === "indexer") && "indexer는 먼저 한 번 실행되고 끝나는 서비스로 만들고 api가 그 완료를 기다리게(depends_on: service_completed_successfully) 해서, docker compose up 하나로 색인부터 첫 응답까지 동작하게 해.",
    blueprint && `LangGraph 그래프는 'LangGraph 노드' 순서대로 노드 함수를 하나씩 만들어.${blueprint.plan.services.some((x) => x.name === "db" && !x.optional) ? " 진행 상태는 PostgreSQL checkpoints(PostgresSaver)에 저장해." : ""}`,
    blueprint && blueprint.plan.data.length > 0 && "'데이터 저장 결정'을 따라. VDB로 표시된 데이터만 청크로 나눠 임베딩하고, RDB 표는 테이블로 적재해 SQL로 필요한 행만 읽고, 실시간 API는 저장하지 말고 요청 때 호출해(키가 없으면 샘플 응답으로 대신하고 README에 적어). 데이터를 열어 봤을 때 결정이 맞지 않으면(좌표나 숫자 표인데 VDB로 표시된 경우 등) RDB로 바꾸고 README에 이유를 적어.",
    blueprint?.infos.GV?.lines.some((l) => l.includes("인용")) && "답변의 인용은 [출처: 데이터 ID#행 id] 형식으로 달고, verify 노드는 그 행이 실제로 DB에 있는지 확인해.",
    blueprint && "캐시 키와 유지 시간은 '캐시'에 적힌 것만 둬. 적혀 있지 않은 응답은 캐시하지 마.",
    blueprint?.cards.some((c) => c.look === "missing") && "'추천 모델 없음' 단계는 비워 두지 마. 이 단계에서만 널리 쓰이는 공개 모델을 하나 골라 채우고(예: 한국어 음성 인식이면 Whisper 계열), 고른 이유와 바꾸는 방법을 README에 적어.",
    blueprint && "'검증 하네스'를 먼저 만들고 그걸로 진행 상황을 확인해. 끝났다고 말하기 전에 make test가 통과해야 하고, make smoke는 실제 모델로 돌렸는지 대역으로 돌렸는지 결과를 README에 남겨.",
    "명령 하나로 실행할 수 있게 하고, 명시된 환경에서 샘플 입력 하나로 전체 흐름을 직접 검증해. 실행에 실패했거나 검증하지 못한 단계는 원인과 함께 README에 적어. 명세는 SPEC.md, 실행 방법·필요한 키·샘플 실행 결과는 README에 적어.",
  ].filter(Boolean);
  return `아래 명세대로 이 서비스의 동작하는 첫 버전(MVP)을 지금 바로 만들어 줘. 중간에 확인 질문 없이 끝까지 진행해.
${rules.map((r) => `- ${r}`).join("\n")}

끝내기 전에 아래를 모두 확인하고, 못 한 항목은 README에 이유를 적어.
- [ ] 실행 명령 하나가 README 맨 위에 있다
- [ ] 샘플 입력과 실제 출력이 README에 있다
- [ ] 명세의 모델·데이터 ID가 코드에 그대로 쓰였다${blueprint ? `
- [ ] docker compose up 하나로 ${blueprint.plan.services.some((x) => x.name === "indexer") ? "색인부터 " : ""}샘플 입력의 첫 응답까지 동작한다
- [ ] LangGraph 노드 이름과 순서가 명세와 같다
- [ ] make test가 GPU 없이(MODEL_STUB=1) 통과한다
- [ ] make smoke 결과와 실행 모드(실제 모델 / 대역)가 README에 있다` : ""}
- [ ] SPEC.md가 아래 명세와 같다

---

${spec}`;
}
