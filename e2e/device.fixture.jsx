import { CollectorAutoRefresh } from "../components/admin/collector-auto-refresh";
import { LoginForm } from "../components/auth/login-form";
import { createRoot } from "react-dom/client";
import { SupplyForm } from "../components/supply/supply-form";
import { NewsList,Editor,DateField } from "../components/news/news-list";
import { CollectorJobs } from "../components/admin/collector-jobs";
import { fromReport } from "../lib/supply-news/reports";
const story={id:"101",feed:"vietnam",country:"베트남",category:"가격",status:"published",stage:"보도",source:"LySon".repeat(32),title:"long".repeat(48),published_at:"2026-12-20",translated_title:"가격 변동",summary_lines:["마늘 출하량","저장 물량","가격 전망"],numeric_facts:["생마늘 3,000톤"],market_impact:"국내 가격을 단정하지 않는 서비스 해석",summary_status:"ready",translated_excerpt:"번역".repeat(70),canonical_url:"https://example.test/news"};
const ministry = {id:"102",country:"중국",category:"재고",stage:"전망",status:"published",feed:null,summary_status:"waiting",
  title:"중국 마늘 생산·수출·재고 전망과 주요 산지 현황",source:"중국 농업농촌부",published_at:"2026-09-22",
  canonical_url:"https://scs.moa.gov.cn/jcyj/202610/t20261009_6488437.htm"};
const report = fromReport(ministry, [{source_url:ministry.canonical_url,published_on:ministry.published_at,meeting:"2026-09",forecast_year:2026,
  production:1645,exports:338,opening_stock:297,closing_stock:337}]);
const job={source:"at",updated_at:"2026-12-20",run_after:"2026-12-20",status:"failed",target:"long".repeat(30),attempts:6,reason:"timeout".repeat(22)};
createRoot(document.getElementById('root')).render(<main className="mx-auto grid min-w-0 grid-cols-1 gap-4 px-4 py-5 text-base [overflow-wrap:anywhere]">
 <section aria-label="로그인"><LoginForm/></section>
 <SupplyForm thisMonth="2026-12" reports={[{meeting:"2026-12",published_on:"2026-12-19",production:17.34567}]}/>
 <DateField name="from" label="시작일" max="2026-12-20" value="2026-12-19"/>
 <DateField name="to" label="종료일" max="2026-12-20" value="2026-12-20"/>
 <Editor/>
 <NewsList groups={[{lead:story,name:story.title,links:[story]}]} notes={new Map()} favorites={new Set()}/>
 <NewsList groups={[{lead:report,name:report.title,links:[report]}]} notes={new Map()} favorites={new Set()}/>
 <CollectorAutoRefresh/>
 <CollectorJobs jobs={[job]} labels={{at:"aT 정산"}} formatRunAfter={()=>"2026. 12. 20. 오전 11:30"}/>
 </main>)
