"use server";

import { refresh } from "next/cache";

import { ymLabel } from "@/lib/dashboard/format";
import { createClient } from "@/lib/supabase/server";
import { SUPPLY_NUMBERS, type SupplyValues, parseSupply } from "@/lib/supply/parse";

export type SaveSupplyState = {
  version: number;
  values: SupplyValues | null;
  errors: Partial<Record<keyof SupplyValues, string>>;
  error: string | null;
  saved: string | null;
};

const FIELDS = ["meeting", "published_on", "source_url", ...SUPPLY_NUMBERS.map((f) => f.name)] as const;

export async function saveSupply(prev: SaveSupplyState, formData: FormData): Promise<SaveSupplyState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "")])) as SupplyValues;
  const next = { version: prev.version + 1, values, errors: {}, error: null, saved: null };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return { ...next, error: "로그인이 끝났습니다. 다시 로그인한 뒤 저장해 주세요." };

  const { row, errors } = parseSupply(values);
  if (!row) return { ...next, errors, error: "입력한 값을 확인해 주세요." };

  // the same meeting saved again corrects that report instead of adding another
  const { error } = await supabase.from("china_supply_reports").upsert(row, { onConflict: "meeting" });
  if (error) return { ...next, error: "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." };

  refresh();
  return { ...next, values: null, saved: `${ymLabel(row.meeting)} 회의 수급표를 저장했습니다. 아침 화면에 바로 반영됩니다.` };
}
