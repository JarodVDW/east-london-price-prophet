import { NextResponse } from "next/server";

import {
  getPriceValue,
  getRecord,
  isPublicListing,
  LISTINGS_TABLE,
  type ListingFields
} from "../../../lib/airtable";

export const runtime = "nodejs";

type RevealPriceBody = {
  listingId?: unknown;
  guess?: unknown;
  streak?: unknown;
};

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function roundToTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RevealPriceBody;
    const listingId = typeof body.listingId === "string" ? body.listingId.trim() : "";
    const guess = toFiniteNumber(body.guess);
    const streak = Math.max(0, Math.trunc(toFiniteNumber(body.streak) ?? 0));

    if (!listingId) {
      return NextResponse.json({ error: "A valid listingId is required." }, { status: 400 });
    }

    if (guess === null || guess < 0) {
      return NextResponse.json({ error: "A valid price guess is required." }, { status: 400 });
    }

    const record = await getRecord<ListingFields>(LISTINGS_TABLE, listingId, [
      "Title",
      "Price",
      "Published",
      "Availability",
      "Status"
    ]);

    if (!isPublicListing(record.fields)) {
      return NextResponse.json({ error: "That listing is not available for play." }, { status: 404 });
    }

    const realPrice = getPriceValue(record.fields.Price);

    if (realPrice === null || realPrice <= 0) {
      return NextResponse.json({ error: "This listing does not have a revealable price." }, { status: 422 });
    }

    const diff = Math.abs(realPrice - guess);
    const percentError = realPrice > 0 ? (diff / realPrice) * 100 : 100;
    const accuracy = Math.max(0, 100 - percentError);
    const baseScore = Math.round(accuracy * 10);
    const strongRound = accuracy >= 90;
    const newStreak = strongRound ? streak + 1 : 0;
    const streakBonus = strongRound ? Math.min(newStreak, 5) * 100 : 0;
    const roundScore = baseScore + streakBonus;

    return NextResponse.json({
      realPrice,
      diff,
      percentError: roundToTwo(percentError),
      accuracy: roundToTwo(accuracy),
      baseScore,
      roundScore,
      newStreak
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to reveal the price right now.";

    return NextResponse.json(
      { error: message || "Unable to reveal the price right now." },
      { status: 500 }
    );
  }
}
