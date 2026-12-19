import { NextResponse } from "next/server";
import { saveDirectTradePostRecord } from "@/lib/direct-trade-mutations";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { ok: false, message: "요청 형식이 올바르지 않습니다." },
        { status: 400 },
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, message: "요청 본문을 해석하지 못했습니다." },
      { status: 400 },
    );
  }

  const result = await saveDirectTradePostRecord({
    id,
    title: typeof body.title === "string" ? body.title : "",
    category: typeof body.category === "string" ? body.category : "",
    itemCondition: typeof body.itemCondition === "string" ? body.itemCondition : "",
    isFree: Boolean(body.isFree),
    price: typeof body.price === "number" ? body.price : Number(body.price ?? 0),
    sido: typeof body.sido === "string" ? body.sido : "",
    sigungu: typeof body.sigungu === "string" ? body.sigungu : "",
    tradeMethod: typeof body.tradeMethod === "string" ? body.tradeMethod : "",
    tradeMethods: Array.isArray(body.tradeMethods)
      ? body.tradeMethods.filter((item): item is string => typeof item === "string")
      : undefined,
    description: typeof body.description === "string" ? body.description : "",
    imageUrls: Array.isArray(body.imageUrls)
      ? body.imageUrls.filter((u): u is string => typeof u === "string")
      : [],
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json({ ok: true, id: result.id });
}
