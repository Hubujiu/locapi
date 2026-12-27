export const dateFormatPresets = Object.freeze([
  "YYYY-MM-DD",
  "YYYY-MM-DD HH:mm:ss",
  "YYYY-MM-DDTHH:mm:ss",
  "YYYY-MM-DDTHH:mm:ssZ",
  "YY",
  "YYYY",
  "M",
  "MM",
  "MMM",
  "MMMM",
  "D",
  "DD",
  "d",
  "dd",
  "ddd",
  "dddd",
  "H",
  "HH",
  "h",
  "hh",
  "m",
  "mm",
  "s",
  "ss",
  "SSS",
  "Z",
  "ZZ",
  "A",
  "a",
  "Q",
  "Do",
  "k",
  "kk",
  "X",
  "x",
]);

export const dateOffsets = Object.freeze(
  Array.from({ length: 29 }, (_, index) => {
    const hours = index - 14;
    return (
      (hours < 0 ? "-" : "+") + String(Math.abs(hours)).padStart(2, "0") + ":00"
    );
  }),
);

export function validDateFormat(pattern, offset) {
  return (
    typeof pattern === "string" &&
    pattern.length > 0 &&
    pattern.length <= 256 &&
    (dateFormatPresets.includes(pattern) ||
      !pattern.replace(
        /\[[^\[\]]*\]|YYYY|YY|SSS|MM|DD|HH|mm|ss|ZZ|Z|M|D|H|m|s|[-/: .T]/g,
        "",
      )) &&
    (dateOffsets.includes(offset) || offset === "-00:00")
  );
}
