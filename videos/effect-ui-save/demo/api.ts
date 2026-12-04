export async function saveProfile(name: string): Promise<void> {
  const response = await fetch("/api/profile", { method: "PUT", body: name });
  if (!response.ok) throw new Error("Profile unavailable");
}
