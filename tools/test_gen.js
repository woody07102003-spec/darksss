import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBiome, validateArena } from '../src/core/gen_core.js';
import { BIOMES, ENEMY_TYPES } from '../src/core/data_core.js';

test('biome generation is deterministic for a seed', () => {
  const a = JSON.stringify(generateBiome('123456', 0));
  const b = JSON.stringify(generateBiome('123456', 0));
  assert.equal(a, b);
});

test('different seeds produce different biomes', () => {
  const a = JSON.stringify(generateBiome('123456', 1));
  const b = JSON.stringify(generateBiome('123457', 1));
  assert.notEqual(a, b);
});

test('biome structure: 4-6 combat arenas, miniboss, boss; all three biomes differ', () => {
  const names = new Set();
  for (let biome = 0; biome < 3; biome++) {
    const b = generateBiome('991122', biome);
    names.add(b.name);
    assert.equal(b.index, biome);
    assert.ok(b.arenaCount >= 4 && b.arenaCount <= 6, `arenaCount=${b.arenaCount}`);
    assert.equal(b.arenas.length, b.arenaCount + 2);
    assert.equal(b.arenas[b.arenas.length - 1].kind, 'boss');
    assert.equal(b.arenas[b.arenas.length - 2].kind, 'miniboss');
    for (let i = 0; i < b.arenaCount; i++) {
      const a = b.arenas[i];
      assert.equal(a.kind, 'combat');
      assert.equal(a.index, i);
      assert.ok(a.hasChest, 'combat arena has chest');
      assert.ok(a.spawns.length >= 2 && a.spawns.length <= 5, `spawns=${a.spawns.length}`);
      for (const s of a.spawns) {
        assert.ok(BIOMES[biome].pool.includes(s.type), `bad spawn type ${s.type}`);
      }
      assert.ok(a.hazards.length >= 1 && a.hazards.length <= 3, `hazards=${a.hazards.length}`);
      for (const h of a.hazards) assert.ok(['spikes', 'saw', 'press'].includes(h.type));
    }
    const mini = b.arenas[b.arenaCount];
    assert.equal(mini.spawns[0].type, 'warden');
    assert.equal(b.arenas[b.arenaCount + 1].kind, 'boss');
    for (let i = 0; i <= b.arenaCount; i++) assert.ok(validateArena(b.arenas[i]), `invalid arena ${i}`);
  }
  assert.equal(names.size, 3);
});

test('hazards and spawns stay inside arena bounds and away from the bonfire', () => {
  for (const seed of ['1', '2', '3', 'alpha', 'omega']) {
    for (let biome = 0; biome < 3; biome++) {
      const b = generateBiome(seed, biome);
      for (const a of b.arenas) {
        for (const h of a.hazards) {
          if (h.type === 'spikes') {
            assert.ok(h.x >= 360 && h.x + h.w <= a.width - 120, 'spikes bounds');
          } else if (h.type === 'saw') {
            assert.ok(h.x1 >= 360 && h.x2 <= a.width - 120 && h.x2 > h.x1, 'saw bounds');
            assert.ok(h.r >= 20 && h.r <= 34);
          } else if (h.type === 'press') {
            assert.ok(h.x >= 360 && h.x + h.w / 2 <= a.width - 120, 'press bounds');
            assert.ok(h.period >= 2 && h.period <= 3.2);
          }
        }
        for (const s of a.spawns) {
          assert.ok(s.x >= 380 && s.x <= a.width - 60, `spawn x ${s.x} in ${a.width}`);
        }
        for (const p of a.platforms) {
          assert.ok(p.x >= 0 && p.x + p.w <= a.width && p.y > 40 && p.y < 200);
        }
        assert.equal(a.triggerX, a.spawnX + 240);
      }
    }
  }
});

test('seed sweep: 300 seeds, zero invalid arenas, hazard variety', () => {
  const seen = { spikes: 0, saw: 0, press: 0 };
  const hashes = new Set();
  let arenaCount = 0;
  for (let i = 0; i < 300; i++) {
    const seed = String(100000 + i * 7919);
    const b = generateBiome(seed, i % 3);
    hashes.add(JSON.stringify(b));
    for (const a of b.arenas) {
      arenaCount++;
      assert.ok(validateArena(a), `invalid arena seed=${seed} biome=${i % 3} idx=${a.index}`);
      for (const h of a.hazards) seen[h.type]++;
    }
  }
  assert.equal(hashes.size, 300, 'all seeds yield distinct biomes');
  assert.ok(seen.spikes > 100 && seen.saw > 100 && seen.press > 50, JSON.stringify(seen));
  assert.ok(arenaCount > 300 * 5, `arenaCount=${arenaCount}`);
});

test('each biome provides at least one weapon altar', () => {
  for (let biome = 0; biome < 3; biome++) {
    for (const seed of ['11', '22', '33']) {
      const b = generateBiome(seed, biome);
      assert.ok(b.arenas.some(a => a.hasAltar), `no altar biome=${biome} seed=${seed}`);
    }
  }
});

test('enemy roster types exist in data', () => {
  assert.deepEqual([...ENEMY_TYPES].sort(), ['hound', 'husk', 'sentinel', 'spitter']);
});
