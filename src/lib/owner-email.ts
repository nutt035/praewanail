export function isAllowedOwnerEmail(email: string | null | undefined): boolean {
  const raw = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const candidate = email?.trim().toLowerCase();
  if (!raw || !candidate) return false;

  const allowed = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  return allowed.includes(candidate);
}
