// Visual explainer template: tension hook -> micro-intro -> zoomed brief + sketch markers -> world map arc -> takeaway CTA.
export const LANG = "en";

export const DATA = {
  kicker: "GLOBAL INFRASTRUCTURE · BRIEFING #01",
  hookTop: "99% OF DATA CROSSES",
  hookAccent: "THE OCEAN FLOOR",
  hookFacts: [
    "550+ active submarine cable systems",
    "1.4 million km laid across ocean basins",
    "Hair-thin glass fibers carry continents apart",
  ],
  introYears: ["1956", "1988", "2005", "2026"],
  introStamp: "SUBSEA NETWORK · CASE #01",
  brief: {
    header: "ENGINEERING BRIEF",
    meta: "DEEP-SEA FIBER · ATLANTIC CROSSING",
    headline: "1.4 Million Kilometers Undersea",
    body: "Satellites handle under one percent of transoceanic traffic. Almost every video call, bank wire, and map tile travels through pressurized glass strands on the seabed.",
    statLabel: "GLOBAL ROUTE LENGTH",
    statValue: "1.4 MILLION KM",
  },
  map: {
    kicker: "TRANSATLANTIC BACKBONE",
    title: "New York to London Latency Corridor",
    routeLabel: "NEW YORK  ->  LONDON (~5,580 KM)",
    note: "Natural Earth 110m CC0 topology via /_lib/world-110m.json",
  },
  cta: {
    kicker: "DATA REALITY CHECK",
    numberLabel: "SUBSEA SHARE OF INTERCONTINENTAL TRAFFIC",
    targetPct: 99,
    title: "What happens if an undersea trunk snaps?",
    body: "Routing shifts across alternate ocean corridors in milliseconds — share the infrastructure story you would open next.",
  },
};

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;
export const BPM = 112;
export const BEAT = 0.5;
export const PROG = "calm";

export const T_INTRO = 3.2;
export const T_BRIEF = 4.5;
export const T_MAP = 9.0;
export const END = 13.0;
export const DURATION = 16.0;
export const POSTER = 0.8;
export const MUSIC_UP = DURATION - 1.0;
export const CAPTION_TOP = 1460;
export const CAPTION_STYLE = "strip";

// Voice-over lines + synthesized procedural SFX cues (see lib/sfx.mjs)
export const LINES = [
  { at: 0.2, until: 3.0, text: "Ninety-nine percent of international internet data travels across the ocean floor, not space." },
  { at: 4.7, until: 8.8, text: "More than one point four million kilometers of submarine fiber link every continent underwater." },
  { at: 9.2, until: 12.8, text: "From New York to London, light pulses cross the Atlantic in tens of milliseconds." },
  { at: 13.2, until: 15.6, text: "What hidden engineering story should we map next? Drop your topic in the comments." },
  { at: 3.24, sfx: "telex", volume: 0.45 },
  { at: 3.85, sfx: "stamp", volume: 0.5 },
  { at: 5.4, sfx: "marker", volume: 0.4 },
  { at: 9.4, sfx: "whoosh", volume: 0.35 },
];
