// Knockout bracket of an edition (Phase 2 brief §2.9): archive matches and
// supplementary results of each round, two legs joined into one tie, the
// aggregate, shootouts and who went through. A winner is shown only when the
// record says so or the scores decide it — never guessed.
import { KO_ROUNDS, parseStage } from './stage'

export interface KoGame {
  id: string
  kind: 'archive' | 'supplementary'
  stage: string | null
  home: string
  away: string
  hs: number | null
  as: number | null
  hp: number | null
  ap: number | null
  date: string | null
  qualified?: string | null
}

export interface Tie {
  key: string
  teams: [string, string]
  legs: KoGame[]
  /** Goals over all legs from teams[0]'s and teams[1]'s side, when all known. */
  aggregate: [number, number] | null
  qualified: string | null
}
export interface Round {
  round: string
  ties: Tie[]
}

export function buildBracket(games: KoGame[]): Round[] {
  const rounds = new Map<string, Map<string, Tie>>()
  for (const g of games) {
    const p = parseStage(g.stage)
    if (p.type !== 'knockout') continue
    const pair = [g.home, g.away].sort() as [string, string]
    const key = `${p.ko}|${pair.join('|')}`
    const r = rounds.get(p.ko) ?? new Map<string, Tie>()
    const tie = r.get(key) ?? {
      key,
      teams: [g.home, g.away] as [string, string],
      legs: [],
      aggregate: null,
      qualified: null,
    }
    tie.legs.push(g)
    r.set(key, tie)
    rounds.set(p.ko, r)
  }
  const out: Round[] = []
  for (const round of KO_ROUNDS) {
    const r = rounds.get(round)
    if (!r) continue
    const ties = [...r.values()].map((t) => {
      t.legs.sort((x, y) => (x.date ?? '').localeCompare(y.date ?? ''))
      const [a, b] = t.teams
      const known = t.legs.every((l) => l.hs != null && l.as != null)
      if (known) {
        let ga = 0
        let gb = 0
        for (const l of t.legs) {
          ga += l.home === a ? l.hs! : l.as!
          gb += l.home === a ? l.as! : l.hs!
        }
        t.aggregate = [ga, gb]
      }
      const explicit = t.legs.find((l) => l.qualified)?.qualified ?? null
      if (explicit) t.qualified = explicit
      else if (t.aggregate) {
        const [ga, gb] = t.aggregate
        if (ga !== gb) t.qualified = ga > gb ? a : b
        else {
          // Level: a shootout in the last leg decides; otherwise unknown
          // (away goals and replays depend on rules not applied here).
          const last = t.legs[t.legs.length - 1]
          if (last.hp != null && last.ap != null && last.hp !== last.ap)
            t.qualified = last.hp > last.ap ? last.home : last.away
        }
      }
      return t
    })
    out.push({ round, ties })
  }
  return out
}
