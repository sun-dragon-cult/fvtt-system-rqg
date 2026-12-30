type LookupTableEntry<T> = {
  from: number;
  to: number;
  result: T;
};

export class RqgCalculations {
  public static dexSR(dex: number | null | undefined): number | null | undefined {
    if (dex == null) {
      return undefined;
    }
    return this.lookup<number | null | undefined>(dex, dexSrTable);
  }

  public static sizSR(siz: number | null | undefined): number | null | undefined {
    if (siz == null) {
      return undefined;
    }
    return this.lookup<number | null | undefined>(siz, sizSrTable);
  }

  public static hitPoints(
    con: number | null | undefined,
    siz: number | null | undefined = 0,
    pow: number | null | undefined = 0,
  ): number | null | undefined {
    let hp =
      con != null
        ? con + RqgCalculations.linearMod(siz) / 5 + RqgCalculations.flattenedMod(pow) / 5
        : undefined;
    if (hp && hp < 3) {
      // HP floor since 1 or 2 is unconscious.
      hp = 3;
    }
    return hp;
  }

  /**
   * `steps` moves the result up the Damage Bonus table, but only when STR+SIZ is 40 or less, as for
   * the Strength spell (RBM p.121).
   */
  public static damageBonus(
    str: number | null | undefined,
    siz: number | null | undefined,
    steps: number = 0,
  ): string {
    if (str == null || siz == null) {
      return "0";
    }
    const combined = str + siz;
    if (combined > 40) {
      return `${Math.ceil((combined - 40) / 16) + 1}D6`;
    }
    const row = damageBonusTable.findIndex((entry) => combined <= entry.to) + steps;
    return row < damageBonusTable.length
      ? damageBonusTable[Math.max(0, row)]!.result
      : `${row - damageBonusTable.length + 2}D6`;
  }

  public static spiritCombatDamage(
    pow: number | null | undefined,
    cha: number | null | undefined,
  ): string {
    if (pow == null || cha == null) {
      return "0";
    }
    const combined = pow + cha;
    if (combined <= 40) {
      return this.lookup<string>(combined, spiritCombatDamageTable);
    } else {
      const d = Math.ceil((combined - 40) / 16);
      return `${d + 1}D6+${d + 2}`;
    }
  }

  public static healingRate(con: number | null | undefined): number {
    return con ? Math.ceil(con / 6) : 0;
  }

  /** Core p.54: magic points come back at 1/4 of current POW every six hours, i.e. POW per day.
   *  The rate follows POW alone, not the maximum: a `baseMax` override or effects on the maximum
   *  don't change it, and an actor without POW recovers nothing. recoveryRateFactor scales it
   *  linearly (2 = twice as fast, 0.5 = half as fast) for gifts/HeroQuest effects. */
  public static magicPointRecoveryPointsPerDay(
    pow: number | null | undefined,
    recoveryRateFactor: number | null | undefined,
  ): number {
    return (pow ?? 0) * (recoveryRateFactor ?? 0);
  }

  /** Time to recover a single magic point, split into whole hours + remainder minutes for
   *  display (e.g. "1 point every 2h 40m"). */
  public static magicPointRecoveryTimePerPoint(
    pow: number | null | undefined,
    recoveryRateFactor: number | null | undefined,
  ): { hours: number; minutes: number } {
    const pointsPerDay = this.magicPointRecoveryPointsPerDay(pow, recoveryRateFactor);
    const totalMinutes = pointsPerDay > 0 ? Math.round((24 * 60) / pointsPerDay) : 0;
    return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
  }

