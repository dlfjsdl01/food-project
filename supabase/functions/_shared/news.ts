// Only fixed public feeds are fetched. A manually added URL is never fetched.
import { kstParts } from "./kst.ts";

export const feeds = [
  { key: "press", label: "농식품부 보도자료", country: "한국", url: "https://www.mafra.go.kr/bbs/home/792/rssList.do?row=200" },
  { key: "notice", label: "농식품부 공고", country: "한국", url: "https://www.mafra.go.kr/bbs/home/791/rssList.do?row=50" },
  { key: "clarify", label: "농식품부 설명자료", country: "한국", url: "https://www.mafra.go.kr/bbs/home/793/rssList.do?row=50" },
  { key: "bid", label: "aT 국영무역 공고", country: "한국", url: "https://www.at.or.kr/article/apko363300/list.action" },
  { key: "china", label: "중국 농업농촌부", country: "중국", url: "https://scs.moa.gov.cn/jcyj/" },
  {
    key: "vietnam",
    label: "베트남 리선 지방정부",
    country: "베트남",
    url: "https://lyson.quangngai.gov.vn/danh-muc-cot-phai/tin-tuc/kinh-te",
  },
  {
    key: "rda-press",
    label: "농촌진흥청 보도자료",
    country: "한국",
    url: "https://www.rda.go.kr/board/board.do?boardId=farmprmninfo&currPage=1&mode=list&prgId=day_farmprmninfoEntry&searchKey=subject&searchVal=%EB%A7%88%EB%8A%98",
    prgId: "day_farmprmninfoEntry",
  },
  {
    key: "rda-local",
    label: "농촌진흥청 농촌지방소식",
    country: "한국",
    url: "https://www.rda.go.kr/board/board.do?boardId=farmlcltinfo&currPage=1&mode=list&prgId=day_farmlcltinfoEntry&searchKey=subject&searchVal=%EB%A7%88%EB%8A%98",
    prgId: "day_farmlcltinfoEntry",
  },
  {
    key: "amnews",
    label: "농축유통신문",
    country: "한국",
    url: "https://www.amnews.co.kr/rss/allArticle.xml",
  },
] as const;
export type Feed = typeof feeds[number];
export const categories = [
  "수급", "가격", "정책", "날씨", "수확", "재고", "수입",
  "재배", "품종", "병해충", "기술", "가공", "소비", "건강 연구", "축제", "지역산업",
] as const;
const briefingCategories = new Set(["수급", "가격", "정책", "날씨", "수확", "재고", "수입"]);
export function isBriefingCategory(category: string) {
  return briefingCategories.has(category);
}
export const stages = ["발표", "계획", "입찰", "낙찰", "통관 실적", "전망", "조사", "정정", "취소", "보도"] as const;
export const countries = ["한국", "중국", "베트남", "미국", "인도", "스페인", "이집트", "국제", "기타"] as const;
export type CollectedNews = {
  title: string;
  canonical_url: string;
  source: string;
  country: string;
  category: string;
  published_at: string;
  stage: string;
  feed: string;
  status: "published";
};

export function canonicalUrl(raw: string, base?: string) {
  try {
    if (raw.length > 2048 || /[\x00-\x1f\\]/.test(raw)) return "";
    const url = new URL(raw, base);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !url.hostname.includes(".")) return "";
    if (base && url.hostname !== new URL(base).hostname) return "";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    return url.toString();
  } catch {
    return "";
  }
}

