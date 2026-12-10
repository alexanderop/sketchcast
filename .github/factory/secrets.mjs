// What counts as a leaked secret. The line checks with the tokens of the run in hand,
// the guard job checks again without them, on a machine the agents never touched.

const SECRET_SHAPES = [
  ["an Anthropic key or token", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["an AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
];

// A token an agent wants out of the run is rarely written as it is.
export function encodings(value) {
  const bytes = Buffer.from(value);
  return [
    value,
    bytes.toString("base64").replace(/=+$/, ""),
    bytes.toString("base64url"),
    bytes.toString("hex"),
    [...value].reverse().join(""),
  ];
}

export function secretsIn(text, values = []) {
  const known = values
    .filter((value) => value && value.length >= 12)
    .flatMap((value) => encodings(value));
  const found = new Set();
  for (const line of String(text).split("\n")) {
    if (known.some((value) => line.includes(value))) found.add("a token of this run");
    for (const [name, shape] of SECRET_SHAPES) if (shape.test(line)) found.add(name);
  }
  return [...found];
}
