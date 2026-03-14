import { NextRequest, NextResponse } from "next/server";

import {
  getDisplayNumber,
  getDisplaySize,
  getFirstImageUrl,
  getListingTitle,
  getPublicListingFormula,
  getSuburbDisplay,
  isPublicListing,
  listAllRecords,
  LISTINGS_TABLE,
  type ListingFields
} from "../../../lib/airtable";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function getExcludedIds(searchParams: URLSearchParams): Set<string> {
  const excludeValues = searchParams
    .getAll("exclude")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);

  return new Set(excludeValues);
}

export async function GET(request: NextRequest) {
  try {
    const excludedIds = getExcludedIds(request.nextUrl.searchParams);
    const listingFields = [
      "Title",
      "Price",
      "Published",
      "Availability",
      "Status",
      "Suburb",
      "Bedrooms",
      "Bathrooms",
      "Erf Size",
      "Images"
    ];
    let records: Awaited<ReturnType<typeof listAllRecords<ListingFields>>>;

    try {
      records = await listAllRecords<ListingFields>(LISTINGS_TABLE, {
        fields: listingFields,
        filterByFormula: getPublicListingFormula(),
        maxRecords: 200
      });
    } catch {
      records = await listAllRecords<ListingFields>(LISTINGS_TABLE, {
        fields: listingFields,
        maxRecords: 200
      });
    }

    const availableRecords = records.filter(
      (record) => !excludedIds.has(record.id) && isPublicListing(record.fields)
    );

    if (availableRecords.length === 0) {
      return NextResponse.json(
        { error: "No more public listings are available for this game." },
        { status: 404 }
      );
    }

    const recordsWithImages = availableRecords.filter((record) => Boolean(getFirstImageUrl(record.fields.Images)));
    const candidatePool = recordsWithImages.length > 0 ? recordsWithImages : availableRecords;
    const selected = candidatePool[Math.floor(Math.random() * candidatePool.length)];

    return NextResponse.json({
      listing: {
        id: selected.id,
        title: getListingTitle(selected.fields.Title),
        suburb: getSuburbDisplay(selected.fields.Suburb),
        bedrooms: getDisplayNumber(selected.fields.Bedrooms),
        bathrooms: getDisplayNumber(selected.fields.Bathrooms),
        size: getDisplaySize(selected.fields["Erf Size"]),
        photo: getFirstImageUrl(selected.fields.Images)
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load a listing right now.";

    return NextResponse.json(
      { error: message || "Unable to load a listing right now." },
      { status: 500 }
    );
  }
}
