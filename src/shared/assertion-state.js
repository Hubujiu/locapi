export const assertionOperatorLabels = Object.freeze({
  eq: "等于",
  neq: "不等于",
  contains: "包含",
  exists: "存在",
  lt: "小于",
  gt: "大于",
});

export function assertionState(assertion) {
  if (assertion.passed !== true) return "failed";
  return assertion.skipped === true ? "skipped" : "passed";
}
export function assertionCounts(assertions = []) {
  const counts = { passed: 0, failed: 0, skipped: 0 };
  for (const assertion of assertions) counts[assertionState(assertion)]++;
  return counts;
}
