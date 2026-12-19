<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 언어

모든 대화는 한글로 한다. 답변, 질문, 커밋 메시지, PR 문안까지 해당된다.

경로, 명령어, 식별자, 라이브러리 이름, 로그 인용은 원문을 유지한다.

# 프로젝트 스킬 설치 방식

- `.claude/skills/<name>`과 `.agents/skills/<name>`은 symlink 없이 실제 디렉터리 복사본으로 둔다. Git for Windows는 기본 설정에서 symlink를 경로 한 줄짜리 텍스트 파일로 받아 와서 Claude Code가 스킬을 읽지 못한다.
- 새로 설치할 때는 `skills add`에 `--copy`를 붙인다. 붙이지 않으면 symlink로 설치된다. `skills-lock.json`에 `installMode: copy`가 남아 있으면 `skills update`와 `skills install`도 복사로 설치한다.
- `update-project-skills` 등 스킬 본문이 `.claude/skills/<name>`을 symlink로 가정하거나 검증하더라도 이 방식이 우선한다.

# 화면 작업

- Work that builds or reviews screens reads `DESIGN.md` first.

# 브라우저 검증

- 실행 중인 앱의 런타임 검증은 `next-dev-loop` 스킬(`/_next/mcp` + `agent-browser`)로 한다. 브라우저 확인을 요구하는 다른 스킬(`implement`, `build-prototype` 등)도 같은 도구를 쓴다.
- `agent-browser`를 세션에서 처음 쓰기 전에 `agent-browser skills get core`를 실행해 설치된 버전의 사용법을 읽고 따른다.
- Playwright(`e2e/*.spec.ts`, `bun run test:e2e`)는 반복 실행할 E2E 테스트 코드 전용이다. 런타임 검증을 Playwright 스크립트로 대신하지 않는다.

<!-- BEGIN:stack-context supabase -->
# Supabase 최신 문서

- Supabase 작업(Database, Auth, Cron, Edge Functions, 마이그레이션, RLS)을 시작할 때 설치된 `supabase` 스킬을 먼저 따르고, 공식 문서 색인 `https://supabase.com/llms.txt`와 `https://supabase.com/changelog.md`를 그때그때 받아 읽는다. 저장소에 복사본을 두지 않는다.
- 문서 내용은 이 프로젝트에 설치된 `@supabase/*` 패키지와 Supabase CLI 버전에 맞는지 확인한 뒤 적용한다.
<!-- END:stack-context supabase -->

<!-- BEGIN:stack-context vercel -->
# Vercel 최신 문서

- 배포, 환경 변수, Cron Jobs 등 Vercel 작업을 시작할 때 설치된 `deploy-to-vercel` 스킬을 따르고, 공식 색인 `https://vercel.com/llms.txt`와 필요한 문서 페이지의 Markdown 판(`.md`)을 그때그때 받아 읽는다. 저장소에 복사본을 두지 않는다.
- 문서 내용은 이 프로젝트의 Next.js 버전과 Vercel CLI 버전에 맞는지 확인한 뒤 적용한다.
<!-- END:stack-context vercel -->

# Cloudflare Workers AI 최신 문서

- 질문에 답하는 AI(Cloudflare Workers AI)를 다룰 때 공식 색인 `https://developers.cloudflare.com/workers-ai/llms.txt`와 필요한 문서 페이지의 Markdown 판(`index.md`)을 그때그때 받아 읽는다. 저장소에 복사본을 두지 않는다.
- 이 앱은 Vercel에서 돌고 Workers AI를 REST API로만 부른다. Workers나 바인딩을 전제로 한 안내는 그대로 쓰지 않는다.

# AI 글 품질 평가

- 평가 폴더는 `.claude/hillclimb/`이다. 통과한 사례는 `regression/`에, 아직 통과하지 못한 사례는 평가마다 둔 폴더에 있다. 실행 방법과 점수 기록은 `.claude/hillclimb/regression/log.md`에 있다.
- 인사이트의 프롬프트, 검사, 모델 순서를 바꾸면 `regression/garlic-ai-insight`를 다시 돌린다.
