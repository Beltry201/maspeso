import { getDb } from "../db";
import { newId } from "../ids";
import type { Recommendation, RecommendationType } from "../types";

type Row = {
  id: string;
  conversation_id: string | null;
  type: RecommendationType;
  summary: string;
  rationale: string;
  payload_json: string | null;
  status: Recommendation["status"];
  created_at: string;
};

function mapRow(row: Row): Recommendation {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    type: row.type,
    summary: row.summary,
    rationale: row.rationale,
    payload: row.payload_json ? JSON.parse(row.payload_json) : null,
    status: row.status,
    createdAt: row.created_at,
  };
}

export async function createRecommendation(input: {
  conversationId?: string | null;
  type: RecommendationType;
  summary: string;
  rationale: string;
  payload?: unknown;
}): Promise<Recommendation> {
  const db = await getDb();
  const id = newId();
  const payloadJson =
    input.payload === undefined ? null : JSON.stringify(input.payload);
  await db.execute(
    `INSERT INTO recommendation (id, conversation_id, type, summary, rationale, payload_json)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      id,
      input.conversationId ?? null,
      input.type,
      input.summary,
      input.rationale,
      payloadJson,
    ],
  );
  return {
    id,
    conversationId: input.conversationId ?? null,
    type: input.type,
    summary: input.summary,
    rationale: input.rationale,
    payload: input.payload ?? null,
    status: "open",
    createdAt: new Date().toISOString(),
  };
}

export async function listOpenRecommendations(): Promise<Recommendation[]> {
  const db = await getDb();
  const rows = await db.select<Row[]>(
    `SELECT * FROM recommendation WHERE status = 'open' ORDER BY created_at DESC LIMIT 20`,
  );
  return rows.map(mapRow);
}

export async function getRecommendationsByIds(
  ids: string[],
): Promise<Recommendation[]> {
  if (ids.length === 0) return [];
  const db = await getDb();
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await db.select<Row[]>(
    `SELECT * FROM recommendation WHERE id IN (${placeholders})`,
    ids,
  );
  return rows.map(mapRow);
}

export async function setRecommendationStatus(
  id: string,
  status: Recommendation["status"],
): Promise<void> {
  const db = await getDb();
  await db.execute(`UPDATE recommendation SET status = $1 WHERE id = $2`, [
    status,
    id,
  ]);
}
