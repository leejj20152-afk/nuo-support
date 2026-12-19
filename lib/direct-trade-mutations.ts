import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import {
  isDirectTradeCategory,
  isDirectTradeCondition,
  isDirectTradeTradeMethod,
  LEGACY_DB_CATEGORY_FALLBACK_MAP,
  MAX_DIRECT_TRADE_IMAGES,
  legacyDirectTradeMethodFromTradeMethods,
  normalizeDirectTradeTradeMethods,
  type DirectTradeCategory,
  type DirectTradeTradeMethod,
} from "@/lib/direct-trade";
import {
  isDirectTradeTableMissing,
  isMissingTradeMethodsColumn,
  removeDirectTradeStorageFiles,
} from "@/lib/direct-trade-data";
import { displayLabel } from "@/lib/format";
import { isServiceApproved } from "@/lib/member-access";
import { isKnownRegion, isSido } from "@/lib/regions";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f-]{36}$/i;

export type SaveDirectTradePayload = {
  id?: string;
  title: string;
  category: string;
  itemCondition: string;
  isFree: boolean;
  price: number;
  sido: string;
  sigungu: string;
  tradeMethod?: string;
  tradeMethods?: string[];
  description: string;
  imageUrls: string[];
};

export type SaveDirectTradeResult =
  | { ok: true; id: string }
  | { ok: false; status: number; message: string };

function isCategoryConstraintError(message?: string, code?: string) {
  return (
    code === "23514" &&
    typeof message === "string" &&
    message.includes("direct_trade_posts_category_valid")
  );
}

function validateImageUrls(
  rawUrls: unknown,
): { ok: true; urls: string[] } | { ok: false; message: string } {
  if (!Array.isArray(rawUrls)) {
    return { ok: true, urls: [] };
  }
  const cleaned = rawUrls
    .filter((u): u is string => typeof u === "string")
    .map((u) => u.trim())
    .filter(Boolean);

  if (cleaned.length > MAX_DIRECT_TRADE_IMAGES) {
    return {
      ok: false,
      message: `사진은 최대 ${MAX_DIRECT_TRADE_IMAGES}장까지 등록할 수 있습니다.`,
    };
  }
  for (const url of cleaned) {
    if (url.length > 1000 || !/^https?:\/\//i.test(url)) {
      return { ok: false, message: "올바르지 않은 이미지 주소가 포함되어 있습니다." };
    }
  }
  return { ok: true, urls: cleaned };
}

