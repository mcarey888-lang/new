import { executeEngineReadOnlyQuery } from "@workspace/db";
/** Factual summit membership, independently cross-checked 2026-12-06.
 * No route prose/geometry copied. Traditional 15: includes Gwenllian, excludes
 * optional Castell y Gwynt. An any-time collection is NOT a timed challenge.
 * https://www.threepeakschallenge.uk/challenges/welsh-3000s-challenge/mountains
 * https://www.thebmc.co.uk/en/how-to-run-the-welsh-3000ers
 * https://www.threepeakschallenge.uk/national-three-peaks-challenge
 * Canonical IDs resolved by names/aliases AND summit coordinates, never names
 * alone (particularly Y Garn / Carnedd Gwenllian / Garnedd Ugain).
 */
const welsh = [
  ["d2e4f6b3-d992-4ed4-9622-4ab05c6ef1dd",53.068496,-4.076231], // Snowdon
  ["0c0f70ad-f3a5-478f-a089-487be0bbc069",53.075519,-4.075180], // Garnedd Ugain / Crib y Ddysgl
  ["da8533db-1fba-4568-bbe5-0649b86237ad",53.076135,-4.055189],
  ["438275a8-b1f7-45f7-9f8d-a03ce5140bc7",53.130647,-4.076431],
  ["ff998da4-3528-4ce6-9dff-27cf7a43c398",53.115682,-4.047078],
  ["2427f0f5-4ca7-4727-a1b9-3176c30a506e",53.101470,-4.029164],
  ["f1626d0d-e6aa-4345-b820-514a6d749562",53.104815,-4.008407],
  ["76187fe7-2d70-452f-b89e-73526af374a4",53.114898,-3.997491],
  ["6bdcaadf-b74a-44f1-873a-a9eb90f28c52",53.137656,-4.010641],
  ["e508ee0c-6697-4020-af4c-6fceed42f4bd",53.147738,-4.000839],
  ["9475e721-65cc-42c4-81b6-474ac6a7bcbe",53.160168,-3.970333],
  ["109a6496-e045-4297-b886-ecb92781603d",53.166601,-3.985229],
  ["9586a624-be70-4d86-a97e-f405f04aea7c",53.174077,-3.963234],
  ["c5baa40f-9a15-46ee-8104-1e8563b5787b",53.182980,-3.966335],
  ["4ee708bb-ee86-492d-b745-c93c0c0542c7",53.194157,-3.953149],
] as const;
const three = [
  ["c72f54a6-7022-4569-8573-0cb476b24a50",56.796891,-5.003675],
  ["a4bf692f-2b58-463e-9960-a293e6c6a687",54.454263,-3.211682],
  welsh[0],
] as const;
export const LEGACY_COLLECTIONS = { welsh3000s: welsh, threepeaks: three };
export function reviewedCollectionCodes(id: string) {
  return Object.entries(LEGACY_COLLECTIONS).filter(([,entries]) => entries.some(row => row[0] === id.toLowerCase())).map(([code]) => code);
}
export async function verifiedLegacyCollection(code: keyof typeof LEGACY_COLLECTIONS): Promise<string[] | null> {
  const entries = LEGACY_COLLECTIONS[code];
  const rows = await executeEngineReadOnlyQuery<{id:string;lat:number;lon:number}>(
    "SELECT id::text,ST_Y(geom) AS lat,ST_X(geom) AS lon FROM public.mountains WHERE id=ANY($1::uuid[])",
    [entries.map(e => e[0])]);
  if (rows.length !== entries.length || entries.some(([id,lat,lon]) => {
    const r = rows.find(row => row.id === id);
    return !r || Math.abs(r.lat-lat) > 0.01 || Math.abs(r.lon-lon) > 0.01;
  })) return null;
  return entries.map(e => e[0]);
}
