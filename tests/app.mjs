// The app as one page for jsdom: index.html with css/app.css and the js/ files put inline
// (jsdom doesn't load external files, and the tests shouldn't depend on a web server).
import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
export function appHtml() {
  let h = fs.readFileSync(ROOT + 'index.html', 'utf8');
  h = h.replace('<link rel="stylesheet" href="/css/app.css">', () => '<style>' + fs.readFileSync(ROOT + 'css/app.css', 'utf8') + '</style>');
  h = h.replace(/<script src="\/js\/([\w-]+\.js)"><\/script>/g, (_, f) => '<script>' + fs.readFileSync(ROOT + 'js/' + f, 'utf8').replace(/<\/script/gi, '<\\/script') + '</script>');
  return h;
}
