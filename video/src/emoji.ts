/**
 * Keyword → emoji, for the script (C) and emoji-pop (D) formats. Deliberately
 * plain and positive: nothing for violence, death, illness or religion-specific
 * symbols, so an emoji never lands badly on a sensitive clip.
 */
const MAP: Record<string, string> = {
  // money & work
  money: "💰", cash: "💵", dollar: "💵", dollars: "💵", million: "💰", millions: "💰", billion: "💰", billions: "💰",
  rich: "🤑", wealth: "💎", wealthy: "💎", invest: "📈", investing: "📈", investment: "📈", investor: "📈", investors: "📈",
  stock: "📈", stocks: "📈", market: "📊", markets: "📊", economy: "📊", price: "🏷️", prices: "🏷️", tax: "🧾", taxes: "🧾",
  business: "💼", company: "🏢", companies: "🏢", startup: "🚀", ceo: "👔", boss: "👔", job: "💼", jobs: "💼", work: "💼",
  career: "💼", salary: "💵", bank: "🏦", debt: "💳", crypto: "🪙", bitcoin: "🪙", deal: "🤝", sell: "🏷️", buy: "🛒",
  // tech
  ai: "🤖", robot: "🤖", robots: "🤖", computer: "💻", tech: "💻", technology: "💻", internet: "🌐", phone: "📱",
  phones: "📱", app: "📱", apps: "📱", data: "📊", code: "👨‍💻", software: "💻", algorithm: "⚙️", video: "🎥", camera: "📷",
  rocket: "🚀", space: "🚀", mars: "🪐", moon: "🌙", planet: "🌍", science: "🔬", scientist: "🔬", scientists: "🔬",
  research: "🔬", study: "📚", studies: "📚", experiment: "🧪",
  // mind
  brain: "🧠", mind: "🧠", think: "🤔", thinking: "🤔", thought: "💭", thoughts: "💭", idea: "💡", ideas: "💡",
  smart: "🧠", learn: "📚", learning: "📚", school: "🏫", college: "🎓", university: "🎓", teacher: "🍎", book: "📖",
  books: "📖", read: "📖", reading: "📖", write: "✍️", writing: "✍️", question: "❓", questions: "❓", secret: "🤫",
  secrets: "🤫", truth: "✅", true: "✅", wrong: "❌", mistake: "❌", mistakes: "❌", lie: "🤥", lies: "🤥",
  problem: "🧩", problems: "🧩", solution: "💡", answer: "💡", focus: "🎯", goal: "🎯", goals: "🎯", habit: "🔁",
  habits: "🔁", dream: "💭", dreams: "💭", sleep: "😴", tired: "🥱", stress: "😮‍💨", calm: "😌", happy: "😊",
  happiness: "😊", joy: "😄", laugh: "😂", funny: "😂", crazy: "🤯", insane: "🤯", wild: "🤯", shocked: "😮",
  surprise: "😮", afraid: "😬", scared: "😬", fear: "😬", angry: "😤", sad: "😢", cry: "😢", crying: "😢",
  // people & life
  love: "❤️", heart: "❤️", kindness: "🤗", friend: "🤝", friends: "🤝", friendship: "🤝", family: "👨‍👩‍👧",
  kids: "🧒", kid: "🧒", children: "🧒", child: "🧒", baby: "👶", mom: "👩", mother: "👩", dad: "👨", father: "👨",
  parents: "👨‍👩‍👧", marriage: "💍", married: "💍", wedding: "💍", wife: "💍", husband: "💍", dating: "🌹",
  team: "👥", people: "👥", community: "👥", world: "🌍", country: "🗺️", city: "🏙️", home: "🏠", house: "🏠",
  travel: "✈️", trip: "✈️", car: "🚗", cars: "🚗", drive: "🚗", time: "⏰", clock: "⏰", today: "📅", future: "🔮",
  history: "📜", past: "⏳", year: "📅", years: "📅", win: "🏆", winning: "🏆", won: "🏆", champion: "🏆",
  success: "🏆", successful: "🏆", fail: "📉", failure: "📉", power: "⚡", energy: "⚡",
  strong: "💪", strength: "💪", grow: "🌱", growth: "🌱", change: "🔄", start: "🏁", fast: "⚡", slow: "🐢",
  huge: "🐘", small: "🤏", tiny: "🤏", best: "🥇", first: "🥇", number: "🔢", free: "🆓", new: "✨",
  hope: "🌅", grateful: "🙏", thank: "🙏", thanks: "🙏", gratitude: "🙏", peace: "🕊️", quiet: "🤫", listen: "👂",
  listening: "👂", talk: "🗣️", talking: "🗣️", voice: "🗣️", speak: "🗣️", conversation: "💬", story: "📖",
  stories: "📖", news: "📰", vote: "🗳️", election: "🗳️", law: "⚖️", court: "⚖️", judge: "⚖️",   rules: "📏", government: "🏛️", president: "🏛️", leader: "🧭", leaders: "🧭",
  // body, food, sport, fun
  health: "🍏", healthy: "🍏", exercise: "🏋️", workout: "🏋️", gym: "🏋️", run: "🏃", running: "🏃", walk: "🚶",
  food: "🍽️", eat: "🍽️", eating: "🍽️", coffee: "☕", pizza: "🍕", cook: "🍳", cooking: "🍳", water: "💧",
  sport: "🏟️", sports: "🏟️", game: "🎮", games: "🎮", football: "🏈", soccer: "⚽", basketball: "🏀",
  baseball: "⚾", music: "🎵", song: "🎵", songs: "🎵", movie: "🎬", movies: "🎬", film: "🎬", actor: "🎭",
  actors: "🎭", star: "⭐", stars: "⭐", famous: "🌟", fan: "🙌", fans: "🙌", party: "🎉", fun: "🎉",
  dog: "🐶", dogs: "🐶", cat: "🐱", cats: "🐱", animal: "🐾", animals: "🐾", nature: "🌿", tree: "🌳",
  ocean: "🌊", sun: "☀️", weather: "🌦️", climate: "🌍", fire: "🔥", hot: "🔥", cold: "🥶", ice: "🧊",
  light: "💡", gold: "🥇", diamond: "💎", key: "🔑", door: "🚪", gift: "🎁", magic: "✨", wow: "🤯",
  yes: "👍", never: "🙅", always: "♾️", amazing: "🤩", incredible: "🤩",
  beautiful: "😍", perfect: "👌", important: "❗", danger: "⚠️", risk: "⚠️", warning: "⚠️", safe: "🛡️", safety: "🛡️",
};

