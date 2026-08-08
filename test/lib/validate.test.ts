import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  optionalString,
  requireBoolean,
  requireDate,
  requireId,
  requireOneOf,
  requirePositiveInt,
  requireString,
} from "../../src/lib/validate";
import { AppError } from "../../src/lib/errors";

// Asserts the call throws an AppError carrying the given status — the Hebrew message text
// itself is deliberately not asserted, so copy edits don't break tests.
function assertAppError(fn: () => unknown, statusCode: number) {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof AppError, `expected AppError, got ${err}`);
    assert.equal(err.statusCode, statusCode);
    assert.ok(err.message.length > 0);
    return true;
  });
}

describe("requireString", () => {
  test("returns the value when non-empty", () => {
    assert.equal(requireString("שלום", "שדה"), "שלום");
  });

  test("rejects empty, whitespace-only, and non-strings", () => {
    for (const value of ["", "   ", null, undefined, 42, {}]) {
      assertAppError(() => requireString(value, "שדה"), 400);
    }
  });
});

describe("optionalString", () => {
  test("returns the value when non-empty, undefined otherwise", () => {
    assert.equal(optionalString("text"), "text");
    assert.equal(optionalString(""), undefined);
    assert.equal(optionalString("   "), undefined);
    assert.equal(optionalString(null), undefined);
    assert.equal(optionalString(undefined), undefined);
  });
});

describe("requireOneOf", () => {
  const allowed = ["Team", "Dept", "Client"] as const;

  test("accepts an allowed value", () => {
    assert.equal(requireOneOf("Dept", allowed, "סוג"), "Dept");
  });

  test("rejects values outside the list, including case/whitespace variants", () => {
    for (const value of ["dept", "Dept ", "Other", "", null, 1]) {
      assertAppError(() => requireOneOf(value, allowed, "סוג"), 400);
    }
  });
});

describe("requirePositiveInt", () => {
  test("accepts positive integers, including numeric strings", () => {
    assert.equal(requirePositiveInt(30, "משך"), 30);
    assert.equal(requirePositiveInt("45", "משך"), 45);
  });

  test("rejects zero, negatives, fractions, and non-numbers", () => {
    for (const value of [0, -5, 1.5, "abc", null, undefined, {}]) {
      assertAppError(() => requirePositiveInt(value, "משך"), 400);
    }
  });
});

describe("requireBoolean", () => {
  test("accepts real booleans", () => {
    assert.equal(requireBoolean(true, "זומן"), true);
    assert.equal(requireBoolean(false, "זומן"), false);
  });

  // Regression: Boolean("false") === true, so a stringified boolean used to silently do the
  // opposite of what the caller intended (e.g. ending a series instead of resuming it).
  test('rejects the string "false" rather than coercing it to true', () => {
    assertAppError(() => requireBoolean("false", "זומן"), 400);
  });

  test("rejects other truthy/falsy non-booleans", () => {
    for (const value of ["true", 0, 1, "", null, undefined, {}]) {
      assertAppError(() => requireBoolean(value, "זומן"), 400);
    }
  });
});

describe("requireDate", () => {
  // Regression: `new Date("2026-08-08")` is UTC midnight, which renders as the previous
  // calendar day anywhere behind UTC. Date-only input is anchored to UTC noon instead.
  test("anchors a bare YYYY-MM-DD to UTC noon", () => {
    const parsed = requireDate("2026-08-08", "תאריך");
    assert.equal(parsed.toISOString(), "2026-08-08T12:00:00.000Z");
  });

  test("keeps the same calendar day from UTC-12 through UTC+11", () => {
    const parsed = requireDate("2026-08-08", "תאריך");
    // Spans the guaranteed range: Baker Island (-12), Hawaii (-10), US Pacific (-7/-8),
    // UTC itself, Israel (+3), and Australia/Sydney (+10/+11).
    const timeZones = [
      "Etc/GMT+12",
      "Pacific/Honolulu",
      "America/Los_Angeles",
      "UTC",
      "Asia/Jerusalem",
      "Australia/Sydney",
    ];
    for (const timeZone of timeZones) {
      const day = new Intl.DateTimeFormat("en-CA", { timeZone }).format(parsed);
      assert.equal(day, "2026-08-08", `drifted in ${timeZone}`);
    }
  });

  // UTC+12..+14 (NZ, Fiji, Kiribati) are past what a single stored instant can cover — noon
  // UTC is already the next local day there. Clients are expected to render date-only values
  // with `timeZone: "UTC"`, which is exact everywhere; this documents the storage boundary.
  test("formatting in UTC yields the entered day even beyond the anchor's range", () => {
    const parsed = requireDate("2026-08-08", "תאריך");
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(parsed);
    assert.equal(day, "2026-08-08");
  });

  test("passes through full ISO timestamps unchanged", () => {
    const iso = "2026-08-08T09:30:00.000Z";
    assert.equal(requireDate(iso, "תאריך").toISOString(), iso);
  });

  test("rejects unparseable values and non-strings", () => {
    for (const value of ["not-a-date", "", null, undefined, 20260808]) {
      assertAppError(() => requireDate(value, "תאריך"), 400);
    }
  });
});

describe("requireId", () => {
  test("accepts positive integers and numeric strings (route params)", () => {
    assert.equal(requireId(7, "מזהה"), 7);
    assert.equal(requireId("7", "מזהה"), 7);
  });

  test("rejects zero, negatives, and non-numeric values", () => {
    for (const value of [0, -1, "abc", "", null, undefined]) {
      assertAppError(() => requireId(value, "מזהה"), 400);
    }
  });
});
