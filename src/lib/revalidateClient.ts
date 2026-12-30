export function revalidateTags(tags: string[]) {
  return fetch("/api/revalidate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tags }),
  }).catch(() => {
    // Non-fatal: cache still expires automatically on its safety TTL.
  });
}
