import { fileNames, extensions, lightFileNames, lightExtensions, folders, lightFolders } from "./material/theme.js";

const DIR = "mods/files-edited/material/icons";
const bare = name => name.replace(/^__(.+)__$/, "$1").replace(/^[._-]/, "");
const opened = id => id.endsWith("_light") ? `${id.slice(0, -6)}-open_light` : `${id}-open`;

export function icon(path, dir, open, dark) {
  const parts = String(path).toLowerCase().split("/"), name = parts.at(-1);
  if (dir) {
    const table = dark ? folders : lightFolders;
    let id;
    for (let i = 0; !id && i < parts.length - 1; i++) id = table[parts.slice(i).join("/")] ?? folders[parts.slice(i).join("/")];
    id ??= table[name] ?? folders[name] ?? table[bare(name)] ?? folders[bare(name)] ?? "folder";
    return `${DIR}/${open ? opened(id) : id}.svg`;
  }
  let id = dark ? fileNames[name] : (lightFileNames[name] ?? fileNames[name]);
  for (let dot = name.indexOf("."); !id && dot !== -1; dot = name.indexOf(".", dot + 1)) {
    const suffix = name.slice(dot + 1);
    id = dark ? extensions[suffix] : (lightExtensions[suffix] ?? extensions[suffix]);
  }
  return `${DIR}/${id ?? "file"}.svg`;
}
