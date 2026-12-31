// The uncommitted files of one group as folders: a row for each folder (a run of folders that
// hold only one another as one, "docs/guides") and a row for each file under it. Nothing here
// touches the app, so it runs under `node`.

// `folded`: { path: true } for the folders put away. A folder's `depth` is its place in the
// tree (0 is a top folder); a file's is its folder's one more, so a file at the top has 0.
// A row: { kind: "dir", path, name, depth, count, open } or { kind: "file", file, depth }.
export function treeRows(files, folded = {}) {
  folded = folded ?? {};
  const root = { dirs: new Map(), files: [] };
  for (const file of files) {
    const parts = String(file.path).split("/");
    parts.pop();
    let node = root;
    for (let i = 0; i < parts.length; i++) {
      let dir = node.dirs.get(parts[i]);
      if (!dir) {
        dir = { name: parts[i], path: parts.slice(0, i + 1).join("/"), dirs: new Map(), files: [] };
        node.dirs.set(parts[i], dir);
      }
      node = dir;
    }
    node.files.push(file);
  }
  const count = (node) => node.files.length + [...node.dirs.values()].reduce((n, dir) => n + count(dir), 0);
  const out = [];
  const walk = (node, depth) => {
    for (const first of [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      // A folder that holds just one folder and no file is shown as both: "docs/guides".
      let dir = first, name = first.name;
      while (!dir.files.length && dir.dirs.size === 1) {
        const only = [...dir.dirs.values()][0];
        name += `/${only.name}`;
        dir = only;
      }
      const open = folded[dir.path] !== true;
      out.push({ kind: "dir", path: dir.path, name, depth, count: count(dir), open });
      if (open) walk(dir, depth + 1);
    }
    for (const file of node.files) out.push({ kind: "file", file, depth });
  };
  walk(root, 0);
  return out;
}
