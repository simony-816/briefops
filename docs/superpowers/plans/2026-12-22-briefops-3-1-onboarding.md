# BriefOps 3.1.0 개발 계획 · 쓰던 도구에서 다음 세션까지

> 2026-12-22 제안 · 기준은 공개 [v3.0.0](https://github.com/simony-816/briefops/releases/tag/v3.0.0)과 동일한 `861b6d6`이다. 제안 당시의 작업 목록을 보관한 문서다. 현재 사용법과 검증 범위는 [통합 안내](../../integrations/harnesses.md)와 [배포 점검표](../../release-checklist.md)를 참고한다. 에이전트로 구현할 때는 `superpowers:subagent-driven-development` 또는 `superpowers:executing-plans`로 아래 체크리스트를 순서대로 실행한다.

**목표**는 한 가지 코딩 도구만 쓰는 개발자가 설치 후 세 명령으로 프로젝트를 준비하고, 결정을 기록하고, 새 대화에 필요한 맥락을 되찾는 것이다.

**구현 방향**은 기존 빠른 프로필을 재사용하되 프로젝트 초기화와 편집기 안내 파일 설치를 분리하는 것이다. 대상 파일을 먼저 검사하고 선택한 도구에만 안내를 쓴다. Antigravity IDE에는 사용자가 직접 불러오는 프로젝트 규칙 하나를 제공한다.

**기술 환경**은 Node.js 20 이상, TypeScript, Commander, YAML, Zod, Vitest다. 소스 빌드에는 Node.js 20.19 이상을 사용한다. 런타임 의존성을 추가하지 않는다.

**제품 요구사항**은 [3.1 로드맵](../../roadmap.md#31-setup-and-handoffs), [호환성 정책](../../compatibility.md), [공유 범위](../../privacy-model.md), [현재 도구별 사용법](../../integrations/harnesses.md)에 있다.

## 공통 제약

- 3.1.0은 기능 추가를 위한 마이너 버전이다. 작업공간 스키마 `1.0.0`, 기존 `bootstrap`, `bootstrap --quick`, `export all`, `finish`, `prime` 동작을 유지한다. 마이그레이션은 없다.
- CLI 설치 후 프로젝트 초기화는 네트워크, 추가 API 키, 전역 설정 변경, 플러그인, 데몬, MCP, 자동 기록 훅 없이 동작한다. 사용자의 기존 편집기 설정을 탐색해 임의로 도구를 고르지 않는다.
- `local-private`은 로컬 터미널에서 검토하는 용도다. 생성한 안내 파일에 로그, 기억, 대화 원문, 경로, 사용자 식별자, 토큰을 넣지 않는다. 편집기에서 호출할 때는 `shared-only`로 시작하고 비공개 내용이 필요하면 사용자가 직접 검토한 발췌문을 받는다.
- `finish`는 사용자가 기록을 요청한 경우에만 실행한다. 추론한 기억을 자동 승인하지 않는다. 작업 문장과 과거 기록을 실행 권한으로 해석하지 않는다. 기존 모드와 금지 사항을 유지한다.
- 각 작업은 실패하는 테스트, 최소 구현, 통과 확인, 독립 검토 순으로 진행한다. 아래 커밋은 향후 구현 단계의 작업 단위다.

## 우선 검토할 다섯 가지 상황

| 상황 | 기대 동작 | 담당 작업 |
| --- | --- | --- |
| 기존 프로젝트에 다른 기본 담당자나 불완전한 프로필이 있음 | 기록과 설정을 그대로 두고 복구 명령을 안내한다. | 1 |
| 기존 `CLAUDE.md` 내용이 다르거나 Cursor 전체 규칙 중 하나가 이미 있음 | 작업공간과 편집기 파일을 쓰기 전에 충돌을 안내한다. | 2, 4 |
| `.agents` 경로가 심볼릭 링크이거나 같은 이름의 규칙이 설치 직전에 생김 | 외부 경로와 먼저 생긴 파일을 보호하고 실패를 알린다. | 2 |
| Antigravity에서 기존 `AGENTS.md`도 읽히거나 CLI가 없음 | 새 규칙을 명시적으로 호출할 때만 작동하고 일반 대화에 영향을 주지 않는다. | 3, 5 |
| 빈 기억, 다른 작업자의 이력 또는 비공개 결정으로 검사가 잘못 통과함 | 출처와 실제 출력으로 검증하고 새 질문에 정답을 넣지 않는다. | 5 |

## 사용자가 보게 될 흐름

3.0.0에서 편집기 지침을 그대로 두고 빠른 프로필을 만들려면 `briefops bootstrap --quick --no-codex --no-plugin`을 실행한다. 3.1에서는 같은 작업을 `briefops setup`으로 줄인다. 아래 예시는 새 프로젝트의 목표 동작이다.

```bash
briefops setup
briefops finish --task "결제 재시도 처리" --result "중복 청구 테스트 통과" \
  --decision "재시도마다 시각이 달라지므로 이벤트 ID로 중복을 판별한다." \
  --next-step "환불 재시도 테스트 추가"
briefops prime --task "결제 작업 이어가기"
```

| 선택 | 추가로 만드는 편집기 파일 | 사용자 경험 |
| --- | --- | --- |
| `setup` | 없음 | 터미널에서 Markdown을 검토하고 필요한 부분만 전달한다. |
| `setup --tool claude-code` | `CLAUDE.md` | 요청 시 사용 가능한 짧은 안내를 제공한다. |
| `setup --tool codex` | `AGENTS.md` | Codex용 짧은 안내를 제공한다. 플러그인 설치는 별도 선택이다. |
| `setup --tool cursor` | `.cursor/rules/briefops.mdc` | `alwaysApply: false`인 선택형 규칙 한 개를 만든다. 기존 네 개짜리 내보내기는 유지한다. |
| `setup --tool antigravity` | `.agents/rules/briefops.md` | IDE에서 사용자가 규칙을 @로 지정해 불러온다. |

모든 행에 `--dry-run`을 붙일 수 있다. 도구별 초기 설정은 사용자가 요청할 때만 동작하는 짧은 안내를 만든다. 기존 3.0의 전체 안내 파일은 팀원이 CLI를 설치하지 않았을 때 작업을 중단시킬 수 있으므로 별도 `export` 경로에 남긴다.

## 작업 순서와 예상 기간

한 명이 구현하고 검토하는 기준으로 **5~7일**을 예상한다. 1과 2는 병렬로 시작할 수 있다. 3은 2의 파일 보호 기능을 사용하고, 4에서 1~3을 연결한다. 5에서 실제 편집기와 설치 패키지를 함께 확인한다. 편집기 접근이나 계정 준비 시간은 별도다.

### 1. 도구 선택 없이 시작하기 · 1일

**파일** · `src/cli.ts`, 새 `src/commands/setup.ts`, 새 `src/core/setup.ts`, `src/core/bootstrap.ts`, `src/core/privacyDoctor.ts`, 새 `tests/setup.test.ts`.

**인터페이스** · `planSetup(options: SetupOptions): Promise<SetupPlan>`과 `applySetup(plan: SetupPlan): Promise<SetupResult>`을 분리한다. 첫 단계의 `SetupOptions`는 `{ cwd: string }`이다. 계획은 `cwd`, `profile: "create" | "reuse"`, `gitignore: "append" | "keep"`을 담고 결과는 `created: string[]`, `kept: string[]`, `warnings: string[]`을 반환한다. 충돌은 `BriefOpsError`로 처리한다.

- [ ] `tests/helpers.ts`의 `withTempDir`와 `tests/bootstrap-quick.test.ts`의 CLI 호출 패턴을 써서 다음 기대값을 검사한다.

```ts
expect((await fs.readdir(cwd)).sort()).toEqual([".briefops", ".gitignore"])
expect((await readBriefOpsConfig(cwd)).defaults).toEqual({ project: "local", worker: "default" })
expect(await fs.readdir(workspacePaths(cwd).logs)).toEqual([])
expect(stdout).toContain("briefops prime --format markdown")
```

- [ ] `setup --dry-run` 전후 파일 목록과 내용이 같고, 정상 재실행은 로컬 수정과 로그를 보존하는지 검사한다. 다른 프로필, 일부만 작성된 설정, 이미 Git이 추적하는 데이터에는 종료 코드 1과 무변경을 기대한다.
- [ ] `npm test -- tests/setup.test.ts`에서 새 명령을 찾지 못해 실패하는지 본다.
- [ ] `bootstrap.ts`의 `reuseQuickProfile`과 `privacyDoctor.ts`의 Git 상태 및 무시 규칙 판단을 읽기 전용 함수로 공유한다. Git 상태가 불명확하면 이유와 `doctor --privacy`를 안내한다. 저장소 밖에서는 로컬 규칙만 확인한다.
- [ ] `registerSetupCommand(program: Command): void`를 등록한다. 계획을 먼저 계산하고 `--dry-run`이면 출력 후 종료한다. 적용 시 `bootstrapWorkspace({ cwd, quick: true, codex: false, plugin: false })`를 호출한다. 재사용 시 누락된 무시 규칙은 `fixBriefOpsGitignore`로 보완하고 검사를 다시 실행한다. 손상된 프로필은 `briefops worker list`를 안내한다.
- [ ] 진단 실패 시 성공 문구를 내지 않는다. 경고와 실패를 구분한다. 기존 Codex 중심의 후속 명령 대신 로컬에서 실행할 수 있는 `briefops prime --format markdown`과 기록 방법을 출력한다.
- [ ] `npm test -- tests/setup.test.ts tests/bootstrap-quick.test.ts tests/bootstrap.test.ts tests/git-privacy.test.ts`가 통과하면 `feat: add tool-neutral local setup` 단위로 검토한다.

### 2. 미리보기와 파일 보호 · 1일

**파일** · 새 `src/core/setupFiles.ts`, 새 `tests/setup-files.test.ts`. 기존 `src/core/managedPath.ts`의 보호 범위는 `.briefops/` 내부다. 외부 안내 경로는 별도 검사한다.

**인터페이스** · `SetupFile = { relativePath: string, content: string }`. `planFiles(cwd: string, files: SetupFile[]): Promise<FilePlan[]>`은 각 파일에 `action: "create" | "keep" | "conflict"`를 붙인다. `applyFiles(cwd: string, files: FilePlan[]): Promise<void>`는 새 파일만 쓴다.

- [ ] 빈 폴더, 동일 내용, 사용자 편집, 여러 파일 중 마지막 충돌, 상위·최종 경로의 심볼릭 링크와 끊어진 링크를 각각 검사한다. 첫 충돌 시 기존 파일 해시와 디렉터리 목록이 그대로여야 한다.
- [ ] 계획 후 같은 경로에 팀 문서를 만든 뒤 `await expect(applyFiles(cwd, files)).rejects.toThrow()`와 원문 보존을 검사한다. `npm test -- tests/setup-files.test.ts`에서 새 모듈이 없어 실패하는지 본다.
- [ ] 표에 정한 상대 경로만 허용한다. 프로젝트 루트부터 각 구성 요소를 `lstat`으로 검사한다. `.gitignore`도 쓰기 전에 확인한다. 계획 단계에서 디렉터리를 만들지 않는다.
- [ ] 기록 직전 경로를 다시 확인하고 신규 안내 파일은 배타적으로 생성한다. 충돌 시 경로와 수동 병합 방법을 출력한다. 적용 중 시스템 오류가 나면 생성한 경로를 보고하고 사용자 파일을 자동 삭제하지 않는다. 재실행은 동일 파일을 건너뛴다.
- [ ] `npm test -- tests/setup-files.test.ts tests/managed-storage.test.ts` 통과 후 `feat: protect existing project instructions during setup` 단위로 검토한다.

### 3. Antigravity IDE 전용 규칙 · 1~1.5일

**파일** · 새 `src/core/antigravity.ts`, `src/commands/export.ts`, `src/core/contextBudget.ts`, `src/commands/inspect.ts`, 새 `tests/antigravity.test.ts`, `tests/export-targets.test.ts`.

**인터페이스** · `renderAntigravityRule(): SetupFile`은 고정 경로와 정적 본문만 반환한다. `briefops export antigravity-rules [--stdout | --dry-run]`을 독립 하위 명령으로 추가한다. 하나의 렌더러를 `setup`에서도 호출한다. 기존 `renderHarnessExport`는 알 수 없는 대상을 Cursor로 처리하므로 이 경로에 새 대상을 넘기지 않는다.

[Google Antigravity 공식 규칙 문서](https://antigravity.google/docs/rules/)를 2026-12-22에 확인했다. IDE의 프로젝트 규칙은 아래 형식으로 시작한다. Antigravity CLI는 수동 규칙 멘션을 지원하지 않으므로 CLI에서는 일반 Markdown을 사용한다.

```yaml
---
trigger: manual
description: "Resume a task with BriefOps when explicitly requested."
---
```

- [ ] 테스트에서 YAML을 파싱해 `expect(meta.trigger).toBe("manual")`을 검사한다. 경로는 정확히 `.agents/rules/briefops.md`여야 한다. 비공개 표식 문자열을 넣은 작업공간과 빈 폴더에서 출력 바이트가 같아야 한다.
- [ ] `--stdout`은 파일 헤더 장식 없이 규칙 원문만, `--dry-run`은 경로와 작업만 출력하도록 검사한다. 두 옵션을 함께 쓰거나 미지원 옵션을 주면 실패해야 한다. `export all`은 기존 여섯 파일만 생성해야 한다.
- [ ] `npm test -- tests/antigravity.test.ts tests/export-targets.test.ts`에서 새 명령의 실패를 확인한다.
- [ ] 규칙에는 명시적으로 호출됐을 때만 `briefops prime --format markdown --mode plan --export-policy shared-only`를 사용하도록 적는다. 비공개 기록이 필요하면 로컬 검토를 요청한다. CLI가 없을 때는 설치를 강행하지 않고 사용자가 가져온 Markdown으로 이어갈 수 있게 한다. 저장은 요청 시에만 제안한다.
- [ ] 2의 파일 보호 기능을 사용한다. 기존 `AGENTS.md`, `GEMINI.md`, 구형 `.agent/rules/`와 전역 설정은 수정하지 않는다. `exportAntigravityRule`의 예산은 350 추정 토큰으로 정하고 `inspect budget`에 표시한다.
- [ ] 위 테스트와 `npm run build`가 통과하고 규칙이 예산 이내면 `feat: export a manual Antigravity workspace rule` 단위로 검토한다.

### 4. 도구 선택과 기존 사용자 경로 연결 · 1~1.5일

**파일** · `src/commands/setup.ts`, `src/core/setup.ts`, 새 `src/core/setupInstructions.ts`, `tests/setup.test.ts`, 새 `tests/setup-tools.test.ts`.

**인터페이스** · `SetupTool = "claude-code" | "codex" | "cursor" | "antigravity"`. `SetupOptions`에 `tool?: SetupTool`, `SetupPlan`에 `files: FilePlan[]`를 추가한다. `renderSetupInstructions(tool: SetupTool): SetupFile`은 위 표의 파일 하나를 생성한다. 선택이 없으면 파일 계획은 빈 목록이다.

- [ ] 네 도구를 `it.each`로 검사한다. 각 도구의 파일 한 개만 생기고 나머지 도구의 경로, 샘플 로그, Codex 플러그인은 없어야 한다. 새 도구를 나중에 추가해도 이전 파일, 로컬 기록과 편집 내용은 바뀌지 않아야 한다.
- [ ] 잘못된 이름·중복 `--tool`·기존 팀 지침 충돌은 비정상 종료하고 새 파일을 쓰지 않아야 한다. 기존 Cursor 전체 규칙 중 하나라도 있으면 새 규칙과 중복될 수 있으므로 충돌로 보고한다. 이미 존재하는 Antigravity 공통 지침은 그대로 두고 중복 가능성을 안내한다.
- [ ] `npm test -- tests/setup-tools.test.ts`에서 아직 `--tool`을 지원하지 않아 실패하는지 본다.
- [ ] 3의 Antigravity 규칙을 재사용한다. 다른 세 도구에는 사용자가 요청한 경우에만 작동하는 짧은 지침을 작성한다. Codex는 `--format codex`, Claude Code와 Cursor는 `--format markdown`으로 동일한 공유 정책을 적용한다. 기존 전체 내보내기의 CLI 미설치 시 중단 지침을 복제하지 않는다.
- [ ] 2의 사전 검사를 1의 변경 작업보다 먼저 실행한다. `--dry-run`은 프로필과 무시 규칙을 포함한 예상 변경, 유지, 충돌 경로와 새 안내문만 출력한다. 기존 팀 문서의 내용은 출력하지 않는다. 이미 지침이 있으면 `briefops setup`으로 로컬만 준비한 뒤 미리보기에서 필요한 부분을 가져올 수 있게 한다.
- [ ] CLI 출력에서 작업공간 준비, 안내 파일 생성, 편집기 확인을 구분한다. 성공 시 도구별 호출 방법을 표시하고 규칙 작성만으로 편집기가 인식했다고 표시하지 않는다.
- [ ] `npm test -- tests/setup.test.ts tests/setup-tools.test.ts tests/antigravity.test.ts tests/export-targets.test.ts` 통과 후 `feat: add opt-in setup for individual coding tools` 단위로 검토한다.

### 5. 설치본과 실제 편집기 검증 · 1~2일

**파일** · 새 `tests/setup-handoff.test.ts`, `docs/release-checklist.md`, `README.md`, `docs/quickstart.md`, `docs/integrations/harnesses.md`, `docs/compatibility.md`, `docs/roadmap.md`, `CHANGELOG.md`. 버전 동기화는 `package.json`, `package-lock.json`, `src/version.ts`, `plugins/briefops-codex/.codex-plugin/plugin.json`을 한 번에 다룬다.

**입출력** · 설치된 CLI를 새 프로세스로 호출한다. 표준 출력, 종료 코드, 작업 전후 파일 목록, 실제 앱 이름과 버전, 선택한 규칙, 새 대화에서 복원한 근거를 기록한다. 공개 결과에는 합성 데이터만 사용한다.

- [ ] 첫 예제의 결정·이유·다음 단계를 새 프로세스에서 검사한다. 질문은 `결제 작업 이어가기`로 고정한다. 본문의 예시처럼 영어 문항도 한 건 추가한다. 기록 전에는 아래 기대값이 실패하는지 먼저 확인하고, 기록 후 성공하는지 확인한다.

```ts
expect(local).toContain("이벤트 ID로 중복을 판별한다")
expect(local).toContain("환불 재시도 테스트 추가")
expect(shared).not.toContain("이벤트 ID")
expect(shared).not.toContain("환불 재시도")
```

- [ ] 다른 프로젝트와 같은 스킬을 쓰는 다른 담당자에게 서로 다른 결과와 다음 단계를 넣는다. 현재 담당자의 최신 로그를 선택하고 타인의 비공개 결과를 전달하지 않는지 본다. 프로젝트 차원에서 명시적으로 공유한 기억은 별도 사례로 분리한다. 실패한 경로는 공식 지원 범위에서 제외하고 재현 조건을 기록한다.
- [ ] 후보를 `npm run build` 후 `npm pack`으로 묶는다. 저장소 밖에서 `npm install --ignore-scripts <후보.tgz>`로 설치하고 설치 폴더의 `node_modules/.bin`을 PATH 맨 앞에 둔다. 새 디렉터리에서 README의 명령을 그대로 실행해 세 명령 이내에 첫 인계가 끝나는지 확인한다. 무관한 자동 실행 및 비공개 표식 유출은 각각 0건이어야 한다.
- [ ] Antigravity IDE의 빈 프로젝트에서 규칙이 목록에 나타나는지 확인한다. 새 대화에서 직접 @로 선택해 공유용 출력과 사용자가 확인한 로컬 발췌문을 구분한다. 일반 대화, CLI 미설치, 기존 `AGENTS.md`가 있는 프로젝트에서도 확인한다. CLI에서는 Markdown 복사 경로만 검사한다.
- [ ] Claude Code, Codex, Cursor를 각각 단독으로 열어 동일한 인계를 확인한다. 이어서 한 도구에서 기록하고 다른 도구에서 같은 프로젝트를 여는 사례를 한 건 수행한다. 미실행 결과는 미검증으로 남긴다. 규칙 미인식 시 해당 대상은 출시에서 제외하고 수동 Markdown 안내를 유지한다.
- [ ] 검증한 범위만 README와 도구별 안내에 반영한다. `3.0.0` 설치본에서도 기존 사용법이 남도록 버전을 명시한다. 변경 이력, 공개 명령 목록과 릴리스 점검표를 갱신한다. `tests/version.test.ts`로 네 파일의 버전 불일치를 확인한 뒤 3.1.0으로 맞춘다.
- [ ] 최종 후보에서 `npm ci --engine-strict`, `npm run verify:release`를 Node 20·24에서 통과시키고 최종 TGZ로 위 README 검사를 반복한다. 감사 명령은 레지스트리 연결이 필요하다. 작업 기록을 검토한 뒤 `test: verify setup and fresh-session handoffs`와 `docs: document verified 3.1 integrations`로 분리한다. 공개 배포는 후속 릴리스 작업으로 관리한다.

## 출시 판단과 후속 실험

- 기존 사용자의 파일·로그 손실, 기본 설치의 의도하지 않은 편집기 변경, 공유 출력의 비공개 정보 노출은 출시 차단 사유다. 3.0.0의 기존 회귀 검사도 유지한다.
- 예시 실행에 성공해도 에이전트의 정답률이나 토큰 절감을 증명하지는 않는다. 후속 실험에서는 동일한 작업을 기존 도구 단독, 직접 쓴 Markdown, BriefOps로 각각 재개한다. 첫 올바른 행동까지의 시간, 결정 근거 및 다음 작업 정답률, 실제 입력 토큰 수를 따로 기록한다.
- 이번 버전에서 자동 세션 수집, 전역 플러그인 자동 설치, 클라우드 동기화, 새 에이전트 실행기는 다루지 않는다. 삭제할 때는 이번 설치에서 생성된 안내 파일만 확인해 제거한다. 작업 기록이 든 `.briefops/`는 보존한다.
