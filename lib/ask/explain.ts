// What each section of the morning screen means: its words, its sums and when
// its figures come in. Shown by "설명 보기" and quoted when someone asks.

import { fmt } from "@/lib/dashboard/format";
import type { ChinaPoint, SectionId } from "@/lib/dashboard/model";

export type Explanation = { term: string; text: string; /** A sum worked out with today's figures. */ example?: string };
export type ExplainedSection = Exclude<SectionId, "top">;

/** "진샹 일반 혼급: (2.40 + 2.60) ÷ 2 × 2 × 200.00원 = 1,000원" */
export function krwExample(p: ChinaPoint | null): string | undefined {
  if (!p || p.rate == null || p.krw == null) return undefined;
  return `진샹 일반 혼급: (${fmt(p.low, 2)} + ${fmt(p.high, 2)}) ÷ 2 × 2 × ${fmt(p.rate, 2)}원 = ${fmt(p.krw)}원`;
}

export function explanations(jinxiang: ChinaPoint | null): Record<ExplainedSection, Explanation[]> {
  return {
    china: [
      {
        term: "등급",
        text: "마늘 알의 크기로 나눈 것입니다. 깐마늘용 원료, 일반 혼급, 좋은 혼급, 중대 혼급 순으로 알이 커지고 값도 대체로 높아집니다. 묵은 마늘 혼급은 지난해에 거둔 마늘입니다.",
      },
      { term: "원/kg 값", text: "최저와 최고의 가운데 값에 2를 곱하고, 그날 환율을 곱합니다. 1근이 500g이라 2를 곱해야 1kg 값이 됩니다.", example: krwExample(jinxiang) },
      { term: "비교하는 날에 자료가 없으면", text: "그 전 10일 안에서 가장 가까운 날과 비교합니다. 10일 안에도 없으면 ‘자료 없음’으로 둡니다." },
      { term: "올라오는 때", text: "중국 마늘 시세 사이트(大蒜网)가 산지마다 하루 한 번 올립니다. 늦게 올리는 산지는 전날 값에 날짜를 붙여 보여 드립니다." },
    ],
    domestic: [
      {
        term: "두 표의 값이 다른 까닭",
        text: "‘도매시장 거래가’는 실제로 거래된 금액을 거래량으로 나눈 평균이고, ‘도·소매 조사 가격’은 KAMIS가 시장에 나가 조사한 가격입니다. 모으는 방법이 달라 값도 다릅니다.",
      },
      { term: "거래가 적은 품목", text: "하루 거래가 1톤이 안 되면 한두 건에도 평균이 크게 움직입니다. 그래서 따로 접어 두었습니다." },
      { term: "조사 없음", text: "KAMIS가 최근 10일 안에 조사한 값이 없다는 뜻입니다." },
      { term: "올라오는 때", text: "도매시장 거래가는 장이 선 다음 날, 조사 가격은 하루 이틀 뒤에 나옵니다." },
    ],
    trend: [
      { term: "초록 선과 회색 점선", text: "초록 선은 고르신 기간의 값이고, 회색 점선은 1년 전 같은 때의 값입니다. 두 선의 간격이 1년 사이의 차이입니다." },
      { term: "선이 끊긴 곳", text: "그 기간의 자료를 갖고 있지 않다는 뜻입니다." },
      { term: "세 그래프의 단위", text: "모두 1kg에 몇 원인지로 바꿔 그렸습니다. 중국 산지 값은 날마다, 수입 가격은 달마다 한 점씩입니다." },
    ],
    imports: [
      { term: "1kg 값에 들어 있는 것", text: "마늘 값에 한국까지 오는 운임과 보험료를 더한 가격(CIF)입니다. 관세, 통관비, 보관비, 국내 운송비는 들어 있지 않습니다." },
      { term: "관세까지 더한 값", text: "중국산 냉동 마늘에만 관세 27%를 더해 보여 드립니다. 가락시장 거래가와의 차이가 그대로 남는 돈은 아닙니다." },
      { term: "나오는 때", text: "관세청이 매달 15일쯤 지난달 자료를 확정합니다." },
      { term: "품목 이름", text: "관세청이 나눈 이름입니다. 다진 마늘만 따로 세지 않아 다른 품목 안에 섞여 있습니다." },
    ],
    supply: [
      { term: "전망", text: "중국 정부(농업농촌부)가 회의 뒤에 발표한 그해 전망입니다. 실제로 다 세어 본 값이 아니라서 다음 발표 때 바뀔 수 있습니다." },
      { term: "만 무", text: "1무(亩)는 약 667㎡입니다. 15무가 1헥타르입니다." },
      { term: "연말 재고", text: "그해 말에 창고에 남을 것으로 보는 양입니다." },
      { term: "나오는 때", text: "몇 달에 한 번 발표합니다. 새 발표가 나오면 자동으로 바뀝니다." },
    ],
  };
}
