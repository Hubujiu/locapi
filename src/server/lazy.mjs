export const lazy = (load) => {
  let cached;
  return () => (cached ??= load());
};