  /** Pure floor-and-carry step for passive Magic Point recovery (#1028): given the last-settled
   *  `game.time.worldTime` (seconds) and the current one, returns how many whole points have
   *  accrued since, plus that settled time advanced by just those whole points - not all the way
   *  to `currentWorldTime` - so leftover minutes short of a full point carry forward toward the
   *  next one instead of being discarded. Doesn't know about the actor's current Magic Point
   *  value or max - clamping recovered points to max is the caller's job (see #1028 discussion:
   *  `magicPoints.max` already reflects POW (or its `baseMax` override) + genuine effects, and
   *  should be trusted as-is rather than re-derived here). A `null` settled time (never settled)
   *  recovers nothing and seeds it to `currentWorldTime`, avoiding retroactive recovery for actors
   *  predating this field. */
  public static magicPointRecoveryCatchUp(
    settledWorldTime: number | null | undefined,
    currentWorldTime: number,
    pow: number | null | undefined,
    recoveryRateFactor: number | null | undefined,
  ): { pointsRecovered: number; newSettledWorldTime: number } {
    if (settledWorldTime == null) {
      return { pointsRecovered: 0, newSettledWorldTime: currentWorldTime };
    }
    const pointsPerDay = this.magicPointRecoveryPointsPerDay(pow, recoveryRateFactor);
    if (pointsPerDay <= 0) {
      return { pointsRecovered: 0, newSettledWorldTime: settledWorldTime };
    }
    const minutesPerPoint = (24 * 60) / pointsPerDay;
    const elapsedMinutes = (currentWorldTime - settledWorldTime) / 60;
    const pointsRecovered = Math.max(0, Math.floor(elapsedMinutes / minutesPerPoint));
    if (pointsRecovered <= 0) {
      return { pointsRecovered: 0, newSettledWorldTime: settledWorldTime };
    }
    const newSettledWorldTime = settledWorldTime + pointsRecovered * minutesPerPoint * 60;
    return { pointsRecovered, newSettledWorldTime };
  }

  private static readonly SECONDS_PER_WEEK = 7 * 24 * 60 * 60;

  /** Pure floor-and-carry step for natural Hit Point healing (#436, following #1028's pattern),
   *  but on a fixed weekly cadence rather than a rate-derived one: Core p.148-149 is explicit that
   *  healing "is recovered in each hit location at the end of each week" - a lump at the week
   *  boundary, not prorated across it. Returns how many whole weeks have elapsed since
   *  `settledWorldTime`, plus that settled time advanced by just those whole weeks - not all the
   *  way to `currentWorldTime` - so leftover days short of a full week carry forward toward the
   *  next one instead of being discarded. Doesn't know about healingRate or any actor/hit-location
   *  state - turning `weeksElapsed` into actual healed points, per hit location, is the caller's
   *  job. A `null` settled time (never settled) recovers nothing and seeds it to `currentWorldTime`,
   *  avoiding retroactive healing for actors predating this field. */
  public static healingWeeksElapsed(
    settledWorldTime: number | null | undefined,
    currentWorldTime: number,
  ): { weeksElapsed: number; newSettledWorldTime: number } {
    if (settledWorldTime == null) {
      return { weeksElapsed: 0, newSettledWorldTime: currentWorldTime };
    }
    const weeksElapsed = Math.max(
      0,
      Math.floor((currentWorldTime - settledWorldTime) / this.SECONDS_PER_WEEK),
    );
    if (weeksElapsed <= 0) {
      return { weeksElapsed: 0, newSettledWorldTime: settledWorldTime };
    }
    const newSettledWorldTime = settledWorldTime + weeksElapsed * this.SECONDS_PER_WEEK;
    return { weeksElapsed, newSettledWorldTime };
  }

