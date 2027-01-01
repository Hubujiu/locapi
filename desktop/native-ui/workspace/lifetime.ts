// A switch invalidates older receipts as soon as it starts, even if loading fails.
export function createWorkspaceLifetime() {
  let generation = 0;
  let disposed = false;
  let mcpTimer: ReturnType<typeof setTimeout> | undefined;

  function cancelMcpPoll() {
    if (mcpTimer) clearTimeout(mcpTimer);
    mcpTimer = undefined;
  }

  function scheduleMcpPoll(poll: () => void) {
    if (disposed) return;
    cancelMcpPoll();
    mcpTimer = setTimeout(poll, 3500);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelMcpPoll();
    ++generation;
  }

  return {
    get generation() {
      return generation;
    },
    get disposed() {
      return disposed;
    },
    beginProjectSwitch: () => ++generation,
    scheduleMcpPoll,
    cancelMcpPoll,
    dispose,
  };
}
