import dynastyData from "@/philippine-political-dynasties-network-2025.json";

/**
 * Headline counts for the homepage and docs, derived from the published dynasty file
 * so they stay aligned when the dataset changes.
 */
export function getDynastyHeadlineStats() {
  const network = dynastyData?.philippine_political_dynasties_network;
  const dynasties = network?.nodes?.dynasties ?? [];
  const nationalStats = network?.power_metrics?.national_statistics_2025 ?? {};

  const namedAreas = new Set();
  for (const dynasty of dynasties) {
    for (const region of dynasty.primary_regions ?? []) {
      namedAreas.add(region);
    }
    for (const label of Object.keys(dynasty.geographic_coordinates ?? {})) {
      namedAreas.add(label);
    }
  }

  const keyMembers = dynasties.reduce(
    (total, dynasty) => total + (dynasty.key_members?.length ?? 0),
    0
  );

  return {
    dynasties: dynasties.length,
    keyMembers,
    namedAreas: namedAreas.size,
    houseSeatsDynasticShare: nationalStats.congressional_dynastic_representation ?? null,
    houseSeatsDynasticShareSource:
      nationalStats.congressional_dynastic_representation_source ?? null,
  };
}

/** Four-up stats row on the Next.js homepage. */
export function getHomepageStatsRow() {
  const stats = getDynastyHeadlineStats();
  return [
    { number: String(stats.dynasties), label: "Dynasties in Dataset" },
    { number: String(stats.keyMembers), label: "Key Members Named" },
    { number: String(stats.namedAreas), label: "Named Areas" },
    {
      number: stats.houseSeatsDynasticShare ?? "—",
      label: "House Seats Dynastic (2019)",
    },
  ];
}