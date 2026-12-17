import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { classifyAtItem, mapAtItems } from "./at.ts";
import { AT_MARKETS } from "./catalog.ts";
import { parseCustomsXml } from "./customs.ts";
import { dataGoKrBody } from "./datagokr.ts";
import { parseEcosRows } from "./ecos.ts";
import { mapKamisItems } from "./kamis.ts";

describe("aT item groups", () => {
  it.each([
    ["깐마늘 대서", "635000", { item: "깐마늘", origin: "국산" }],
    ["깐마늘(수입)", "800CN", { item: "깐마늘", origin: "수입" }],
    ["깐마늘(수입)", "353000", { item: "깐마늘", origin: "수입" }],
    ["냉동마늘(수입)", "800CN", { item: "냉동 마늘", origin: "수입" }],
    ["저장형 한지", "471000", { item: "통마늘 (한지형)", origin: "국산" }],
    ["햇마늘 남도", "462000", { item: "통마늘 (난지형)", origin: "국산" }],
    ["저장형 대서", "635000", { item: "통마늘 (난지형)", origin: "국산" }],
    ["홍산", "441000", { item: "통마늘 (기타 품종)", origin: "국산" }],
    ["마늘(수입)", "800CN", { item: "통마늘 (기타 품종)", origin: "수입" }],
    ["간(갈은)마늘", "800CN", { item: "간 마늘", origin: "수입" }],
    ["풋마늘", "463000", { item: "풋마늘", origin: "국산" }],
  ])("groups %s (%s)", (name, origin, expected) => {
    expect(classifyAtItem(name, origin)).toEqual(expected);
  });

  it.each([["마늘쫑"], ["마늘쫑(수입)"]])("leaves %s out", (name) => {
    expect(classifyAtItem(name, "800CN")).toBeNull();
  });

  it("keeps every delivered field and numbers the rows of a market-day", () => {
    const rows = mapAtItems(
      [
        {
          trd_clcln_ymd: "2026-12-17", whsl_mrkt_cd: "110001", whsl_mrkt_nm: "서울가락",
          gds_sclsf_cd: "42", gds_sclsf_nm: "깐마늘 대서", grd_nm: "특", plor_cd: "635000",
          plor_nm: "경상남도 창녕군", unit_qty: "20.000", unit_nm: "kg", pkg_nm: "파렛트",
          unit_tot_qty: "1200.000", totprc: "10480000.000", avgprc: "174000.000",
          lwprc: "172000.000", hgprc: "176000.000", trd_se: "경매", corp_cd: "11000101",
        },
        { gds_sclsf_nm: "마늘쫑(수입)", plor_cd: "800CN", unit_nm: "kg" },
      ],
      "2026-12-17",
      "110001",
    );
    expect(rows).toEqual([
      {
        trade_date: "2026-12-17", market_code: "110001", row_no: 1, market_name: "서울가락",
        item_code: "42", item_name: "깐마늘 대서", grade_name: "특", origin_code: "635000",
        origin_name: "경상남도 창녕군", unit_qty: 20, unit_name: "kg", package_name: "파렛트",
        total_qty: 1200, total_price: 10480000, avg_price: 174000, low_price: 172000,
        high_price: 176000, trade_kind: "경매", corp_code: "11000101",
        item_group: "깐마늘", origin_group: "국산",
      },
    ]);
  });
});

describe("KAMIS rows", () => {
  it("keeps the published price, unit and the source's own conversion", () => {
    const rows = mapKamisItems(
      [
        {
          exmn_ymd: "20261210", item_cd: "258", item_nm: "깐마늘(국산)", vrty_nm: "깐마늘(대서)",
          grd_nm: "상품", mrkt_cd: "0110211", mrkt_nm: "가락도매", sgg_nm: "서울", unit: "kg", unit_sz: "20",
          exmn_dd_prc: "180000", exmn_dd_cnvs_prc: "9000",
        },
      ],
      "wholesale",
    );
    expect(rows).toEqual([
      {
        survey_date: "2026-12-10", kind: "wholesale", item_code: "258", item_name: "깐마늘(국산)",
        variety_name: "깐마늘(대서)", grade_name: "상품", market_code: "0110211", market_name: "가락도매", region_name: "서울",
        unit: "kg", unit_size: 20, price: 180000, converted_price: 9000,
      },
    ]);
  });

  it("tells apart retail chains that share a name across cities by their market code", () => {
    const shop = (mrkt_cd: string, sgg_nm: string) => ({
      exmn_ymd: "20261207", item_cd: "258", item_nm: "깐마늘(국산)", vrty_nm: "깐마늘(국산)", grd_nm: "상품",
      mrkt_cd, mrkt_nm: "C-유통", sgg_nm, unit: "kg", unit_sz: "1", exmn_dd_prc: "12900",
    });
    const rows = mapKamisItems([shop("0110403", "서울"), shop("0250401", "대전")], "retail");
    const key = (r: (typeof rows)[number]) => [r.survey_date, r.kind, r.item_code, r.variety_name, r.grade_name, r.market_code].join("|");
    expect(new Set(rows.map(key)).size).toBe(2);
  });
});

