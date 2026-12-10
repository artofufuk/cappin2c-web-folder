/* Shared JS remains the single source for both the website and export. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const [scene, directory] = process.argv.slice(2);
if (!scene || !directory) throw new Error('Usage: node extract.cjs scene.js output-directory');
const context = vm.createContext({ console });
vm.runInContext(fs.readFileSync(scene, 'utf8'), context, { filename: scene });
const read = (expression) => vm.runInContext(expression, context);
const model = read('cappBoardGeometry()');
fs.mkdirSync(directory, { recursive: true });
for (const attribute of ['vertices', 'indices']) {
  const data = model[attribute];
  fs.writeFileSync(
    path.join(directory, attribute + '.bin'),
    Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  );
}
fs.writeFileSync(path.join(directory, 'anchors.json'), JSON.stringify(model.anchors));
const haveCamera = read("typeof cappBoardCamera === 'function'");
if (haveCamera) {
  const poses = Array.from({ length: 6 }, (_, i) => [i, 'hero', 1960, 711]);
  const cameras = poses.map(([index, mode, w, h]) => ({
    mode,
    index,
    w,
    h,
    camera: read(`cappBoardCamera(${index}, '${mode}', ${w}/${h})`),
  }));
  fs.writeFileSync(path.join(directory, 'cameras.json'), JSON.stringify(cameras));
}
if (
  read("typeof CAPP_BOARD_VERTEX !== 'undefined' && typeof CAPP_BOARD_FRAGMENT !== 'undefined'")
) {
  fs.writeFileSync(path.join(directory, 'board.vert'), read('CAPP_BOARD_VERTEX'));
  fs.writeFileSync(path.join(directory, 'board.frag'), read('CAPP_BOARD_FRAGMENT'));
}
