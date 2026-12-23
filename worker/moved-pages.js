/* Pages that were taken down, and the page that answers at the old address.
   A bookmark still lands somewhere useful, in the same language
   (tools/verify-cutover.mjs reads this list too). */
export const MOVED_PAGES = {
  'Apologetics_Self_Contained_Unlocked_Preview.html': 'CTSApolCourse.html',
};

const byName = new Map(Object.entries(MOVED_PAGES).map(([from, to]) => [from.toLowerCase(), to]));
export const movedPage = (path) => {
  const m = /^((?:\/[a-z]{2})?)\/([^/]+?)(?:\.html)?$/i.exec(path);
  const to = m && byName.get(`${m[2]}.html`.toLowerCase());
  return to ? `${m[1]}/${to}` : null;
};