  public static skillCategoryModifiers(
    str: number | null | undefined,
    siz: number | null | undefined,
    dex: number | null | undefined,
    int: number | null | undefined,
    pow: number | null | undefined,
    cha: number | null | undefined,
    isCreature: boolean,
  ) {
    if (isCreature) {
      return {
        agility: 0,
        communication: 0,
        knowledge: 0,
        magic: 0,
        manipulation: 0,
        perception: 0,
        stealth: 0,
        meleeWeapons: 0,
        missileWeapons: 0,
        naturalWeapons: 0,
        shields: 0,
        otherSkills: 0,
      };
    }

    const agilityMod =
      RqgCalculations.flattenedMod(str) -
      RqgCalculations.flattenedMod(siz) +
      RqgCalculations.linearMod(dex) +
      RqgCalculations.flattenedMod(pow);

    const communicationMod =
      RqgCalculations.flattenedMod(int) +
      RqgCalculations.flattenedMod(pow) +
      RqgCalculations.linearMod(cha);
    const knowledgeMod = RqgCalculations.linearMod(int) + RqgCalculations.flattenedMod(pow);
    const magicMod = RqgCalculations.linearMod(pow) + RqgCalculations.flattenedMod(cha);
    const manipulationMod =
      RqgCalculations.flattenedMod(str) +
      RqgCalculations.linearMod(dex) +
      RqgCalculations.linearMod(int) +
      RqgCalculations.flattenedMod(pow);
    const perceptionMod = RqgCalculations.linearMod(int) + RqgCalculations.flattenedMod(pow);
    const stealthMod =
      RqgCalculations.linearMod(dex) -
      RqgCalculations.linearMod(siz) +
      RqgCalculations.linearMod(int) -
      RqgCalculations.flattenedMod(pow);

    return {
      agility: agilityMod,
      communication: communicationMod,
      knowledge: knowledgeMod,
      magic: magicMod,
      manipulation: manipulationMod,
      perception: perceptionMod,
      stealth: stealthMod,
      meleeWeapons: manipulationMod,
      missileWeapons: manipulationMod,
      naturalWeapons: manipulationMod,
      shields: manipulationMod,
      otherSkills: 0,
    };
  }

  public static linearMod(value: number | null | undefined): number {
    if (!value) {
      // undefined or 0
      return 0;
    }
    return (Math.ceil(value / 4) - 3) * 5;
  }

  public static flattenedMod(value: number | null | undefined): number {
    if (!value) {
      // undefined or 0
      return 0;
    }
    return value <= 4 ? -5 : value <= 16 ? 0 : (Math.ceil(value / 4) - 4) * 5;
  }

  private static lookup<T>(v: number, table: LookupTableEntry<T>[]): T {
    const tableEntry: LookupTableEntry<T> | undefined = table.find(
      (te) => v >= te.from && v <= te.to,
    );
    return tableEntry?.result as T;
  }
}

// DEX Strike Rank lookup
const dexSrTable: LookupTableEntry<number | null | undefined>[] = [
  { from: -Infinity, to: 0, result: undefined },
  { from: 1, to: 5, result: 5 },
  { from: 6, to: 8, result: 4 },
  { from: 9, to: 12, result: 3 },
  { from: 13, to: 15, result: 2 },
  { from: 16, to: 18, result: 1 },
  { from: 19, to: Infinity, result: 0 },
];

// SIZ Strike Rank lookup
const sizSrTable: LookupTableEntry<number | null | undefined>[] = [
  { from: -Infinity, to: 0, result: undefined },
  { from: 1, to: 6, result: 3 },
  { from: 7, to: 14, result: 2 },
  { from: 15, to: 21, result: 1 },
  { from: 22, to: Infinity, result: 0 },
];

// Damage Bonus <= 40 . Lookup with STR + SIZ
const damageBonusTable: LookupTableEntry<string>[] = [
  { from: -Infinity, to: 12, result: "-1d4" },
  { from: 13, to: 24, result: "0" },
  { from: 25, to: 32, result: "1d4" },
  { from: 33, to: 40, result: "1d6" },
];

// Spirit Combat Damage <= 40. Lookup with POW + CHA
const spiritCombatDamageTable: LookupTableEntry<string>[] = [
  { from: -Infinity, to: 12, result: "1d3" },
  { from: 13, to: 24, result: "1d6" },
  { from: 25, to: 32, result: "1d6+1" },
  { from: 33, to: 40, result: "1d6+3" },
];
