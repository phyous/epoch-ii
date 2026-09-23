import type { City, TradeRoute, Unit } from './types';
import { UNIT_TYPES } from './types';

export function canEstablishRoute(from: City, to: City): string | null {
  if (from.id === to.id) return 'Pick a different city.';
  if (from.civId !== to.civId) {
    // foreign trade allowed for bonus but smaller
  }
  if (!Array.isArray(from.tradeRoutes)) from.tradeRoutes = [];
  if (from.tradeRoutes.some((r) => r.toCityId === to.id)) {
    return 'Route already exists.';
  }
  if (from.tradeRoutes.length >= 3) return 'City already has 3 routes.';
  const dist = Math.hypot(from.x - to.x, from.y - to.y);
  if (dist < 3) return 'Destination too close.';
  return null;
}

export function establishRoute(
  from: City,
  to: City,
  turn: number,
  caravan: Unit
): TradeRoute | null {
  const err = canEstablishRoute(from, to);
  if (err) return null;
  const ut = UNIT_TYPES.find((u) => u.id === caravan.typeId);
  if (!ut?.caravan) return null;
  const route: TradeRoute = {
    fromCityId: from.id,
    toCityId: to.id,
    establishedTurn: turn,
  };
  from.tradeRoutes.push(route);
  return route;
}

export function tradeRouteBonus(city: City, cities: City[]): number {
  let bonus = 0;
  let routes = Array.isArray(city.tradeRoutes) ? city.tradeRoutes : [];
  if (!Array.isArray(city.tradeRoutes)) {
    try {
      city.tradeRoutes = routes;
    } catch {
      /* non-writable */
    }
    if (!Array.isArray(city.tradeRoutes)) {
      try {
        Object.defineProperty(city, 'tradeRoutes', {
          value: routes,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } catch {
        /* ignore */
      }
      routes = Array.isArray(city.tradeRoutes) ? city.tradeRoutes : routes;
    } else {
      routes = city.tradeRoutes;
    }
  }
  for (const r of routes) {
    const dest = cities.find((c) => c.id === r.toCityId);
    if (!dest) continue;
    const dist = Math.hypot(city.x - dest.x, city.y - dest.y);
    const foreign = dest.civId !== city.civId ? 1.5 : 1;
    bonus += Math.floor((2 + dist * 0.15) * foreign);
  }
  return bonus;
}

export function pruneBrokenRoutes(cities: City[]): void {
  const ids = new Set(cities.map((c) => c.id));
  for (const c of cities) {
    let routes = Array.isArray(c.tradeRoutes) ? c.tradeRoutes : [];
    if (!Array.isArray(c.tradeRoutes)) {
      try {
        c.tradeRoutes = routes;
      } catch {
        try {
          Object.defineProperty(c, 'tradeRoutes', {
            value: routes,
            writable: true,
            enumerable: true,
            configurable: true,
          });
        } catch {
          /* ignore */
        }
      }
      routes = Array.isArray(c.tradeRoutes) ? c.tradeRoutes : routes;
    }
    c.tradeRoutes = routes.filter((r) => ids.has(r.toCityId));
  }
}
