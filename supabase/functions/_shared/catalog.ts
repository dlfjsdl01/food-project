// Shared catalog of what the garlic dashboard collects and shows.
// Imported by the collector (Deno) and the Next.js app, so it has no imports.

/** First day of the kept history (spec: 과거 자료 시작일). */
export const RECORD_START = "2024-01-01";

/** 1 斤 = 0.5 kg, so a 元/斤 price times 2 is 元/kg. */
export const JIN_PER_KG = 2;

export type GradeKey = "mill" | "ybhj" | "hhj" | "zdhj" | "ls";

// In the order 大蒜网 lists them, which is also smallest to largest bulb (and lowest to highest price), old crop last.
export const GRADES: { key: GradeKey; ko: string; cn: string }[] = [
  { key: "mill", ko: "깐마늘용 원료", cn: "米料" },
  { key: "ybhj", ko: "일반 혼급", cn: "一般混级" },
  { key: "hhj", ko: "좋은 혼급", cn: "好混级" },
  { key: "zdhj", ko: "중대 혼급", cn: "中大混级" },
  { key: "ls", ko: "묵은 마늘 혼급", cn: "老蒜混级" },
];

/** Grade names as 大蒜网 writes them, mapped to the five shown grades. */
export const GRADE_ALIASES: Record<string, GradeKey> = {
  蒜米料: "mill",
  米料: "mill",
  一般混级: "ybhj",
  好混级: "hhj",
  中大混级: "zdhj",
  老蒜混级: "ls",
};

export type RegionKey =
  | "jinxiang"
  | "jinxiang_yushan"
  | "jinxiang_maji"
  | "cangshan"
  | "laiwu"
  | "qixian"
  | "zhongmou"
  | "huaiyang"
  | "fengxian";

export type Region = {
  key: RegionKey;
  ko: string;
  /** The name in the article title, `YYYY年M月D日{cn}大蒜最新价格`. */
  cn: string;
  /** Another region's article that also carries this region's market as a section. */
  alsoIn?: { region: RegionKey; sectionPrefix: string };
};

export const REGIONS: Region[] = [
  { key: "jinxiang", ko: "진샹 종합", cn: "金乡" },
  {
    key: "jinxiang_yushan",
    ko: "진샹 위산 시장",
    cn: "金乡鱼山",
    alsoIn: { region: "jinxiang", sectionPrefix: "金乡鱼山" },
  },
  {
    key: "jinxiang_maji",
    ko: "진샹 마지 시장",
    cn: "金乡马集",
    alsoIn: { region: "jinxiang", sectionPrefix: "金乡马集" },
  },
  { key: "cangshan", ko: "창산", cn: "苍山" },
  { key: "laiwu", ko: "라이우", cn: "莱芜" },
  { key: "qixian", ko: "치현", cn: "杞县" },
  { key: "zhongmou", ko: "중머우", cn: "中牟" },
  { key: "huaiyang", ko: "화이양", cn: "淮阳" },
  { key: "fengxian", ko: "펑현", cn: "丰县" },
];

/** The ten-digit Korean HS codes named 마늘 (관세청 조회코드표 v1.3). */
export const HS_CODES: { code: string; name: string }[] = [
  { code: "0703201000", name: "깐마늘 (신선·냉장)" },
  { code: "0703209000", name: "통마늘 등 (신선·냉장)" },
  { code: "0710802000", name: "냉동 마늘" },
  { code: "0711901000", name: "일시 보존 처리 마늘" },
  { code: "0712901000", name: "건조 마늘 (분말 포함)" },
  { code: "2001909060", name: "초산 조제 마늘" },
];

export const HS_PEELED = "0703201000";
export const HS_FROZEN = "0710802000";

/** Duty on frozen garlic from China: the basic, WTO and 한·중 FTA rates are all 27% (관세청 세율표 2025). */
export const FROZEN_DUTY_CN = 0.27;
/** 서울가락, the one wholesale market where imported frozen garlic trades by the tonne. */
export const AT_FROZEN_MARKET = "110001";

/** aT wholesale markets (katCode/wholesaleMarkets); 210005 is a fish market without garlic. */
export const AT_MARKETS: { code: string; name: string }[] = [
  { code: "110001", name: "서울가락" },
  { code: "110008", name: "서울강서" },
  { code: "210001", name: "부산엄궁" },
  { code: "210009", name: "부산반여" },
  { code: "220001", name: "대구북부" },
  { code: "230001", name: "인천남촌" },
  { code: "230003", name: "인천삼산" },
  { code: "240001", name: "광주각화" },
  { code: "240004", name: "광주서부" },
  { code: "250001", name: "대전오정" },
  { code: "250003", name: "대전노은" },
  { code: "310101", name: "수원" },
  { code: "310401", name: "안양" },
  { code: "310901", name: "안산" },
  { code: "311201", name: "구리" },
  { code: "320101", name: "춘천" },
  { code: "320201", name: "원주" },
  { code: "320301", name: "강릉" },
  { code: "330101", name: "청주" },
  { code: "330201", name: "충주" },
  { code: "340101", name: "천안" },
  { code: "350101", name: "전주" },
  { code: "350301", name: "익산" },
  { code: "350402", name: "정읍" },
  { code: "360301", name: "순천" },
  { code: "370101", name: "포항" },
  { code: "370401", name: "안동" },
  { code: "371501", name: "구미" },
  { code: "380101", name: "창원팔용" },
  { code: "380201", name: "울산" },
  { code: "380303", name: "창원내서" },
  { code: "380401", name: "진주" },
];

/** aT item groups always listed in the 도매시장 정산 table, in this order. */
export const AT_CORE_ROWS: { item: string; origin: "국산" | "수입" }[] = [
  { item: "깐마늘", origin: "국산" },
  { item: "깐마늘", origin: "수입" },
  { item: "냉동 마늘", origin: "수입" },
  { item: "통마늘 (난지형)", origin: "국산" },
  { item: "통마늘 (한지형)", origin: "국산" },
];

/** KAMIS items collected through data.go.kr: 258 깐마늘(국산) and 244 피마늘. */
export const KAMIS_SERIES: { kind: "wholesale" | "retail"; item: string }[] = [
  { kind: "wholesale", item: "258" },
  { kind: "retail", item: "258" },
  { kind: "wholesale", item: "244" },
];
