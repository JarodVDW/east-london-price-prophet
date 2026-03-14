import { NextResponse } from "next/server";

import { createRecord, DEFAULT_SUBURB, GAME_SCORES_TABLE } from "../../../lib/airtable";

export const runtime = "nodejs";

type SubmitScoreBody = {
  playerName?: unknown;
  score?: unknown;
  suburb?: unknown;
  listingTitle?: unknown;
  rounds?: unknown;
  streak?: unknown;
  accuracy?: unknown;
};

function getStringValue(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed || fallback;
}

function getFiniteNonNegativeNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as SubmitScoreBody;
    const score = getFiniteNonNegativeNumber(body.score);
    const rounds = getFiniteNonNegativeNumber(body.rounds);
    const streak = getFiniteNonNegativeNumber(body.streak);
    const accuracy = getFiniteNonNegativeNumber(body.accuracy);

    if (score === null || rounds === null || streak === null || accuracy === null) {
      return NextResponse.json({ error: "Score, rounds, streak, and accuracy are required." }, { status: 400 });
    }

    const created = await createRecord(GAME_SCORES_TABLE, {
      "Player Name": getStringValue(body.playerName, "Anonymous"),
      Score: Math.round(score),
      Suburb: getStringValue(body.suburb, DEFAULT_SUBURB),
      "Listing Title": getStringValue(body.listingTitle, "Multiple Listings"),
      Rounds: Math.round(rounds),
      Streak: Math.round(streak),
      Accuracy: Math.round(accuracy * 100) / 100
    });

    return NextResponse.json({
      ok: true,
      id: created.id
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save the score right now.";

    return NextResponse.json(
      { error: message || "Unable to save the score right now." },
      { status: 500 }
    );
  }
}