// The headline describes the event. A long RSS description often also mentions
// unrelated organisations, commodities and technical terms.
function topic(text: string) {
  if (/축제|페스티벌|festival|lễ hội|大蒜节/iu.test(text)) return "축제";
  if (/관세|할당|비축|정책|공매|입찰|TRQ|关税|招标/i.test(text)) return "정책";
  if (/수입|통관|수출|出口|进口|xuất khẩu/iu.test(text)) return "수입";
  if (/가격|시세|도매|소매|价格|行情|giá tỏi/iu.test(text)) return "가격";
  if (/수급|공급량|供需/.test(text)) return "수급";
  if (/우박|폭염|한파|호우|강수|침수|잦은 비|일조\s*부족|가뭄|엘니뇨|天气|降雨|mưa/iu.test(text)) return "날씨";
  if (/병해충|병충해|잎마름병|잎끝마름|노균병|녹병|흑색썩음균핵병|뿌리응애|병해|육묘상.*소독|病虫害|sâu bệnh/iu.test(text)) return "병해충";
  if (/품종|종자|品种|giống/iu.test(text)) return "품종";
  if (/지역산업|농촌융복합|지역\s*특화|판로|판매\s*확대|브랜드|지리적표시/iu.test(text)) return "지역산업";
  if (/건강|기능성|항산화|임상|健康|保健|sức khỏe/iu.test(text)) return "건강 연구";
  if (/가공|흑마늘|加工|chế biến/iu.test(text)) return "가공";
  if (/기계|스마트|자동화|선별기|기술\s*(?:보급|마련|개발)|시설하우스|机械|技术|công nghệ/iu.test(text)) return "기술";
  if (/피해|thiệt hại/iu.test(text)) return "날씨";
  if (/저장|재고|库存|入库/.test(text)) return "재고";
  if (/수확|작황|생산량|收获|产量|thu hoạch|sản lượng|năng suất/iu.test(text)) return "수확";
  if (/재배|파종|정식|육묘|생육|월동|겨울나기|种植|播种|trồng/iu.test(text)) return "재배";
  if (/소비|수요|消费|需求|tiêu dùng/iu.test(text)) return "소비";
}

export function categoryFor(title: string, description = "") {
  return topic(title) ?? topic(description) ?? "수급";
}

export function stageFor(title: string) {
  if (/취소|철회|撤销/.test(title)) return "취소";
  if (/수정|정정|변경공고|更正/.test(title)) return "정정";
  if (/낙찰|개찰|입찰\s*결과|中标/.test(title)) return "낙찰";
  if (/입찰|공매|招标/.test(title)) return "입찰";
  if (/통관\s*실적/.test(title)) return "통관 실적";
  if (/전망|예측|预测|供需平衡表|dự báo/iu.test(title)) return "전망";
  if (/계획|예정|추진|计划/.test(title)) return "계획";
  if (/조사|점검|调查/.test(title)) return "조사";
  return "발표";
}

const clean = (raw: string) =>
  raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&nbsp;|&#160;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").normalize("NFC").trim();
const garlic = /마늘|大蒜|蒜价|(?:^|[^\p{L}])tỏi(?:$|[^\p{L}])/iu;
function relevant(title: string, description: string) {
  if (/광고|특가|세일|할인\s*판매|무료배송|맛집|(?:^|\s)협찬|大众版/iu.test(title)) return false;
  if (garlic.test(title)) {
    if (/레시피|마늘빵|마늘\s*양념|마늘\s*소스/.test(title) && !topic(title)) return false;
    return true;
  }
  if (!garlic.test(description)) return false;
  // Ignore incidental ingredients in recipes, but keep crop reports about multiple crops.
  return !/레시피|양념 나열|재료\s*[:：]|다진\s*마늘|마늘\s*(?:소스|양념|\d+\s*(?:쪽|큰술|작은술|g\b))|맛집/iu.test(description);
}
export function dateOk(day: string) {
  const time = Date.parse(day + "T00:00:00Z");
  return /^20\d\d-\d\d-\d\d$/.test(day) && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}
function localDate(raw: string) {
  // The aT board prints a Java Date (KST) in its last table cell.
  const kst = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+\d\d:\d\d:\d\d KST (20\d\d)/.exec(raw);
  if (kst) {
    const month = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ").indexOf(kst[1]) + 1;
    return [kst[3], String(month).padStart(2, "0"), kst[2].padStart(2, "0")].join("-");
  }
  const a = raw.match(/(20\d\d)[.\-/年]\s*(\d{1,2})[.\-/月]\s*(\d{1,2})/);
  const b = raw.match(/(\d\d)\/(\d\d)\/(20\d\d)/);
  return a ? [a[1], a[2].padStart(2, "0"), a[3].padStart(2, "0")].join("-") : b ? [b[3], b[2], b[1]].join("-") : "";
}

function rssDate(raw: string) {
  const value = clean(raw);
  const kst = /^(20\d\d)-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(value);
  if (kst) return `${kst[1]}-${kst[2]}-${kst[3]}`;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? kstParts(new Date(parsed)).date : "";
}

