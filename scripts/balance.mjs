// Simulates the seeded levels and the coin economy with bot players, so the
// difficulty curve and upgrade prices can be tuned without playing.
// Usage: npm run balance [-- maxLevel]
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const gen = await server.ssrLoadModule('/src/run/levelGen.ts');
  const eco = await server.ssrLoadModule('/src/meta/economy.ts');
  const { createRng } = await server.ssrLoadModule('/src/util/rng.ts');
  const max = Number(process.argv[2] ?? 30);
  const road = { left: 50, right: 490 };
  const rng = createRng(12345);
  const U = (a, b) => a + rng() * (b - a);

  // Bots: chance of picking the better gate, and how much saws/holes take.
  const BOTS = {
    casual: { pick: 0.8, saw: [0.03, 0.22], hole: [0, 0.14] },
    good: { pick: 0.92, saw: [0, 0.1], hole: [0, 0.05] },
  };

  function play(def, bot, start) {
    let n = start;
    const gates = def.segments.length;
    let seen = 0;
    for (const s of def.segments) {
      seen++;
      if (s.kind === 'gates') {
        const a = gen.applyGate(n, s.left);
        const b = gen.applyGate(n, s.right);
        const best = Math.max(a, b);
        const worst = Math.min(a, b);
        n = rng() < bot.pick ? best : worst;
      } else if (s.kind === 'enemy') n -= s.count;
      else if (s.kind === 'saw') n -= Math.max(1, Math.round(n * U(...bot.saw)));
      else n -= Math.round(n * U(...bot.hole));
      if (n <= 0) return { won: false, mult: 1, arrived: 0, progress: seen / gates };
    }
    const { mult } = gen.climbLadder(n, def.ladder);
    return { won: true, mult, arrived: n, progress: 1 };
  }

  // ---- per-level curve -----------------------------------------------------
  const N = 400;
  console.log('Level curve (no upgrades / casual with +25 start)');
  console.log('lvl diff  hard  par   e/s/h  | casual win% avgX | good win% avgX | casual+25 win% avgX');
  for (let l = 1; l <= max; l++) {
    const d = gen.generateLevel(l, road);
    const h = { enemy: 0, saw: 0, hole: 0 };
    for (const s of d.segments) if (s.kind in h) h[s.kind]++;
    const stat = (bot, start) => {
      let w = 0, m = 0;
      for (let i = 0; i < N; i++) { const r = play(d, bot, start); if (r.won) { w++; m += r.mult; } }
      return `${String(Math.round((w / N) * 100)).padStart(4)}% ${(w ? m / w : 0).toFixed(1).padStart(4)}`;
    };
    console.log(
      `${String(l).padStart(3)} ${d.difficulty.toFixed(2)} ${d.hard ? ' HARD' : '     '} ${String(d.par).padStart(5)} ${h.enemy}/${h.saw}/${h.hole}  |   ${stat(BOTS.casual, 10)}  |  ${stat(BOTS.good, 10)} |  ${stat(BOTS.casual, 35)}`,
    );
  }

  // ---- economy: a casual bot plays in order and buys the cheapest upgrade ----
  console.log('\nEconomy (casual bot, buys cheapest upgrade it can afford)');
  const save = { level: 1, coins: 0, start: 0, coin: 0, runs: 0 };
  const log = [];
  const milestones = new Set([5, 10, 15, 20, 30, 40, 50]);
  while (save.level <= 50 && save.runs < 2000) {
    const d = gen.generateLevel(save.level, road);
    const r = play(d, BOTS.casual, gen.START_COUNT + eco.startBonus(save.start));
    save.runs++;
    save.coins += r.won ? eco.winCoins(save.level, r.mult, save.coin) : eco.lossCoins(save.level, r.progress, save.coin);
    for (;;) {
      const cs = eco.upgradeCost('start', save.start);
      const cc = eco.upgradeCost('coins', save.coin);
      const opts = [cs != null && ['start', cs], cc != null && ['coins', cc]].filter(Boolean).sort((a, b) => a[1] - b[1]);
      if (!opts.length || opts[0][1] > save.coins) break;
      save.coins -= opts[0][1];
      if (opts[0][0] === 'start') save.start++; else save.coin++;
      log.push(`  run ${save.runs} (lvl ${save.level}): ${opts[0][0]} -> ${opts[0][0] === 'start' ? save.start : save.coin} for ${opts[0][1]}`);
    }
    if (r.won) {
      if (milestones.has(save.level)) {
        console.log(`  reached lvl ${save.level} after ${save.runs} runs · start +${eco.startBonus(save.start)} · coins x${eco.coinMultiplier(save.coin).toFixed(1)} · bank ${save.coins}`);
      }
      save.level++;
    }
  }
  console.log('\nFirst purchases:\n' + log.slice(0, 8).join('\n'));
  console.log('\nUpgrade prices:');
  for (const id of ['start', 'coins']) {
    const prices = [];
    for (let i = 0; i < eco.UPGRADES[id].maxLevel; i++) prices.push(eco.upgradeCost(id, i));
    console.log(`  ${id}: ${prices.join(', ')}`);
  }
} finally {
  await server.close();
}