describe("관세청 responses", () => {
  const byCountry = `<?xml version="1.0"?><response><header><resultCode>00</resultCode><resultMsg>정상서비스.</resultMsg></header><body><items>
    <item><balPayments>-1</balPayments><hsCd>-</hsCd><impDlr>3571211</impDlr><impWgt>4056990</impWgt><statCd>-</statCd><statCdCntnKor1>-</statCdCntnKor1><year>총계</year></item>
    <item><hsCd>0710802000</hsCd><impDlr>3571211</impDlr><impWgt>4056990</impWgt><statCd>CN</statCd><statCdCntnKor1>중국</statCdCntnKor1><year>2026.11</year></item>
  </items></body></response>`;
  const total = `<response><header><resultCode>00</resultCode></header><body><items>
    <item><hsCode>0703201000</hsCode><impDlr>69375</impDlr><impWgt>42800</impWgt><year>2026.11</year></item>
    <item><hsCode>-</hsCode><impDlr>69375</impDlr><impWgt>42800</impWgt><year>총계</year></item>
  </items></body></response>`;

  it("reads monthly rows per country and skips the 총계 row", () => {
    expect(parseCustomsXml(byCountry)).toEqual([
      { ym: "2026-11", hsCode: "0710802000", countryCode: "CN", countryName: "중국", weightKg: 4056990, valueUsd: 3571211 },
    ]);
  });

  it("reads the all-country totals the same way", () => {
    expect(parseCustomsXml(total)).toEqual([
      { ym: "2026-11", hsCode: "0703201000", countryCode: null, countryName: null, weightKg: 42800, valueUsd: 69375 },
    ]);
  });

  it("fails loudly on an error header instead of returning no rows", () => {
    const err = `<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>22</returnReasonCode><returnAuthMsg>LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>`;
    expect(() => parseCustomsXml(err)).toThrow(/22/);
  });
});

describe("data.go.kr JSON bodies", () => {
  it("returns the items whether the source wraps them in an object, a list or a single row", () => {
    const one = { response: { header: { resultCode: "0" }, body: { totalCount: 1, items: { item: { a: 1 } } } } };
    const many = { response: { header: { resultCode: "00" }, body: { totalCount: 2, items: { item: [{ a: 1 }, { a: 2 }] } } } };
    const none = { response: { header: { resultCode: "0" }, body: { totalCount: 0, items: "" } } };
    expect(dataGoKrBody(one)).toEqual({ total: 1, items: [{ a: 1 }] });
    expect(dataGoKrBody(many)).toEqual({ total: 2, items: [{ a: 1 }, { a: 2 }] });
    expect(dataGoKrBody(none)).toEqual({ total: 0, items: [] });
  });

  it("fails on a non-success result code", () => {
    expect(() => dataGoKrBody({ response: { header: { resultCode: "30", resultMsg: "SERVICE KEY IS NOT REGISTERED" } } })).toThrow(/30/);
  });
});

describe("ECOS exchange rates", () => {
  it("reads daily KRW rates and treats 'no data' as an empty result", () => {
    const rows = { StatisticSearch: { list_total_count: 2, row: [{ TIME: "20261216", DATA_VALUE: "199.48" }, { TIME: "20261217", DATA_VALUE: "200.82" }] } };
    expect(parseEcosRows(rows)).toEqual([
      { date: "2026-12-16", krw: 199.48 },
      { date: "2026-12-17", krw: 200.82 },
    ]);
    expect(parseEcosRows({ RESULT: { CODE: "INFO-200", MESSAGE: "해당하는 데이터가 없습니다." } })).toEqual([]);
    expect(() => parseEcosRows({ RESULT: { CODE: "ERROR-100", MESSAGE: "인증키가 유효하지 않습니다." } })).toThrow(/ERROR-100/);
  });
});

describe("aT market list", () => {
  it("matches the market count the at_days view waits for before calling a day complete", () => {
    const sql = readFileSync("supabase/migrations/20261217171908_garlic_dashboard_schema.sql", "utf8");
    const view = sql.slice(sql.indexOf("create view public.at_days"), sql.indexOf("group by trade_date;"));
    expect(view).toContain(`count(*) >= ${AT_MARKETS.length}`);
  });
});
