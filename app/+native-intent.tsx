export function redirectSystemPath({ path }: { path: string }): string | null {
  // The iOS Google SDK handles its OAuth callback before Expo Router sees it.
  return /^com\.googleusercontent\.apps\.[\w-]+:/i.test(path) ? null : path;
}
