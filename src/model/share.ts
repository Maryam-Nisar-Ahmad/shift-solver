// Share link and CSV export.
//
// The share link puts the whole input (team, shifts, rules) into the part of
// the URL after "#". Nothing is sent to a server. The text is compressed with
// the browser's own CompressionStream when it is available ("z." prefix),
// otherwise it is plain ("j." prefix).

import { shiftHours } from "./time";
import { DAY_NAMES, type Problem, type Roster } from "./types";

function toBase64Url(bytes: Uint8Array): string {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeProblem(problem: Problem): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(problem));
  if (typeof CompressionStream !== "undefined") {
    return "z." + toBase64Url(await pipe(bytes, new CompressionStream("deflate-raw")));
  }
  return "j." + toBase64Url(bytes);
}

/** Reads a problem from a share code. Returns null if the code is broken. */
export async function decodeProblem(code: string): Promise<Problem | null> {
  try {
    let bytes: Uint8Array;
    if (code.startsWith("z.")) bytes = await pipe(fromBase64Url(code.slice(2)), new DecompressionStream("deflate-raw"));
    else if (code.startsWith("j.")) bytes = fromBase64Url(code.slice(2));
    else return null;
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || !Array.isArray(data.people) || !Array.isArray(data.shifts) || typeof data.rules !== "object") {
      return null;
    }
    return data as Problem;
  } catch {
    return null;
  }
}

function csvCell(text: string): string {
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The roster as CSV: one row per person, one column per day. */
export function rosterCsv(problem: Problem, roster: Roster): string {
  const rows: string[][] = [["Person", ...DAY_NAMES, "Hours"]];
  const byId = new Map(problem.shifts.map((s) => [s.id, s]));
  for (const person of problem.people) {
    const cells: string[] = DAY_NAMES.map(() => "");
    let hours = 0;
    for (const [shiftId, ids] of Object.entries(roster)) {
      const s = byId.get(shiftId);
      if (!s || !ids.includes(person.id)) continue;
      const text = `${s.name} ${s.start} to ${s.end}`;
      cells[s.day] = cells[s.day] ? `${cells[s.day]}; ${text}` : text;
      hours += shiftHours(s);
    }
    rows.push([person.name, ...cells, String(Math.round(hours * 10) / 10)]);
  }
  const empty = DAY_NAMES.map(() => "");
  let emptyTotal = 0;
  for (const s of problem.shifts) {
    const missing = s.required - (roster[s.id]?.length ?? 0);
    if (missing <= 0) continue;
    emptyTotal += missing;
    const text = `${s.name}: ${missing}`;
    empty[s.day] = empty[s.day] ? `${empty[s.day]}; ${text}` : text;
  }
  if (emptyTotal > 0) rows.push(["Empty places", ...empty, ""]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