function amnewsUrl(raw: string, base: string) {
  try {
    const url = new URL(raw, base);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port ||
      url.hostname !== "www.amnews.co.kr" || url.pathname !== "/news/articleView.html") return "";
    const ids = url.searchParams.getAll("idxno");
    return ids.length === 1 && /^\d{1,18}$/.test(ids[0])
      ? "https://www.amnews.co.kr/news/articleView.html?idxno=" + ids[0] : "";
  } catch {
    return "";
  }
}

export function parseNewsPage(html: string, feed: Feed, today: string): CollectedNews[] {
  const items = new Map<string, CollectedNews>();
  let dated = 0;
  function add(raw: string, name: string, date: string, body = "") {
    const url = feed.key === "amnews" ? amnewsUrl(clean(raw), feed.url) : canonicalUrl(clean(raw), feed.url);
    const title = clean(name);
    if (!title || !url || !dateOk(date)) return;
    dated++;
    const description = clean(body);
    if (date > today || !relevant(title, description)) return;
    if (feed.key === "vietnam" && !topic(title) && !/vụ tỏi/iu.test(title)) return;
    items.set(url, {
      title: title.slice(0, 300),
      canonical_url: url,
      published_at: date,
      feed: feed.key,
      country: feed.country,
      source: feed.label,
      category: categoryFor(title, description),
      stage: feed.key === "amnews" ? "보도" : stageFor(title),
      status: "published",
    });
  }
  if ("prgId" in feed) {
    const blocks = html.match(/<li\b[^>]*class=["'][^"']*structured-item[^"']*["'][^>]*>[\s\S]*?<\/li>/gi) ?? [];
    for (const block of blocks) {
      const href = /<a\b[^>]*href=["']([^"']+)["']/i.exec(block)?.[1] ?? "";
      const dataNo = /[?&]dataNo=(\d{1,18})(?:&|$)/i.exec(clean(href))?.[1] ?? "";
      const title = /class=["'][^"']*c-tit[^"']*["'][^>]*>[\s\S]*?<span\b[^>]*>([\s\S]*?)<\/span>/i.exec(block)?.[1] ?? "";
      const date = /class=["'][^"']*c-date[^"']*["'][^>]*>([\s\S]*?)<\/p>/i.exec(block)?.[1] ?? "";
      const day = localDate(clean(date));
      if (!dataNo || !title || !dateOk(day)) continue;
      const fixed = `https://www.rda.go.kr/board/board.do?dataNo=${dataNo}&mode=view&prgId=${feed.prgId}`;
      add(fixed, title, day);
    }
  } else if (feed.key === "amnews" || feed.url.includes("rssList")) {
    if (!/<\/rss\s*>/i.test(html) && /<rss\b/i.test(html)) throw new Error("RSS 응답이 끝나지 않았습니다");
    for (const [item] of html.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)) {
      const field = (tag: string) => new RegExp("<" + tag + "\\b[^>]*>([\\s\\S]*?)</" + tag + ">", "i").exec(item)?.[1] ?? "";
      const body = feed.key === "amnews" ? field("description") : field("content:encoded") + " " + field("description");
      add(field("link"), field("title"), rssDate(field("pubDate")), body);
    }
  } else {
    const blocks = feed.key === "bid"
      ? html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)
      : feed.key === "china"
      ? html.match(/<li\b[^>]*>[\s\S]*?<\/li>/gi)
      : html.split(/(?=<a\b[^>]*href=["'][^"']+\.html["'])/i);
    for (const block of blocks ?? []) {
      const link = /<a\b([^>]*?)href=["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/i.exec(block);
      if (!link) continue;
      if (feed.key === "vietnam" && !link[2].includes("/kinh-te/")) continue;
      const label = /(?:^|\s)title=["']([^"']+)["']/i.exec(link[1] + " " + link[3])?.[1] || link[4];
      add(link[2], label, localDate(clean(block.replace(link[0], " "))) || localDate(clean(block)));
    }
  }
  if (!dated) throw new Error("목록 날짜 또는 링크 형식 확인 필요");
  return [...items.values()];
}
