const AIRTABLE_API_ROOT = "https://api.airtable.com/v0";
const LISTINGS_TABLE = "Listings";
const GAME_SCORES_TABLE = "Game Scores";
const DEFAULT_SUBURB = "East London";

export type AirtableRecord<TFields extends Record<string, unknown>> = {
  id: string;
  createdTime: string;
  fields: TFields;
};

type AirtableListResponse<TFields extends Record<string, unknown>> = {
  records: AirtableRecord<TFields>[];
  offset?: string;
};

type AirtableErrorResponse = {
  error?: {
    message?: string;
    type?: string;
  };
};

type AirtableSortDirection = "asc" | "desc";

type ListRecordsOptions = {
  fields?: string[];
  filterByFormula?: string;
  maxRecords?: number;
  sort?: Array<{
    field: string;
    direction: AirtableSortDirection;
  }>;
};

export type ListingFields = {
  Title?: unknown;
  Price?: unknown;
  Bedrooms?: unknown;
  Bathrooms?: unknown;
  "Erf Size"?: unknown;
  Suburb?: unknown;
  Images?: unknown;
  Published?: unknown;
  Availability?: unknown;
  Status?: unknown;
};

type ScoreFields = {
  "Player Name"?: unknown;
  Score?: unknown;
  Suburb?: unknown;
  "Listing Title"?: unknown;
  Rounds?: unknown;
  Streak?: unknown;
  Accuracy?: unknown;
};

type AirtableAttachment = {
  id?: string;
  url?: string;
  thumbnails?: {
    large?: {
      url?: string;
    };
  };
};

class AirtableRequestError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "AirtableRequestError";
    this.status = status;
  }
}

function getRequiredEnv(name: "AIRTABLE_TOKEN" | "BASE_ID"): string {
  const value = process.env[name];

  if (!value) {
    throw new AirtableRequestError(`Missing required environment variable: ${name}`, 500);
  }

  return value;
}

function buildTableUrl(table: string): string {
  const baseId = getRequiredEnv("BASE_ID");
  return `${AIRTABLE_API_ROOT}/${encodeURIComponent(baseId)}/${encodeURIComponent(table)}`;
}

function buildRecordUrl(table: string, recordId: string): string {
  const baseId = getRequiredEnv("BASE_ID");
  return `${AIRTABLE_API_ROOT}/${encodeURIComponent(baseId)}/${encodeURIComponent(table)}/${encodeURIComponent(recordId)}`;
}

async function airtableFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getRequiredEnv("AIRTABLE_TOKEN");

  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });

  const bodyText = await response.text();

  if (!response.ok) {
    let message = `Airtable request failed with status ${response.status}.`;

    if (bodyText) {
      try {
        const parsed = JSON.parse(bodyText) as AirtableErrorResponse;
        message = parsed.error?.message ?? parsed.error?.type ?? bodyText;
      } catch {
        message = bodyText;
      }
    }

    throw new AirtableRequestError(message, response.status);
  }

  if (!bodyText) {
    return {} as T;
  }

  return JSON.parse(bodyText) as T;
}

function appendListQueryParams(searchParams: URLSearchParams, options: ListRecordsOptions, pageSize: number, offset?: string): void {
  if (options.filterByFormula) {
    searchParams.set("filterByFormula", options.filterByFormula);
  }

  if (options.maxRecords) {
    searchParams.set("maxRecords", String(options.maxRecords));
  }

  searchParams.set("pageSize", String(pageSize));

  if (offset) {
    searchParams.set("offset", offset);
  }

  for (const field of options.fields ?? []) {
    searchParams.append("fields[]", field);
  }

  for (const [index, sort] of (options.sort ?? []).entries()) {
    searchParams.set(`sort[${index}][field]`, sort.field);
    searchParams.set(`sort[${index}][direction]`, sort.direction);
  }
}

