export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function spawnSparks(
  pool: SparkParticle[],
  x: number,
  y: number,
  count: number,
  maxParticles: number
): void {
  for (let i = 0; i < count; i++) {
    if (pool.length >= maxParticles) pool.shift();
    const angle = Math.random() * Math.PI * 2;
    const speed = rand(0.6, 2.8);
    pool.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      age: 0,
      maxAge: rand(14, 32),
      size: rand(0.8, 2.2),
    });
  }
}

/** Advance simulation; velocities are in px/frame at ~60fps baseline. */
export function updateSparks(pool: SparkParticle[]): void {
  for (let i = pool.length - 1; i >= 0; i--) {
    const p = pool[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.12;
    p.age += 1;
    if (p.age >= p.maxAge) pool.splice(i, 1);
  }
}

export function sparkAlpha(p: SparkParticle): number {
  return 1 - p.age / p.maxAge;
}
