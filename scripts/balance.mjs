// Simulates the seeded levels and the coin economy with bot players, so the
// difficulty curve, perk prices and RNG (crits, "?" gates, jackpots) can be
// tuned without playing.
// Usage: npm run balance [-- maxLevel]
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const gen = await server.ssrLoadModule('/src/run/levelGen.ts');
  const eco = await server.ssrLoadModule('/src/meta/economy.ts');
  const { fmt } = await server.ssrLoadModule('/src/util/format.ts');
  const { createRng } = await server.ssrLoadModule('/src/util/rng.ts');
  const max = Number(process.argv[2] ?? 30);
  const road = { left: 50, right: 490 };
  const rng = createRng(12345);
  const U = (a, b) => a + rng() * (b - a);

  // Bots: chance of picking the better gate, how much saws/holes take, and
  // how often they gamble on a "?" gate.
  const BOTS = {
    casual: { pick: 0.8, saw: [0.03, 0.22], hole: [0, 0.14], laser: [0.05, 0.25], ice: [0, 0.08], blackhole: [0.02, 0.18], meteor: [0, 0.06], coins: 0.6, gamble: 0.5, dodge: 0.35, grab: 0.6, shot: [0.02, 0.12], slam: [0.08, 0.2] },
    good: { pick: 0.92, saw: [0, 0.1], hole: [0, 0.05], laser: [0, 0.12], ice: [0, 0.03], blackhole: [0, 0.08], meteor: [0, 0.02], coins: 0.9, gamble: 0.4, dodge: 0.7, grab: 0.85, shot: [0, 0.05], slam: [0.04, 0.1] },
  };
  const NO_PERKS = { start: 0, coins: 0, critChance: 0, critPower: 0, luck: 0 };

  function gate(n, g, perks, stats) {
    if (g.op === '?') {
      const m = eco.rollMystery(rng, perks.luck);
      if (m.jackpot) stats.jackpots++;
      return m.op === 'x' ? n * m.value : Math.floor(n / m.value);
    }
    const after = gen.applyGate(n, g);
    if (after > n && rng() < eco.critChance(perks.critChance)) {
      stats.crits++;
      return Math.round(n + (after - n) * eco.critPower(perks.critPower));
    }
    return after;
  }

  function play(def, bot, start, perks = NO_PERKS, stats = { crits: 0, jackpots: 0 }) {
    let n = start;
    let roadCoins = 0;
    const total = def.segments.length;
    let seen = 0;
    const loss = (range) => Math.max(1, Math.round(n * U(...range)));
    // Power-ups: a grabbed one covers the next segment it helps with.
    let power = null;
    const segs = [...def.segments].sort((a, b) => a.y - b.y);
    for (const s of segs) {
      seen++;
      if (s.kind === 'power') {
        if (rng() < bot.grab) power = s.type;
        continue;
      }
      // Weapons only make a level easier; the sim leaves them out (conservative).
      if (s.kind === 'weapon') continue;
      if (power && s.kind !== 'gates' && s.kind !== 'coin') {
        const helps = power === 'shield' || power === 'giant' ? s.kind !== 'enemy' || power === 'giant' : power === 'flame' && s.kind === 'enemy';
        if (helps) {
          power = null;
          continue;
        }
      }
      if (s.kind === 'coin') {
        if (rng() < bot.coins) roadCoins++;
        continue;
      }
      if (s.kind === 'gates') {
        const sides = [s.left, s.right];
        const mystery = sides.find((g) => g.op === '?');
        if (mystery && rng() < bot.gamble) n = gate(n, mystery, perks, stats);
        else {
          const known = sides.filter((g) => g.op !== '?');
          const ranked = known.sort((a, b) => gen.applyGate(n, b) - gen.applyGate(n, a));
          const g = rng() < bot.pick || ranked.length === 1 ? ranked[0] : ranked[ranked.length - 1];
          const before = n;
          n = gate(n, g, perks, stats);
          if (power === 'clone' && n > before) {
            n += n - before;
            power = null;
          }
        }
      } else if (s.kind === 'enemy') {
        if (s.type === 'shooter') n -= loss(bot.shot);
        else if (!(s.type === 'brute' && rng() < bot.dodge)) n -= s.count;
      }
      else if (s.kind === 'saw' || s.kind === 'spinner') n -= loss(bot.saw);
      else if (s.kind === 'laser') n -= loss(bot.laser);
      else if (s.kind === 'ice') n -= loss(bot.ice);
      else if (s.kind === 'blackhole') n -= loss(bot.blackhole);
      else n -= Math.round(n * U(...bot.hole));
      if (n <= 0) return { won: false, mult: 1, arrived: 0, progress: seen / total, roadCoins };
    }
    for (const _ of def.meteors) n -= Math.round(n * U(...bot.meteor));
    let chest = false;
    if (def.boss) {
      n = Math.round((n - def.boss.hp) * (1 - U(...bot.slam)));
      chest = n > 0;
    }
    if (n <= 0) return { won: false, mult: 1, arrived: 0, progress: 1, roadCoins };
    const { mult } = gen.climbLadder(n, def.ladder);
    return { won: true, mult, arrived: n, progress: 1, roadCoins, chest };
  }

  // ---- per-level curve -----------------------------------------------------
  const N = 400;
  console.log('Level curve, no perks (start 10)');
  console.log('lvl biome  event     diff  hard    par  e/s/h/b ? | casual win% avgX | good win% avgX');
  for (let l = 1; l <= max; l++) {
    const d = gen.generateLevel(l, road);
    const h = { enemy: 0, saw: 0, hole: 0, biome: 0 };
    let q = 0;
    for (const s of d.segments) {
      if (s.kind in h) h[s.kind]++;
      else if (!['gates', 'coin'].includes(s.kind)) h.biome++;
      if (s.kind === 'gates' && (s.left.op === '?' || s.right.op === '?')) q++;
    }
    const stat = (bot, start) => {
      let w = 0, m = 0;
      for (let i = 0; i < N; i++) { const r = play(d, bot, start); if (r.won) { w++; m += r.mult; } }
      return `${String(Math.round((w / N) * 100)).padStart(4)}% ${(w ? m / w : 0).toFixed(1).padStart(4)}`;
    };
    console.log(
      `${String(l).padStart(3)} ${d.biome.padEnd(6)} ${d.event.padEnd(9)} ${d.difficulty.toFixed(2)} ${d.hard ? ' HARD' : '     '} ${fmt(d.par).padStart(6)} ${h.enemy}/${h.saw}/${h.hole}/${h.biome} ${q} |   ${stat(BOTS.casual, 10)}  |  ${stat(BOTS.good, 10)}`,
    );
  }

  // ---- economy: a casual bot plays in order and buys the cheapest perk ------
  console.log('\nEconomy (casual bot, buys the cheapest unlocked perk it can afford)');
  const save = { level: 1, coins: 0, xp: 0, runs: 0, perks: { ...NO_PERKS } };
  const log = [];
  const stats = { crits: 0, jackpots: 0 };
  const milestones = new Set([3, 5, 10, 15, 20, 25, 30, 40, 50]);
  let window = { runs: 0, wins: 0, mult: 0, best: 0 };
  while (save.level <= 50 && save.runs < 3000) {
    const pl = eco.playerLevelOf(save.xp).level;
    const start = eco.startCrowd(save.perks.start, pl);
    const d = gen.generateLevel(save.level, road, gen.levelScale(start));
    const r = play(d, BOTS.casual, start, save.perks, stats);
    save.runs++;
    window.runs++;
    if (r.won) { window.wins++; window.mult += r.mult; window.best = Math.max(window.best, r.arrived); }
    save.coins += Math.round(r.roadCoins * eco.roadCoinValue(save.level) * eco.coinMultiplier(save.perks.coins));
    if (r.chest) save.coins += Math.round(eco.chestCoins(save.level, rng()) * eco.coinMultiplier(save.perks.coins));
    save.coins += r.won ? eco.winCoins(save.level, r.mult, save.perks.coins, pl) : eco.lossCoins(save.level, r.progress, save.perks.coins, pl);
    save.xp += r.won ? eco.winXp(save.level, r.mult) : eco.lossXp(save.level, r.progress);
    for (;;) {
      const plNow = eco.playerLevelOf(save.xp).level;
      const opts = eco.UPGRADE_IDS
        .filter((id) => eco.UPGRADES[id].unlockAt <= plNow)
        .map((id) => [id, eco.upgradeCost(id, save.perks[id])])
        .filter(([, c]) => c != null)
        .sort((a, b) => a[1] - b[1]);
      if (!opts.length || opts[0][1] > save.coins) break;
      const [id, cost] = opts[0];
      save.coins -= cost;
      save.perks[id]++;
      log.push(`  run ${save.runs} (lvl ${save.level}): ${id} -> ${save.perks[id]} for ${fmt(cost)}`);
    }
    if (r.won) {
      if (milestones.has(save.level)) {
        const p = save.perks;
        console.log(
          `  lvl ${String(save.level).padStart(2)} after ${String(save.runs).padStart(3)} runs · P${eco.playerLevelOf(save.xp).level} · start ${fmt(eco.startCrowd(p.start, eco.playerLevelOf(save.xp).level))} · perks s${p.start} c${p.coins} cc${p.critChance} cp${p.critPower} l${p.luck} · win ${Math.round((window.wins / window.runs) * 100)}% avgX ${(window.mult / Math.max(1, window.wins)).toFixed(1)} best ${fmt(window.best)} · bank ${fmt(save.coins)}`,
        );
        window = { runs: 0, wins: 0, mult: 0, best: 0 };
      }
      save.level++;
    }
  }
  console.log(`  crits ${stats.crits}, jackpots ${stats.jackpots} over ${save.runs} runs`);
  console.log('\nFirst purchases:\n' + log.slice(0, 10).join('\n'));
  console.log('\nPerk prices:');
  for (const id of eco.UPGRADE_IDS) {
    const prices = [];
    for (let i = 0; i < eco.UPGRADES[id].maxLevel; i++) prices.push(fmt(eco.upgradeCost(id, i)));
    console.log(`  ${id}: ${prices.join(', ')}`);
  }
} finally {
  await server.close();
}
