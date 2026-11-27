import { readFile } from 'node:fs/promises';
import { posix } from 'node:path';

const adapterModules = new Set([
  'bridge/feed-api.js',
  'bridge/router.js',
  'bridge/tweet.js',
  'bridge/x-dom.js',
]);

const retainedExports = {
  'ui/list-panel.js': ['convRow'],
  'ui/chat-panel.js': ['msgHtml', 'ensureDetailView', 'renderDetailThread', 'setDetailOpen', 'startReply'],
};

// The vendor files are never rewritten. Link the original named ES modules into
// a scoped factory so their browser globals resolve to the workbench frame.
export async function preparePristineFeishu(sourceDir) {
  const modules = new Map();
  const sourceRoot = new URL('x/src/', sourceDir);

  async function visit(filename) {
    if (modules.has(filename) || adapterModules.has(filename)) return;
    const source = await readFile(new URL(filename, sourceRoot), 'utf8');
    const dependencies = [];
    const exports = new Set(retainedExports[filename] || []);
    const body = source
      .replace(/^import\s+\{([^}]+)\}\s+from\s+"([^"\n]+)";\s*$/gm, (_, names, from) => {
        if (!from.startsWith('./') && !from.startsWith('../')) {
          throw new Error(`${filename} uses an unsupported dependency: ${from}`);
        }
        const path = posix.normalize(posix.join(posix.dirname(filename), from));
        dependencies.push(path);
        return `const {${names.replace(/\bas\b/g, ':')}} = requireModule(${JSON.stringify(path)});`;
      })
      .replace(/^export\s+((?:async\s+)?function|const|let)\s+(\w+)/gm, (_, kind, name) => {
        exports.add(name);
        return `${kind} ${name}`;
      })
      .replace(/^export\s+\{([^}]+)\};\s*$/gm, (_, names) => {
        for (const name of names.split(',').map((value) => value.trim()).filter(Boolean)) exports.add(name);
        return '';
      });
    if (/^(import|export)\s/m.test(body)) throw new Error(`Unsupported module syntax in ${filename}`);
    modules.set(filename, `function (requireModule, output) {\n${body}\nObject.assign(output, {${[...exports].join(', ')}});\n}`);
    for (const dependency of dependencies) await visit(dependency);
  }

  for (const entry of ['ui/shell.js', 'styles/index.js', 'ui/toast.js']) await visit(entry);

  return `function linkPristineFeishu(runtime) {
    const { document, window, location, history, localStorage } = runtime;
    const modules = {${[...modules].map(([name, source]) => `${JSON.stringify(name)}: ${source}`).join(',\n')}};
    const cache = new Map(Object.entries(runtime.modules));
    function requireModule(name) {
      if (cache.has(name)) return cache.get(name);
      const factory = modules[name];
      if (!factory) throw new Error('Missing upstream Feishu module: ' + name);
      const output = {};
      cache.set(name, output);
      factory(requireModule, output);
      return output;
    }
    return {
      ...requireModule('config/constants.js'),
      ...requireModule('styles/index.js'),
      ...requireModule('theme/color-mode.js'),
      ...requireModule('state/prefs.js'),
      ...requireModule('ui/shell.js'),
      ...requireModule('ui/rail.js'),
      ...requireModule('ui/list-panel.js'),
      ...requireModule('ui/chat-panel.js'),
      ...requireModule('ui/avatars.js'),
      ...requireModule('ui/toast.js'),
    };
  }`;
}