export async function listAllRecords<TFields extends Record<string, unknown>>(
  table: string,
  options: ListRecordsOptions = {}
): Promise<AirtableRecord<TFields>[]> {
  const collected: AirtableRecord<TFields>[] = [];
  const hardLimit = Math.min(options.maxRecords ?? 200, 200);
  let offset: string | undefined;

  do {
    const pageSize = Math.min(100, hardLimit - collected.length);
    const searchParams = new URLSearchParams();
    appendListQueryParams(searchParams, options, pageSize, offset);

    const url = `${buildTableUrl(table)}?${searchParams.toString()}`;
    const page = await airtableFetch<AirtableListResponse<TFields>>(url, { method: "GET" });
    collected.push(...page.records);
    offset = page.offset;
  } while (offset && collected.length < hardLimit);

  return collected.slice(0, hardLimit);
}

export async function getRecord<TFields extends Record<string, unknown>>(
  table: string,
  recordId: string,
  fields?: string[]
): Promise<AirtableRecord<TFields>> {
  const searchParams = new URLSearchParams();

  for (const field of fields ?? []) {
    searchParams.append("fields[]", field);
  }

  const query = searchParams.toString();
  const url = query ? `${buildRecordUrl(table, recordId)}?${query}` : buildRecordUrl(table, recordId);

  return airtableFetch<AirtableRecord<TFields>>(url, { method: "GET" });
}

export async function createRecord<TFields extends Record<string, unknown>>(
  table: string,
  fields: TFields
): Promise<AirtableRecord<TFields>> {
  return airtableFetch<AirtableRecord<TFields>>(buildTableUrl(table), {
    method: "POST",
    body: JSON.stringify({ fields })
  });
}

function toTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function toBoolean(value: unknown): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value === 1;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "1" || normalized === "true" || normalized === "yes";
  }

  return false;
}

function isActiveStatus(value: unknown): boolean {
  const normalized = String(value ?? "").trim().toLowerCase();
  return normalized === "active";
}

export function isPublicListing(fields: ListingFields): boolean {
  const title = toTrimmedString(fields.Title);
  const price = toNumber(fields.Price);
  const published = toBoolean(fields.Published);
  const active = isActiveStatus(fields.Availability) || isActiveStatus(fields.Status);

  return Boolean(title && price && price > 0 && published && active);
}

export function getPublicListingFormula(): string {
  return `AND({Price}>0,LEN(TRIM({Title}&""))>0,OR({Published}=1,{Published}=TRUE(),TRIM({Published}&"")="1",LOWER(TRIM({Published}&""))="true"))`;
}

export function getFirstImageUrl(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return null;
  }

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const attachment = item as AirtableAttachment;
    const thumbnailUrl = attachment.thumbnails?.large?.url;
    if (thumbnailUrl) {
      return thumbnailUrl;
    }

    if (attachment.url) {
      return attachment.url;
    }
  }

  return null;
}

export function getSuburbDisplay(value: unknown): string {
  return toTrimmedString(value) ?? DEFAULT_SUBURB;
}

export function getDisplayNumber(value: unknown): number | null {
  return toNumber(value);
}

export function getDisplaySize(value: unknown): number | string | null {
  const numeric = toNumber(value);
  if (numeric !== null) {
    return numeric;
  }

  return toTrimmedString(value);
}

export function getListingTitle(value: unknown): string {
  return toTrimmedString(value) ?? "East London Property";
}

export function getPriceValue(value: unknown): number | null {
  return toNumber(value);
}

export function getScoreFields(record: AirtableRecord<ScoreFields>) {
  return {
    id: record.id,
    playerName: toTrimmedString(record.fields["Player Name"]) ?? "Anonymous",
    score: toNumber(record.fields.Score) ?? 0,
    suburb: toTrimmedString(record.fields.Suburb) ?? DEFAULT_SUBURB,
    listingTitle: toTrimmedString(record.fields["Listing Title"]) ?? "East London Property",
    rounds: toNumber(record.fields.Rounds) ?? 0,
    streak: toNumber(record.fields.Streak) ?? 0,
    accuracy: toNumber(record.fields.Accuracy) ?? 0
  };
}

export { AirtableRequestError, DEFAULT_SUBURB, GAME_SCORES_TABLE, LISTINGS_TABLE };
