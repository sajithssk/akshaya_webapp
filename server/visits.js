import { createTables, isMissingTable } from "./store.js";

// Someone adding visits all day must not use up the free daily writes the admin needs.
export const DAY_LIMIT = 20000;

export async function totalVisits(db) {
  try {
    const row = await db.prepare("SELECT total FROM visits WHERE id = 1").first();
    return row ? row.total : 0;
  } catch (e) {
    if (isMissingTable(e)) return 0;
    throw e;
  }
}

export async function countVisit(db, day) {
  const add = () => db.prepare(`INSERT INTO visits (id, total, day, today) VALUES (1, 1, ?1, 1)
    ON CONFLICT(id) DO UPDATE SET total = total + 1, today = CASE WHEN day = ?1 THEN today + 1 ELSE 1 END, day = ?1
    WHERE day <> ?1 OR today < ?2
    RETURNING total`).bind(day, DAY_LIMIT).first();
  let row;
  try {
    row = await add();
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    await createTables(db);
    row = await add();
  }
  return row ? row.total : totalVisits(db);
}
