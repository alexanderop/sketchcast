export const lastLines = (output: string, count: number) =>
  output.trim().split("\n").slice(-count).join("\n");
