import { CollectorAutoRefresh } from "../components/admin/collector-auto-refresh";
import { LoginForm } from "../components/auth/login-form";
import { createRoot } from "react-dom/client";
import { SupplyForm } from "../components/supply/supply-form";
import { NewsList,Editor,DateField } from "../components/news/news-list";
import { CollectorJobs } from "../components/admin/collector-jobs";
const story={id:"101",country:"베트남",category:"가격",status:"published",stage:"보도",source:"LySon".repeat(32),title:"long".repeat(48),published_at:"2026-12-20",translated_title:"가격 변동",summary_lines:["마늘 출하량","저장 물량","가격 전망"],summary_status:"ready",translated_excerpt:"번역".repeat(70),canonical_url:"https://example.test/news"};
const job={source:"at",updated_at:"2026-12-20",run_after:"2026-12-20",status:"failed",target:"long".repeat(30),attempts:6,reason:"timeout".repeat(22)};
createRoot(document.getElementById('root')).render(<main className="mx-auto grid min-w-0 grid-cols-1 gap-4 px-4 py-5 text-base [overflow-wrap:anywhere]">
 <section aria-label="로그인"><LoginForm/></section>
 <SupplyForm thisMonth="2026-12" reports={[{meeting:"2026-12",published_on:"2026-12-19",production:17.34567}]}/>
 <DateField name="from" label="시작일" max="2026-12-20" value="2026-12-19"/>
 <DateField name="to" label="종료일" max="2026-12-20" value="2026-12-20"/>
 <Editor/>
 <NewsList groups={[{lead:story,name:story.title,links:[story]}]} notes={new Map()} favorites={new Set()}/>
 <CollectorAutoRefresh/>
 <CollectorJobs jobs={[job]} labels={{at:"aT 정산"}} formatRunAfter={()=>"2026. 12. 20. 오전 11:30"}/>
 </main>)
