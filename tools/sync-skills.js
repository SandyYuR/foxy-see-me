'use strict';
const fs = require('node:fs');
const path = require('node:path');

const [mode = '--check', sourceArg] = process.argv.slice(2);
if (!['--check', '--write'].includes(mode) || process.argv.length > 4) {
  throw new Error('用法：node tools/sync-skills.js [--check | --write] [资料目录]');
}
const upstream = sourceArg ? path.resolve(sourceArg) : path.resolve(__dirname, '../../.dsh/skills');
const destination = path.resolve(__dirname, '../skills');
const plugins = ['bilibili-translate', 'doubao-asr', 'llm-assistant', 'qwen-asr', 'tencent-asr'];
const schemas = ['foxy-keyboard-layout', 'foxy-popup-profile', 'foxy-definitions'].map(name => name + '.schema.json');
function layoutDoc(text) {
  return text.replace('under `schemas/`', 'alongside this guide').replaceAll('`schemas/foxy-', '`foxy-');
}
function pluginDoc(text) {
  for (const plugin of plugins) text = text.replaceAll('](' + plugin + '/' + plugin + '.js)', '](' + plugin + '.js)');
  return text.replace('[Tencent Translate](tencent-translate/tencent-translate.js)', 'Tencent Translate (source not included in this offline collection)');
}
const entries = [
  ['SKILL.md', 'SKILL.md', layoutDoc],
  ['js-PLUGINS+README.md', 'js-PLUGINS+README.md', pluginDoc],
  ...schemas.map(name => ['schemas/' + name, name]),
  ...plugins.map(name => [name + '.js', name + '.js'])
];
const normalize = text => text.replace(/\r\n?/g, '\n');
const differences = [];
const outputs = entries.map(([source, target, adapt]) => {
  const raw = normalize(fs.readFileSync(path.join(upstream, source), 'utf8'));
  if (source.endsWith('.json')) JSON.parse(raw);
  return [target, adapt ? adapt(raw) : raw];
});
for (const [name, expected] of outputs) {
  const target = path.join(destination, name);
  if (fs.existsSync(target) && normalize(fs.readFileSync(target, 'utf8')) === expected) continue;
  differences.push(name);
  if (mode === '--write') fs.writeFileSync(target, expected);
}
if (differences.length) {
  console.log((mode === '--write' ? '已同步：' : '与资料来源不一致：') + differences.join('、'));
  if (mode === '--check') process.exitCode = 1;
} else console.log('离线资料已与来源对齐：' + entries.length + ' 个文件。');
