export const afterSendResponseKey = "after-send-open-response";

export const readAfterSendResponse = (storage) =>
  storage.getItem(afterSendResponseKey) === "on";

export function saveAfterSendResponse(storage, enabled) {
  if (enabled) storage.setItem(afterSendResponseKey, "on");
  else storage.removeItem(afterSendResponseKey);
}

export function createManualResponseView() {
  let owner,
    requestId,
    view = 0,
    choice = 0;
  return {
    observe(nextOwner, nextRequestId) {
      if (owner !== nextOwner || requestId !== nextRequestId) view++;
      owner = nextOwner;
      requestId = nextRequestId;
    },
    selected() {
      choice++;
    },
    capture(enabled, expectedOwner, expectedRequestId) {
      if (
        !enabled ||
        !owner ||
        owner !== expectedOwner ||
        requestId !== expectedRequestId
      )
        return null;
      return { view, choice };
    },
    shouldReveal(ticket, enabled, result) {
      return Boolean(
        ticket &&
          enabled &&
          ticket.view === view &&
          ticket.choice === choice &&
          Number.isInteger(result?.status) &&
          result.status >= 100 &&
          result.status <= 599,
      );
    },
  };
}
