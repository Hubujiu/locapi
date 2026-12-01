// Accept only launch URLs produced by createApp. The fragment is private to the page.
export function launchOrigin(value: string | undefined): string | undefined {
  const match = value?.match(
    /^(http:\/\/127\.0\.0\.1:([1-9]\d{0,4}))\/#token=[a-f0-9]{64}$/,
  );
  if (!match || match[0] !== value || Number(match[2]) > 65535)
    return undefined;
  return match[1];
}
