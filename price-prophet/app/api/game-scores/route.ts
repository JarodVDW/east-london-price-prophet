import { NextResponse } from "next/server";

import { getScoreFields, listAllRecords, GAME_SCORES_TABLE } from "../../../lib/airtable";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const records = await listAllRecords(GAME_SCORES_TABLE, {
      fields: ["Player Name", "Score", "Rounds", "Streak", "Accuracy", "Suburb", "Listing Title"],
      maxRecords: 10,
      sort: [{ field: "Score", direction: "desc" }]
    });

    const scores = records.map(getScoreFields);

    return NextResponse.json({ scores });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load the leaderboard right now.";

    return NextResponse.json(
      { error: message || "Unable to load the leaderboard right now." },
      { status: 500 }
    );
  }
}
