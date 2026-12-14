export const assertionOperatorLabels = Object.freeze({
  eq: "等于",
  neq: "不等于",
  lt: "小于",
  lte: "小于或等于",
  gt: "大于",
  gte: "大于或等于",
  contains: "包含",
  notContains: "不包含",
  empty: "等于空",
  notEmpty: "不等于空",
  exists: "存在",
  missing: "不存在",
  regex: "正则匹配",
  in: "属于集合",
  notIn: "不属于集合",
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
