import path from 'node:path';

/** Đường dẫn tương đối, luôn dùng dấu / (kể cả Windows) để khớp với đường dẫn ghi trong .mflow/. */
export const relPath = (from, file) => path.relative(from, file).split(path.sep).join('/');
