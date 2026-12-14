// Hitbox math & damage helpers shared by player, enemies and projectiles. No DOM.

export function rectsOverlap(a, b) {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

// Entity feet are at y = 0, body extends upward to bodyH.
export function bodyBox(entity, bodyW, bodyH) {
  return { x1: entity.x - bodyW / 2, x2: entity.x + bodyW / 2, y1: 0, y2: bodyH };
}

export function meleeBox(x, facing, hitOffset, reach, y1 = 6, y2 = 62) {
  if (facing >= 0) return { x1: x + hitOffset, x2: x + hitOffset + reach, y1, y2 };
  return { x1: x - hitOffset - reach, x2: x - hitOffset, y1, y2 };
}

export function mitigate(amount, armorPct = 0) {
  const a = Math.max(0, Math.min(90, armorPct || 0));
  return Math.max(1, Math.round(amount * (1 - a / 100)));
}