const norm = (w: string) => w.toLowerCase().replace(/[’']s$/, "").replace(/[^a-z]/g, "");

/** The emoji for one spoken word, or undefined. */
export function emojiFor(word: string): string | undefined {
  const w = norm(word);
  if (w.length < 2) return undefined;
  if (MAP[w]) return MAP[w];
  for (const suffix of ["ing", "ed", "es", "s", "ly"]) {
    if (w.length > suffix.length + 2 && w.endsWith(suffix)) {
      const base = w.slice(0, -suffix.length);
      if (MAP[base]) return MAP[base];
      if (MAP[base + "e"]) return MAP[base + "e"];
    }
  }
  return undefined;
}

/**
 * Which word indexes get an emoji: keywords, at least `gap` seconds apart and
 * never the same emoji twice in a row.
 */
export function emojiMoments(words: { text: string; start: number }[], gap: number): Map<number, string> {
  const out = new Map<number, string>();
  let last = -Infinity;
  let lastEmoji = "";
  words.forEach((w, i) => {
    const e = emojiFor(w.text);
    if (!e || e === lastEmoji || w.start - last < gap) return;
    out.set(i, e);
    last = w.start;
    lastEmoji = e;
  });
  return out;
}

/** One emoji for a title (first keyword), with a fallback by category. */
export function titleEmoji(title: string, category?: string): string {
  for (const w of title.split(/\s+/)) {
    const e = emojiFor(w);
    if (e) return e;
  }
  const c = (category ?? "").toLowerCase();
  if (c.includes("news")) return "📰";
  if (c.includes("business") || c.includes("money")) return "💰";
  if (c.includes("tech")) return "🤖";
  if (c.includes("comedy") || c.includes("entertain")) return "😂";
  if (c.includes("history")) return "📜";
  if (c.includes("philosophy")) return "🤔";
  if (c.includes("lifestyle") || c.includes("health")) return "🌱";
  return "🎧";
}

export const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji"';
