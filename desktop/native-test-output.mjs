import { stripVTControlCharacters } from "node:util";

export function filterNativeTestOutput() {
  let grpcFailure = false;
  return (line) => {
    const plain = stripVTControlCharacters(line);
    const result = plain.match(
      /^\s*([✓✗])\s+.+?\s›\s(.+?)(?:\s+\([\d.]+(?:ms|s)\))?\s*$/u,
    );
    if (result) {
      grpcFailure = result[1] === "✗" && /\b(?:grpc|unary)\b/i.test(result[2]);
      return grpcFailure
        ? line + "\n    gRPC fixture diagnostics withheld"
        : line;
    }
    if (/^(?:error |✓ )?\d+ tests?: \d+ passed, \d+ failed\b/u.test(plain))
      grpcFailure = false;
    return grpcFailure ? undefined : line;
  };
}
