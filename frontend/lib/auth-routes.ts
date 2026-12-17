export function isPublicAuthRoute(pathname?: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname.startsWith("/signup/")
  );
}