export async function saveDirectTradePostRecord(
  input: SaveDirectTradePayload,
): Promise<SaveDirectTradeResult> {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return {
      ok: false,
      status: 401,
      message: "로그인한 승인 회원만 이용할 수 있습니다.",
    };
  }

  const isAdmin = session.profile.is_admin;
  const approved = isServiceApproved(session.profile);
  if (!approved) {
    return {
      ok: false,
      status: 403,
      message: "관리자 승인이 완료된 회원만 직거래 게시글을 등록·수정할 수 있습니다.",
    };
  }

  const title = (input.title ?? "").replace(/\s+/g, " ").trim();
  if (title.length < 2 || title.length > 100) {
    return {
      ok: false,
      status: 400,
      message: "제목은 2자 이상 100자 이하로 입력해 주세요.",
    };
  }

  const rawCategory = typeof input.category === "string" ? input.category.trim() : "";
  if (!isDirectTradeCategory(rawCategory)) {
    return {
      ok: false,
      status: 400,
      message: "카테고리를 선택해 주세요.",
    };
  }
  const category: DirectTradeCategory = rawCategory;

  if (!isDirectTradeCondition(input.itemCondition)) {
    return {
      ok: false,
      status: 400,
      message: "물품 상태(상/중/하)를 선택해 주세요.",
    };
  }

  const isFree = Boolean(input.isFree);
  const numericPrice = isFree ? 0 : Math.trunc(Number(input.price));
  if (!isFree) {
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return {
        ok: false,
        status: 400,
        message: "가격을 1원 이상 입력하거나 '무료 나눔'을 선택해 주세요.",
      };
    }
    if (numericPrice > 100_000_000) {
      return {
        ok: false,
        status: 400,
        message: "가격은 1억원 이하로 입력해 주세요.",
      };
    }
  }

  const sido = (input.sido ?? "").trim();
  const sigungu = (input.sigungu ?? "").trim() || "전체";
  if (!isSido(sido)) {
    return {
      ok: false,
      status: 400,
      message: "거래 지역(시/도)을 선택해 주세요.",
    };
  }
  if (sigungu !== "전체" && !isKnownRegion(sido, sigungu)) {
    return {
      ok: false,
      status: 400,
      message: "거래 지역(시/군/구) 선택이 올바르지 않습니다.",
    };
  }

  const requestedMethods = Array.isArray(input.tradeMethods)
    ? input.tradeMethods.filter((item): item is DirectTradeTradeMethod =>
        isDirectTradeTradeMethod(item),
      )
    : [];
  const tradeMethods = normalizeDirectTradeTradeMethods(
    requestedMethods.length > 0 ? requestedMethods : null,
    input.tradeMethod,
  );
  if (requestedMethods.length === 0 && !input.tradeMethod) {
    return {
      ok: false,
      status: 400,
      message: "거래 방식을 1개 이상 선택해 주세요.",
    };
  }
  if (Array.isArray(input.tradeMethods) && requestedMethods.length === 0) {
    return {
      ok: false,
      status: 400,
      message: "거래 방식을 1개 이상 선택해 주세요.",
    };
  }
  const tradeMethod = legacyDirectTradeMethodFromTradeMethods(tradeMethods);

  const description = (input.description ?? "").trim();
  if (description.length < 2 || description.length > 3000) {
    return {
      ok: false,
      status: 400,
      message: "상세 설명은 2자 이상 3,000자 이하로 입력해 주세요.",
    };
  }

  const imagesCheck = validateImageUrls(input.imageUrls);
  if (!imagesCheck.ok) {
    return { ok: false, status: 400, message: imagesCheck.message };
  }

  const supabase = await createClient();
  const sellerLabel = displayLabel(
    session.profile.member_type,
    session.profile.company_name,
    session.profile.contact_name,
  );

  // 수정 모드 (작성자 본인 또는 관리자만 허용 — 서버 + Supabase RLS 이중 검증)
  if (input.id) {
    if (!UUID_RE.test(input.id)) {
      return { ok: false, status: 404, message: "수정할 게시글을 찾지 못했습니다." };
    }

    const admin = createAdminClient();
    const checkClient = admin ?? supabase;
    const { data: existing, error: fetchError } = await checkClient
      .from("direct_trade_posts")
      .select("id, seller_id, image_urls")
      .eq("id", input.id)
      .maybeSingle();

    if (fetchError || !existing) {
      return { ok: false, status: 404, message: "수정할 게시글을 찾지 못했습니다." };
    }
    if (existing.seller_id !== session.user.id && !isAdmin) {
      return {
        ok: false,
        status: 403,
        message: "작성자 본인 또는 관리자만 게시글을 수정할 수 있습니다.",
      };
    }

    const updatePayload: Record<string, unknown> = {
      title,
      category,
      item_condition: input.itemCondition,
      is_free: isFree,
      price: numericPrice,
      sido,
      sigungu,
      trade_method: tradeMethod,
      trade_methods: tradeMethods,
      description,
      image_urls: imagesCheck.urls,
    };
    if (existing.seller_id === session.user.id) {
      updatePayload.seller_label = sellerLabel;
    }

    // RLS가 적용된 사용자 세션을 통해 UPDATE 실행
    let { error: updateError } = await supabase
      .from("direct_trade_posts")
      .update(updatePayload)
      .eq("id", input.id);

    if (updateError && isMissingTradeMethodsColumn(updateError.message, updateError.code)) {
      const withoutMethods = { ...updatePayload };
      delete (withoutMethods as { trade_methods?: unknown }).trade_methods;
      const retry = await supabase
        .from("direct_trade_posts")
        .update(withoutMethods)
        .eq("id", input.id);
      updateError = retry.error;
    }

    if (updateError && isCategoryConstraintError(updateError.message, updateError.code)) {
      const legacyCategory = LEGACY_DB_CATEGORY_FALLBACK_MAP[category];
      if (legacyCategory) {
        const retry = await supabase
          .from("direct_trade_posts")
          .update({ ...updatePayload, category: legacyCategory })
          .eq("id", input.id);
        updateError = retry.error;
      } else {
        return {
          ok: false,
          status: 400,
          message:
            "카테고리 DB 마이그레이션이 필요합니다. Supabase SQL Editor에서 supabase/migrate-direct-trade-categories.sql을 실행해 주세요.",
        };
      }
    }

    if (updateError) {
      console.error(`[direct-trade] 게시글 수정 실패 (${updateError.message})`);
      return {
        ok: false,
        status: 500,
        message: "게시글을 수정하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      };
    }

    const prevUrls = Array.isArray(existing.image_urls)
      ? (existing.image_urls as string[])
      : [];
    const removedUrls = prevUrls.filter((u) => !imagesCheck.urls.includes(u));
    if (removedUrls.length > 0) {
      after(async () => {
        await removeDirectTradeStorageFiles(removedUrls);
      });
    }

    revalidatePath("/market-direct");
    revalidatePath(`/market-direct/${input.id}`);
    return { ok: true, id: input.id };
  }

  // 신규 등록 모드
  const insertPayload = {
    seller_id: session.user.id,
    seller_label: sellerLabel,
    title,
    category,
    item_condition: input.itemCondition,
    is_free: isFree,
    price: numericPrice,
    sido,
    sigungu,
    trade_method: tradeMethod,
    trade_methods: tradeMethods,
    description,
    image_urls: imagesCheck.urls,
    status: "selling",
  };

  let { data: inserted, error: insertError } = await supabase
    .from("direct_trade_posts")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insertError && isMissingTradeMethodsColumn(insertError.message, insertError.code)) {
    const { trade_methods: omittedTradeMethods, ...withoutMethods } = insertPayload;
    void omittedTradeMethods;
    const retry = await supabase
      .from("direct_trade_posts")
      .insert(withoutMethods)
      .select("id")
      .single();
    inserted = retry.data;
    insertError = retry.error;
  }

  if (insertError && isCategoryConstraintError(insertError.message, insertError.code)) {
    const legacyCategory = LEGACY_DB_CATEGORY_FALLBACK_MAP[category];
    if (legacyCategory) {
      const retry = await supabase
        .from("direct_trade_posts")
        .insert({ ...insertPayload, category: legacyCategory })
        .select("id")
        .single();
      inserted = retry.data;
      insertError = retry.error;
    } else {
      return {
        ok: false,
        status: 400,
        message:
          "카테고리 DB 마이그레이션이 필요합니다. Supabase SQL Editor에서 supabase/migrate-direct-trade-categories.sql을 실행해 주세요.",
      };
    }
  }

  if (insertError || !inserted) {
    if (insertError && isDirectTradeTableMissing(insertError.message, insertError.code)) {
      return {
        ok: false,
        status: 503,
        message:
          "직거래 DB 테이블이 아직 생성되지 않았습니다. Supabase SQL Editor에서 supabase/migrate-direct-trade.sql을 실행해 주세요.",
      };
    }
    console.error(`[direct-trade] 게시글 등록 실패 (${insertError?.message ?? "unknown"})`);
    return {
      ok: false,
      status: 500,
      message: "물건을 등록하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  revalidatePath("/market-direct");
  return { ok: true, id: inserted.id as string };
}
