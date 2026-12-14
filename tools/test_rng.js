import test from 'node:test';
import assert from 'node:assert/strict';
import { Rng, hashSeed } from '../src/core/rng_core.js';

test('same seed produces identical sequence', () => {
  const a = new Rng(12345);
  const b = new Rng(12345);
  const seqA = Array.from({ length: 20 }, () => a.next());
  const seqB = Array.from({ length: 20 }, () => b.next());
  assert.deepEqual(seqA, seqB);
});

test('different seeds diverge', () => {
  const a = new Rng(1);
  const b = new Rng(2);
  const seqA = Array.from({ length: 10 }, () => a.next());
  const seqB = Array.from({ length: 10 }, () => b.next());
  assert.notDeepEqual(seqA, seqB);
});

test('next() stays in [0,1) and int() is inclusive and bounded', () => {
  const rng = new Rng('darksss');
  for (let i = 0; i < 500; i++) {
    const v = rng.next();
    assert.ok(v >= 0 && v < 1, `out of range: ${v}`);
  }
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const v = rng.int(3, 5);
    assert.ok(v === 3 || v === 4 || v === 5);
    seen.add(v);
  }
  assert.equal(seen.size, 3);
});

test('fork() gives independent stable sub-streams and does not disturb parent', () => {
  const p1 = new Rng(777);
  const p2 = new Rng(777);
  const layout1 = p1.fork('layout').next();
  const loot1 = p1.fork('loot').next();
  const layout2 = p2.fork('layout').next();
  assert.equal(layout1, layout2);
  assert.notEqual(layout1, loot1);
  // parent draw after forks equals a fresh run's first draw
  const fresh = new Rng(777);
  assert.equal(p1.next(), fresh.next());
});

test('pick() returns array members and chance() respects edges', () => {
  const rng = new Rng(42);
  const arr = ['a', 'b', 'c'];
  for (let i = 0; i < 50; i++) assert.ok(arr.includes(rng.pick(arr)));
  assert.equal(rng.chance(0), false);
  assert.equal(rng.chance(1), true);
});

test('hashSeed is stable and differs for different inputs', () => {
  assert.equal(hashSeed('123456'), hashSeed('123456'));
  assert.equal(hashSeed(123456), hashSeed(123456));
  assert.notEqual(hashSeed('123456'), hashSeed('654321'));
  assert.notEqual(hashSeed('abc'), hashSeed('abd'));
  assert.ok(Number.isInteger(hashSeed('x')) && hashSeed('x') >= 0);
});
