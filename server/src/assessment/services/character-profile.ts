// How a stored character and house become the response shape (SHAPE-1). Pure, no database.
// The single place that splits a description and the single place that narrows a house name.

/** The 4 houses. The column is plain text, so the response layer is what knows this list. */
export const HOUSES = ["Foxwit", "Moonmoth", "Wolfward", "Swiftwing"] as const;
export type HouseName = (typeof HOUSES)[number];

/** Stored house text → one of the 4 houses. Anything else is bad data: throws (500), never leaks. */
export function parseHouse(value: string): HouseName {
  const house = HOUSES.find((h) => h === value);
  if (house === undefined) throw new Error(`unknown house "${value}" in the reference data`);
  return house;
}

/**
 * The stored description is "<tagline>\n\n<body>" (one column). Splits at the FIRST blank line:
 * a later blank line stays inside the body. No blank line, an empty tagline or an empty body is
 * malformed data: throws (500), never a guess.
 */
export function splitDescription(description: string): { tagline: string; body: string } {
  const at = description.indexOf("\n\n");
  if (at === -1)
    throw new Error("character description has no blank line between tagline and body");
  const tagline = description.slice(0, at);
  const body = description.slice(at + 2);
  if (tagline === "" || body === "") {
    throw new Error("character description has an empty tagline or an empty body");
  }
  return { tagline, body };
}

export type CharacterProfile = { name: string; imageUrl: string; tagline: string; body: string };

/** A character row (stored description) → the response character: name, imageUrl, tagline, body. */
export function toCharacterProfile(row: {
  name: string;
  imageUrl: string;
  description: string;
}): CharacterProfile {
  const { tagline, body } = splitDescription(row.description);
  return { name: row.name, imageUrl: row.imageUrl, tagline, body };
}
