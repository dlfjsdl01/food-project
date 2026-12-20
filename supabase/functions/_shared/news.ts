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
] as const;
export type Feed = typeof feeds[number];
export const categories = ["수급", "가격", "정책", "날씨", "수확", "재고", "수입"] as const;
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

export function categoryFor(text: string) {
  if (/우박|폭염|한파|호우|강수|침수|피해|天气|降雨|mưa/iu.test(text)) return "날씨";
  if (/관세|할당|비축|정책|공매|입찰|TRQ|关税|招标/i.test(text)) return "정책";
  if (/저장|재고|库存|入库/.test(text)) return "재고";
  if (/수입|통관|수출|出口|进口|xuất khẩu/iu.test(text)) return "수입";
  if (/가격|시세|도매|소매|价格|行情|giá tỏi/iu.test(text)) return "가격";
  if (/수확|작황|파종|생산량|收获|产量|thu hoạch/iu.test(text)) return "수확";
  return "수급";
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

export function parseNewsPage(html: string, feed: Feed, today: string): CollectedNews[] {
  const items = new Map<string, CollectedNews>();
  let dated = 0;
  function add(raw: string, name: string, date: string, body = "") {
    const url = canonicalUrl(clean(raw), feed.url);
    const title = clean(name);
    if (!title || !url || !dateOk(date)) return;
    dated++;
    const text = title + " " + clean(body);
    if (date > today || !garlic.test(text) || /마늘빵|레시피|마늘쫑|蒜薹|蒜苔|大众版/.test(title)) return;
    if (feed.key === "vietnam" && !/thu hoạch|sản lượng|năng suất|giá|trồng|xuất khẩu|sâu bệnh|vụ tỏi|thiệt hại/iu.test(title)) return;
    if (feed.key === "vietnam" && /du lịch|lễ hội/iu.test(title)) return;
    items.set(url, {
      title: title.slice(0, 300),
      canonical_url: url,
      published_at: date,
      feed: feed.key,
      country: feed.country,
      source: feed.label,
      category: categoryFor(text),
      stage: stageFor(title),
      status: "published",
    });
  }
  if (feed.url.includes("rssList")) {
    if (!/<\/rss\s*>/i.test(html) && /<rss\b/i.test(html)) throw new Error("RSS 응답이 끝나지 않았습니다");
    for (const [item] of html.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)) {
      const field = (tag: string) => new RegExp("<" + tag + "\\b[^>]*>([\\s\\S]*?)</" + tag + ">", "i").exec(item)?.[1] ?? "";
      const date = Date.parse(clean(field("pubDate")));
      if (Number.isFinite(date)) {
        add(field("link"), field("title"), kstParts(new Date(date)).date, field("content:encoded") + " " + field("description"));
      }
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
