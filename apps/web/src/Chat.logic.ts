// What a conversation would have cost at API prices: the sum of its runs.
export const totalCost = (messages: ReadonlyArray<{ readonly cost?: number }>) =>
  messages.reduce((sum, message) => sum + (message.cost ?? 0), 0);
