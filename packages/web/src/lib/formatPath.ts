/**
 * A folder as a person reads it: the home folder as `~`, and a path longer than `max` characters with its middle
 * cut (`~/…/work/repo`), so the end that tells folders apart stays. `@perch/sdk`'s `formatPath`, one rule for the status
 * bar, the Navigator and the new-session pickers.
 *
 * ponytail: the home folder is recognised by the platforms' layout (`/Users/<name>`, `/home/<name>`, `/root`), not
 * asked of the core, so a home elsewhere is not shortened. The core's `home` (mods' `home()`) is the upgrade.
 */
export function formatPath(path: string, max = 48): string {
  const home = /^(?:\/Users\/[^/]+|\/home\/[^/]+|\/root)(?=\/|$)/.exec(path);
  const short = home ? `~${path.slice(home[0].length)}` : path;
  if (short.length <= max) return short;
  // The first segment ("~", or "" before an absolute path's leading slash) stays; whole folders go from the middle
  // while the last ones fit, and a last folder too long for `max` alone is cut in its own middle.
  const [head = "", ...rest] = short.split("/");
  const tail = [rest.pop() ?? ""];
  while (rest.length && `${head}/…/${rest[rest.length - 1]}/${tail.join("/")}`.length <= max) tail.unshift(rest.pop()!);
  const last = tail.join("/");
  const room = max - head.length - 3;
  if (last.length <= room) return `${head}/…/${last}`;
  const back = Math.max(1, Math.floor((room - 1) / 2));
  return `${head}/…/${last.slice(0, Math.max(1, room - 1 - back))}…${last.slice(-back)}`;
}
