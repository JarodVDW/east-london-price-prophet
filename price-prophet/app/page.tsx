"use client";

import confetti from "canvas-confetti";
import Image from "next/image";
import { useEffect, useState } from "react";

const MAX_ROUNDS = 10;
const GAME_TITLE = "East London Property Price Prophet";

type Listing = {
  id: string;
  title: string;
  suburb: string;
  bedrooms: number | null;
  bathrooms: number | null;
  size: number | string | null;
  photo: string | null;
};

type RevealResult = {
  realPrice: number;
  diff: number;
  percentError: number;
  accuracy: number;
  baseScore: number;
  roundScore: number;
  newStreak: number;
};

type LeaderboardEntry = {
  id: string;
  playerName: string;
  score: number;
  suburb: string;
  listingTitle: string;
  rounds: number;
  streak: number;
  accuracy: number;
};

type RoundSummary = {
  round: number;
  title: string;
  suburb: string;
  score: number;
  accuracy: number;
  realPrice: number;
};

type FinishReason = "round-limit" | "streak-break" | "no-listings";
type GamePhase = "loading" | "playing" | "revealed" | "finished";

const currencyFormatter = new Intl.NumberFormat("en-ZA", {
  style: "currency",
  currency: "ZAR",
  maximumFractionDigits: 0
});

const numberFormatter = new Intl.NumberFormat("en-ZA", {
  maximumFractionDigits: 0
});

function formatCurrency(value: number): string {
  return currencyFormatter.format(value);
}

function formatMaybeNumber(value: number | null): string {
  return value === null ? "-" : numberFormatter.format(value);
}

function formatSize(value: number | string | null): string {
  if (typeof value === "number") {
    return `${numberFormatter.format(value)} sqm`;
  }

  if (typeof value === "string" && value.trim()) {
    return value;
  }

  return "-";
}

function getFinishMessage(reason: FinishReason | null): string {
  switch (reason) {
    case "streak-break":
      return "Your streak snapped after round 5, so the game ended early.";
    case "no-listings":
      return "You ran out of fresh public listings, so this game wrapped early.";
    case "round-limit":
    default:
      return "You completed the full 10-round challenge.";
  }
}

function Leaderboard({ scores, loading }: { scores: LeaderboardEntry[]; loading: boolean }) {
  return (
    <section className="rounded-[2rem] border border-white/60 bg-white/75 p-5 shadow-[0_18px_60px_rgba(15,23,42,0.12)] backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Leaderboard</h2>
          <p className="text-sm text-slate-600">Top prophets across completed games.</p>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-14 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : scores.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
          No saved scores yet. Be the first name on the board.
        </p>
      ) : (
        <ol className="mt-4 space-y-3">
          {scores.map((entry, index) => (
            <li
              key={entry.id}
              className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {index + 1}. {entry.playerName}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {entry.suburb} • {entry.rounds} rounds • {entry.accuracy.toFixed(1)}% accuracy
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold text-teal-700">{numberFormatter.format(entry.score)}</p>
                <p className="text-xs text-slate-500">Best streak {entry.streak}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function HomePage() {
  const [listing, setListing] = useState<Listing | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [guess, setGuess] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [roundResult, setRoundResult] = useState<RevealResult | null>(null);
  const [roundHistory, setRoundHistory] = useState<RoundSummary[]>([]);
  const [usedListingIds, setUsedListingIds] = useState<string[]>([]);
  const [phase, setPhase] = useState<GamePhase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [loadingListing, setLoadingListing] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [savingScore, setSavingScore] = useState(false);
  const [scoreSaved, setScoreSaved] = useState(false);
  const [currentRound, setCurrentRound] = useState(1);
  const [totalScore, setTotalScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [finishReason, setFinishReason] = useState<FinishReason | null>(null);

  async function loadLeaderboard() {
    setLoadingLeaderboard(true);

    try {
      const response = await fetch("/api/game-scores", { cache: "no-store" });
      const payload = (await response.json()) as { error?: string; scores?: LeaderboardEntry[] };

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to load the leaderboard.");
      }

      setLeaderboard(payload.scores ?? []);
    } catch {
      setLeaderboard([]);
    } finally {
      setLoadingLeaderboard(false);
    }
  }

  async function loadListing(excludeIds: string[]) {
    setLoadingListing(true);
    setError(null);
    setPhase("loading");
    setRoundResult(null);
    setGuess("");

    try {
      const params = new URLSearchParams();

      if (excludeIds.length > 0) {
        params.set("exclude", excludeIds.join(","));
      }

      const query = params.toString();
      const response = await fetch(query ? `/api/random-listing?${query}` : "/api/random-listing", {
        cache: "no-store"
      });

      const payload = (await response.json()) as { error?: string; listing?: Listing };

      if (!response.ok || !payload.listing) {
        throw new Error(payload.error ?? "Unable to load a listing.");
      }

      setListing(payload.listing);
      setPhase("playing");
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : "Unable to load a listing.";

      if (roundHistory.length > 0) {
        setFinishReason("no-listings");
        setPhase("finished");
        setListing(null);
        await loadLeaderboard();
      } else {
        setError(message);
      }
    } finally {
      setLoadingListing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setLoadingListing(true);
      setLoadingLeaderboard(true);
      setError(null);
      setPhase("loading");

      try {
        const [listingResponse, leaderboardResponse] = await Promise.all([
          fetch("/api/random-listing", { cache: "no-store" }),
          fetch("/api/game-scores", { cache: "no-store" })
        ]);

        const listingPayload = (await listingResponse.json()) as { error?: string; listing?: Listing };
        const leaderboardPayload = (await leaderboardResponse.json()) as {
          error?: string;
          scores?: LeaderboardEntry[];
        };

        if (cancelled) {
          return;
        }

        if (!listingResponse.ok || !listingPayload.listing) {
          throw new Error(listingPayload.error ?? "Unable to load a listing.");
        }

        setListing(listingPayload.listing);
        setPhase("playing");
        setLeaderboard(leaderboardResponse.ok ? leaderboardPayload.scores ?? [] : []);
      } catch (bootstrapError) {
        if (!cancelled) {
          const message =
            bootstrapError instanceof Error ? bootstrapError.message : "Unable to load a listing.";
          setError(message);
        }
      } finally {
        if (!cancelled) {
          setLoadingListing(false);
          setLoadingLeaderboard(false);
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  const averageAccuracy =
    roundHistory.length === 0
      ? 0
      : roundHistory.reduce((sum, item) => sum + item.accuracy, 0) / roundHistory.length;

  const lastCompletedRound = roundHistory[roundHistory.length - 1] ?? null;

  async function handleReveal() {
    if (!listing || revealing || phase !== "playing") {
      return;
    }

    const numericGuess = Number(guess.replace(/,/g, "").trim());

    if (!Number.isFinite(numericGuess) || numericGuess < 0) {
      setError("Enter a valid rand amount before you reveal the price.");
      return;
    }

    setRevealing(true);
    setError(null);

    try {
      const response = await fetch("/api/reveal-price", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          listingId: listing.id,
          guess: numericGuess,
          streak
        })
      });

      const payload = (await response.json()) as { error?: string } & RevealResult;

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to reveal the price.");
      }

      const nextUsedIds = [...usedListingIds, listing.id];
      const nextTotalScore = totalScore + payload.roundScore;
      const nextBestStreak = Math.max(bestStreak, payload.newStreak);
      const nextHistory = [
        ...roundHistory,
        {
          round: currentRound,
          title: listing.title,
          suburb: listing.suburb,
          score: payload.roundScore,
          accuracy: payload.accuracy,
          realPrice: payload.realPrice
        }
      ];

      setRoundResult(payload);
      setUsedListingIds(nextUsedIds);
      setTotalScore(nextTotalScore);
      setStreak(payload.newStreak);
      setBestStreak(nextBestStreak);
      setRoundHistory(nextHistory);

      if (payload.newStreak >= 3) {
        confetti({
          particleCount: 100,
          spread: 80,
          origin: { y: 0.65 }
        });
      }

      const streakBrokenLate = currentRound > 5 && streak > 0 && payload.newStreak === 0;
      const reachedRoundLimit = currentRound >= MAX_ROUNDS;

      if (streakBrokenLate || reachedRoundLimit) {
        setFinishReason(streakBrokenLate ? "streak-break" : "round-limit");
        setPhase("finished");
        await loadLeaderboard();
      } else {
        setPhase("revealed");
      }
    } catch (revealError) {
      const message = revealError instanceof Error ? revealError.message : "Unable to reveal the price.";
      setError(message);
    } finally {
      setRevealing(false);
    }
  }

  async function handleNextRound() {
    if (phase !== "revealed") {
      return;
    }

    const nextRound = currentRound + 1;
    setCurrentRound(nextRound);
    await loadListing(usedListingIds);
  }

  async function handlePlayAgain() {
    setListing(null);
    setGuess("");
    setRoundResult(null);
    setRoundHistory([]);
    setUsedListingIds([]);
    setPhase("loading");
    setError(null);
    setScoreSaved(false);
    setCurrentRound(1);
    setTotalScore(0);
    setStreak(0);
    setBestStreak(0);
    setFinishReason(null);
    await loadListing([]);
    await loadLeaderboard();
  }

  async function handleSaveScore() {
    if (savingScore || scoreSaved || roundHistory.length === 0) {
      return;
    }

    setSavingScore(true);
    setError(null);

    try {
      const response = await fetch("/api/submit-score", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          playerName,
          score: totalScore,
          suburb: lastCompletedRound?.suburb ?? "East London",
          listingTitle: lastCompletedRound?.title ?? "Multiple Listings",
          rounds: roundHistory.length,
          streak: bestStreak,
          accuracy: averageAccuracy
        })
      });

      const payload = (await response.json()) as { error?: string; ok?: boolean };

      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? "Unable to save your score.");
      }

      setScoreSaved(true);
      await loadLeaderboard();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : "Unable to save your score.";
      setError(message);
    } finally {
      setSavingScore(false);
    }
  }

  function handleWhatsAppShare() {
    const shareText = `I scored ${numberFormatter.format(totalScore)} points in ${GAME_TITLE} with ${averageAccuracy.toFixed(1)}% accuracy. Can you beat me? ${window.location.href}`;
    const url = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <main className="min-h-screen px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 lg:flex-row">
        <section className="flex-1 rounded-[2rem] border border-white/60 bg-[rgba(255,255,255,0.72)] p-4 shadow-[0_18px_60px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:p-6">
          <header className="rounded-[1.75rem] bg-[linear-gradient(135deg,rgba(15,118,110,0.98),rgba(12,74,110,0.92))] p-5 text-white shadow-lg sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.32em] text-teal-100">Micro-app game</p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{GAME_TITLE}</h1>
                <p className="mt-3 max-w-2xl text-sm text-teal-50 sm:text-base">
                  Study the property, trust your market instincts, and guess the asking price without seeing it first.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-2xl bg-white/12 px-4 py-3">
                  <p className="text-teal-100">Round</p>
                  <p className="mt-1 text-lg font-semibold">
                    {Math.min(currentRound, MAX_ROUNDS)} / {MAX_ROUNDS}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/12 px-4 py-3">
                  <p className="text-teal-100">Score</p>
                  <p className="mt-1 text-lg font-semibold">{numberFormatter.format(totalScore)}</p>
                </div>
                <div className="rounded-2xl bg-white/12 px-4 py-3">
                  <p className="text-teal-100">Streak</p>
                  <p className="mt-1 text-lg font-semibold">{streak}</p>
                </div>
                <div className="rounded-2xl bg-white/12 px-4 py-3">
                  <p className="text-teal-100">Best streak</p>
                  <p className="mt-1 text-lg font-semibold">{bestStreak}</p>
                </div>
              </div>
            </div>
          </header>

          {error ? (
            <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}

          {phase === "finished" ? (
            <section className="mt-6 space-y-5">
              <div className="rounded-[1.75rem] border border-amber-200 bg-[linear-gradient(180deg,#fffdf7,#fff4d8)] p-5 shadow-sm">
                <p className="text-sm font-medium uppercase tracking-[0.24em] text-amber-700">Game over</p>
                <h2 className="mt-2 text-3xl font-semibold text-slate-900">
                  {numberFormatter.format(totalScore)} points
                </h2>
                <p className="mt-3 text-sm text-slate-600">{getFinishMessage(finishReason)}</p>

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl bg-white/80 px-4 py-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Rounds</p>
                    <p className="mt-1 text-lg font-semibold">{roundHistory.length}</p>
                  </div>
                  <div className="rounded-2xl bg-white/80 px-4 py-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Accuracy</p>
                    <p className="mt-1 text-lg font-semibold">{averageAccuracy.toFixed(1)}%</p>
                  </div>
                  <div className="rounded-2xl bg-white/80 px-4 py-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Best streak</p>
                    <p className="mt-1 text-lg font-semibold">{bestStreak}</p>
                  </div>
                  <div className="rounded-2xl bg-white/80 px-4 py-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Last reveal</p>
                    <p className="mt-1 text-sm font-semibold">
                      {lastCompletedRound ? formatCurrency(lastCompletedRound.realPrice) : "-"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-[1.75rem] border border-white/70 bg-white/80 p-5 shadow-sm">
                <label className="block text-sm font-medium text-slate-700" htmlFor="player-name">
                  Save your score
                </label>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                  <input
                    id="player-name"
                    value={playerName}
                    onChange={(event) => setPlayerName(event.target.value)}
                    maxLength={60}
                    className="h-12 flex-1 rounded-2xl border border-slate-200 bg-white px-4 text-base text-slate-900 outline-none transition focus:border-teal-500 focus:ring-4 focus:ring-teal-100"
                    placeholder="Your name"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveScore()}
                    disabled={savingScore || scoreSaved || roundHistory.length === 0}
                    className="h-12 rounded-2xl bg-slate-900 px-5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    {scoreSaved ? "Score saved" : savingScore ? "Saving..." : "Save score"}
                  </button>
                </div>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleWhatsAppShare}
                    className="h-12 rounded-2xl border border-teal-200 bg-teal-50 px-5 text-sm font-semibold text-teal-800 transition hover:bg-teal-100"
                  >
                    Share on WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePlayAgain()}
                    className="h-12 rounded-2xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Play again
                  </button>
                </div>
              </div>

              {roundHistory.length > 0 ? (
                <div className="rounded-[1.75rem] border border-white/70 bg-white/80 p-5 shadow-sm">
                  <h3 className="text-lg font-semibold text-slate-900">Round recap</h3>
                  <div className="mt-4 space-y-3">
                    {roundHistory
                      .slice()
                      .reverse()
                      .map((item) => (
                        <div key={item.round} className="rounded-2xl bg-slate-50 px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                Round {item.round}: {item.title}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                {item.suburb} • Accuracy {item.accuracy.toFixed(1)}%
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="text-sm font-semibold text-teal-700">
                                {numberFormatter.format(item.score)}
                              </p>
                              <p className="text-xs text-slate-500">{formatCurrency(item.realPrice)}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ) : null}
            </section>
          ) : (
            <section className="mt-6">
              {loadingListing || !listing ? (
                <div className="space-y-4">
                  <div className="aspect-[4/3] animate-pulse rounded-[1.75rem] bg-slate-200" />
                  <div className="h-6 w-3/4 animate-pulse rounded-full bg-slate-200" />
                  <div className="grid grid-cols-2 gap-3">
                    {[0, 1, 2, 3].map((item) => (
                      <div key={item} className="h-20 animate-pulse rounded-2xl bg-slate-100" />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <article className="overflow-hidden rounded-[1.75rem] border border-white/70 bg-white/85 shadow-sm">
                    <div className="relative aspect-[4/3] bg-slate-200">
                      {listing.photo ? (
                        <Image
                          src={listing.photo}
                          alt={listing.title}
                          fill
                          unoptimized
                          sizes="(min-width: 1024px) 800px, 100vw"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-[linear-gradient(135deg,#dbeafe,#ccfbf1)] px-6 text-center text-sm text-slate-600">
                          No gallery image available for this listing.
                        </div>
                      )}

                      <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent,rgba(15,23,42,0.72))] p-5 text-white">
                        <p className="text-xs uppercase tracking-[0.24em] text-slate-200">{listing.suburb}</p>
                        <h2 className="mt-2 text-2xl font-semibold">{listing.title}</h2>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
                      <div className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Bedrooms</p>
                        <p className="mt-1 text-lg font-semibold text-slate-900">
                          {formatMaybeNumber(listing.bedrooms)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Bathrooms</p>
                        <p className="mt-1 text-lg font-semibold text-slate-900">
                          {formatMaybeNumber(listing.bathrooms)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Erf size</p>
                        <p className="mt-1 text-lg font-semibold text-slate-900">{formatSize(listing.size)}</p>
                      </div>
                      <div className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Streak rule</p>
                        <p className="mt-1 text-sm font-semibold text-slate-900">90%+ accuracy</p>
                      </div>
                    </div>
                  </article>

                  <section className="rounded-[1.75rem] border border-white/70 bg-white/85 p-5 shadow-sm">
                    <label htmlFor="guess" className="block text-sm font-medium text-slate-700">
                      Your price guess
                    </label>
                    <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                      <div className="relative flex-1">
                        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                          R
                        </span>
                        <input
                          id="guess"
                          type="number"
                          inputMode="numeric"
                          min="0"
                          step="1000"
                          value={guess}
                          onChange={(event) => setGuess(event.target.value)}
                          disabled={revealing || phase !== "playing"}
                          className="h-14 w-full rounded-2xl border border-slate-200 bg-white pl-9 pr-4 text-lg text-slate-900 outline-none transition focus:border-teal-500 focus:ring-4 focus:ring-teal-100 disabled:cursor-not-allowed disabled:bg-slate-50"
                          placeholder="Enter your best guess"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleReveal()}
                        disabled={revealing || phase !== "playing"}
                        className="h-14 rounded-2xl bg-teal-700 px-6 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {revealing ? "Revealing..." : "Reveal price"}
                      </button>
                    </div>

                    {roundResult ? (
                      <div className="mt-5 rounded-[1.5rem] border border-teal-100 bg-[linear-gradient(180deg,#f0fdfa,#ffffff)] p-5">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <p className="text-xs uppercase tracking-[0.24em] text-teal-700">Round result</p>
                            <h3 className="mt-2 text-2xl font-semibold text-slate-900">
                              Actual price: {formatCurrency(roundResult.realPrice)}
                            </h3>
                            <p className="mt-2 text-sm text-slate-600">
                              You were off by {formatCurrency(roundResult.diff)} with{" "}
                              {roundResult.accuracy.toFixed(1)}% accuracy.
                            </p>
                          </div>

                          <div className="grid grid-cols-2 gap-3 sm:min-w-72">
                            <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Round score</p>
                              <p className="mt-1 text-lg font-semibold text-slate-900">
                                {numberFormatter.format(roundResult.roundScore)}
                              </p>
                            </div>
                            <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Percent error</p>
                              <p className="mt-1 text-lg font-semibold text-slate-900">
                                {roundResult.percentError.toFixed(1)}%
                              </p>
                            </div>
                            <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Base score</p>
                              <p className="mt-1 text-lg font-semibold text-slate-900">
                                {numberFormatter.format(roundResult.baseScore)}
                              </p>
                            </div>
                            <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">New streak</p>
                              <p className="mt-1 text-lg font-semibold text-slate-900">{roundResult.newStreak}</p>
                            </div>
                          </div>
                        </div>

                        <div className="mt-5">
                          <button
                            type="button"
                            onClick={() => void handleNextRound()}
                            className="h-12 rounded-2xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            Next round
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-4 text-sm text-slate-500">
                        The real price stays on the server until you choose to reveal it.
                      </p>
                    )}
                  </section>
                </div>
              )}
            </section>
          )}
        </section>

        <aside className="w-full lg:max-w-sm">
          <div className="space-y-6">
            <section className="rounded-[2rem] border border-white/60 bg-white/75 p-5 shadow-[0_18px_60px_rgba(15,23,42,0.12)] backdrop-blur-xl">
              <h2 className="text-lg font-semibold text-slate-900">How scoring works</h2>
              <ul className="mt-4 space-y-3 text-sm text-slate-600">
                <li>Accuracy is based on how close your guess is to the real asking price.</li>
                <li>You earn up to 1000 base points per round.</li>
                <li>A 90%+ accuracy round extends your streak and unlocks bonus points.</li>
                <li>If your streak breaks after round 5, the game can end early.</li>
              </ul>
            </section>

            <Leaderboard scores={leaderboard} loading={loadingLeaderboard} />
          </div>
        </aside>
      </div>
    </main>
  );
}
